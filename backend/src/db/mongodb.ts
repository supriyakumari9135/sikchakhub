import mongoose from 'mongoose';
import bcryptjs from 'bcryptjs';

// User Schema
const UserSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String },
  fullName: { type: String, required: true },
  role: { type: String, enum: ['TEACHER', 'EMPLOYER', 'ADMIN', 'HR'], default: 'TEACHER' },
  status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'BLOCKED'], default: 'ACTIVE' },
  isBlocked: { type: Boolean, default: false },
  blockReason: { type: String },
  blockedAt: { type: Date },
  penalties: [{
    id: { type: String, required: true },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ['ACTIVE', 'PAID', 'WAIVED'], default: 'ACTIVE' },
    imposedAt: { type: Date, default: Date.now },
    imposedBy: { type: String },
    notes: { type: String },
  }],
  activePenaltyAmount: { type: Number, default: 0 },
  adminRole: { type: String, enum: ['SUPER_ADMIN', 'ADMIN', 'MODERATOR', 'SUPPORT', 'ANALYST', 'HR'], default: 'SUPER_ADMIN' },
  adminPermissions: [{ type: String }],
  phone: { type: String },
  age: { type: Number },
  gender: { type: String },
  avatarUrl: { type: String },
  isVerified: { type: Boolean, default: false },
  mustChangePassword: { type: Boolean, default: false },
  importedByAdmin: { type: Boolean, default: false },
  whatsappConsent: { type: Boolean, default: true },
  whatsappOptedOut: { type: Boolean, default: false },
  verificationStatus: { 
    type: String, 
    enum: ['PENDING_VERIFICATION', 'EMAIL_VERIFIED', 'PHONE_VERIFIED', 'FULLY_VERIFIED', 'TEMPORARILY_BLOCKED'], 
    default: 'PENDING_VERIFICATION' 
  },
  emailVerified: { type: Boolean, default: false },
  phoneVerified: { type: Boolean, default: false },
  emailVerifiedAt: { type: Date },
  phoneVerifiedAt: { type: Date },
  lastLoginAt: { type: Date },
  passwordChangedAt: { type: Date },
}, { timestamps: true });

UserSchema.index({ role: 1, status: 1 });
UserSchema.index({ createdAt: -1 });

// Teacher Profile Schema
const TeacherProfileSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, unique: true },
  headline: { type: String },
  bio: { type: String },
  age: { type: Number },
  gender: { type: String },
  experienceYears: { type: Number, default: 0 },
  highestQualification: { type: String },
  degree: { type: String },
  teachingLevels: [{ type: String }],
  classesTaught: [{ type: String }],
  subjects: [{ type: String }],
  previousSchool: { type: String },
  boards: [{ type: String }],
  currentCity: { type: String },
  preferredCities: [{ type: String }],
  isWillingToRelocate: { type: Boolean, default: false },
  currentSalaryLPA: { type: Number },
  expectedSalaryLPA: { type: Number },
  expectedSalary: { type: String },
  noticePeriodDays: { type: Number, default: 30 },
  joiningAvailability: { type: String, default: 'Immediate' },
  resumeUrl: { type: String },
  resumeFileName: { type: String },
  skills: [{ type: String }],
  certifications: [{ type: String }],
  languages: [{ type: String }],
  profileCompletionScore: { type: Number, default: 60 },
  streakDays: { type: Number, default: 1 },
  currentCompany: { type: String },
  currentDesignation: { type: String },
  roleTitle: { type: String },
  ugDegree: { type: String },
  ugSpecialization: { type: String },
  ugUniversity: { type: String },
  ugGraduationYear: { type: String },
  pgDegree: { type: String },
  pgSpecialization: { type: String },
  pgUniversity: { type: String },
  pgGraduationYear: { type: String },
  doctorateDegree: { type: String },
  doctorateSpecialization: { type: String },
  doctorateUniversity: { type: String },
  doctorateGraduationYear: { type: String },
  maritalStatus: { type: String },
  homeTown: { type: String },
  pinCode: { type: String },
  dateOfBirth: { type: String },
  permanentAddress: { type: String },
}, { timestamps: true });

TeacherProfileSchema.index({ currentCity: 1 });
TeacherProfileSchema.index({ experienceYears: 1 });

// Institution Schema
const InstitutionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  ownerId: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, default: 'SCHOOL' },
  logoUrl: { type: String },
  website: { type: String },
  description: { type: String },
  affiliationNumber: { type: String },
  contactPerson: { type: String },
  phone: { type: String },
  email: { type: String },
  board: { type: String },
  udiseCode: { type: String },
  registrationNumber: { type: String },
  certificateUrl: { type: String },
  certificateFileName: { type: String },
  termsAccepted: { type: Boolean, default: true },
  verificationStatus: { type: String, enum: ['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'BLOCKED'], default: 'PENDING' },
  verificationNotes: { type: String },
  isBlocked: { type: Boolean, default: false },
  blockReason: { type: String },
  blockedAt: { type: Date },
  penalties: [{
    id: { type: String, required: true },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ['ACTIVE', 'PAID', 'WAIVED'], default: 'ACTIVE' },
    imposedAt: { type: Date, default: Date.now },
    imposedBy: { type: String },
    notes: { type: String },
  }],
  activePenaltyAmount: { type: Number, default: 0 },
  address: { type: String },
  city: { type: String },
  state: { type: String },
  pincode: { type: String },
  establishedYear: { type: Number },
}, { timestamps: true });

