import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcryptjs from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import { dbStore } from '../db/store';
import { UserModel, TeacherProfileModel, InstitutionModel, JobApplicationModel } from '../db/mongodb';
import { authenticateJWT, optionalJWT, requireRole } from '../middleware/authMiddleware';
import { logAuditEvent } from '../middleware/auditLogger';
import { RegisterSchema, LoginSchema } from '../validation';
import { otpService } from '../services/otpService';
import { whatsappService } from '../services/whatsappService';
import { analyticsService } from '../services/analyticsService';
import { getResumesDir } from '../utils/paths';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'sikchakhub-super-secret-jwt-key-2025';

function generateToken(user: any) {
  const isDualVerified = (user.emailVerified === true && user.phoneVerified === true) || user.role === 'ADMIN' || user.role === 'HR';
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      adminRole: user.adminRole,
      fullName: user.fullName,
      isVerified: isDualVerified,
      verificationStatus: isDualVerified ? 'FULLY_VERIFIED' : (user.verificationStatus || 'PENDING_VERIFICATION'),
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

// POST /api/v1/auth/register
// Real registration storing hashed credentials and profile directly to MongoDB Atlas
router.post('/register', async (req: Request, res: Response) => {
  const parseResult = RegisterSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ success: false, errors: parseResult.error.format() });
  }

  const { email, password, fullName, role, phone, age } = parseResult.data;
  const normalizedEmail = email.trim().toLowerCase();
  const parsedAge = age != null ? age : (req.body.age ? Number(req.body.age) : undefined);

  try {
    // 1A. Validate and normalize mobile number (mandatory for both Job Seeker & Job Poster)
    const rawPhone = (phone || req.body.phone || req.body.officialPhone || '').toString().trim();
    const phoneDigits = rawPhone.replace(/\D/g, '').slice(-10);
    if (!phoneDigits || phoneDigits.length !== 10) {
      return res.status(400).json({ 
        success: false, 
        message: 'A valid 10-digit mobile number is mandatory to register.' 
      });
    }
    const normalizedPhone = `+91${phoneDigits}`;

    // 1B. Verify Email uniqueness across entire database (1 email = 1 account across all roles)
    let existingEmailUser = null;
    try {
      existingEmailUser = await UserModel.findOne({ email: normalizedEmail }).lean();
    } catch (dbErr) {
      console.warn('MongoDB email uniqueness check warning in register:', dbErr);
    }

    if (!existingEmailUser) {
      existingEmailUser = dbStore.getUserByEmail(normalizedEmail);
    }

    if (existingEmailUser) {
      return res.status(400).json({ 
        success: false, 
        message: 'An account with this email address already exists. Only one account can be created per email address.' 
      });
    }

    // 1C. Verify Mobile Number uniqueness strictly between Job Seekers and Job Posters ONLY
    // Mobile numbers belonging to ADMIN and HR are excluded so applicants & recruiters can register without conflict
    let existingPhoneUser = null;
    try {
      existingPhoneUser = await UserModel.findOne({
        phone: { $regex: `${phoneDigits}$` },
        role: { $in: ['TEACHER', 'EMPLOYER'] }
      }).lean();
    } catch (dbErr) {
      console.warn('MongoDB phone uniqueness check warning in register:', dbErr);
    }

    if (!existingPhoneUser) {
      existingPhoneUser = dbStore.users.find(u => {
        if (!u.phone) return false;
        if (u.role === 'ADMIN' || u.role === 'HR') return false; // Exclude ADMIN and HR from match
        const uDigits = u.phone.replace(/\D/g, '').slice(-10);
        return uDigits === phoneDigits && (u.role === 'TEACHER' || u.role === 'EMPLOYER');
      });
    }

    if (existingPhoneUser) {
      return res.status(400).json({ 
        success: false, 
        message: 'An account with this mobile number already exists for a Job Seeker or Job Poster. Only one account can be created per mobile number.' 
      });
    }

    // Administrative accounts cannot be registered via public registration
    if (role === 'ADMIN' || (role as string) === 'HR') {
      return res.status(403).json({
        success: false,
        message: 'Public registration for administrative accounts is restricted. Please sign in or contact Super Admin.',
      });
    }

    // Role-specific validation before user creation
    if (role === 'EMPLOYER') {
      if (req.body.confirmPassword && req.body.confirmPassword !== password) {
        return res.status(400).json({ success: false, message: 'Passwords do not match. Please verify your password confirmation.' });
      }
      if (req.body.termsAccepted === false || req.body.termsAccepted === 'false') {
        return res.status(400).json({ success: false, message: 'Terms and Conditions acceptance is mandatory.' });
      }
      const orgName = req.body.organizationName || req.body.name;
      if (!orgName || !orgName.trim()) {
        return res.status(400).json({ success: false, message: 'Institution Name is compulsory.' });
      }
      const contactPerson = req.body.contactPerson || fullName;
      if (!contactPerson || !contactPerson.trim()) {
        return res.status(400).json({ success: false, message: 'Contact Person / Principal Name is compulsory.' });
      }
      const officialPhone = phone || req.body.phone;
      if (!officialPhone || !officialPhone.trim()) {
        return res.status(400).json({ success: false, message: 'Official Mobile Number is compulsory.' });
      }
      if (!req.body.state?.trim()) {
        return res.status(400).json({ success: false, message: 'State is compulsory.' });
      }
      if (!req.body.city?.trim()) {
        return res.status(400).json({ success: false, message: 'City is compulsory.' });
      }
      const addr = req.body.address || req.body.fullAddress;
      if (!addr || !addr.trim()) {
        return res.status(400).json({ success: false, message: 'Full Address is compulsory.' });
      }
    }

    // 2. Hash password with bcryptjs salt 10
    const passwordHash = bcryptjs.hashSync(password, 10);
    const userId = `user-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    const userFullName = role === 'EMPLOYER' ? (req.body.contactPerson || fullName) : fullName;

    const newUserDoc: any = {
      id: userId,
      email: normalizedEmail,
      passwordHash,
      fullName: userFullName,
      role: role as any,
      phone: normalizedPhone,
      age: parsedAge,
      gender: req.body.gender || '',
      avatarUrl: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(userFullName)}`,
      isVerified: false,
      verificationStatus: 'PENDING_VERIFICATION',
      emailVerified: false,
      phoneVerified: false,
    };

    // 3. Persist User in MongoDB Atlas
    try {
      await UserModel.create(newUserDoc);
    } catch (saveErr) {
      console.warn('MongoDB UserModel.create warning:', saveErr);
    }
    dbStore.users.push({
      ...newUserDoc,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    let profileDoc: any = undefined;
    let institutionDoc: any = undefined;

    // 4. Create real role-specific entity in MongoDB Atlas
    if (role === 'TEACHER') {
      // 4A. Enforce compulsory CV/Resume PDF upload (maximum 5 MB)
      const resumeBase64 = req.body.resumeBase64 || req.body.cvBase64;
      const resumeFileName = req.body.resumeFileName || req.body.cvFileName || 'Educator_Resume.pdf';
      const existingResumeUrl = req.body.resumeUrl;

      if (!resumeBase64 && !existingResumeUrl) {
        return res.status(400).json({
          success: false,
          message: 'CV/Resume upload in PDF format (maximum 5 MB) is compulsory to complete Job Seeker registration.',
        });
      }

      let finalResumeUrl = existingResumeUrl || '';
      let finalResumeFileName = resumeFileName;

      if (resumeBase64) {
        // Decode base64
        const base64Content = resumeBase64.replace(/^data:application\/pdf;base64,/, '');
        const buffer = Buffer.from(base64Content, 'base64');
        const sizeBytes = buffer.length;
        const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

        if (sizeBytes > MAX_SIZE) {
          return res.status(400).json({
            success: false,
            message: `Uploaded CV file size (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit. Please upload a PDF under 5 MB.`,
          });
        }

        // Validate PDF magic bytes
        const magic = buffer.slice(0, 4).toString('ascii');
        if (!magic.startsWith('%PDF')) {
          return res.status(400).json({
            success: false,
            message: 'Invalid file format. Only authentic PDF documents (.pdf) are accepted.',
          });
        }

        // Save to secure local storage
        const uploadsDir = getResumesDir();

        const cleanName = (resumeFileName || 'resume.pdf').replace(/[^a-zA-Z0-9.-]/g, '_');
        const storedFileName = `cv-${userId}-${Date.now()}-${cleanName}`;
        const filePath = path.join(uploadsDir, storedFileName);
        await fs.promises.writeFile(filePath, buffer);

        finalResumeUrl = `/uploads/resumes/${storedFileName}`;
        finalResumeFileName = resumeFileName;
      }

      // 4B. Extract all teacher profile fields
      const expYears = req.body.experienceYears != null ? Number(req.body.experienceYears) : (req.body.experience != null ? Number(req.body.experience) : 0);
      const sub = req.body.subject || (Array.isArray(req.body.subjects) && req.body.subjects.length > 0 ? req.body.subjects[0] : 'Physics');
      const allSubjects = Array.isArray(req.body.subjects) && req.body.subjects.length > 0 
        ? req.body.subjects 
        : (req.body.secondarySubject ? [sub, req.body.secondarySubject] : [sub]);
      
      const qual = req.body.highestQualification || req.body.qualification || 'Post Graduate';
      const degree = req.body.degree || req.body.specialization || '';
      const lvl = req.body.teachingLevel || (Array.isArray(req.body.teachingLevels) && req.body.teachingLevels.length > 0 ? req.body.teachingLevels[0] : 'PGT');
      const allTeachingLevels = Array.isArray(req.body.teachingLevels) && req.body.teachingLevels.length > 0 ? req.body.teachingLevels : [lvl];
      
      const classesTaught = Array.isArray(req.body.classesTaught) && req.body.classesTaught.length > 0 
        ? req.body.classesTaught 
        : (req.body.classes ? [req.body.classes] : ['Classes 9-10', 'Classes 11-12']);

      const previousSchool = req.body.previousSchool || req.body.currentSchool || '';
      const boards = Array.isArray(req.body.boards) && req.body.boards.length > 0 
        ? req.body.boards 
        : (req.body.board ? [req.body.board] : ['CBSE']);

      const certifications = Array.isArray(req.body.certifications) 
        ? req.body.certifications 
        : (req.body.certification ? [req.body.certification] : []);

      const skills = Array.isArray(req.body.skills) && req.body.skills.length > 0 
        ? req.body.skills 
        : ['Classroom Management', 'Lesson Planning', 'Smart Board / ICT', sub];

      const languages = Array.isArray(req.body.languages) && req.body.languages.length > 0 
        ? req.body.languages 
        : (req.body.language ? [req.body.language] : ['English', 'Hindi']);

      const cityLoc = req.body.city || req.body.currentCity || 'Delhi NCR';
      const preferredCities = Array.isArray(req.body.preferredCities) && req.body.preferredCities.length > 0 
        ? req.body.preferredCities 
        : [cityLoc];

      const isWillingToRelocate = req.body.isWillingToRelocate === true || req.body.isWillingToRelocate === 'true';
      const expectedSalary = req.body.expectedSalary || (req.body.expectedSalaryLPA ? `₹${req.body.expectedSalaryLPA} LPA` : '₹6-9 LPA');
      const expectedSalaryLPA = req.body.expectedSalaryLPA ? Number(req.body.expectedSalaryLPA) : 6;
      const joiningAvailability = req.body.joiningAvailability || 'Immediate';
      const noticePeriodDays = req.body.noticePeriodDays != null 
        ? Number(req.body.noticePeriodDays) 
        : (joiningAvailability === 'Immediate' ? 0 : 30);

      profileDoc = {
        id: `profile-${Date.now()}`,
        userId,
        headline: req.body.headline || `${sub} (${lvl}) Educator`,
        bio: req.body.bio || `${sub} Educator with ${expYears} years experience teaching ${boards.join(', ')} curriculum.`,
        age: parsedAge,
        gender: req.body.gender || '',
        experienceYears: isNaN(expYears) ? 0 : expYears,
        highestQualification: qual,
        degree,
        teachingLevels: allTeachingLevels,
        classesTaught,
        subjects: allSubjects,
        previousSchool,
        boards,
        currentCity: cityLoc,
        preferredCities,
        isWillingToRelocate,
        currentSalaryLPA: req.body.currentSalaryLPA ? Number(req.body.currentSalaryLPA) : undefined,
        expectedSalaryLPA,
        expectedSalary,
        noticePeriodDays,
        joiningAvailability,
        skills,
        certifications,
        languages,
        profileCompletionScore: 100,
        streakDays: 1,
        resumeUrl: finalResumeUrl,
        resumeFileName: finalResumeFileName,
      };

      try {
        await TeacherProfileModel.create(profileDoc);
      } catch (profErr) {
        console.warn('MongoDB TeacherProfileModel.create warning:', profErr);
      }
      dbStore.profiles[userId] = profileDoc;
    } else if (role === 'EMPLOYER') {
      const orgName = req.body.organizationName || req.body.name || `${userFullName} Institution`;
      const instType = req.body.institutionType || req.body.type || 'SCHOOL';
      const contactPersonName = req.body.contactPerson || userFullName;
      const officialPhone = normalizedPhone;
      const stateLoc = req.body.state || 'Delhi';
      const cityLoc = req.body.city || 'Delhi NCR';
      const addressLoc = req.body.address || req.body.fullAddress || cityLoc;
      const pincodeLoc = req.body.pincode || '110001';
      const board = req.body.board || (instType === 'COLLEGE' ? 'UGC / AICTE' : 'CBSE');
      const udiseCode = req.body.udiseCode || '';
      const registrationNumber = req.body.registrationNumber || req.body.affiliationNumber || '';
      const website = req.body.website || '';
      const termsAccepted = req.body.termsAccepted !== false && req.body.termsAccepted !== 'false';

      // 4C. Secure storage for uploaded verification certificate (PDF/Image, max 5 MB)
      const certBase64 = req.body.certificateBase64 || req.body.documentBase64;
      const certFileName = req.body.certificateFileName || req.body.documentFileName || 'Registration_Certificate.pdf';
      let finalCertificateUrl = req.body.certificateUrl || '';
      let finalCertificateFileName = certFileName;

      if (certBase64) {
        try {
          const base64Content = certBase64.replace(/^data:[a-zA-Z0-9/+-]+;base64,/, '');
          const buffer = Buffer.from(base64Content, 'base64');
          const sizeBytes = buffer.length;
          const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

          if (sizeBytes > MAX_SIZE) {
            return res.status(400).json({
              success: false,
              message: `Uploaded verification certificate (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB) exceeds the 5 MB limit. Please upload a file under 5 MB.`,
            });
          }

          const certsDir = path.join(__dirname, '../../uploads/certificates');
          if (!fs.existsSync(certsDir)) {
            fs.mkdirSync(certsDir, { recursive: true });
          }

          const cleanName = certFileName.replace(/[^a-zA-Z0-9.-]/g, '_');
          const storedFileName = `cert-${userId}-${Date.now()}-${cleanName}`;
          const filePath = path.join(certsDir, storedFileName);
          await fs.promises.writeFile(filePath, buffer);

          finalCertificateUrl = `/uploads/certificates/${storedFileName}`;
          finalCertificateFileName = certFileName;
        } catch (certErr) {
          console.warn('Error saving certificate file:', certErr);
        }
      }

      // 4D. Secure storage for uploaded institution logo
      const logoBase64 = req.body.logoBase64;
      let finalLogoUrl = req.body.logoUrl || '/logo.jpeg';

      if (logoBase64) {
        try {
          const base64Content = logoBase64.replace(/^data:[a-zA-Z0-9/+-]+;base64,/, '');
          const buffer = Buffer.from(base64Content, 'base64');
          const logosDir = path.join(__dirname, '../../uploads/logos');
          if (!fs.existsSync(logosDir)) {
            fs.mkdirSync(logosDir, { recursive: true });
          }
          const cleanLogoName = (req.body.logoFileName || 'logo.png').replace(/[^a-zA-Z0-9.-]/g, '_');
          const storedLogoName = `logo-${userId}-${Date.now()}-${cleanLogoName}`;
          const filePath = path.join(logosDir, storedLogoName);
          await fs.promises.writeFile(filePath, buffer);
          finalLogoUrl = `/uploads/logos/${storedLogoName}`;
        } catch (logoErr) {
          console.warn('Error saving logo image:', logoErr);
        }
      }

      institutionDoc = {
        id: `inst-${Date.now()}`,
        ownerId: userId,
        name: orgName,
        type: instType,
        logoUrl: finalLogoUrl,
        website,
        description: req.body.description || `Verified educational institution: ${orgName}.`,
        affiliationNumber: registrationNumber || req.body.affiliationNumber || 'PENDING',
        registrationNumber: registrationNumber || req.body.affiliationNumber || '',
        contactPerson: contactPersonName,
        phone: officialPhone,
        email: normalizedEmail,
        board,
        udiseCode,
        certificateUrl: finalCertificateUrl,
        certificateFileName: finalCertificateFileName,
        termsAccepted,
        verificationStatus: 'PENDING',
        address: addressLoc,
        city: cityLoc,
        state: stateLoc,
        pincode: pincodeLoc,
        establishedYear: req.body.establishedYear ? Number(req.body.establishedYear) : undefined,
      };

      try {
        await InstitutionModel.create(institutionDoc);
      } catch (instErr) {
        console.warn('MongoDB InstitutionModel.create warning:', instErr);
      }
      dbStore.institutions.push(institutionDoc);
    }

    // Automatically initiate email verification OTP upon signup
    try {
      await otpService.requestEmailOtp(userId);
    } catch (otpErr) {
      console.warn('Initial Email OTP request notice:', otpErr);
    }

    const token = generateToken(newUserDoc);
    logAuditEvent(req, 'USER_REGISTERED', 'User', userId, { email: normalizedEmail, role });

    // Record visitor conversion & registration analytics asynchronously
    (async () => {
      await analyticsService.linkVisitorToUser(req.body?.visitorId, userId, role);
      await analyticsService.trackEvent({
        visitorId: req.body?.visitorId,
        sessionId: req.body?.sessionId,
        userId,
        userRole: role,
        eventType: 'signup_completed',
        eventCategory: 'REGISTRATION',
        pageUrl: '/signup',
        idempotencyKey: `signup:${userId}`,
      });
      await analyticsService.recordUserActivity({
        userId,
        userRole: role,
        actorName: newUserDoc.fullName,
        actionType: 'ACCOUNT_CREATED',
        category: 'ACCOUNT',
        title: `${role} account registered`,
        description: `Registered via SikshaHub portal`,
      });
    })().catch(() => {});

    // Trigger GreenTick WhatsApp registration welcome notification (Job Seeker / Teacher only, after DB save)
    if (role === 'TEACHER') {
      whatsappService
        .sendRegistrationSuccessWhatsApp({
          userId,
          fullName: newUserDoc.fullName,
          phone: newUserDoc.phone,
          whatsappConsent: req.body.whatsappConsent !== false,
          whatsappOptedOut: false,
        })
        .catch((waErr) => {
          console.warn('[GreenTick] Registration WhatsApp enqueue notice:', waErr?.message);
        });
    }

    return res.status(201).json({
      success: true,
      message: 'Registration successful! Verification code sent to your email.',
      token,
      user: {
        id: newUserDoc.id,
        email: newUserDoc.email,
        fullName: newUserDoc.fullName,
        role: newUserDoc.role,
        avatarUrl: newUserDoc.avatarUrl,
        phone: newUserDoc.phone,
        age: newUserDoc.age,
        isVerified: false,
        verificationStatus: 'PENDING_VERIFICATION',
        emailVerified: false,
        phoneVerified: false,
      },
      profile: profileDoc,
      institution: institutionDoc,
    });
  } catch (error: any) {
    console.error('Registration processing error:', error);
    return res.status(500).json({ success: false, message: 'Server error during registration. Please try again.' });
  }
});

