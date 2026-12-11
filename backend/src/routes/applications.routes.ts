import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { dbStore } from '../db/store';
import { 
  JobApplicationModel, 
  JobVacancyModel, 
  UserModel, 
  TeacherProfileModel, 
  InstitutionModel,
  InterviewModel,
  SubscriptionModel,
  getOrInitEmployerSubscription,
  getGlobalFreeApplicantLimit
} from '../db/mongodb';
import { analyticsService } from '../services/analyticsService';
import { authenticateJWT, requireRole, requireVerifiedAccount } from '../middleware/authMiddleware';
import { logAuditEvent } from '../middleware/auditLogger';
import { calculateCandidateScreening, analyzeApplicationATS } from '../services/screeningEngine';
import { whatsappService } from '../services/whatsappService';
import { SubmitApplicationSchema } from '../validation';
import { getResumesDir } from '../utils/paths';

const router = Router();

// GET /api/v1/applications/stats/employer - Real database KPI metrics for logged-in employer
router.get('/stats/employer', authenticateJWT, requireVerifiedAccount, requireRole(['EMPLOYER', 'ADMIN']), async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    let institution: any = null;
    try {
      institution = await InstitutionModel.findOne({ ownerId: userId }).lean();
    } catch (e) {}
    if (!institution) {
      institution = dbStore.institutions.find(i => i.ownerId === userId) || null;
    }

    if (!institution) {
      return res.json({
        success: true,
        stats: {
          activeOpenings: 0,
          totalApplicants: 0,
          shortlistedPool: 0,
          interviewsAndDemos: 0,
          stageCounts: {
            ALL: 0,
            APPLIED: 0,
            SCREENING: 0,
            SHORTLISTED: 0,
            INTERVIEW_SCHEDULED: 0,
            SELECTED: 0,
            REJECTED: 0,
          }
        }
      });
    }

    // Get all jobs belonging to this institution
    let jobs: any[] = [];
    try {
      jobs = await JobVacancyModel.find({ institutionId: institution.id }).lean();
    } catch (e) {}
    if (jobs.length === 0 && dbStore.jobs.length > 0) {
      jobs = dbStore.jobs.filter(j => j.institutionId === institution.id);
    }

    const jobIds = jobs.map(j => j.id);

    // Count applications across employer's jobs
    let totalApplicants = 0;
    let shortlistedCount = 0;
    let interviewsCount = 0;
    let stageCounts: Record<string, number> = {
      ALL: 0,
      APPLIED: 0,
      SCREENING: 0,
      SHORTLISTED: 0,
      INTERVIEW_SCHEDULED: 0,
      SELECTED: 0,
      REJECTED: 0,
    };

    if (jobIds.length > 0) {
      try {
        const apps = await JobApplicationModel.find({ jobId: { $in: jobIds } }).lean();
        totalApplicants = apps.length;
        apps.forEach(a => {
          stageCounts.ALL++;
          if (stageCounts[a.stage] !== undefined) {
            stageCounts[a.stage]++;
          }
          if (a.stage === 'SHORTLISTED') shortlistedCount++;
          if (a.stage === 'INTERVIEW_SCHEDULED') interviewsCount++;
        });
      } catch (e) {}

      if (totalApplicants === 0 && dbStore.applications.length > 0) {
        const fallbackApps = dbStore.applications.filter(a => jobIds.includes(a.jobId));
        totalApplicants = fallbackApps.length;
        fallbackApps.forEach(a => {
          stageCounts.ALL++;
          if (stageCounts[a.stage] !== undefined) stageCounts[a.stage]++;
          if (a.stage === 'SHORTLISTED') shortlistedCount++;
          if (a.stage === 'INTERVIEW_SCHEDULED') interviewsCount++;
        });
      }
    }

    const activeOpenings = jobs.filter(j => j.status === 'ACTIVE').length;
    const subscription: any = await getOrInitEmployerSubscription(userId, institution.id);
    const globalFreeLimit = await getGlobalFreeApplicantLimit();

    return res.json({
      success: true,
      stats: {
        activeOpenings,
        totalApplicants,
        shortlistedPool: shortlistedCount,
        interviewsAndDemos: interviewsCount,
        stageCounts: {
          ALL: totalApplicants,
          APPLIED: stageCounts.APPLIED,
          SCREENING: stageCounts.SCREENING,
          SHORTLISTED: shortlistedCount,
          INTERVIEW_SCHEDULED: interviewsCount,
          SELECTED: stageCounts.SELECTED,
          REJECTED: stageCounts.REJECTED,
        },
        subscription: {
          plan: subscription.plan,
          status: subscription.status,
          hasUnlimitedAccess: subscription.hasUnlimitedAccess === true && subscription.status === 'ACTIVE',
          freeLimitPerJob: subscription.freeLimitPerJob || globalFreeLimit,
          startDate: subscription.startDate,
          endDate: subscription.endDate,
          isPremium: subscription.hasUnlimitedAccess === true && subscription.status === 'ACTIVE',
        }
      }
    });
  } catch (error: any) {
    console.error('Employer stats calculation error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve employer statistics.' });
  }
});