InstitutionSchema.index({ ownerId: 1 });
InstitutionSchema.index({ verificationStatus: 1 });
InstitutionSchema.index({ city: 1, type: 1 });

// Job Vacancy Schema
const JobVacancySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  institutionId: { type: String, required: true },
  institutionName: { type: String },
  posterName: { type: String },
  postedBy: { type: String },
  title: { type: String, required: true },
  department: { type: String },
  subject: { type: String, required: true },
  additionalSubjects: [{ type: String }],
  teachingLevel: { type: String, required: true },
  board: { type: String, required: true },
  employmentType: { type: String, default: 'FULL_TIME' },
  minExperienceYears: { type: Number, default: 1 },
  maxExperienceYears: { type: Number },
  requiredQualification: { type: String },
  description: { type: String, required: true },
  responsibilities: [{ type: String }],
  benefits: [{ type: String }],
  minSalaryLPA: { type: Number, required: true },
  maxSalaryLPA: { type: Number, required: true },
  city: { type: String, required: true },
  state: { type: String, required: true },
  vacanciesCount: { type: Number, default: 1 },
  deadline: { type: String, required: false },
  status: { type: String, enum: ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'PAUSED', 'CLOSED', 'REJECTED'], default: 'PENDING_APPROVAL' },
  customFields: { type: mongoose.Schema.Types.Mixed, default: [] },
  screeningRules: { type: mongoose.Schema.Types.Mixed, default: {} },
  requireResume: { type: Boolean, default: true },
  syllabusDocumentUrl: { type: String },
  syllabusDocumentName: { type: String },
  totalApplicants: { type: Number, default: 0 },
}, { timestamps: true });

JobVacancySchema.index({ status: 1, createdAt: -1 });
JobVacancySchema.index({ institutionId: 1, status: 1 });
JobVacancySchema.index({ status: 1, subject: 1, city: 1 });

// Job Application Schema
const JobApplicationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  jobId: { type: String, required: true },
  teacherId: { type: String, required: true },
  resumeUrl: { type: String },
  resumeFileName: { type: String },
  coverLetter: { type: String },
  stage: { 
    type: String, 
    enum: ['APPLIED', 'SCREENING', 'SHORTLISTED', 'INTERVIEW_SCHEDULED', 'SELECTED', 'REJECTED', 'ON_HOLD'], 
    default: 'APPLIED' 
  },
  customAnswers: { type: mongoose.Schema.Types.Mixed, default: {} },
  matchResult: { type: mongoose.Schema.Types.Mixed, default: {} },
  recruiterNotes: { type: String },
  appliedAt: { type: Date, default: Date.now },
}, { timestamps: true });

JobApplicationSchema.index({ jobId: 1, appliedAt: 1 });
JobApplicationSchema.index({ teacherId: 1, appliedAt: -1 });
JobApplicationSchema.index({ jobId: 1, stage: 1 });
JobApplicationSchema.index({ jobId: 1, teacherId: 1 });

// Interview Schema
const InterviewSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  applicationId: { type: String, required: true },
  jobId: { type: String, required: true },
  teacherId: { type: String, required: true },
  institutionId: { type: String, required: true },
  interviewType: { type: String, default: 'DEMO_CLASS' },
  scheduledTime: { type: String, required: true },
  durationMinutes: { type: Number, default: 45 },
  meetingLink: { type: String },
  locationDetails: { type: String },
  status: { type: String, default: 'SCHEDULED' },
  feedback: { type: String },
  rating: { type: Number },
}, { timestamps: true });

InterviewSchema.index({ applicationId: 1 });
InterviewSchema.index({ teacherId: 1, scheduledTime: 1 });
InterviewSchema.index({ institutionId: 1, scheduledTime: 1 });

// Audit Log Schema (Append-only administrative & system activity logs)
const AuditLogSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String },
  userEmail: { type: String },
  adminName: { type: String },
  adminRole: { type: String },
  action: { type: String, required: true, index: true },
  resourceType: { type: String, index: true },
  resourceId: { type: String },
  ipAddress: { type: String },
  userAgent: { type: String },
  result: { type: String, enum: ['SUCCESS', 'FAILED'], default: 'SUCCESS' },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ userId: 1, createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });

// Master Data Schema
const MasterDataSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  category: { 
    type: String, 
    enum: ['SUBJECT', 'TEACHING_CATEGORY', 'QUALIFICATION', 'BOARD', 'EMPLOYMENT_TYPE', 'EXPERIENCE_RANGE', 'STATE', 'CITY'],
    required: true 
  },
  label: { type: String, required: true },
  value: { type: String, required: true },
  isActive: { type: Boolean, default: true },
  order: { type: Number, default: 0 },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

MasterDataSchema.index({ category: 1, isActive: 1, order: 1 });