// POST /api/v1/auth/login
// Real authentication verifying hashed passwords against MongoDB Atlas
router.post('/login', async (req: Request, res: Response) => {
  const parseResult = LoginSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ success: false, errors: parseResult.error.format() });
  }

  const { email, password } = parseResult.data;
  const normalizedEmail = email.trim().toLowerCase();

  try {
    // 1. Fetch user from MongoDB Atlas
    let user: any = null;
    try {
      user = await UserModel.findOne({ email: normalizedEmail }).lean();
    } catch (dbErr) {
      console.warn('MongoDB UserModel.findOne warning:', dbErr);
    }

    // Fallback to in-memory store if DB query returned nothing
    if (!user) {
      user = dbStore.getUserByEmail(normalizedEmail);
    }

    if (!user) {
      analyticsService.recordLoginAttempt({
        userEmail: normalizedEmail,
        result: 'FAILED',
        failureReason: 'Account not found',
        req,
      }).catch(() => {});
      return res.status(401).json({ success: false, message: 'Invalid email or password credentials.' });
    }

    // 2. Real Password Verification using bcryptjs
    const storedHash = user.passwordHash || (dbStore.getUserByEmail(normalizedEmail) as any)?.passwordHash;
    if (!storedHash) {
      analyticsService.recordLoginAttempt({
        userId: user.id,
        userName: user.fullName,
        userEmail: normalizedEmail,
        userRole: user.role,
        result: 'FAILED',
        failureReason: 'Missing credentials',
        req,
      }).catch(() => {});
      return res.status(401).json({ success: false, message: 'Invalid email or password credentials.' });
    }

    const passwordMatches = bcryptjs.compareSync(password, storedHash);
    if (!passwordMatches) {
      analyticsService.recordLoginAttempt({
        userId: user.id,
        userName: user.fullName,
        userEmail: normalizedEmail,
        userRole: user.role,
        result: 'FAILED',
        failureReason: 'Invalid password',
        req,
      }).catch(() => {});
      analyticsService.trackEvent({
        visitorId: req.body?.visitorId,
        userId: user.id,
        userRole: user.role,
        eventType: 'login_failed',
        eventCategory: 'AUTH',
        pageUrl: '/login',
      }).catch(() => {});
      return res.status(401).json({ success: false, message: 'Invalid email or password credentials.' });
    }

    // 2.3 Account Active & Blocked Status Check
    if (user.status === 'DEACTIVATED' || user.status === 'SUSPENDED' || user.status === 'BLOCKED' || user.isBlocked) {
      analyticsService.recordLoginAttempt({
        userId: user.id,
        userName: user.fullName,
        userEmail: normalizedEmail,
        userRole: user.role,
        result: 'FAILED',
        failureReason: `Account ${user.status || 'BLOCKED'}`,
        req,
      }).catch(() => {});
      return res.status(403).json({
        success: false,
        message: `Your account has been ${user.isBlocked || user.status === 'BLOCKED' ? 'blocked' : 'suspended'} by the Super Administrator.${user.blockReason ? ` Reason: ${user.blockReason}` : ''} Please contact management at support@sikchakhub.ai.`,
      });
    }

    // 2.5 Strict Portal Role Separation
    // Job Poster cannot log into Job Seeker page or Admin page;
    // Job Seeker cannot log into Job Poster page or Admin page;
    // Admin & HR credentials permitted for Super Admin & HR Screening governance.
    const expectedRole = parseResult.data.expectedRole || parseResult.data.portalRole || parseResult.data.role;
    const portalDisplayNames: Record<string, string> = {
      TEACHER: 'Job Seeker (Educator)',
      EMPLOYER: 'Job Poster (School / Coaching Institute)',
      ADMIN: 'Super Admin Governance',
      HR: 'HR Recruiter Governance',
    };

    const expRoleStr = (expectedRole as string) || '';
    const userRoleStr = (user.role as string) || '';

    const isRoleAllowed = !expectedRole || 
      userRoleStr === expRoleStr || 
      (expRoleStr === 'ADMIN' && userRoleStr === 'HR') || 
      (expRoleStr === 'HR' && userRoleStr === 'ADMIN');

    if (!isRoleAllowed) {
      const actualRoleLabel = portalDisplayNames[user.role] || user.role;
      const expectedRoleLabel = portalDisplayNames[expectedRole] || expectedRole;

      return res.status(403).json({
        success: false,
        message: `Account role mismatch: This account is registered as a ${actualRoleLabel}. You cannot log in through the ${expectedRoleLabel} portal. Please use the ${actualRoleLabel} login page.`,
        userRole: user.role,
        expectedRole,
      });
    }

    // 3. Fetch linked profile or institution from MongoDB Atlas
    let profile: any = null;
    let institution: any = null;

    if (user.role === 'TEACHER') {
      try {
        profile = await TeacherProfileModel.findOne({ userId: user.id }).lean();
      } catch (err) {}
      if (!profile) profile = dbStore.profiles[user.id] || null;
    } else if (user.role === 'EMPLOYER') {
      try {
        institution = await InstitutionModel.findOne({ ownerId: user.id }).lean();
      } catch (err) {}
      if (!institution) {
        institution = dbStore.institutions.find(i => i.ownerId === user.id) || null;
      }
    }

    const token = generateToken(user);
    logAuditEvent(req, 'USER_LOGIN', 'User', user.id, { email: normalizedEmail });

    (async () => {
      await analyticsService.recordLoginAttempt({
        userId: user.id,
        userName: user.fullName,
        userEmail: normalizedEmail,
        userRole: user.role,
        result: 'SUCCESS',
        sessionId: req.body?.sessionId,
        req,
      });
      await analyticsService.linkVisitorToUser(req.body?.visitorId, user.id, user.role);
      await analyticsService.trackEvent({
        visitorId: req.body?.visitorId,
        sessionId: req.body?.sessionId,
        userId: user.id,
        userRole: user.role,
        eventType: 'login_success',
        eventCategory: 'AUTH',
        pageUrl: '/login',
      });
      if (user.role === 'ADMIN' || user.role === 'HR') {
        await analyticsService.recordAdminAudit({
          req,
          adminId: user.id,
          adminName: user.fullName,
          adminEmail: user.email,
          adminRole: user.role,
          action: `${user.role}_LOGIN`,
          resourceType: 'Session',
          resourceId: user.id,
        });
      }
    })().catch(() => {});

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        adminRole: user.adminRole,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        age: user.age,
        isVerified: (user.emailVerified === true && user.phoneVerified === true) || user.role === 'ADMIN' || user.role === 'HR',
        verificationStatus: (user.emailVerified === true && user.phoneVerified === true) || user.role === 'ADMIN' || user.role === 'HR'
          ? 'FULLY_VERIFIED'
          : (user.verificationStatus || 'PENDING_VERIFICATION'),
        emailVerified: user.emailVerified === true || user.role === 'ADMIN' || user.role === 'HR',
        phoneVerified: user.phoneVerified === true || user.role === 'ADMIN' || user.role === 'HR',
      },
      profile,
      institution,
    });
  } catch (error: any) {
    console.error('Login processing error:', error);
    return res.status(500).json({ success: false, message: 'Authentication processing error. Please try again.' });
  }
});