// POST /api/v1/applications - Submit Job Application directly to MongoDB Atlas
router.post('/', authenticateJWT, requireVerifiedAccount, async (req: Request, res: Response) => {
  const parseResult = SubmitApplicationSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ success: false, errors: parseResult.error.format() });
  }

  const { jobId, resumeUrl, coverLetter, customAnswers } = parseResult.data;
  const teacherId = req.user!.id;

  try {
    // 1. Fetch job from MongoDB Atlas
    let job: any = null;
    try {
      job = await JobVacancyModel.findOne({ id: jobId }).lean();
    } catch (e) {}
    if (!job) {
      job = dbStore.getJobById(jobId);
    }

    if (!job) {
      return res.status(404).json({ success: false, message: 'Job opening not found.' });
    }

    // 2. Prevent applications on unapproved, paused, or closed vacancies
    if (job.status !== 'ACTIVE') {
      return res.status(400).json({ 
        success: false, 
        message: 'This job vacancy is currently awaiting administrative approval and is not accepting applications.' 
      });
    }

    let institution: any = null;
    try {
      institution = await InstitutionModel.findOne({ id: job.institutionId }).lean();
    } catch (e) {}
    if (!institution) institution = dbStore.getInstitutionById(job.institutionId);

    if (institution && institution.verificationStatus !== 'VERIFIED') {
      return res.status(400).json({
        success: false,
        message: 'The hiring institution for this job opening is currently under administrative verification.',
      });
    }

    // 3. Prevent duplicate application
    let existingApp: any = null;
    try {
      existingApp = await JobApplicationModel.findOne({ jobId, teacherId }).lean();
    } catch (e) {}
    if (!existingApp) {
      existingApp = dbStore.applications.find(a => a.jobId === jobId && a.teacherId === teacherId);
    }

    if (existingApp) {
      return res.status(400).json({ 
        success: false, 
        alreadyApplied: true,
        message: 'You have already applied for this opening. You can track your status in your Job Seeker Dashboard.' 
      });
    }

    // 4. Retrieve teacher user & profile from MongoDB Atlas
    let teacherUser: any = null;
    try {
      teacherUser = await UserModel.findOne({ id: teacherId }).lean();
    } catch (e) {}
    if (!teacherUser) teacherUser = dbStore.getUserById(teacherId);

    let teacherProfile: any = null;
    try {
      teacherProfile = await TeacherProfileModel.findOne({ userId: teacherId }).lean();
    } catch (e) {}
    if (!teacherProfile) teacherProfile = dbStore.getProfileByUserId(teacherId);

    const applicationResumeUrl = resumeUrl || teacherProfile?.resumeUrl || '';
    const applicationResumeFileName = req.body.resumeFileName || teacherProfile?.resumeFileName || (applicationResumeUrl ? 'Educator_CV.pdf' : '');

    // 5. Execute candidate screening engine with resume parsing
    const matchResult = await analyzeApplicationATS(
      job,
      { 
        fullName: teacherUser?.fullName || 'Applicant', 
        profile: teacherProfile,
        resumeUrl: applicationResumeUrl,
        resumeFileName: applicationResumeFileName,
      },
      customAnswers
    );

    const initialStage = matchResult.autoFilteredStatus === 'QUALIFIED' ? 'SCREENING' : 'APPLIED';
    const applicationId = `app-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newApplicationDoc: any = {
      id: applicationId,
      jobId,
      teacherId,
      resumeUrl: applicationResumeUrl,
      resumeFileName: applicationResumeFileName,
      coverLetter: coverLetter || '',
      stage: initialStage,
      customAnswers: customAnswers || {},
      matchResult,
      recruiterNotes: '',
      appliedAt: new Date(),
    };

    // 6. Save in MongoDB Atlas & increment job applicant count
    try {
      await JobApplicationModel.create(newApplicationDoc);
      await JobVacancyModel.findOneAndUpdate(
        { id: jobId },
        { $inc: { totalApplicants: 1 } }
      );
    } catch (dbSaveErr) {
      console.warn('MongoDB JobApplication save warning:', dbSaveErr);
    }

    dbStore.applications.unshift({
      ...newApplicationDoc,
      appliedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    logAuditEvent(req, 'APPLICATION_SUBMITTED', 'JobApplication', applicationId, {
      jobId,
      score: matchResult.overallScore,
      status: matchResult.autoFilteredStatus,
    });
    analyticsService.trackEvent({
      userId: req.user!.id,
      userRole: req.user!.role,
      eventType: 'job_applied',
      eventCategory: 'APPLICATION',
      targetId: jobId,
      targetLabel: job?.title || 'Job Vacancy',
      idempotencyKey: `app:${applicationId}`,
    }).catch(() => {});
    analyticsService.recordUserActivity({
      userId: req.user!.id,
      userRole: req.user!.role,
      actorName: req.user!.fullName,
      actionType: 'JOB_APPLIED',
      category: 'APPLICATION',
      title: `Applied for ${job?.title || 'Job Vacancy'}`,
      targetType: 'JobVacancy',
      targetId: jobId,
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: 'Application submitted successfully to database!',
      application: {
        ...newApplicationDoc,
        job,
      },
    });
  } catch (error: any) {
    console.error('Application submission error:', error);
    return res.status(500).json({ success: false, message: 'Server error while submitting application.' });
  }
});

// GET /api/v1/applications/my-applications - For logged in teacher
router.get('/my-applications', authenticateJWT, requireVerifiedAccount, async (req: Request, res: Response) => {
  const teacherId = req.user!.id;

  try {
    let apps: any[] = [];
    try {
      apps = await JobApplicationModel.find({ teacherId }).sort({ appliedAt: -1 }).lean();
    } catch (e) {
      if (dbStore.applications.length > 0) {
        apps = dbStore.getApplicationsByTeacherId(teacherId) as any;
      }
    }

    // Batch resolve jobs, institutions, and interviews in 3 single queries (eliminates N+1 bottleneck)
    const appJobIds = Array.from(new Set(apps.map((a: any) => a.jobId).filter(Boolean)));
    const appIds = apps.map((a: any) => a.id);

    let jobsList: any[] = [];
    try {
      jobsList = await JobVacancyModel.find({ id: { $in: appJobIds } }).lean();
    } catch (e) {}
    const jobsMap = new Map<string, any>();
    jobsList.forEach(j => jobsMap.set(j.id, j));

    const instIds = Array.from(new Set(jobsList.map(j => j.institutionId).filter(Boolean)));
    let institutionsList: any[] = [];
    try {
      institutionsList = await InstitutionModel.find({ id: { $in: instIds } }).lean();
    } catch (e) {}
    const instMap = new Map<string, any>();
    institutionsList.forEach(i => instMap.set(i.id, i));

    let interviewsList: any[] = [];
    try {
      interviewsList = await InterviewModel.find({ applicationId: { $in: appIds } }).sort({ scheduledTime: -1 }).lean();
    } catch (e) {}
    const interviewMap = new Map<string, any>();
    interviewsList.forEach(i => {
      if (!interviewMap.has(i.applicationId)) {
        interviewMap.set(i.applicationId, i);
      }
    });

    const populated = apps.map((app: any) => {
      let job = jobsMap.get(app.jobId);
      if (!job) job = dbStore.getJobById(app.jobId);

      let institution: any = null;
      if (job) {
        institution = instMap.get(job.institutionId);
        if (!institution) institution = dbStore.getInstitutionById(job.institutionId);
      }

      let interview = interviewMap.get(app.id);
      if (!interview) {
        interview = dbStore.interviews.find(i => i.applicationId === app.id);
      }

      const resolvedInstitutionName = institution?.name || job?.institutionName || 'Verified Educational Institution';
      const resolvedPosterName = job?.posterName || institution?.contactPerson || 'School HR';

      return {
        ...app,
        interview: interview || undefined,
        institutionName: resolvedInstitutionName,
        posterName: resolvedPosterName,
        job: job ? {
          ...job,
          institutionName: resolvedInstitutionName,
          posterName: resolvedPosterName,
          institution: institution ? {
            ...institution,
            name: resolvedInstitutionName,
            contactPerson: resolvedPosterName,
          } : {
            name: resolvedInstitutionName,
            contactPerson: resolvedPosterName,
            logoUrl: '/logo.jpeg',
          },
        } : undefined,
      };
    });

    return res.json({ success: true, applications: populated });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve applications.' });
  }
});

// GET /api/v1/applications/job/:jobId - Recruiter pipeline candidate list with authorization & auto ATS ranking
router.get('/job/:jobId', authenticateJWT, requireVerifiedAccount, requireRole(['EMPLOYER', 'ADMIN']), async (req: Request, res: Response) => {
  const { jobId } = req.params;
  const { stage, minScore, status, q, limit } = req.query;

  try {
    let employerInst: any = null;
    if (req.user!.role === 'EMPLOYER') {
      try {
        employerInst = await InstitutionModel.findOne({ ownerId: req.user!.id }).lean();
      } catch (e) {}
      if (!employerInst) {
        employerInst = dbStore.institutions.find(i => i.ownerId === req.user!.id);
      }
    }

    let targetJobIds: string[] = [];
    const jobsMap = new Map<string, any>();

    if (jobId.toUpperCase() === 'ALL') {
      let employerJobs: any[] = [];
      try {
        const jobFilter = employerInst ? { institutionId: employerInst.id } : {};
        employerJobs = await JobVacancyModel.find(jobFilter).lean();
      } catch (e) {}
      if (employerJobs.length === 0) {
        employerJobs = employerInst ? dbStore.jobs.filter(j => j.institutionId === employerInst.id) : dbStore.jobs;
      }
      targetJobIds = employerJobs.map(j => j.id);
      employerJobs.forEach(j => jobsMap.set(j.id, j));
    } else {
      let job: any = null;
      try {
        job = await JobVacancyModel.findOne({ id: jobId }).lean();
      } catch (e) {}
      if (!job) job = dbStore.getJobById(jobId);

      if (!job) {
        return res.status(404).json({ success: false, message: 'Job opening not found.' });
      }

      if (req.user!.role === 'EMPLOYER') {
        if (!employerInst || job.institutionId !== employerInst.id) {
          return res.status(403).json({ success: false, message: 'Unauthorized to view candidates for this vacancy.' });
        }
      }

      targetJobIds = [job.id];
      jobsMap.set(job.id, job);
    }

    // 2. Fetch candidates from MongoDB Atlas
    let apps: any[] = [];
    try {
      const queryFilter: any = { jobId: { $in: targetJobIds } };
      if (stage && stage !== 'ALL') {
        queryFilter.stage = stage;
      }
      apps = await JobApplicationModel.find(queryFilter).sort({ appliedAt: -1 }).lean();
    } catch (e) {
      if (dbStore.applications.length > 0) {
        apps = dbStore.applications.filter(a => targetJobIds.includes(a.jobId));
        if (stage && stage !== 'ALL') {
          apps = apps.filter(a => a.stage === stage);
        }
      }
    }

    // 3. Batch resolve complete teacher accounts & teacher profiles in O(1) queries (Eliminates N+1 bottleneck)
    const teacherIds = Array.from(new Set(apps.map((a: any) => a.teacherId).filter(Boolean)));
    
    let teachersList: any[] = [];
    try {
      teachersList = await UserModel.find({ id: { $in: teacherIds } }).lean();
    } catch (e) {}
    const teachersMap = new Map<string, any>();
    teachersList.forEach(t => teachersMap.set(t.id, t));

    let profilesList: any[] = [];
    try {
      profilesList = await TeacherProfileModel.find({ userId: { $in: teacherIds } }).lean();
    } catch (e) {}
    const profilesMap = new Map<string, any>();
    profilesList.forEach(p => profilesMap.set(p.userId, p));

    let candidates = apps.map((app: any) => {
      let teacher = teachersMap.get(app.teacherId);
      if (!teacher) teacher = dbStore.getUserById(app.teacherId);

      let profile = profilesMap.get(app.teacherId);
      if (!profile) profile = dbStore.getProfileByUserId(app.teacherId);

      const relJob = jobsMap.get(app.jobId);

      return {
        ...app,
        job: relJob ? {
          id: relJob.id,
          title: relJob.title,
          subject: relJob.subject,
          teachingLevel: relJob.teachingLevel,
          city: relJob.city,
          state: relJob.state,
          minSalaryLPA: relJob.minSalaryLPA,
          maxSalaryLPA: relJob.maxSalaryLPA,
        } : undefined,
        teacher: teacher ? {
          id: teacher.id,
          fullName: teacher.fullName,
          email: teacher.email,
          avatarUrl: teacher.avatarUrl,
          phone: teacher.phone,
          profile: profile || undefined,
        } : undefined,
      };
    });

    // Filtering by minimum score
    if (minScore) {
      candidates = candidates.filter(c => (c.matchResult?.overallScore || 0) >= Number(minScore));
    }

    // Filtering by search query (including new teacher details)
    if (q && typeof q === 'string') {
      const query = q.toLowerCase();
      candidates = candidates.filter(
        c => {
          const prof = c.teacher?.profile as any;
          return (
            c.teacher?.fullName?.toLowerCase().includes(query) ||
            c.teacher?.email?.toLowerCase().includes(query) ||
            prof?.subjects?.some((s: string) => s.toLowerCase().includes(query)) ||
            prof?.currentCity?.toLowerCase().includes(query) ||
            c.job?.title?.toLowerCase().includes(query) ||
            c.job?.subject?.toLowerCase().includes(query) ||
            prof?.previousSchool?.toLowerCase().includes(query) ||
            prof?.boards?.some((b: string) => b.toLowerCase().includes(query)) ||
            prof?.skills?.some((sk: string) => sk.toLowerCase().includes(query)) ||
            prof?.teachingLevels?.some((lvl: string) => lvl.toLowerCase().includes(query)) ||
            prof?.certifications?.some((ct: string) => ct.toLowerCase().includes(query)) ||
            prof?.highestQualification?.toLowerCase().includes(query) ||
            prof?.degree?.toLowerCase().includes(query) ||
            prof?.languages?.some((lng: string) => lng.toLowerCase().includes(query))
          );
        }
      );
    }

    // Sort strictly by ATS match score descending (highest ATS score first)
    candidates.sort((a, b) => (b.matchResult?.overallScore || 0) - (a.matchResult?.overallScore || 0));

    // 4. Subscription & Access Management enforcement (Free = first 5 applicants per vacancy; Pro = 100% access)
    let hasUnlimitedAccess = true;
    let freeLimit = 5;
    const isEmployer = req.user!.role === 'EMPLOYER';

    if (isEmployer) {
      const sub: any = await getOrInitEmployerSubscription(req.user!.id, employerInst?.id);
      hasUnlimitedAccess = sub.hasUnlimitedAccess === true && sub.status === 'ACTIVE';
      freeLimit = sub.freeLimitPerJob || await getGlobalFreeApplicantLimit();
    }

    // Determine 1-based chronological application rank within each specific job vacancy
    const appIdToRank = new Map<string, number>();
    for (const targetJId of targetJobIds) {
      let vacancyApps: any[] = [];
      try {
        vacancyApps = await JobApplicationModel.find({ jobId: targetJId })
          .sort({ appliedAt: 1, createdAt: 1 })
          .select('id appliedAt')
          .lean();
      } catch (e) {}
      if (vacancyApps.length === 0) {
        vacancyApps = dbStore.applications
          .filter(a => a.jobId === targetJId)
          .sort((a, b) => new Date(a.appliedAt || 0).getTime() - new Date(b.appliedAt || 0).getTime());
      }
      vacancyApps.forEach((va: any, idx: number) => {
        appIdToRank.set(va.id, idx + 1);
      });
    }

    candidates = candidates.map(candidate => {
      const rank = appIdToRank.get(candidate.id) || 1;
      const isLocked = isEmployer && !hasUnlimitedAccess && (rank > freeLimit);

      if (isLocked) {
        const maskedTeacher = candidate.teacher ? {
          ...candidate.teacher,
          fullName: `Candidate #${rank} (Locked)`,
          email: `applicant${rank}@sikchakhub.com`,
          phone: '+91 ••••• •••••',
          profile: candidate.teacher.profile ? {
            ...candidate.teacher.profile,
            resumeUrl: '',
            resumeFileName: '',
            previousSchool: 'Confidential Institution',
            currentSalaryLPA: undefined,
            expectedSalaryLPA: undefined,
            bio: 'Profile details locked. Upgrade your subscription to access all applicants.',
          } : undefined,
        } : undefined;

        return {
          ...candidate,
          isLocked: true,
          applicantIndex: rank,
          freeLimit,
          lockReason: 'Upgrade your subscription to access all applicants.',
          resumeUrl: '',
          resumeFileName: '',
          coverLetter: 'Locked applicant cover letter. Upgrade to Pro to view full application.',
          customAnswers: {},
          recruiterNotes: '',
          teacher: maskedTeacher,
        };
      }

      return {
        ...candidate,
        isLocked: false,
        applicantIndex: rank,
        freeLimit,
      };
    });

    // Limit top results if requested (e.g. top 50 or top 60)
    const topLimit = limit ? Number(limit) : undefined;
    const returnedCandidates = topLimit ? candidates.slice(0, topLimit) : candidates;

    return res.json({
      success: true,
      total: candidates.length,
      candidates: returnedCandidates,
      accessControl: {
        isPremium: hasUnlimitedAccess,
        freeLimit,
        hasUnlimitedAccess,
      }
    });
  } catch (error: any) {
    console.error('Job applicants fetch error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve candidate applications.' });
  }
});