// Platform Notification Schema (Upgraded for Location-Based & Smart Push System)
const PlatformNotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  actionUrl: { type: String },
  targetAudience: { type: String, enum: ['ALL', 'TEACHERS', 'EMPLOYERS', 'ADMINS'], default: 'TEACHERS' },
  type: { type: String, enum: ['ANNOUNCEMENT', 'MAINTENANCE', 'RECRUITMENT', 'SECURITY', 'SMART_PUSH'], default: 'SMART_PUSH' },
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' },
  filters: {
    state: { type: String },
    city: { type: String },
    minSalaryLPA: { type: Number },
    maxSalaryLPA: { type: Number },
    teachingLevels: [{ type: String }],
    subjects: [{ type: String }],
    minExperienceYears: { type: Number },
    maxExperienceYears: { type: Number },
    isFresherOnly: { type: Boolean, default: false },
  },
  totalMatchedAudience: { type: Number, default: 0 },
  successDeliveries: { type: Number, default: 0 },
  failedDeliveries: { type: Number, default: 0 },
  fcmSent: { type: Boolean, default: false },
  deliveryDetails: { type: mongoose.Schema.Types.Mixed, default: {} },
  sentBy: { type: String, default: 'Super Admin' },
  status: { type: String, enum: ['SENT', 'DELIVERED', 'PARTIAL', 'FAILED', 'SCHEDULED', 'DRAFT'], default: 'DELIVERED' },
}, { timestamps: true });

PlatformNotificationSchema.index({ createdAt: -1 });
PlatformNotificationSchema.index({ targetAudience: 1, status: 1 });

// Device FCM Token Schema (Store device FCM tokens, platform, active status)
const DeviceTokenSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  userRole: { type: String, enum: ['TEACHER', 'EMPLOYER', 'ADMIN'], default: 'TEACHER' },
  token: { type: String, required: true, unique: true },
  platform: { type: String, enum: ['WEB', 'ANDROID', 'IOS'], default: 'WEB' },
  userAgent: { type: String },
  isActive: { type: Boolean, default: true },
  lastSeenAt: { type: Date, default: Date.now },
}, { timestamps: true });

DeviceTokenSchema.index({ userId: 1, isActive: 1 });

// User Inbox Notification Schema (In-app delivery for teachers/job seekers)
const UserInboxNotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  broadcastId: { type: String, index: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  actionUrl: { type: String },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date },
}, { timestamps: true });

UserInboxNotificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

// User Reports & Moderation Schema
const UserReportSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  reporterEmail: { type: String, required: true },
  targetType: { type: String, enum: ['JOB', 'INSTITUTION', 'TEACHER', 'APPLICATION'], required: true },
  targetId: { type: String, required: true },
  targetTitle: { type: String, required: true },
  reason: { type: String, required: true },
  details: { type: String },
  status: { type: String, enum: ['PENDING', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED'], default: 'PENDING' },
  resolutionNotes: { type: String },
  resolvedBy: { type: String },
}, { timestamps: true });

UserReportSchema.index({ status: 1, createdAt: -1 });

// Platform Settings Schema
const PlatformSettingSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  description: { type: String },
  category: { type: String, default: 'GENERAL' },
  updatedBy: { type: String },
}, { timestamps: true });

// HR Candidate Shortlist Group Schema
const CandidateGroupSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true }, // e.g., "PGT Physics – Delhi Vacancy"
  description: { type: String },
  targetVacancyId: { type: String },
  targetVacancyTitle: { type: String },
  targetSubject: { type: String },
  targetLevel: { type: String },
  targetLocation: { type: String },
  candidateIds: [{ type: String }], // userIds of shortlisted teachers
  notes: { type: String },
  status: { type: String, enum: ['ACTIVE', 'ARCHIVED', 'COMPLETED'], default: 'ACTIVE' },
  createdBy: { type: String, required: true }, // userId of HR or Admin
  createdByName: { type: String, required: true },
  createdByRole: { type: String, enum: ['ADMIN', 'HR'], default: 'HR' },
  tags: [{ type: String }],
}, { timestamps: true });

CandidateGroupSchema.index({ createdBy: 1, status: 1 });

// Job Poster Subscription Schema
const SubscriptionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  institutionId: { type: String },
  plan: { 
    type: String, 
    enum: ['FREE', 'PRO_MONTHLY', 'ANNUAL_ENTERPRISE', 'CUSTOM_ADMIN'], 
    default: 'FREE' 
  },
  status: { 
    type: String, 
    enum: ['ACTIVE', 'EXPIRED', 'CANCELLED', 'SUSPENDED'], 
    default: 'ACTIVE' 
  },
  freeLimitPerJob: { type: Number, default: 5 },
  hasUnlimitedAccess: { type: Boolean, default: false },
  startDate: { type: String, default: () => new Date().toISOString() },
  endDate: { type: String, default: () => new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString() },
  amountPaid: { type: Number, default: 0 },
  paymentStatus: { type: String, enum: ['PAID', 'PENDING', 'FAILED', 'N/A'], default: 'N/A' },
  lastPaymentId: { type: String },
  grantedByAdmin: { type: Boolean, default: false },
  adminNotes: { type: String },
  requestStatus: { 
    type: String, 
    enum: ['NONE', 'PENDING', 'CONTACTED', 'APPROVED', 'REJECTED'], 
    default: 'NONE' 
  },
  requestedPlan: { type: String },
  requestedAt: { type: String },
  requestNotes: { type: String },
}, { timestamps: true });

SubscriptionSchema.index({ userId: 1, status: 1 });
SubscriptionSchema.index({ status: 1, hasUnlimitedAccess: 1 });
SubscriptionSchema.index({ requestStatus: 1 });