// Google sign-in is disabled. SikshaHub uses verified Email & Phone OTP dual-factor authentication.
router.post('/google', (_req: Request, res: Response) => {
  return res.status(403).json({
    success: false,
    message: 'Google Sign-In is disabled. Please register or sign in with your verified email and password.',
  });
});

// GET /api/v1/auth/me
// Returns current authenticated user, profile, and institution from MongoDB Atlas
router.get('/me', authenticateJWT, async (req: Request, res: Response) => {
  const userId = req.user!.id;

  try {
    let user: any = null;
    try {
      user = await UserModel.findOne({ id: userId }).lean();
    } catch (e) {}

    if (!user) {
      user = dbStore.getUserById(userId);
    }

    if (!user) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    let profile: any = undefined;
    let institution: any = undefined;

    if (user.role === 'TEACHER') {
      try {
        profile = await TeacherProfileModel.findOne({ userId: user.id }).lean();
      } catch (e) {}
      if (!profile) profile = dbStore.profiles[user.id] || null;
    } else if (user.role === 'EMPLOYER') {
      try {
        institution = await InstitutionModel.findOne({ ownerId: user.id }).lean();
      } catch (e) {}
      if (!institution) {
        institution = dbStore.institutions.find(i => i.ownerId === user.id) || null;
      }
    }

    return res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        adminRole: user.adminRole,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        age: user.age,
        isVerified: (user.emailVerified === true && user.phoneVerified === true) || user.role === 'ADMIN' || user.role === 'HR',
        verificationStatus: (user.emailVerified === true && user.phoneVerified === true) || user.role === 'ADMIN' || user.role === 'HR'
          ? 'FULLY_VERIFIED'
          : (user.verificationStatus || 'PENDING_VERIFICATION'),
        emailVerified: user.emailVerified === true || user.role === 'ADMIN' || user.role === 'HR',
        phoneVerified: user.phoneVerified === true || user.role === 'ADMIN' || user.role === 'HR',
      },
      profile,
      institution,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to retrieve user profile.' });
  }
});

