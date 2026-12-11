import express, { Request, Response } from 'express';
import { z } from 'zod';
import { authenticateJWT, optionalJWT, requireRole } from '../middleware/authMiddleware';
import { analyticsService, AnalyticsFilterParams, DatePreset, extractClientIp } from '../services/analyticsService';

const router = express.Router();

// Lightweight sliding-window rate limiter for tracking endpoints
const trackRateMap = new Map<string, { count: number; resetAt: number }>();
const trackingRateLimiter = (req: Request, res: Response, next: express.NextFunction) => {
  const ip = extractClientIp(req);
  const now = Date.now();
  const entry = trackRateMap.get(ip);
  if (entry && now < entry.resetAt) {
    if (entry.count >= 240) {
      return res.status(429).json({ success: false, message: 'Analytics rate limit exceeded.' });
    }
    entry.count++;
  } else {
    trackRateMap.set(ip, { count: 1, resetAt: now + 60 * 1000 });
  }
  next();
};

const pageViewSchema = z.object({
  visitorId: z.string().min(6).max(80).optional(),
  sessionId: z.string().min(6).max(80).optional(),
  url: z.string().min(1).max(300),
  title: z.string().max(160).optional(),
  referrer: z.string().max(400).optional(),
  utmSource: z.string().max(120).optional(),
  utmMedium: z.string().max(120).optional(),
  utmCampaign: z.string().max(120).optional(),
  durationSeconds: z.number().min(0).max(3600).optional(),
  consentGiven: z.boolean().optional(),
});

const eventSchema = z.object({
  visitorId: z.string().min(6).max(80).optional(),
  sessionId: z.string().min(6).max(80).optional(),
  eventType: z.enum([
    'page_view',
    'session_start',
    'session_end',
    'signup_started',
    'signup_completed',
    'email_verified',
    'phone_verified',
    'login_success',
    'login_failed',
    'profile_completed',
    'cv_uploaded',
    'job_viewed',
    'job_applied',
    'job_posted',
    'application_shortlisted',
    'interview_scheduled',
    'search_performed',
  ]),
  eventCategory: z.string().max(50).optional(),
  pageUrl: z.string().max(300).optional(),
  targetId: z.string().max(120).optional(),
  targetLabel: z.string().max(160).optional(),
  userRole: z.enum(['TEACHER', 'EMPLOYER']).optional(),
  metadata: z.record(z.any()).optional(),
  idempotencyKey: z.string().max(120).optional(),
});

const heartbeatSchema = z.object({
  visitorId: z.string().min(6).max(80),
  sessionId: z.string().min(6).max(80),
  pageUrl: z.string().max(300).optional(),
  durationDeltaSeconds: z.number().min(0).max(300).optional(),
  ended: z.boolean().optional(),
});

function parseQueryFilters(req: Request): AnalyticsFilterParams {
  const q = req.query;
  return {
    preset: (String(q.preset || 'last_30_days') as DatePreset),
    startDate: q.startDate ? String(q.startDate) : undefined,
    endDate: q.endDate ? String(q.endDate) : undefined,
    granularity: (String(q.granularity || 'daily') as 'daily' | 'weekly' | 'monthly'),
    search: q.search ? String(q.search) : undefined,
    role: q.role ? String(q.role) : undefined,
    deviceType: q.deviceType ? String(q.deviceType) : undefined,
    trafficSource: q.trafficSource ? String(q.trafficSource) : undefined,
    location: q.location ? String(q.location) : undefined,
    registrationStatus: q.registrationStatus ? String(q.registrationStatus) : undefined,
    visitorType: q.visitorType ? String(q.visitorType) : undefined,
    loginResult: q.loginResult ? String(q.loginResult) : undefined,
    actionType: q.actionType ? String(q.actionType) : undefined,
    page: q.page ? Number(q.page) : 1,
    limit: q.limit ? Number(q.limit) : 20,
    sortBy: q.sortBy ? String(q.sortBy) : undefined,
    sortOrder: q.sortOrder === 'asc' ? 'asc' : 'desc',
  };
}

// =========================================================================
// PUBLIC / AUTHENTICATED EVENT & PAGE VIEW INGESTION ENDPOINTS
// =========================================================================

router.post('/track/pageview', trackingRateLimiter, optionalJWT, async (req: Request, res: Response) => {
  try {
    const parsed = pageViewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Invalid page view payload.' });
    }
    const result = await analyticsService.trackPageView({
      ...parsed.data,
      userId: req.user?.id,
      userRole: req.user?.role,
      req,
    });
    return res.json({ success: true, data: result });
  } catch (err: any) {
    console.warn('[Analytics] track/pageview notice:', err?.message);
    return res.status(200).json({ success: false, message: 'Analytics tracking deferred.' });
  }
});