// Job Poster Premium Upgrade Request Schema
const SubscriptionRequestSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  institutionId: { type: String },
  institutionName: { type: String, required: true },
  institutionCity: { type: String },
  contactPerson: { type: String, required: true },
  contactEmail: { type: String, required: true },
  contactPhone: { type: String, required: true },
  requestedPlan: { type: String, enum: ['PRO_MONTHLY', 'ANNUAL_ENTERPRISE'], required: true },
  amount: { type: Number, required: true },
  status: { type: String, enum: ['PENDING', 'CONTACTED', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
  requestNotes: { type: String },
  adminNotes: { type: String },
  processedBy: { type: String },
  processedAt: { type: Date },
}, { timestamps: true });

SubscriptionRequestSchema.index({ status: 1, createdAt: -1 });
SubscriptionRequestSchema.index({ userId: 1, createdAt: -1 });

// Payment Record Schema
const PaymentRecordSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  subscriptionId: { type: String },
  userId: { type: String, required: true, index: true },
  institutionId: { type: String },
  plan: { type: String, required: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'INR' },
  paymentGateway: { 
    type: String, 
    enum: ['DIRECT_PAY', 'RAZORPAY_SANDBOX', 'MANUAL_ADMIN'], 
    default: 'DIRECT_PAY' 
  },
  paymentId: { type: String, required: true },
  status: { type: String, enum: ['SUCCESS', 'PENDING', 'FAILED'], default: 'SUCCESS' },
}, { timestamps: true });

PaymentRecordSchema.index({ userId: 1, createdAt: -1 });
PaymentRecordSchema.index({ status: 1 });

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const TeacherProfileModel = mongoose.models.TeacherProfile || mongoose.model('TeacherProfile', TeacherProfileSchema);
export const InstitutionModel = mongoose.models.Institution || mongoose.model('Institution', InstitutionSchema);
export const JobVacancyModel = mongoose.models.JobVacancy || mongoose.model('JobVacancy', JobVacancySchema);
export const JobApplicationModel = mongoose.models.JobApplication || mongoose.model('JobApplication', JobApplicationSchema);
export const InterviewModel = mongoose.models.Interview || mongoose.model('Interview', InterviewSchema);
export const AuditLogModel = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
export const MasterDataModel = mongoose.models.MasterData || mongoose.model('MasterData', MasterDataSchema);
export const PlatformNotificationModel = mongoose.models.PlatformNotification || mongoose.model('PlatformNotification', PlatformNotificationSchema);
export const DeviceTokenModel = mongoose.models.DeviceToken || mongoose.model('DeviceToken', DeviceTokenSchema);
export const UserInboxNotificationModel = mongoose.models.UserInboxNotification || mongoose.model('UserInboxNotification', UserInboxNotificationSchema);
export const UserReportModel = mongoose.models.UserReport || mongoose.model('UserReport', UserReportSchema);
export const PlatformSettingModel = mongoose.models.PlatformSetting || mongoose.model('PlatformSetting', PlatformSettingSchema);
export const CandidateGroupModel = mongoose.models.CandidateGroup || mongoose.model('CandidateGroup', CandidateGroupSchema);
export const SubscriptionModel = mongoose.models.Subscription || mongoose.model('Subscription', SubscriptionSchema);
export const SubscriptionRequestModel = mongoose.models.SubscriptionRequest || mongoose.model('SubscriptionRequest', SubscriptionRequestSchema);
// OTP Verification Schema (Strict rate limiting, secure hash, single-use)
const OtpVerificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  channel: { type: String, enum: ['EMAIL', 'PHONE'], required: true },
  identifier: { type: String, required: true }, // email or phone
  otpHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  resendCooldownUntil: { type: Date },
  sendCount24h: { type: Number, default: 1 },
  firstSendAt24h: { type: Date, default: Date.now },
  failedAttempts: { type: Number, default: 0 },
  isBlocked: { type: Boolean, default: false },
  blockedUntil: { type: Date },
  isConsumed: { type: Boolean, default: false },
  consumedAt: { type: Date },
}, { timestamps: true });

OtpVerificationSchema.index({ userId: 1, channel: 1 });
OtpVerificationSchema.index({ identifier: 1, channel: 1 });
OtpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86400 });

export const OtpVerificationModel = mongoose.models.OtpVerification || mongoose.model('OtpVerification', OtpVerificationSchema);
export const PaymentRecordModel = mongoose.models.PaymentRecord || mongoose.model('PaymentRecord', PaymentRecordSchema);

// Platform User Feedback & Reviews Schema (Submitted by Job Seekers & Job Posters, moderated by Admin)
const PlatformFeedbackSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  userName: { type: String, required: true },
  userRole: { type: String, enum: ['TEACHER', 'EMPLOYER'], required: true },
  organizationOrTitle: { type: String, default: '' },
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: { type: String, required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
  reviewedBy: { type: String },
  reviewedAt: { type: Date },
}, { timestamps: true });

export const PlatformFeedbackModel = mongoose.models.PlatformFeedback || mongoose.model('PlatformFeedback', PlatformFeedbackSchema);