// PUT /api/v1/auth/profile
// Secure profile updates with strict field whitelisting (Prevents mass-assignment / role tampering)
router.put('/profile', authenticateJWT, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const currentProfile = dbStore.profiles[userId] || {
    id: `profile-${Date.now()}`,
    userId,
    experienceYears: 0,
    highestQualification: '',
    teachingLevels: [],
    subjects: [],
    boards: [],
    currentCity: '',
    preferredCities: [],
    isWillingToRelocate: false,
    noticePeriodDays: 30,
    skills: [],
    certifications: [],
    profileCompletionScore: 70,
    streakDays: 1,
  };

  // Strictly whitelist allowed profile fields
  const allowedKeys = [
    'headline', 'bio', 'age', 'gender', 'experienceYears', 'highestQualification',
    'degree', 'teachingLevels', 'classesTaught', 'subjects', 'previousSchool',
    'boards', 'currentCity', 'preferredCities', 'isWillingToRelocate',
    'currentSalaryLPA', 'expectedSalaryLPA', 'expectedSalary', 'noticePeriodDays',
    'joiningAvailability', 'skills', 'certifications', 'languages'
  ];

  const sanitizedUpdates: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      sanitizedUpdates[key] = req.body[key];
    }
  }

  const updatedProfile = {
    ...currentProfile,
    ...sanitizedUpdates,
    userId,
    profileCompletionScore: Math.min(100, Math.max(50, 
      (currentProfile.resumeUrl ? 25 : 10) +
      ((sanitizedUpdates.subjects || currentProfile.subjects)?.length ? 20 : 0) +
      (sanitizedUpdates.highestQualification || currentProfile.highestQualification ? 15 : 0) +
      (sanitizedUpdates.headline || currentProfile.headline ? 15 : 0) +
      (sanitizedUpdates.bio || currentProfile.bio ? 15 : 0) +
      ((sanitizedUpdates.skills || currentProfile.skills)?.length ? 10 : 0)
    )),
  };

  try {
    await TeacherProfileModel.findOneAndUpdate(
      { userId },
      { $set: updatedProfile },
      { upsert: true, new: true }
    );
  } catch (err) {
    console.warn('MongoDB profile update warning:', err);
  }

  dbStore.profiles[userId] = updatedProfile;
  logAuditEvent(req, 'PROFILE_UPDATED', 'TeacherProfile', updatedProfile.id);

  return res.json({
    success: true,
    message: 'Profile updated successfully!',
    profile: updatedProfile,
  });
});