router.post('/track/event', trackingRateLimiter, optionalJWT, async (req: Request, res: Response) => {
  try {
    const parsed = eventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Invalid analytics event payload.' });
    }
    const ev = await analyticsService.trackEvent({
      visitorId: parsed.data.visitorId,
      sessionId: parsed.data.sessionId,
      userId: req.user?.id,
      userRole: req.user?.role || parsed.data.userRole,
      eventType: parsed.data.eventType,
      eventCategory: parsed.data.eventCategory,
      pageUrl: parsed.data.pageUrl,
      targetId: parsed.data.targetId,
      targetLabel: parsed.data.targetLabel,
      metadata: parsed.data.metadata,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return res.json({ success: true, recorded: Boolean(ev) });
  } catch (err: any) {
    console.warn('[Analytics] track/event notice:', err?.message);
    return res.status(200).json({ success: false, recorded: false });
  }
});

router.post('/track/heartbeat', trackingRateLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = heartbeatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Invalid heartbeat payload.' });
    }
    await analyticsService.trackSessionHeartbeat(parsed.data);
    return res.json({ success: true });
  } catch (err: any) {
    console.warn('[Analytics] track/heartbeat notice:', err?.message);
    return res.status(200).json({ success: false });
  }
});

router.post('/consent', trackingRateLimiter, optionalJWT, async (req: Request, res: Response) => {
  const visitorId = typeof req.body?.visitorId === 'string' ? req.body.visitorId.slice(0, 80) : '';
  const consentGiven = Boolean(req.body?.consentGiven);
  if (!visitorId) {
    return res.status(400).json({ success: false, message: 'visitorId is required.' });
  }
  if (!consentGiven) {
    await analyticsService.anonymizeVisitorOrUser({ visitorId });
  }
  return res.json({ success: true, consentGiven });
});

// =========================================================================
// SUPER ADMIN ANALYTICS & MONITORING ENDPOINTS (STRICT ADMIN RBAC)
// =========================================================================

router.get('/admin/overview', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getOverviewDashboard(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load analytics overview.' });
  }
});

router.get('/admin/visitors', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getVisitorHistory(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load visitor history.' });
  }
});

router.get('/admin/visitors/:visitorId', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getVisitorDetail(req.params.visitorId);
    if (!data) return res.status(404).json({ success: false, message: 'Visitor record not found.' });
    await analyticsService.recordAdminAudit({
      req,
      action: 'ANALYTICS_VISITOR_VIEWED',
      resourceType: 'Visitor',
      resourceId: req.params.visitorId,
    });
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load visitor detail.' });
  }
});

router.get('/admin/users', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getUserActivityList(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load user activity list.' });
  }
});

router.get('/admin/users/:userId', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getUserActivityDetail(req.params.userId);
    if (!data) return res.status(404).json({ success: false, message: 'User record not found.' });
    await analyticsService.recordAdminAudit({
      req,
      action: 'ANALYTICS_USER_TIMELINE_VIEWED',
      resourceType: 'UserActivity',
      resourceId: req.params.userId,
    });
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load user activity timeline.' });
  }
});

router.get('/admin/logins', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getLoginHistory(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load login history.' });
  }
});

router.get('/admin/registrations', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getRegistrationAnalytics(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load registration analytics.' });
  }
});

router.get('/admin/engagement', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getEngagementAnalytics(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load engagement analytics.' });
  }
});

router.get('/admin/audit-logs', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  try {
    const data = await analyticsService.getAuditLogs(parseQueryFilters(req));
    return res.json({ success: true, data });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Failed to load audit logs.' });
  }
});

router.post('/admin/audit-export', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  const reportType = String(req.body?.reportType || 'ANALYTICS').slice(0, 60);
  const format = String(req.body?.format || 'CSV').slice(0, 20);
  await analyticsService.recordAdminAudit({
    req,
    action: 'ANALYTICS_REPORT_EXPORTED',
    resourceType: reportType,
    resourceId: format,
    details: { reportType, format, rowCount: Number(req.body?.rowCount) || 0 },
  });
  return res.json({ success: true });
});

router.post('/admin/privacy/anonymize', authenticateJWT, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  const visitorId = typeof req.body?.visitorId === 'string' ? req.body.visitorId : undefined;
  const userId = typeof req.body?.userId === 'string' ? req.body.userId : undefined;
  if (!visitorId && !userId) {
    return res.status(400).json({ success: false, message: 'visitorId or userId is required.' });
  }
  await analyticsService.anonymizeVisitorOrUser({ visitorId, userId });
  await analyticsService.recordAdminAudit({
    req,
    action: 'PRIVACY_ANONYMIZATION',
    resourceType: visitorId ? 'Visitor' : 'User',
    resourceId: visitorId || userId || 'unknown',
  });
  return res.json({ success: true, message: 'Analytics identifiers anonymized.' });
});

export default router;