// Persistent WhatsApp Notification Queue & Delivery Audit Schema (GreenTick API)
const WhatsAppNotificationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  idempotencyKey: { type: String, required: true, unique: true, index: true },
  userId: { type: String, index: true },
  recipientPhone: { type: String, required: true, index: true },
  recipientName: { type: String, default: '' },
  eventType: {
    type: String,
    enum: [
      'REGISTRATION_SUCCESS',
      'CANDIDATE_SHORTLISTED',
      'INTERVIEW_SCHEDULED',
      'INTERVIEW_RESCHEDULED',
      'APPLICATION_SUBMITTED',
      'CANDIDATE_SELECTED',
      'JOB_OFFER',
      'ACCOUNT_VERIFICATION',
      'JOB_ALERT',
    ],
    required: true,
    index: true,
  },
  templateName: { type: String, required: true },
  templateLanguage: { type: String, default: 'en_US' },
  templateVariables: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: {
    type: String,
    enum: ['PENDING', 'PROCESSING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'RETRYING'],
    default: 'PENDING',
    index: true,
  },
  retryCount: { type: Number, default: 0 },
  maxRetries: { type: Number, default: 4 },
  nextRetryAt: { type: Date, default: Date.now, index: true },
  processingLockUntil: { type: Date },
  providerMessageId: { type: String, index: true },
  wamid: { type: String, index: true },
  conversationId: { type: String },
  sanitizedError: { type: String },
  isPermanentError: { type: Boolean, default: false },
  sentAt: { type: Date },
  deliveredAt: { type: Date },
  readAt: { type: Date },
  failedAt: { type: Date },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  webhookEvents: [
    {
      event: { type: String },
      timestamp: { type: String },
      receivedAt: { type: Date, default: Date.now },
    },
  ],
}, { timestamps: true });

WhatsAppNotificationSchema.index({ status: 1, nextRetryAt: 1 });
WhatsAppNotificationSchema.index({ createdAt: -1 });

export const WhatsAppNotificationModel =
  mongoose.models.WhatsAppNotification || mongoose.model('WhatsAppNotification', WhatsAppNotificationSchema);

// =========================================================================
// VISITOR ANALYTICS, USER ACTIVITY & LOGIN/SESSION HISTORY SCHEMAS
// =========================================================================

// 1. Anonymous / Registered Visitor Profile Schema
const VisitorSchema = new mongoose.Schema({
  visitorId: { type: String, required: true, unique: true, index: true },
  firstVisitAt: { type: Date, default: Date.now, index: true },
  lastVisitAt: { type: Date, default: Date.now, index: true },
  visitorType: { type: String, enum: ['NEW', 'RETURNING', 'REGISTERED'], default: 'NEW', index: true },
  linkedUserId: { type: String, index: true },
  linkedUserRole: { type: String, index: true },
  consentGiven: { type: Boolean, default: true },
  anonymized: { type: Boolean, default: false },
  location: {
    country: { type: String, default: 'Unknown', index: true },
    state: { type: String, default: 'Unknown', index: true },
    city: { type: String, default: 'Unknown', index: true },
    isApproximate: { type: Boolean, default: true },
  },
  deviceType: { type: String, enum: ['DESKTOP', 'MOBILE', 'TABLET'], default: 'DESKTOP', index: true },
  browser: { type: String, default: 'Other', index: true },
  os: { type: String, default: 'Other', index: true },
  landingPage: { type: String, default: '/' },
  referrer: { type: String, default: '' },
  trafficSource: {
    type: String,
    enum: ['DIRECT', 'ORGANIC_SEARCH', 'SOCIAL', 'REFERRAL', 'CAMPAIGN', 'OTHER'],
    default: 'DIRECT',
    index: true,
  },
  utmSource: { type: String, default: '' },
  utmMedium: { type: String, default: '' },
  utmCampaign: { type: String, default: '' },
  totalSessions: { type: Number, default: 1 },
  totalPageViews: { type: Number, default: 0 },
  totalTimeSpentSeconds: { type: Number, default: 0 },
  pagesVisited: { type: [String], default: [] },
  registrationStatus: {
    type: String,
    enum: ['ANONYMOUS', 'STARTED', 'COMPLETED', 'VERIFIED'],
    default: 'ANONYMOUS',
    index: true,
  },
}, { timestamps: true });

VisitorSchema.index({ lastVisitAt: -1, visitorType: 1 });
VisitorSchema.index({ trafficSource: 1, firstVisitAt: -1 });

// 2. Visitor Session Schema (30-min inactivity window)
const VisitorSessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  visitorId: { type: String, required: true, index: true },
  userId: { type: String, index: true },
  userRole: { type: String, index: true },
  startedAt: { type: Date, default: Date.now, index: true },
  lastActivityAt: { type: Date, default: Date.now, index: true },
  endedAt: { type: Date },
  durationSeconds: { type: Number, default: 0 },
  landingPage: { type: String, default: '/' },
  exitPage: { type: String, default: '/' },
  pageViewCount: { type: Number, default: 0 },
  isBounce: { type: Boolean, default: true, index: true },
  isActive: { type: Boolean, default: true, index: true },
  deviceType: { type: String, enum: ['DESKTOP', 'MOBILE', 'TABLET'], default: 'DESKTOP' },
  browser: { type: String, default: 'Other' },
  os: { type: String, default: 'Other' },
  trafficSource: {
    type: String,
    enum: ['DIRECT', 'ORGANIC_SEARCH', 'SOCIAL', 'REFERRAL', 'CAMPAIGN', 'OTHER'],
    default: 'DIRECT',
  },
  utmSource: { type: String, default: '' },
  utmMedium: { type: String, default: '' },
  utmCampaign: { type: String, default: '' },
  location: {
    country: { type: String, default: 'Unknown' },
    state: { type: String, default: 'Unknown' },
    city: { type: String, default: 'Unknown' },
  },
}, { timestamps: true });