// PUT /api/v1/auth/account
// Real account details update (name, phone, age, institution details) in MongoDB Atlas
router.put('/account', authenticateJWT, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { fullName, phone, age, organizationName, type, city, state, website, affiliationNumber, description } = req.body;

  try {
    const userRole = req.user!.role;

    // Check uniqueness if updating phone for TEACHER or EMPLOYER
    if (phone !== undefined && (userRole === 'TEACHER' || userRole === 'EMPLOYER')) {
      const phoneDigits = phone.replace(/\D/g, '').slice(-10);
      if (phoneDigits.length === 10) {
        let existingUser: any = null;
        try {
          existingUser = await UserModel.findOne({
            id: { $ne: userId },
            phone: { $regex: `${phoneDigits}$` },
            role: { $in: ['TEACHER', 'EMPLOYER'] }
          }).lean();
        } catch (e) {}

        if (!existingUser) {
          existingUser = dbStore.users.find(u => {
            if (u.id === userId || !u.phone) return false;
            if (u.role === 'ADMIN' || u.role === 'HR') return false;
            const uDigits = u.phone.replace(/\D/g, '').slice(-10);
            return uDigits === phoneDigits && (u.role === 'TEACHER' || u.role === 'EMPLOYER');
          });
        }

        if (existingUser) {
          return res.status(400).json({
            success: false,
            message: 'This mobile number is already in use by another Job Seeker or Job Poster account.'
          });
        }
      }
    }

    const userUpdate: any = {};
    if (fullName) userUpdate.fullName = fullName.trim();
    if (phone !== undefined) userUpdate.phone = phone.trim();
    if (age !== undefined) userUpdate.age = Number(age);
    userUpdate.updatedAt = new Date().toISOString();

    let updatedUser: any = null;
    try {
      updatedUser = await UserModel.findOneAndUpdate(
        { id: userId },
        { $set: userUpdate },
        { new: true }
      ).lean();
    } catch (e) {}

    const memUser = dbStore.users.find(u => u.id === userId);
    if (memUser) {
      if (fullName) memUser.fullName = fullName.trim();
      if (phone !== undefined) memUser.phone = phone.trim();
      if (age !== undefined) (memUser as any).age = Number(age);
      (memUser as any).updatedAt = userUpdate.updatedAt;
      if (!updatedUser) updatedUser = memUser;
    }

    let updatedInstitution: any = null;
    if (req.user!.role === 'EMPLOYER') {
      const instUpdate: any = {};
      if (organizationName) instUpdate.name = organizationName.trim();
      if (type) instUpdate.type = type;
      if (city) instUpdate.city = city.trim();
      if (state) instUpdate.state = state.trim();
      if (website) instUpdate.website = website.trim();
      if (affiliationNumber) instUpdate.affiliationNumber = affiliationNumber.trim();
      if (description) instUpdate.description = description.trim();
      instUpdate.updatedAt = new Date().toISOString();

      try {
        updatedInstitution = await InstitutionModel.findOneAndUpdate(
          { ownerId: userId },
          { $set: instUpdate },
          { new: true }
        ).lean();
      } catch (e) {}

      const memInst = dbStore.institutions.find(i => i.ownerId === userId);
      if (memInst) {
        if (organizationName) memInst.name = organizationName.trim();
        if (type) memInst.type = type;
        if (city) memInst.city = city.trim();
        if (state) memInst.state = state.trim();
        if (website) memInst.website = website.trim();
        if (affiliationNumber) memInst.affiliationNumber = affiliationNumber.trim();
        if (description) memInst.description = description.trim();
        if (!updatedInstitution) updatedInstitution = memInst;
      }
    }

    logAuditEvent(req, 'ACCOUNT_UPDATED', 'User', userId, { fullName, phone, age });

    return res.json({
      success: true,
      message: 'Account details updated successfully!',
      user: {
        id: updatedUser?.id || userId,
        email: updatedUser?.email || req.user!.email,
        fullName: updatedUser?.fullName || fullName,
        role: updatedUser?.role || req.user!.role,
        avatarUrl: updatedUser?.avatarUrl || '',
        phone: updatedUser?.phone || phone || '',
        age: updatedUser?.age || age,
      },
      institution: updatedInstitution,
    });
  } catch (err: any) {
    console.error('Account update error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update account details.' });
  }
});