// POST /api/v1/applications/upload-candidate - Direct recruiter CV upload (PDF <= 1MB) with automated ATS ranking
router.post('/upload-candidate', authenticateJWT, requireRole(['EMPLOYER', 'ADMIN']), async (req: Request, res: Response) => {
  const { jobId, fullName, email, phone, experienceYears, highestQualification, subject, base64Data, fileName } = req.body;

  if (!jobId || !fullName || !email) {
    return res.status(400).json({ success: false, message: 'Job, candidate full name, and email are required.' });
  }

  try {
    let job: any = null;
    try {
      job = await JobVacancyModel.findOne({ id: jobId }).lean();
    } catch (e) {}
    if (!job) job = dbStore.getJobById(jobId);

    if (!job) {
      return res.status(404).json({ success: false, message: 'Target job vacancy not found.' });
    }

    let resumeUrl = '';
    const safeFileName = (fileName || 'Candidate_Resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');

    // Handle PDF upload if provided
    if (base64Data) {
      const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      const base64String = matches && matches.length === 3 ? matches[2] : base64Data;
      const buffer = Buffer.from(base64String, 'base64');

      if (buffer.length > 5 * 1024 * 1024) {
        return res.status(400).json({ success: false, message: 'Uploaded CV exceeds the 5MB limit. Please upload a PDF under 5MB.' });
      }

      // Validate PDF magic bytes signature (%PDF)
      const magic = buffer.subarray(0, 4).toString('ascii');
      if (!magic.startsWith('%PDF')) {
        return res.status(400).json({ success: false, message: 'Invalid document signature. Only valid PDF files are accepted.' });
      }

      const uploadDir = getResumesDir();

      const uniqueFileName = `cv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}-${safeFileName}`;
      const filePath = path.join(uploadDir, uniqueFileName);
      await fs.promises.writeFile(filePath, buffer);
      resumeUrl = `/uploads/resumes/${uniqueFileName}`;
    }

    const normalizedEmail = email.trim().toLowerCase();
    let candidateUser: any = null;
    try {
      candidateUser = await UserModel.findOne({ email: normalizedEmail }).lean();
    } catch (e) {}
    if (!candidateUser) candidateUser = dbStore.getUserByEmail(normalizedEmail);

    let candidateId = candidateUser?.id;
    if (!candidateUser) {
      candidateId = `user-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      candidateUser = {
        id: candidateId,
        email: normalizedEmail,
        passwordHash: 'UPLOADED_CANDIDATE_NO_PASSWORD',
        fullName: fullName.trim(),
        role: 'TEACHER',
        avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(fullName)}`,
        phone: phone || '',
      };
      try {
        await UserModel.create(candidateUser);
      } catch (e) {}
      dbStore.users.push(candidateUser);
    }

    const candidateProfile: any = {
      userId: candidateId,
      headline: `${subject || job.subject} Teacher`,
      bio: `Candidate profile for ${fullName}`,
      experienceYears: Number(experienceYears) || 0,
      highestQualification: highestQualification || 'B.Ed / Graduate',
      subjects: [subject || job.subject],
      teachingLevels: [job.teachingLevel],
      boards: [job.board],
      currentCity: job.city,
      isWillingToRelocate: true,
      expectedSalaryLPA: job.minSalaryLPA || 5,
      skills: ['Classroom Teaching', 'Curriculum Planning', 'Student Mentoring'],
      certifications: [],
      resumeUrl: resumeUrl || candidateUser?.profile?.resumeUrl || '',
      resumeFileName: safeFileName,
      profileCompletionScore: 85,
    };

    try {
      await TeacherProfileModel.findOneAndUpdate(
        { userId: candidateId },
        { $set: candidateProfile },
        { upsert: true, new: true }
      );
    } catch (e) {}

    // Run ATS screening engine to score candidate against job rules with resume parsing
    const matchResult = await analyzeApplicationATS(
      job,
      { 
        fullName: candidateUser.fullName, 
        profile: candidateProfile,
        resumeUrl: resumeUrl || candidateProfile.resumeUrl || '',
        resumeFileName: safeFileName,
      }
    );

    const applicationId = `app-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newApp: any = {
      id: applicationId,
      jobId,
      teacherId: candidateId,
      resumeUrl: resumeUrl || candidateProfile.resumeUrl || '',
      resumeFileName: safeFileName,
      coverLetter: `Direct recruiter candidate upload for ${job.title}.`,
      stage: matchResult.overallScore >= 75 ? 'SHORTLISTED' : 'APPLIED',
      customAnswers: {},
      matchResult,
      recruiterNotes: 'CV added via Recruiter Resume Upload.',
      appliedAt: new Date(),
    };

    try {
      await JobApplicationModel.create(newApp);
      await JobVacancyModel.findOneAndUpdate(
        { id: jobId },
        { $inc: { totalApplicants: 1 } }
      );
    } catch (e) {}

    dbStore.applications.unshift({
      ...newApp,
      appliedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    logAuditEvent(req, 'CANDIDATE_CV_UPLOADED', 'JobApplication', applicationId, {
      jobId,
      score: matchResult.overallScore,
    });

    return res.status(201).json({
      success: true,
      message: 'Candidate CV uploaded and ranked by ATS successfully!',
      application: {
        ...newApp,
        teacher: {
          ...candidateUser,
          profile: candidateProfile,
        },
        job: {
          id: job.id,
          title: job.title,
          subject: job.subject,
        },
      },
    });
  } catch (err: any) {
    console.error('Candidate CV upload error:', err);
    return res.status(500).json({ success: false, message: 'Server error processing candidate CV upload.' });
  }
});

// GET /api/v1/applications/:id - Single application detail & View Profile data with role authorization
router.get('/:id', authenticateJWT, async (req: Request, res: Response) => {
  try {
    let app: any = null;
    try {
      app = await JobApplicationModel.findOne({ id: req.params.id }).lean();
    } catch (e) {}
    if (!app) {
      app = dbStore.applications.find(a => a.id === req.params.id);
    }

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    let job: any = null;
    try {
      job = await JobVacancyModel.findOne({ id: app.jobId }).lean();
    } catch (e) {}
    if (!job) job = dbStore.getJobById(app.jobId);

    // Enforce role-based authorization: Candidates view only own; Employers view only own vacancies
    if (req.user!.role === 'TEACHER' && app.teacherId !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You can only view your own submitted application.' });
    }

    if (req.user!.role === 'EMPLOYER') {
      let employerInst: any = null;
      try {
        employerInst = await InstitutionModel.findOne({ ownerId: req.user!.id }).lean();
      } catch (e) {}
      if (!employerInst) employerInst = dbStore.institutions.find(i => i.ownerId === req.user!.id);

      if (!job || !employerInst || job.institutionId !== employerInst.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: Unauthorized to access candidate profiles for this vacancy.' });
      }

      // Check subscription tier access limit
      const sub: any = await getOrInitEmployerSubscription(req.user!.id, employerInst?.id);
      const hasUnlimited = sub.hasUnlimitedAccess === true && sub.status === 'ACTIVE';
      const freeLimit = sub.freeLimitPerJob || await getGlobalFreeApplicantLimit();

      if (!hasUnlimited) {
        let vacancyApps: any[] = [];
        try {
          vacancyApps = await JobApplicationModel.find({ jobId: app.jobId })
            .sort({ appliedAt: 1, createdAt: 1 })
            .select('id')
            .lean();
        } catch (e) {}
        if (vacancyApps.length === 0) {
          vacancyApps = dbStore.applications
            .filter(a => a.jobId === app.jobId)
            .sort((a, b) => new Date(a.appliedAt || 0).getTime() - new Date(b.appliedAt || 0).getTime());
        }
        const appIndex = vacancyApps.findIndex(a => a.id === app.id);
        const rank = appIndex >= 0 ? appIndex + 1 : 1;
        if (rank > freeLimit) {
          return res.status(403).json({
            success: false,
            isLocked: true,
            applicantIndex: rank,
            freeLimit,
            message: 'Upgrade your subscription to access all applicants.',
          });
        }
      }
    }

    let user: any = null;
    try {
      user = await UserModel.findOne({ id: app.teacherId }).lean();
    } catch (e) {}
    if (!user) user = dbStore.getUserById(app.teacherId);

    let profile: any = null;
    try {
      profile = await TeacherProfileModel.findOne({ userId: app.teacherId }).lean();
    } catch (e) {}
    if (!profile) profile = dbStore.getProfileByUserId(app.teacherId);

    let institution: any = null;
    if (job) {
      try {
        institution = await InstitutionModel.findOne({ id: job.institutionId }).lean();
      } catch (e) {}
      if (!institution) institution = dbStore.getInstitutionById(job.institutionId);
    }

    // Auto-update ATS score with real resume text if not yet scanned
    const effectiveResumeUrl = app.resumeUrl || profile?.resumeUrl;
    if (effectiveResumeUrl && (!app.matchResult?.parsedResume || app.matchResult?.overallScore === 78)) {
      try {
        const freshAts = await analyzeApplicationATS(
          job,
          {
            fullName: user?.fullName || 'Applicant',
            profile,
            resumeUrl: effectiveResumeUrl,
            resumeFileName: app.resumeFileName || profile?.resumeFileName,
          },
          app.customAnswers || {}
        );
        app.matchResult = freshAts;
        await JobApplicationModel.findOneAndUpdate(
          { id: app.id },
          { $set: { matchResult: freshAts } }
        );
        const memApp = dbStore.applications.find(a => a.id === app.id);
        if (memApp) memApp.matchResult = freshAts;
      } catch (atsErr) {
        console.warn('Auto ATS rescan notice:', atsErr);
      }
    }

    return res.json({
      success: true,
      application: {
        ...app,
        teacher: user ? { ...user, profile } : undefined,
        job: job ? { ...job, institution } : undefined,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve application details.' });
  }
});

// POST /api/v1/applications/:id/rescan-ats - On-demand 1-click ATS scan & keyword extraction
router.post('/:id/rescan-ats', authenticateJWT, requireRole(['EMPLOYER', 'ADMIN']), async (req: Request, res: Response) => {
  try {
    let app: any = null;
    try {
      app = await JobApplicationModel.findOne({ id: req.params.id }).lean();
    } catch (e) {}
    if (!app) app = dbStore.applications.find(a => a.id === req.params.id);

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    let job: any = null;
    try {
      job = await JobVacancyModel.findOne({ id: app.jobId }).lean();
    } catch (e) {}
    if (!job) job = dbStore.getJobById(app.jobId);

    if (!job) {
      return res.status(404).json({ success: false, message: 'Associated vacancy not found.' });
    }

    let user: any = null;
    try {
      user = await UserModel.findOne({ id: app.teacherId }).lean();
    } catch (e) {}
    if (!user) user = dbStore.getUserById(app.teacherId);

    let profile: any = null;
    try {
      profile = await TeacherProfileModel.findOne({ userId: app.teacherId }).lean();
    } catch (e) {}
    if (!profile) profile = dbStore.getProfileByUserId(app.teacherId);

    const effectiveResumeUrl = app.resumeUrl || profile?.resumeUrl;
    const freshAts = await analyzeApplicationATS(
      job,
      {
        fullName: user?.fullName || 'Applicant',
        profile,
        resumeUrl: effectiveResumeUrl,
        resumeFileName: app.resumeFileName || profile?.resumeFileName,
      },
      app.customAnswers || {}
    );

    await JobApplicationModel.findOneAndUpdate(
      { id: app.id },
      { $set: { matchResult: freshAts } }
    );
    const memApp = dbStore.applications.find(a => a.id === app.id);
    if (memApp) memApp.matchResult = freshAts;

    return res.json({
      success: true,
      message: 'ATS score and keyword breakdown refreshed directly from resume document.',
      matchResult: freshAts,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to re-scan ATS score.' });
  }
});

// GET /api/v1/applications/:id/resume - Authorized CV/Resume document access
router.get('/:id/resume', authenticateJWT, async (req: Request, res: Response) => {
  try {
    let app: any = null;
    try {
      app = await JobApplicationModel.findOne({ id: req.params.id }).lean();
    } catch (e) {}
    if (!app) app = dbStore.applications.find(a => a.id === req.params.id);

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    if (req.user!.role === 'TEACHER' && app.teacherId !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: You can only access your own CV.' });
    }

    if (req.user!.role === 'EMPLOYER') {
      let job: any = null;
      try {
        job = await JobVacancyModel.findOne({ id: app.jobId }).lean();
      } catch (e) {}
      if (!job) job = dbStore.getJobById(app.jobId);

      let employerInst: any = null;
      try {
        employerInst = await InstitutionModel.findOne({ ownerId: req.user!.id }).lean();
      } catch (e) {}
      if (!employerInst) employerInst = dbStore.institutions.find(i => i.ownerId === req.user!.id);

      if (!job || !employerInst || job.institutionId !== employerInst.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: Unauthorized to access CV for this vacancy.' });
      }

      // Check subscription tier access limit
      const sub: any = await getOrInitEmployerSubscription(req.user!.id, employerInst?.id);
      const hasUnlimited = sub.hasUnlimitedAccess === true && sub.status === 'ACTIVE';
      const freeLimit = sub.freeLimitPerJob || await getGlobalFreeApplicantLimit();

      if (!hasUnlimited) {
        let vacancyApps: any[] = [];
        try {
          vacancyApps = await JobApplicationModel.find({ jobId: app.jobId })
            .sort({ appliedAt: 1, createdAt: 1 })
            .select('id')
            .lean();
        } catch (e) {}
        if (vacancyApps.length === 0) {
          vacancyApps = dbStore.applications
            .filter(a => a.jobId === app.jobId)
            .sort((a, b) => new Date(a.appliedAt || 0).getTime() - new Date(b.appliedAt || 0).getTime());
        }
        const appIndex = vacancyApps.findIndex(a => a.id === app.id);
        const rank = appIndex >= 0 ? appIndex + 1 : 1;
        if (rank > freeLimit) {
          return res.status(403).json({
            success: false,
            isLocked: true,
            applicantIndex: rank,
            freeLimit,
            message: 'Upgrade your subscription to access candidate CV documents.',
          });
        }
      }
    }

    return res.json({
      success: true,
      resumeUrl: app.resumeUrl || null,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to access resume document.' });
  }
});

// PATCH /api/v1/applications/:id/stage - Update recruitment stage in database with verification
router.patch('/:id/stage', authenticateJWT, requireVerifiedAccount, requireRole(['EMPLOYER', 'ADMIN', 'HR']), async (req: Request, res: Response) => {
  const { stage } = req.body;
  if (!stage) {
    return res.status(400).json({ success: false, message: 'Stage value is required.' });
  }

  // Normalize stage names
  let normalizedStage = stage;
  const stageUpper = String(stage).toUpperCase().trim();
  if (stageUpper === 'UNDER REVIEW' || stageUpper === 'UNDER_REVIEW' || stageUpper === 'SCREENING') {
    normalizedStage = 'SCREENING';
  } else if (stageUpper === 'SHORTLISTED') {
    normalizedStage = 'SHORTLISTED';
  } else if (stageUpper === 'INTERVIEW SCHEDULED' || stageUpper === 'INTERVIEW_SCHEDULED') {
    normalizedStage = 'INTERVIEW_SCHEDULED';
  } else if (stageUpper === 'SELECTED') {
    normalizedStage = 'SELECTED';
  } else if (stageUpper === 'REJECTED') {
    normalizedStage = 'REJECTED';
  } else if (stageUpper === 'APPLIED') {
    normalizedStage = 'APPLIED';
  } else if (stageUpper === 'ON HOLD' || stageUpper === 'ON_HOLD') {
    normalizedStage = 'ON_HOLD';
  }

  try {
    // 1. Locate existing application
    let targetApp: any = null;
    try {
      targetApp = await JobApplicationModel.findOne({ id: req.params.id }).lean();
    } catch (e) {}
    if (!targetApp) {
      targetApp = dbStore.applications.find(a => a.id === req.params.id);
    }

    if (!targetApp) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    // 2. Authorization: Employer must own the vacancy
    if (req.user!.role === 'EMPLOYER') {
      let job: any = null;
      try {
        job = await JobVacancyModel.findOne({ id: targetApp.jobId }).lean();
      } catch (e) {}
      if (!job) job = dbStore.getJobById(targetApp.jobId);

      let employerInst: any = null;
      try {
        employerInst = await InstitutionModel.findOne({ ownerId: req.user!.id }).lean();
      } catch (e) {}
      if (!employerInst) employerInst = dbStore.institutions.find(i => i.ownerId === req.user!.id);

      if (!job || !employerInst || job.institutionId !== employerInst.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: Unauthorized to update applications for this vacancy.' });
      }

      // Check subscription tier access limit
      const sub: any = await getOrInitEmployerSubscription(req.user!.id, employerInst?.id);
      const hasUnlimited = sub.hasUnlimitedAccess === true && sub.status === 'ACTIVE';
      const freeLimit = sub.freeLimitPerJob || await getGlobalFreeApplicantLimit();

      if (!hasUnlimited) {
        let vacancyApps: any[] = [];
        try {
          vacancyApps = await JobApplicationModel.find({ jobId: targetApp.jobId })
            .sort({ appliedAt: 1, createdAt: 1 })
            .select('id')
            .lean();
        } catch (e) {}
        if (vacancyApps.length === 0) {
          vacancyApps = dbStore.applications
            .filter(a => a.jobId === targetApp.jobId)
            .sort((a, b) => new Date(a.appliedAt || 0).getTime() - new Date(b.appliedAt || 0).getTime());
        }
        const appIndex = vacancyApps.findIndex(a => a.id === targetApp.id);
        const rank = appIndex >= 0 ? appIndex + 1 : 1;
        if (rank > freeLimit) {
          return res.status(403).json({
            success: false,
            isLocked: true,
            applicantIndex: rank,
            freeLimit,
            message: 'Upgrade your subscription to manage this applicant.',
          });
        }
      }
    }

    // 3. Update in MongoDB Atlas
    let updatedApp: any = null;
    try {
      updatedApp = await JobApplicationModel.findOneAndUpdate(
        { id: req.params.id },
        { $set: { stage: normalizedStage, updatedAt: new Date() } },
        { new: true }
      ).lean();
    } catch (e) {}

    // Update in memory store
    const app = dbStore.applications.find(a => a.id === req.params.id);
    if (app) {
      app.stage = normalizedStage as any;
      app.updatedAt = new Date().toISOString();
      if (!updatedApp) updatedApp = app;
    }

    if (!updatedApp) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    logAuditEvent(req, 'APPLICATION_STAGE_CHANGED', 'JobApplication', req.params.id, { stage: normalizedStage });
    if (normalizedStage === 'SHORTLISTED') {
      analyticsService.trackEvent({
        userId: req.user!.id,
        userRole: req.user!.role,
        eventType: 'application_shortlisted',
        eventCategory: 'APPLICATION',
        targetId: updatedApp.id,
        idempotencyKey: `shortlist-ev:${updatedApp.id}`,
      }).catch(() => {});
      analyticsService.recordUserActivity({
        userId: updatedApp.teacherId,
        userRole: 'TEACHER',
        actionType: 'APPLICATION_SHORTLISTED',
        category: 'APPLICATION',
        title: `Application shortlisted by ${req.user!.role}`,
        targetType: 'JobApplication',
        targetId: updatedApp.id,
      }).catch(() => {});
    }

    // Trigger GreenTick WhatsApp shortlist notification ONLY when HR or Super Admin shortlists a candidate
    if (normalizedStage === 'SHORTLISTED' && ['HR', 'ADMIN'].includes(req.user!.role)) {
      (async () => {
        try {
          const [candidateUser, job, scheduledInterview]: any[] = await Promise.all([
            UserModel.findOne({ id: updatedApp.teacherId }).lean().catch(() => null),
            JobVacancyModel.findOne({ id: updatedApp.jobId }).lean().catch(() => null),
            InterviewModel.findOne({ applicationId: updatedApp.id, status: 'SCHEDULED' }).lean().catch(() => null),
          ]);
          const fallbackUser = candidateUser || dbStore.getUserById(updatedApp.teacherId);
          const fallbackJob = job || dbStore.getJobById(updatedApp.jobId);

          if (fallbackUser) {
            const jobLoc = fallbackJob
              ? [fallbackJob.city, fallbackJob.state].filter(Boolean).join(', ') || 'India'
              : 'India';
            await whatsappService.sendCandidateShortlistedWhatsApp({
              applicationId: updatedApp.id,
              jobId: updatedApp.jobId,
              candidateUserId: fallbackUser.id,
              candidateName: fallbackUser.fullName || 'Candidate',
              phone: fallbackUser.phone,
              jobTitle: fallbackJob?.title || 'Teaching Position',
              location: jobLoc,
              stage: normalizedStage,
              interviewScheduledAt: scheduledInterview?.scheduledTime
                ? new Date(scheduledInterview.scheduledTime).toISOString()
                : undefined,
              whatsappConsent: fallbackUser.whatsappConsent !== false,
              whatsappOptedOut: Boolean(fallbackUser.whatsappOptedOut),
            });
          }
        } catch (waErr: any) {
          console.warn('[GreenTick] Shortlist WhatsApp enqueue notice:', waErr?.message);
        }
      })();
    }

    return res.json({
      success: true,
      message: `Application stage changed to ${normalizedStage}.`,
      application: updatedApp,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to update application stage.' });
  }
});

// PATCH /api/v1/applications/:id/notes - Add internal recruiter notes in database (Strict employer ownership)
router.patch('/:id/notes', authenticateJWT, requireVerifiedAccount, requireRole(['EMPLOYER', 'ADMIN']), async (req: Request, res: Response) => {
  const { notes } = req.body;

  try {
    let app: any = null;
    try {
      app = await JobApplicationModel.findOne({ id: req.params.id }).lean();
    } catch (e) {}
    if (!app) {
      app = dbStore.applications.find(a => a.id === req.params.id);
    }

    if (!app) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    if (req.user!.role === 'EMPLOYER') {
      let job: any = null;
      try {
        job = await JobVacancyModel.findOne({ id: app.jobId }).lean();
      } catch (e) {}
      if (!job) job = dbStore.getJobById(app.jobId);

      let employerInst: any = null;
      try {
        employerInst = await InstitutionModel.findOne({ ownerId: req.user!.id }).lean();
      } catch (e) {}
      if (!employerInst) employerInst = dbStore.institutions.find(i => i.ownerId === req.user!.id);

      if (!job || !employerInst || job.institutionId !== employerInst.id) {
        return res.status(403).json({ success: false, message: 'Forbidden: Unauthorized to edit notes for this candidate application.' });
      }
    }

    let updatedApp: any = null;
    try {
      updatedApp = await JobApplicationModel.findOneAndUpdate(
        { id: req.params.id },
        { $set: { recruiterNotes: notes, updatedAt: new Date() } },
        { new: true }
      ).lean();
    } catch (e) {}

    const storeApp = dbStore.applications.find(a => a.id === req.params.id);
    if (storeApp) {
      storeApp.recruiterNotes = notes;
      storeApp.updatedAt = new Date().toISOString();
      if (!updatedApp) updatedApp = storeApp;
    }

    if (!updatedApp) {
      return res.status(404).json({ success: false, message: 'Application not found.' });
    }

    return res.json({
      success: true,
      message: 'Recruiter notes saved successfully.',
      application: updatedApp,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to save notes.' });
  }
});

export default router;