VisitorSessionSchema.index({ visitorId: 1, startedAt: -1 });
VisitorSessionSchema.index({ userId: 1, startedAt: -1 });
VisitorSessionSchema.index({ lastActivityAt: -1, isActive: 1 });

// 3. Page View Schema
const PageViewSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  visitorId: { type: String, required: true, index: true },
  sessionId: { type: String, required: true, index: true },
  userId: { type: String, index: true },
  url: { type: String, required: true, index: true },
  title: { type: String, default: '' },
  referrer: { type: String, default: '' },
  durationSeconds: { type: Number, default: 0 },
  isExit: { type: Boolean, default: false, index: true },
  deviceType: { type: String, enum: ['DESKTOP', 'MOBILE', 'TABLET'], default: 'DESKTOP' },
  enteredAt: { type: Date, default: Date.now, index: true },
  exitedAt: { type: Date },
  dedupeKey: { type: String, index: true },
}, { timestamps: true });

PageViewSchema.index({ sessionId: 1, enteredAt: 1 });
PageViewSchema.index({ url: 1, enteredAt: -1 });

// 4. Granular Analytics Event Schema (Funnel & engagement events)
const AnalyticsEventSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  visitorId: { type: String, index: true },
  sessionId: { type: String, index: true },
  userId: { type: String, index: true },
  userRole: { type: String, index: true },
  eventType: { type: String, required: true, index: true },
  eventCategory: { type: String, default: 'ENGAGEMENT', index: true },
  pageUrl: { type: String, default: '' },
  targetId: { type: String, index: true },
  targetLabel: { type: String, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  idempotencyKey: { type: String, sparse: true },
}, { timestamps: true });

AnalyticsEventSchema.index({ eventType: 1, createdAt: -1 });
AnalyticsEventSchema.index({ visitorId: 1, createdAt: 1 });
AnalyticsEventSchema.index({ userId: 1, createdAt: -1 });
AnalyticsEventSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

// 5. Registered User Activity Timeline Schema
const UserActivitySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, required: true, index: true },
  userRole: { type: String, required: true, index: true },
  actorName: { type: String, default: '' },
  actionType: { type: String, required: true, index: true },
  category: { type: String, default: 'ACCOUNT', index: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  targetType: { type: String, default: '' },
  targetId: { type: String, default: '' },
  pageUrl: { type: String, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

UserActivitySchema.index({ userId: 1, createdAt: -1 });
UserActivitySchema.index({ actionType: 1, createdAt: -1 });
UserActivitySchema.index({ userRole: 1, createdAt: -1 });

// 6. Login & Session Security History Schema
const LoginHistorySchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: String, index: true },
  userName: { type: String, default: '' },
  userEmail: { type: String, required: true, index: true },
  userRole: { type: String, default: 'UNKNOWN', index: true },
  loginAt: { type: Date, default: Date.now, index: true },
  logoutAt: { type: Date },
  sessionDurationSeconds: { type: Number, default: 0 },
  sessionId: { type: String, index: true },
  deviceType: { type: String, enum: ['DESKTOP', 'MOBILE', 'TABLET'], default: 'DESKTOP', index: true },
  browser: { type: String, default: 'Other' },
  os: { type: String, default: 'Other' },
  location: {
    country: { type: String, default: 'Unknown' },
    state: { type: String, default: 'Unknown' },
    city: { type: String, default: 'Unknown' },
  },
  ipAddress: { type: String, default: '0.0.0.0', index: true },
  result: { type: String, enum: ['SUCCESS', 'FAILED'], required: true, index: true },
  failureReason: { type: String, default: '' },
  sessionStatus: { type: String, enum: ['ACTIVE', 'ENDED', 'EXPIRED', 'FAILED'], default: 'ACTIVE', index: true },
  isSuspicious: { type: Boolean, default: false, index: true },
}, { timestamps: true });

LoginHistorySchema.index({ result: 1, loginAt: -1 });
LoginHistorySchema.index({ userId: 1, loginAt: -1 });
LoginHistorySchema.index({ isSuspicious: 1, loginAt: -1 });

export const VisitorModel = mongoose.models.Visitor || mongoose.model('Visitor', VisitorSchema);
export const VisitorSessionModel = mongoose.models.VisitorSession || mongoose.model('VisitorSession', VisitorSessionSchema);
export const PageViewModel = mongoose.models.PageView || mongoose.model('PageView', PageViewSchema);
export const AnalyticsEventModel = mongoose.models.AnalyticsEvent || mongoose.model('AnalyticsEvent', AnalyticsEventSchema);
export const UserActivityModel = mongoose.models.UserActivity || mongoose.model('UserActivity', UserActivitySchema);
export const LoginHistoryModel = mongoose.models.LoginHistory || mongoose.model('LoginHistory', LoginHistorySchema);