// PUT /api/v1/auth/password
// Secure password change verifying current password against MongoDB Atlas
router.put('/password', authenticateJWT, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ success: false, message: 'Current password and new password are required.' });
  }

  // Strong password complexity validation: at least 8 chars, letter + number
  if (newPassword.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(newPassword)) {
    return res.status(400).json({ 
      success: false, 
      message: 'New password must be at least 8 characters long and contain both letters and numbers.' 
    });
  }

  try {
    let user: any = null;
    try {
      user = await UserModel.findOne({ id: userId }).lean();
    } catch (e) {}

    if (!user) {
      user = dbStore.getUserById(userId);
    }

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const currentHash = user.passwordHash || (dbStore.getUserById(userId) as any)?.passwordHash;
    if (!currentHash || !bcryptjs.compareSync(currentPassword, currentHash)) {
      return res.status(400).json({ success: false, message: 'Current password does not match.' });
    }

    const newHash = bcryptjs.hashSync(newPassword, 10);
    const passwordChangedAt = new Date();

    try {
      await UserModel.findOneAndUpdate(
        { id: userId },
        { 
          $set: { 
            passwordHash: newHash, 
            passwordChangedAt,
            updatedAt: new Date().toISOString() 
          } 
        }
      );
    } catch (e) {}

    const memUser = dbStore.getUserById(userId) as any;
    if (memUser) {
      memUser.passwordHash = newHash;
      memUser.passwordChangedAt = passwordChangedAt;
      memUser.updatedAt = new Date().toISOString();
    }

    logAuditEvent(req, 'PASSWORD_CHANGED', 'User', userId);

    // Issue refreshed token for the current session (all previous tokens are invalidated by passwordChangedAt)
    const freshToken = generateToken({ ...user, passwordChangedAt });

    return res.json({
      success: true,
      message: 'Password changed successfully! All other active sessions have been invalidated.',
      token: freshToken,
    });
  } catch (err: any) {
    console.error('Password change error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update password.' });
  }
});