export async function getGlobalFreeApplicantLimit(): Promise<number> {
  try {
    const setting: any = await PlatformSettingModel.findOne({ key: 'freeApplicantLimitPerJob' }).lean();
    if (setting && typeof setting.value === 'number') {
      return setting.value;
    }
  } catch (err) {}
  return 5;
}

export async function getOrInitEmployerSubscription(userId: string, institutionId?: string): Promise<any> {
  try {
    let sub: any = await SubscriptionModel.findOne({ userId }).lean();
    const globalLimit = await getGlobalFreeApplicantLimit();

    if (sub) {
      // Check expiration if paid
      if (sub.status === 'ACTIVE' && sub.plan !== 'FREE' && !sub.grantedByAdmin) {
        const isExpired = new Date(sub.endDate).getTime() < Date.now();
        if (isExpired) {
          await SubscriptionModel.updateOne(
            { id: sub.id },
            { 
              $set: { 
                status: 'EXPIRED', 
                hasUnlimitedAccess: false 
              } 
            }
          );
          sub = { ...sub, status: 'EXPIRED', hasUnlimitedAccess: false };
        }
      }
      return sub;
    }

    // Initialize default free subscription
    const defaultSub = {
      id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId,
      institutionId: institutionId || undefined,
      plan: 'FREE',
      status: 'ACTIVE',
      freeLimitPerJob: globalLimit,
      hasUnlimitedAccess: false,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString(),
      amountPaid: 0,
      paymentStatus: 'N/A',
      grantedByAdmin: false,
    };

    await SubscriptionModel.create(defaultSub);
    return defaultSub;
  } catch (err) {
    console.error('Error fetching/initializing subscription:', err);
    return {
      id: `sub_mem_${userId}`,
      userId,
      institutionId,
      plan: 'FREE',
      status: 'ACTIVE',
      freeLimitPerJob: 5,
      hasUnlimitedAccess: false,
      startDate: new Date().toISOString(),
      endDate: new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString(),
      amountPaid: 0,
      paymentStatus: 'N/A',
      grantedByAdmin: false,
    };
  }
}

export async function seedDefaultAdminIfNeeded() {
  try {
    const adminEmail = 'sikchakhub@gmail.com';
    const legacyAdmin = await UserModel.findOne({ email: 'SikchakHub@gmail.com' });
    if (legacyAdmin) {
      await UserModel.updateOne(
        { _id: legacyAdmin._id },
        {
          $set: {
            email: adminEmail,
            fullName: 'SikchaKhub Super Admin',
            avatarUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=SikchaKhubAdmin',
          },
        }
      );
    }
    const existingAdmin = await UserModel.findOne({ email: adminEmail });
    if (!existingAdmin) {
      const passwordHash = bcryptjs.hashSync('admin@12345', 10);
      const adminDoc = {
        id: `admin-${Date.now()}`,
        email: adminEmail,
        passwordHash,
        fullName: 'SikchaKhub Super Admin',
        role: 'ADMIN',
        adminRole: 'SUPER_ADMIN',
        adminPermissions: ['ALL'],
        phone: '6202033610',
        age: 32,
        avatarUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=SikchaKhubAdmin',
        isVerified: true,
        verificationStatus: 'FULLY_VERIFIED',
        emailVerified: true,
        phoneVerified: true,
      };
      await UserModel.create(adminDoc);
      console.log('✅ Default Super Admin seeded in MongoDB: sikchakhub@gmail.com / admin@12345');
    }

    // Seed Master Data if empty
    const masterDataCount = await MasterDataModel.countDocuments();
    if (masterDataCount === 0) {
      const initialItems = [
        // Subjects
        { category: 'SUBJECT', label: 'Mathematics', value: 'Mathematics', order: 1 },
        { category: 'SUBJECT', label: 'Physics', value: 'Physics', order: 2 },
        { category: 'SUBJECT', label: 'Chemistry', value: 'Chemistry', order: 3 },
        { category: 'SUBJECT', label: 'Biology', value: 'Biology', order: 4 },
        { category: 'SUBJECT', label: 'English', value: 'English', order: 5 },
        { category: 'SUBJECT', label: 'Hindi', value: 'Hindi', order: 6 },
        { category: 'SUBJECT', label: 'Computer Science & AI', value: 'Computer Science', order: 7 },
        { category: 'SUBJECT', label: 'Social Science / History', value: 'Social Science', order: 8 },
        { category: 'SUBJECT', label: 'Economics', value: 'Economics', order: 9 },
        { category: 'SUBJECT', label: 'Commerce & Accountancy', value: 'Commerce & Accountancy', order: 10 },
        { category: 'SUBJECT', label: 'Special Education', value: 'Special Education', order: 11 },

        // Teaching Categories
        { category: 'TEACHING_CATEGORY', label: 'PRT - Primary Teacher (Grades 1-5)', value: 'PRT', order: 1 },
        { category: 'TEACHING_CATEGORY', label: 'TGT - Trained Graduate Teacher (Grades 6-10)', value: 'TGT', order: 2 },
        { category: 'TEACHING_CATEGORY', label: 'PGT - Post Graduate Teacher (Grades 11-12)', value: 'PGT', order: 3 },
        { category: 'TEACHING_CATEGORY', label: 'IIT-JEE Coaching Faculty', value: 'COACHING_JEE', order: 4 },
        { category: 'TEACHING_CATEGORY', label: 'NEET Medical Faculty', value: 'COACHING_NEET', order: 5 },
        { category: 'TEACHING_CATEGORY', label: 'Principal / Vice Principal', value: 'PRINCIPAL', order: 6 },
        { category: 'TEACHING_CATEGORY', label: 'College / University Professor', value: 'COLLEGE_PROFESSOR', order: 7 },
        { category: 'TEACHING_CATEGORY', label: 'Academic Coordinator', value: 'ADMINISTRATOR', order: 8 },

        // Qualifications
        { category: 'QUALIFICATION', label: 'B.Ed / Post Graduate', value: 'B.Ed / Post Graduate', order: 1 },
        { category: 'QUALIFICATION', label: 'B.Tech / M.Tech in CS/Engineering', value: 'B.Tech / M.Tech', order: 2 },
        { category: 'QUALIFICATION', label: 'M.Sc / B.Sc in Pure Sciences', value: 'M.Sc / B.Sc', order: 3 },
        { category: 'QUALIFICATION', label: 'Ph.D / Doctorate', value: 'Ph.D', order: 4 },
        { category: 'QUALIFICATION', label: 'M.Ed (Master of Education)', value: 'M.Ed', order: 5 },
        { category: 'QUALIFICATION', label: 'Diploma in Elementary Education (D.El.Ed)', value: 'D.El.Ed', order: 6 },

        // Boards
        { category: 'BOARD', label: 'CBSE (Central Board of Secondary Education)', value: 'CBSE', order: 1 },
        { category: 'BOARD', label: 'CISCE / ICSE / ISC', value: 'ICSE', order: 2 },
        { category: 'BOARD', label: 'Cambridge Assessment International (IGCSE)', value: 'CAMBRIDGE', order: 3 },
        { category: 'BOARD', label: 'IB (International Baccalaureate)', value: 'IB', order: 4 },
        { category: 'BOARD', label: 'State Educational Board', value: 'STATE_BOARD', order: 5 },
        { category: 'BOARD', label: 'Coaching / Higher Education / Other', value: 'OTHER', order: 6 },
      ];

      const docs = initialItems.map((item, idx) => ({
        id: `md-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
        ...item,
        isActive: true,
      }));
      await MasterDataModel.insertMany(docs);
      console.log('✅ Initial platform Master Data seeded in MongoDB.');
    }

    // Seed Platform Settings if empty
    const settingsCount = await PlatformSettingModel.countDocuments();
    if (settingsCount === 0) {
      const initialSettings = [
        { id: 'set-1', key: 'siteName', value: 'SikchaKhub.AI', description: 'Platform brand name', category: 'BRANDING' },
        { id: 'set-2', key: 'supportEmail', value: 'support@sikchakhub.ai', description: 'Primary support and inquiry email', category: 'CONTACT' },
        { id: 'set-3', key: 'supportPhone', value: '+91 6202033610', description: 'Helpline mobile number', category: 'CONTACT' },
        { id: 'set-4', key: 'maxCvUploadSizeMB', value: 1, description: 'Maximum allowed candidate PDF CV size in Megabytes', category: 'UPLOADS' },
        { id: 'set-5', key: 'maintenanceMode', value: false, description: 'Toggle platform maintenance mode', category: 'SYSTEM' },
        { id: 'set-6', key: 'autoApproveJobs', value: true, description: 'Automatically publish vacancies without moderation queue', category: 'MODERATION' },
        { id: 'set-7', key: 'freeApplicantLimitPerJob', value: 5, description: 'Default free application view limit per job vacancy', category: 'SUBSCRIPTION' },
      ];
      await PlatformSettingModel.insertMany(initialSettings);
      console.log('✅ Initial Platform Settings seeded in MongoDB.');
    } else {
      await PlatformSettingModel.updateMany({ value: { $in: ['SikchaKhub.AI', 'SikchaKhub.AI'] } }, { $set: { value: 'SikchaKhub.AI' } });
      const freeLimitSetting = await PlatformSettingModel.findOne({ key: 'freeApplicantLimitPerJob' });
      if (!freeLimitSetting) {
        await PlatformSettingModel.create({
          id: `set-free-limit-${Date.now()}`,
          key: 'freeApplicantLimitPerJob',
          value: 5,
          description: 'Default free application view limit per job vacancy',
          category: 'SUBSCRIPTION',
        });
      }
    }
  } catch (err: any) {
    console.warn('Admin seed notice:', err.message);
  }
}

export async function connectMongoDB() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URL;
  if (!uri) {
    console.warn('⚠️ No MONGODB_URI or MONGO_URL provided in .env');
    return false;
  }

  try {
    console.log('🔄 Connecting to MongoDB Atlas cluster...');
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 50,
      minPoolSize: 10,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
    });
    console.log('✅ Connected to MongoDB Atlas successfully with connection pool (min: 10, max: 50)!');
    
    mongoose.connection.on('disconnected', () => {
      console.warn('⚠️ MongoDB connection lost. Reconnection in progress...');
    });
    mongoose.connection.on('reconnected', () => {
      console.log('🔄 MongoDB Atlas reconnected successfully.');
    });

    await seedDefaultAdminIfNeeded();
    return true;
  } catch (error: any) {
    console.error('❌ MongoDB Connection Error:', error.message);
    return false;
  }
}