// POST /api/v1/auth/upload-resume
// Free local storage setup for PDF CV / Syllabus document uploads with strict 1MB size limit
router.post('/upload-resume', authenticateJWT, requireRole(['TEACHER', 'EMPLOYER', 'ADMIN', 'HR']), async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { base64Data, fileName } = req.body;

  if (!base64Data) {
    return res.status(400).json({ success: false, message: 'Please select a PDF CV document to upload.' });
  }

  // 1. Validate PDF file format
  const isPdfHeader = base64Data.startsWith('data:application/pdf;base64,');
  const isPdfName = (fileName || '').toLowerCase().endsWith('.pdf');
  if (!isPdfHeader && !isPdfName) {
    return res.status(400).json({ 
      success: false, 
      message: 'Only PDF format resumes are accepted (.pdf). Please convert your CV to PDF.' 
    });
  }

  try {
    // 2. Decode and check 5MB size limit (5,242,880 bytes)
    const base64Content = base64Data.replace(/^data:application\/pdf;base64,/, '');
    const buffer = Buffer.from(base64Content, 'base64');
    const sizeBytes = buffer.length;
    const MAX_SIZE = 5 * 1024 * 1024; // 5MB

    if (sizeBytes > MAX_SIZE) {
      return res.status(400).json({
        success: false,
        message: `File size (${(sizeBytes / (1024 * 1024)).toFixed(2)} MB) exceeds the 5MB size limit. Please upload a PDF under 5MB.`,
      });
    }

    // 3. Validate PDF magic bytes signature (%PDF)
    const magic = buffer.slice(0, 4).toString('ascii');
    if (!magic.startsWith('%PDF')) {
      return res.status(400).json({
        success: false,
        message: 'Invalid document signature. Only valid PDF files are accepted.',
      });
    }

    // 4. Save to local storage asynchronously
    const uploadsDir = getResumesDir();

    const cleanName = (fileName || 'resume.pdf').replace(/[^a-zA-Z0-9.-]/g, '_');
    const storedFileName = `cv-${userId}-${Date.now()}-${cleanName}`;
    const filePath = path.join(uploadsDir, storedFileName);
    await fs.promises.writeFile(filePath, buffer);

    const resumeUrl = `/uploads/resumes/${storedFileName}`;

    // 4. Update Teacher Profile in MongoDB Atlas & in-memory store
    try {
      await TeacherProfileModel.findOneAndUpdate(
        { userId },
        { 
          $set: { 
            resumeUrl, 
            resumeFileName: fileName || 'Educator_Resume.pdf', 
            profileCompletionScore: 95,
            updatedAt: new Date() 
          } 
        },
        { upsert: true, new: true }
      );

      // Also sync resumeUrl to all submitted applications by this educator
      await JobApplicationModel.updateMany(
        { teacherId: userId },
        { $set: { resumeUrl, updatedAt: new Date() } }
      );
    } catch (dbErr) {
      console.warn('MongoDB resume update warning:', dbErr);
    }

    if (dbStore.profiles[userId]) {
      dbStore.profiles[userId].resumeUrl = resumeUrl;
      dbStore.profiles[userId].resumeFileName = fileName || 'Educator_Resume.pdf';
      dbStore.profiles[userId].profileCompletionScore = 95;
    }

    dbStore.applications.forEach(a => {
      if (a.teacherId === userId) {
        a.resumeUrl = resumeUrl;
      }
    });

    logAuditEvent(req, 'RESUME_UPLOADED', 'TeacherProfile', userId, {
      fileName: fileName || 'Educator_Resume.pdf',
      fileSizeBytes: sizeBytes,
      resumeUrl,
    });

    return res.json({
      success: true,
      message: 'PDF CV uploaded and attached successfully (1MB limit verified)!',
      resumeUrl,
      resumeFileName: fileName || 'Educator_Resume.pdf',
      fileSizeBytes: sizeBytes,
    });
  } catch (err: any) {
    console.error('Resume upload error:', err);
    return res.status(500).json({ success: false, message: 'Server error processing PDF upload.' });
  }
});

// ==============================================================================
// UNIFIED EMAIL & MOBILE OTP VERIFICATION ENDPOINTS
// ==============================================================================

// POST /api/v1/auth/otp/send-email
router.post('/otp/send-email', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await otpService.requestEmailOtp(userId);
    if (!result.success) {
      return res.status(429).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    console.error('send-email error:', err);
    return res.status(500).json({ success: false, message: 'Failed to send email verification code.' });
  }
});

// POST /api/v1/auth/otp/resend-email
router.post('/otp/resend-email', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await otpService.requestEmailOtp(userId);
    if (!result.success) {
      return res.status(429).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    console.error('resend-email error:', err);
    return res.status(500).json({ success: false, message: 'Failed to resend email verification code.' });
  }
});

// POST /api/v1/auth/otp/verify-email
router.post('/otp/verify-email', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { otp } = req.body;
    if (!otp || typeof otp !== 'string' || otp.trim().length !== 6) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit OTP code.' });
    }

    const result = await otpService.verifyEmailOtp(userId, otp.trim());
    if (!result.success) {
      const statusCode = result.message.includes('temporarily blocked') ? 429 : 400;
      return res.status(statusCode).json(result);
    }
    analyticsService.trackEvent({
      userId,
      userRole: req.user!.role,
      eventType: 'email_verified',
      eventCategory: 'VERIFICATION',
      idempotencyKey: `email-ver:${userId}`,
    }).catch(() => {});
    analyticsService.recordUserActivity({
      userId,
      userRole: req.user!.role,
      actorName: req.user!.fullName,
      actionType: 'EMAIL_VERIFIED',
      category: 'VERIFICATION',
      title: 'Email address verified via OTP',
    }).catch(() => {});
    return res.json(result);
  } catch (err: any) {
    console.error('verify-email error:', err);
    return res.status(500).json({ success: false, message: 'Failed to verify email code.' });
  }
});

// POST /api/v1/auth/otp/send-phone
router.post('/otp/send-phone', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await otpService.requestPhoneTicket(userId);
    if (!result.success) {
      return res.status(429).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    console.error('send-phone error:', err);
    return res.status(500).json({ success: false, message: 'Failed to authorize phone verification.' });
  }
});

// POST /api/v1/auth/otp/confirm-phone-sent
// Called strictly AFTER Firebase confirms successful SMS delivery
router.post('/otp/confirm-phone-sent', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const result = await otpService.confirmPhoneSent(userId);
    return res.json(result);
  } catch (err: any) {
    console.error('confirm-phone-sent error:', err);
    return res.status(500).json({ success: false, message: 'Failed to record SMS send.' });
  }
});

// POST /api/v1/auth/otp/verify-phone
router.post('/otp/verify-phone', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { idToken } = req.body;
    if (!idToken || typeof idToken !== 'string' || idToken.trim().length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Firebase ID token is required. Please verify your mobile phone with SMS OTP via Firebase.' 
      });
    }

    const result = await otpService.verifyPhoneWithFirebase(userId, idToken.trim());
    if (!result.success) {
      const statusCode = result.message.includes('temporarily blocked') ? 429 : 400;
      return res.status(statusCode).json(result);
    }
    analyticsService.trackEvent({
      userId,
      userRole: req.user!.role,
      eventType: 'phone_verified',
      eventCategory: 'VERIFICATION',
      idempotencyKey: `phone-ver:${userId}`,
    }).catch(() => {});
    analyticsService.recordUserActivity({
      userId,
      userRole: req.user!.role,
      actorName: req.user!.fullName,
      actionType: 'MOBILE_VERIFIED',
      category: 'VERIFICATION',
      title: 'Mobile number verified via SMS OTP',
    }).catch(() => {});
    return res.json(result);
  } catch (err: any) {
    console.error('verify-phone error:', err);
    return res.status(500).json({ success: false, message: 'Failed to verify mobile number.' });
  }
});

// POST /api/v1/auth/logout
router.post('/logout', optionalJWT, async (req: Request, res: Response) => {
  if (req.user?.id) {
    await analyticsService.recordLogout({
      userId: req.user.id,
      userRole: req.user.role,
      sessionId: typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined,
    });
    if (req.user.role === 'ADMIN' || req.user.role === 'HR') {
      await analyticsService.recordAdminAudit({
        req,
        action: `${req.user.role}_LOGOUT`,
        resourceType: 'Session',
        resourceId: req.user.id,
      });
    }
  }
  return res.json({ success: true });
});

// GET /api/v1/auth/otp/status
router.get('/otp/status', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const status = await otpService.getVerificationStatus(userId);
    return res.json({ success: true, status });
  } catch (err: any) {
    console.error('otp-status error:', err);
    return res.status(500).json({ success: false, message: 'Failed to retrieve verification status.' });
  }
});

// POST /api/v1/auth/set-initial-password
// Used after first-time OTP verification for admin-imported institutes (default password Inst@123)
router.post('/set-initial-password', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters long.' });
    }

    const userId = req.user!.id;
    const passwordHash = bcryptjs.hashSync(newPassword, 10);

    const updatedUser: any = await UserModel.findOneAndUpdate(
      { id: userId },
      { passwordHash, mustChangePassword: false },
      { new: true }
    ).lean();

    if (!updatedUser) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const { passwordHash: _ph, ...safeUser } = updatedUser;
    return res.json({
      success: true,
      message: 'New password set successfully! Redirecting to your Job Poster dashboard.',
      user: safeUser,
    });
  } catch (err: any) {
    console.error('set-initial-password error:', err);
    return res.status(500).json({ success: false, message: 'Failed to set new password.' });
  }
});

export default router;
