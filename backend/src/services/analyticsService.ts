import crypto from 'crypto';
import { Request } from 'express';
import {
  AnalyticsEventModel,
  AuditLogModel,
  InstitutionModel,
  InterviewModel,
  JobApplicationModel,
  JobVacancyModel,
  LoginHistoryModel,
  PageViewModel,
  SubscriptionModel,
  TeacherProfileModel,
  UserActivityModel,
  UserModel,
  VisitorModel,
  VisitorSessionModel,
} from '../db/mongodb';

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'last_90_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface AnalyticsFilterParams {
  preset?: DatePreset;
  startDate?: string;
  endDate?: string;
  granularity?: 'daily' | 'weekly' | 'monthly';
  search?: string;
  role?: string;
  deviceType?: string;
  trafficSource?: string;
  location?: string;
  registrationStatus?: string;
  visitorType?: string;
  loginResult?: string;
  actionType?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const ACTIVE_NOW_MS = 5 * 60 * 1000; // 5 minutes
const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'otp',
  'code',
  'token',
  'accesstoken',
  'refreshtoken',
  'jwt',
  'secret',
  'authorization',
  'resumebase64',
  'cvtext',
  'cvcontent',
  'apikey',
]);

export function sanitizeMetadata(input: any, depth = 0): Record<string, any> {
  if (!input || typeof input !== 'object' || depth > 3) return {};
  if (Array.isArray(input)) {
    return { items: input.slice(0, 20).map((v) => (typeof v === 'string' ? v.slice(0, 200) : v)) };
  }
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
    if (val === undefined || val === null) continue;
    if (typeof val === 'string') {
      clean[key] = val.slice(0, 400);
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      clean[key] = val;
    } else if (typeof val === 'object') {
      clean[key] = sanitizeMetadata(val, depth + 1);
    }
  }
  return clean;
}

export function extractClientIp(req?: Request): string {
  if (!req) return '0.0.0.0';
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  if (Array.isArray(fwd) && fwd[0]) return fwd[0].trim();
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function parseUserAgent(uaRaw?: string): {
  deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET';
  browser: string;
  os: string;
} {
  const ua = (uaRaw || '').toLowerCase();
  let deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET' = 'DESKTOP';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = 'TABLET';
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|opera mini|iemobile/i.test(ua)) {
    deviceType = 'MOBILE';
  }

  let browser = 'Other';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('chrome') && !ua.includes('edg/')) browser = 'Chrome';
  else if (ua.includes('safari') && !ua.includes('chrome')) browser = 'Safari';
  else if (ua.includes('firefox')) browser = 'Firefox';

  let os = 'Other';
  if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ios')) os = 'iOS';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('linux')) os = 'Linux';

  return { deviceType, browser, os };
}

export function extractApproximateLocation(req?: Request): {
  country: string;
  state: string;
  city: string;
  isApproximate: boolean;
} {
  if (!req) {
    return { country: 'India', state: 'Direct', city: 'Direct', isApproximate: true };
  }
  const h = req.headers;
  const ip = extractClientIp(req);
  const isLocal = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.');
  const country =
    String(h['cf-ipcountry'] || h['x-vercel-ip-country'] || h['x-geo-country'] || '').trim() ||
    'India';
  const state =
    String(h['x-vercel-ip-country-region'] || h['x-geo-state'] || h['cf-region'] || '').trim() ||
    (isLocal ? 'Localhost' : 'India');
  const city =
    String(h['x-vercel-ip-city'] || h['x-geo-city'] || h['cf-ipcity'] || '').trim() ||
    (isLocal ? 'Localhost' : 'Direct IP');
  return { country, state, city, isApproximate: true };
}

export function classifyTrafficSource(params: {
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}): 'DIRECT' | 'ORGANIC_SEARCH' | 'SOCIAL' | 'REFERRAL' | 'CAMPAIGN' | 'OTHER' {
  const utmSource = (params.utmSource || '').trim().toLowerCase();
  const utmMedium = (params.utmMedium || '').trim().toLowerCase();
  const utmCampaign = (params.utmCampaign || '').trim().toLowerCase();
  if (utmCampaign || utmMedium === 'cpc' || utmMedium === 'paid' || utmMedium === 'ads') {
    return 'CAMPAIGN';
  }

  const ref = (params.referrer || '').trim().toLowerCase();
  const combined = `${ref} ${utmSource}`;
  if (!ref && !utmSource) return 'DIRECT';

  if (
    combined.includes('google.') ||
    combined.includes('bing.') ||
    combined.includes('yahoo.') ||
    combined.includes('duckduckgo.') ||
    combined.includes('ecosia.')
  ) {
    return 'ORGANIC_SEARCH';
  }

  if (
    combined.includes('facebook.') ||
    combined.includes('fb.') ||
    combined.includes('instagram.') ||
    combined.includes('linkedin.') ||
    combined.includes('twitter.') ||
    combined.includes('x.com') ||
    combined.includes('youtube.') ||
    combined.includes('whatsapp') ||
    combined.includes('t.me') ||
    combined.includes('telegram')
  ) {
    return 'SOCIAL';
  }

  if (ref) {
    // Ignore self-referral if somehow passed
    if (ref.includes('sikchakhub.in') || ref.includes('localhost:5173')) {
      return 'DIRECT';
    }
    return 'REFERRAL';
  }

  return 'OTHER';
}

export function resolveDateRange(filters: AnalyticsFilterParams): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
} {
  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);

  const preset = filters.preset || 'last_30_days';

  if (preset === 'custom' && filters.startDate && filters.endDate) {
    const parsedStart = new Date(filters.startDate);
    const parsedEnd = new Date(filters.endDate);
    if (!isNaN(parsedStart.getTime()) && !isNaN(parsedEnd.getTime())) {
      parsedStart.setHours(0, 0, 0, 0);
      parsedEnd.setHours(23, 59, 59, 999);
      start = parsedStart;
      end = parsedEnd;
    }
  } else if (preset === 'today') {
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
  } else if (preset === 'yesterday') {
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    end = new Date(start);
    end.setHours(23, 59, 59, 999);
  } else if (preset === 'last_7_days') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (preset === 'last_90_days') {
    start.setDate(start.getDate() - 89);
    start.setHours(0, 0, 0, 0);
  } else if (preset === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else if (preset === 'last_month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  } else {
    // last_30_days
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
  }

  const spanMs = Math.max(24 * 60 * 60 * 1000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs);

  return { start, end, prevStart, prevEnd };
}

function pctDelta(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export class AnalyticsService {
  generateVisitorId(): string {
    return `vis_${crypto.randomBytes(12).toString('hex')}`;
  }

  generateSessionId(): string {
    return `sess_${crypto.randomBytes(12).toString('hex')}`;
  }

  private async ensureSession(params: {
    visitorId: string;
    requestedSessionId?: string;
    userId?: string;
    userRole?: string;
    landingPage: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    consentGiven?: boolean;
    req?: Request;
  }) {
    const now = new Date();
    const ua = parseUserAgent(params.req?.headers['user-agent'] as string);
    const location = extractApproximateLocation(params.req);
    const trafficSource = classifyTrafficSource({
      referrer: params.referrer,
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
    });

    const visitorId = params.visitorId || this.generateVisitorId();
    let visitor = await VisitorModel.findOne({ visitorId });
    let isNewVisitor = false;

    if (!visitor) {
      isNewVisitor = true;
      try {
        visitor = await VisitorModel.create({
          visitorId,
          firstVisitAt: now,
          lastVisitAt: now,
          visitorType: params.userId ? 'REGISTERED' : 'NEW',
          linkedUserId: params.userId || undefined,
          linkedUserRole: params.userRole || undefined,
          consentGiven: params.consentGiven !== false,
          location,
          deviceType: ua.deviceType,
          browser: ua.browser,
          os: ua.os,
          landingPage: params.landingPage || '/',
          referrer: (params.referrer || '').slice(0, 300),
          trafficSource,
          utmSource: (params.utmSource || '').slice(0, 120),
          utmMedium: (params.utmMedium || '').slice(0, 120),
          utmCampaign: (params.utmCampaign || '').slice(0, 120),
          totalSessions: 1,
          totalPageViews: 0,
          totalTimeSpentSeconds: 0,
          pagesVisited: params.landingPage ? [params.landingPage] : [],
          registrationStatus: params.userId ? 'COMPLETED' : 'ANONYMOUS',
        });
      } catch (err: any) {
        if (err?.code === 11000) {
          isNewVisitor = false;
          visitor = await VisitorModel.findOne({ visitorId });
        } else {
          throw err;
        }
      }
    }

    if (!isNewVisitor && visitor) {
      const update: Record<string, any> = {
        lastVisitAt: now,
        deviceType: ua.deviceType,
        browser: ua.browser,
        os: ua.os,
      };
      if (params.consentGiven !== undefined) {
        update.consentGiven = Boolean(params.consentGiven);
      }
      if (!visitor.linkedUserId && params.userId && visitor.consentGiven !== false) {
        update.linkedUserId = params.userId;
        update.linkedUserRole = params.userRole;
        update.visitorType = 'REGISTERED';
        update.registrationStatus = 'COMPLETED';
      } else if (!visitor.linkedUserId && visitor.visitorType === 'NEW') {
        const hoursSinceFirst = (now.getTime() - new Date(visitor.firstVisitAt).getTime()) / 3600000;
        if (hoursSinceFirst >= 0.5) {
          update.visitorType = 'RETURNING';
        }
      }
      await VisitorModel.updateOne({ visitorId }, { $set: update });
    }

    // Find active session within 30-min inactivity window
    let session = params.requestedSessionId
      ? await VisitorSessionModel.findOne({ sessionId: params.requestedSessionId, visitorId })
      : null;

    const expired =
      session && now.getTime() - new Date(session.lastActivityAt).getTime() > SESSION_TIMEOUT_MS;

    if (!session || expired || !session.isActive) {
      if (session && expired && session.isActive) {
        await VisitorSessionModel.updateOne(
          { sessionId: session.sessionId },
          { $set: { isActive: false, endedAt: session.lastActivityAt } }
        );
      }
      const candidateSessionId =
        !session && params.requestedSessionId && params.requestedSessionId.startsWith('sess_')
          ? params.requestedSessionId
          : this.generateSessionId();

      let createdFreshSession = false;
      try {
        session = await VisitorSessionModel.create({
          sessionId: candidateSessionId,
          visitorId,
          userId: params.userId || visitor?.linkedUserId || undefined,
          userRole: params.userRole || visitor?.linkedUserRole || undefined,
          startedAt: now,
          lastActivityAt: now,
          durationSeconds: 0,
          landingPage: params.landingPage || '/',
          exitPage: params.landingPage || '/',
          pageViewCount: 0,
          isBounce: true,
          isActive: true,
          deviceType: ua.deviceType,
          browser: ua.browser,
          os: ua.os,
          trafficSource,
          utmSource: (params.utmSource || '').slice(0, 120),
          utmMedium: (params.utmMedium || '').slice(0, 120),
          utmCampaign: (params.utmCampaign || '').slice(0, 120),
          location,
        });
        createdFreshSession = true;
      } catch (err: any) {
        if (err?.code === 11000) {
          session = await VisitorSessionModel.findOne({ sessionId: candidateSessionId });
        } else {
          throw err;
        }
      }

      if (createdFreshSession && !isNewVisitor && visitor) {
        const msSinceFirst = now.getTime() - new Date(visitor.firstVisitAt).getTime();
        const isReturningVisit = msSinceFirst >= SESSION_TIMEOUT_MS;
        await VisitorModel.updateOne(
          { visitorId },
          {
            $inc: { totalSessions: 1 },
            $set: {
              visitorType:
                visitor.linkedUserId || params.userId
                  ? 'REGISTERED'
                  : isReturningVisit
                  ? 'RETURNING'
                  : 'NEW',
            },
          }
        );
      }

      if (createdFreshSession) {
        await this.trackEvent({
          visitorId,
          sessionId: candidateSessionId,
          userId: params.userId,
          userRole: params.userRole,
          eventType: 'session_start',
          eventCategory: 'SESSION',
          pageUrl: params.landingPage || '/',
          metadata: { trafficSource, deviceType: ua.deviceType },
          idempotencyKey: `sess-start:${candidateSessionId}`,
        });
      }
    }

    return { visitorId, sessionId: session.sessionId, isNewVisitor };
  }

  async trackPageView(params: {
    visitorId?: string;
    sessionId?: string;
    userId?: string;
    userRole?: string;
    url: string;
    title?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    durationSeconds?: number;
    consentGiven?: boolean;
    req?: Request;
  }) {
    const normalizedUrl = (params.url || '/').split('?')[0].slice(0, 240) || '/';
    const { visitorId, sessionId } = await this.ensureSession({
      visitorId: params.visitorId || this.generateVisitorId(),
      requestedSessionId: params.sessionId,
      userId: params.userId,
      userRole: params.userRole,
      landingPage: normalizedUrl,
      referrer: params.referrer,
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
      consentGiven: params.consentGiven,
      req: params.req,
    });

    // Deduplicate rapid double-fires for same session + url within 5 seconds
    const now = new Date();
    const bucket = Math.floor(now.getTime() / 5000);
    const dedupeKey = `${sessionId}:${normalizedUrl}:${bucket}`;
    const existing = await PageViewModel.findOne({ dedupeKey }).lean();
    if (existing) {
      return { visitorId, sessionId, deduplicated: true };
    }

    const ua = parseUserAgent(params.req?.headers['user-agent'] as string);
    const duration = Math.min(3600, Math.max(0, Number(params.durationSeconds) || 0));

    // Mark previous last page view in this session as not exit
    await PageViewModel.updateMany({ sessionId, isExit: true }, { $set: { isExit: false } });

    await PageViewModel.create({
      id: `pv-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      visitorId,
      sessionId,
      userId: params.userId || undefined,
      url: normalizedUrl,
      title: (params.title || normalizedUrl).slice(0, 140),
      referrer: (params.referrer || '').slice(0, 300),
      durationSeconds: duration,
      isExit: true,
      deviceType: ua.deviceType,
      enteredAt: now,
      dedupeKey,
    });

    const sessionDoc: any = await VisitorSessionModel.findOne({ sessionId }).lean();
    const sessionDuration = sessionDoc
      ? Math.max(duration, Math.round((now.getTime() - new Date(sessionDoc.startedAt).getTime()) / 1000))
      : duration;
    const nextCount = (sessionDoc?.pageViewCount || 0) + 1;

    await VisitorSessionModel.updateOne(
      { sessionId },
      {
        $set: {
          lastActivityAt: now,
          exitPage: normalizedUrl,
          pageViewCount: nextCount,
          isBounce: nextCount <= 1,
          durationSeconds: Math.min(14400, sessionDuration),
          ...(params.userId ? { userId: params.userId, userRole: params.userRole } : {}),
        },
      }
    );

    await VisitorModel.updateOne(
      { visitorId },
      {
        $set: { lastVisitAt: now },
        $inc: { totalPageViews: 1, totalTimeSpentSeconds: duration },
        $addToSet: { pagesVisited: normalizedUrl },
      }
    );

    await this.trackEvent({
      visitorId,
      sessionId,
      userId: params.userId,
      userRole: params.userRole,
      eventType: 'page_view',
      eventCategory: 'NAVIGATION',
      pageUrl: normalizedUrl,
      targetLabel: params.title || normalizedUrl,
      idempotencyKey: `ev-pv:${dedupeKey}`,
    });

    return { visitorId, sessionId, deduplicated: false };
  }

  async trackSessionHeartbeat(params: {
    visitorId: string;
    sessionId: string;
    pageUrl?: string;
    durationDeltaSeconds?: number;
    ended?: boolean;
  }) {
    if (!params.visitorId || !params.sessionId) return;
    const now = new Date();
    const delta = Math.min(300, Math.max(0, Number(params.durationDeltaSeconds) || 0));

    const sessionDoc: any = await VisitorSessionModel.findOne({
      sessionId: params.sessionId,
      visitorId: params.visitorId,
    }).lean();
    if (!sessionDoc || !sessionDoc.isActive) return;

    const inactiveMs = now.getTime() - new Date(sessionDoc.lastActivityAt).getTime();
    if (inactiveMs > SESSION_TIMEOUT_MS) {
      await VisitorSessionModel.updateOne(
        { sessionId: params.sessionId },
        { $set: { isActive: false, endedAt: sessionDoc.lastActivityAt } }
      );
      return;
    }

    const totalSessDur = Math.min(
      14400,
      Math.max(
        (sessionDoc.durationSeconds || 0) + delta,
        Math.round((now.getTime() - new Date(sessionDoc.startedAt).getTime()) / 1000)
      )
    );

    await VisitorSessionModel.updateOne(
      { sessionId: params.sessionId },
      {
        $set: {
          lastActivityAt: now,
          durationSeconds: totalSessDur,
          ...(params.ended ? { isActive: false, endedAt: now } : {}),
        },
      }
    );

    if (delta > 0) {
      await VisitorModel.updateOne(
        { visitorId: params.visitorId },
        { $inc: { totalTimeSpentSeconds: delta }, $set: { lastVisitAt: now } }
      );
      if (params.pageUrl) {
        const latestPv: any = await PageViewModel.findOne({
          sessionId: params.sessionId,
          url: params.pageUrl.split('?')[0],
        })
          .sort({ enteredAt: -1 })
          .lean();
        if (latestPv) {
          await PageViewModel.updateOne(
            { id: latestPv.id },
            { $inc: { durationSeconds: delta }, $set: { exitedAt: now } }
          );
        }
      }
    }

    if (params.ended) {
      await this.trackEvent({
        visitorId: params.visitorId,
        sessionId: params.sessionId,
        userId: sessionDoc.userId,
        userRole: sessionDoc.userRole,
        eventType: 'session_end',
        eventCategory: 'SESSION',
        pageUrl: params.pageUrl || sessionDoc.exitPage,
        metadata: { durationSeconds: totalSessDur },
      });
    }
  }

  async trackEvent(params: {
    visitorId?: string;
    sessionId?: string;
    userId?: string;
    userRole?: string;
    eventType: string;
    eventCategory?: string;
    pageUrl?: string;
    targetId?: string;
    targetLabel?: string;
    metadata?: Record<string, any>;
    idempotencyKey?: string;
  }) {
    try {
      if (params.idempotencyKey) {
        const exists = await AnalyticsEventModel.findOne({
          idempotencyKey: params.idempotencyKey,
        }).lean();
        if (exists) return exists;
      }

      const cleanMeta = sanitizeMetadata(params.metadata || {});
      const doc = await AnalyticsEventModel.create({
        id: `evt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        visitorId: params.visitorId || undefined,
        sessionId: params.sessionId || undefined,
        userId: params.userId || undefined,
        userRole: params.userRole || undefined,
        eventType: params.eventType,
        eventCategory: params.eventCategory || 'ENGAGEMENT',
        pageUrl: (params.pageUrl || '').split('?')[0].slice(0, 240),
        targetId: params.targetId || undefined,
        targetLabel: (params.targetLabel || '').slice(0, 160),
        metadata: cleanMeta,
        ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
      });

      if (params.visitorId) {
        if (params.eventType === 'signup_started') {
          await VisitorModel.updateOne(
            { visitorId: params.visitorId, registrationStatus: 'ANONYMOUS' },
            { $set: { registrationStatus: 'STARTED' } }
          );
        } else if (params.eventType === 'signup_completed') {
          await VisitorModel.updateOne(
            { visitorId: params.visitorId },
            {
              $set: {
                registrationStatus: 'COMPLETED',
                visitorType: 'REGISTERED',
                ...(params.userId ? { linkedUserId: params.userId, linkedUserRole: params.userRole } : {}),
              },
            }
          );
        } else if (params.eventType === 'email_verified' || params.eventType === 'phone_verified') {
          await VisitorModel.updateOne(
            { visitorId: params.visitorId },
            { $set: { registrationStatus: 'VERIFIED' } }
          );
        }
      }

      return doc;
    } catch (err: any) {
      if (err?.code !== 11000) {
        console.warn('[Analytics] trackEvent notice:', err?.message);
      }
      return null;
    }
  }

  async linkVisitorToUser(visitorId: string | undefined, userId: string, userRole: string) {
    if (!visitorId || !userId) return;
    try {
      const visitor: any = await VisitorModel.findOne({ visitorId }).lean();
      if (!visitor || visitor.consentGiven === false || visitor.anonymized) return;

      await VisitorModel.updateOne(
        { visitorId },
        {
          $set: {
            linkedUserId: userId,
            linkedUserRole: userRole,
            visitorType: 'REGISTERED',
            registrationStatus: visitor.registrationStatus === 'VERIFIED' ? 'VERIFIED' : 'COMPLETED',
          },
        }
      );

      await VisitorSessionModel.updateMany(
        { visitorId, $or: [{ userId: { $exists: false } }, { userId: null }, { userId: '' }] },
        { $set: { userId, userRole } }
      );
    } catch (err: any) {
      console.warn('[Analytics] linkVisitorToUser notice:', err?.message);
    }
  }

  async recordUserActivity(params: {
    userId: string;
    userRole: string;
    actorName?: string;
    actionType: string;
    category?: string;
    title: string;
    description?: string;
    targetType?: string;
    targetId?: string;
    pageUrl?: string;
    metadata?: Record<string, any>;
  }) {
    try {
      if (!params.userId) return null;
      return await UserActivityModel.create({
        id: `uact-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        userId: params.userId,
        userRole: params.userRole || 'TEACHER',
        actorName: (params.actorName || '').slice(0, 120),
        actionType: params.actionType,
        category: params.category || 'ACCOUNT',
        title: params.title.slice(0, 160),
        description: (params.description || '').slice(0, 400),
        targetType: params.targetType || '',
        targetId: params.targetId || '',
        pageUrl: (params.pageUrl || '').slice(0, 240),
        metadata: sanitizeMetadata(params.metadata || {}),
      });
    } catch (err: any) {
      console.warn('[Analytics] recordUserActivity notice:', err?.message);
      return null;
    }
  }

  async recordLoginAttempt(params: {
    userId?: string;
    userName?: string;
    userEmail: string;
    userRole?: string;
    result: 'SUCCESS' | 'FAILED';
    failureReason?: string;
    sessionId?: string;
    req?: Request;
  }) {
    try {
      const ipAddress = extractClientIp(params.req);
      const ua = parseUserAgent(params.req?.headers['user-agent'] as string);
      const location = extractApproximateLocation(params.req);

      let isSuspicious = false;
      if (params.result === 'FAILED') {
        const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
        const recentFails = await LoginHistoryModel.countDocuments({
          result: 'FAILED',
          loginAt: { $gte: fifteenMinsAgo },
          $or: [{ userEmail: params.userEmail.toLowerCase() }, { ipAddress }],
        });
        if (recentFails >= 2) {
          isSuspicious = true;
        }
      }

      const record = await LoginHistoryModel.create({
        id: `lgn-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        userId: params.userId || undefined,
        userName: (params.userName || '').slice(0, 120),
        userEmail: params.userEmail.toLowerCase().slice(0, 160),
        userRole: params.userRole || 'UNKNOWN',
        loginAt: new Date(),
        sessionId: params.sessionId || undefined,
        deviceType: ua.deviceType,
        browser: ua.browser,
        os: ua.os,
        location,
        ipAddress,
        result: params.result,
        failureReason: (params.failureReason || '').slice(0, 200),
        sessionStatus: params.result === 'SUCCESS' ? 'ACTIVE' : 'FAILED',
        isSuspicious,
      });

      if (params.result === 'SUCCESS' && params.userId) {
        await UserModel.updateOne(
          { id: params.userId },
          { $set: { lastLoginAt: new Date() } }
        ).catch(() => {});
        await this.recordUserActivity({
          userId: params.userId,
          userRole: params.userRole || 'TEACHER',
          actorName: params.userName,
          actionType: 'LOGIN_SUCCESS',
          category: 'AUTH',
          title: 'Signed in to SikshaHub',
          description: `Logged in via ${ua.browser} on ${ua.os} (${ua.deviceType})`,
          metadata: { deviceType: ua.deviceType, browser: ua.browser, os: ua.os },
        });
      }

      return record;
    } catch (err: any) {
      console.warn('[Analytics] recordLoginAttempt notice:', err?.message);
      return null;
    }
  }

  async recordLogout(params: { userId: string; userRole?: string; sessionId?: string }) {
    try {
      const now = new Date();
      const latestLogin: any = await LoginHistoryModel.findOne({
        userId: params.userId,
        result: 'SUCCESS',
        sessionStatus: 'ACTIVE',
      }).sort({ loginAt: -1 });

      if (latestLogin) {
        const dur = Math.max(
          1,
          Math.round((now.getTime() - new Date(latestLogin.loginAt).getTime()) / 1000)
        );
        await LoginHistoryModel.updateOne(
          { id: latestLogin.id },
          {
            $set: {
              logoutAt: now,
              sessionDurationSeconds: dur,
              sessionStatus: 'ENDED',
            },
          }
        );
      }

      await this.recordUserActivity({
        userId: params.userId,
        userRole: params.userRole || 'TEACHER',
        actionType: 'LOGOUT',
        category: 'AUTH',
        title: 'Signed out',
        description: 'User ended authenticated session',
      });
    } catch (err: any) {
      console.warn('[Analytics] recordLogout notice:', err?.message);
    }
  }

  async recordAdminAudit(params: {
    req?: Request;
    adminId?: string;
    adminName?: string;
    adminEmail?: string;
    adminRole?: string;
    action: string;
    resourceType: string;
    resourceId: string;
    result?: 'SUCCESS' | 'FAILED';
    details?: Record<string, any>;
  }) {
    try {
      const actorId = params.adminId || params.req?.user?.id || 'system';
      const actorName = params.adminName || params.req?.user?.fullName || 'Super Admin';
      const actorEmail = params.adminEmail || params.req?.user?.email || 'system@sikchakhub.ai';
      const actorRole = params.adminRole || params.req?.user?.role || 'ADMIN';

      await AuditLogModel.create({
        id: `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        userId: actorId,
        userEmail: actorEmail,
        adminName: actorName,
        adminRole: actorRole,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        ipAddress: extractClientIp(params.req),
        userAgent: String(params.req?.headers['user-agent'] || 'unknown').slice(0, 240),
        result: params.result || 'SUCCESS',
        details: sanitizeMetadata(params.details || {}),
      });
    } catch (err: any) {
      console.warn('[Analytics] recordAdminAudit notice:', err?.message);
    }
  }

  // =========================================================================
  // ADMIN ANALYTICS AGGREGATION QUERIES (100% REAL DATABASE DATA)
  // =========================================================================

  async getOverviewDashboard(filters: AnalyticsFilterParams) {
    const { start, end, prevStart, prevEnd } = resolveDateRange(filters);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const activeThreshold = new Date(Date.now() - ACTIVE_NOW_MS);

    const sessionBaseMatch: Record<string, any> = { startedAt: { $gte: start, $lte: end } };
    const prevSessionMatch: Record<string, any> = { startedAt: { $gte: prevStart, $lte: prevEnd } };

    if (filters.deviceType && filters.deviceType !== 'ALL') {
      sessionBaseMatch.deviceType = filters.deviceType;
      prevSessionMatch.deviceType = filters.deviceType;
    }
    if (filters.trafficSource && filters.trafficSource !== 'ALL') {
      sessionBaseMatch.trafficSource = filters.trafficSource;
      prevSessionMatch.trafficSource = filters.trafficSource;
    }

    const [
      totalSessions,
      prevTotalSessions,
      uniqueVisitorIds,
      prevUniqueVisitorIds,
      returningVisitors,
      prevReturningVisitors,
      newVisitorsToday,
      activeVisitorsNow,
      totalPageViews,
      prevPageViews,
      sessionStatsAgg,
      prevSessionStatsAgg,
      totalRegisteredInRange,
      prevRegisteredInRange,
      totalRegisteredUsersAll,
    ] = await Promise.all([
      VisitorSessionModel.countDocuments(sessionBaseMatch),
      VisitorSessionModel.countDocuments(prevSessionMatch),
      VisitorSessionModel.distinct('visitorId', sessionBaseMatch),
      VisitorSessionModel.distinct('visitorId', prevSessionMatch),
      VisitorModel.countDocuments({
        lastVisitAt: { $gte: start, $lte: end },
        totalSessions: { $gte: 2 },
      }),
      VisitorModel.countDocuments({
        lastVisitAt: { $gte: prevStart, $lte: prevEnd },
        totalSessions: { $gte: 2 },
      }),
      VisitorModel.countDocuments({ firstVisitAt: { $gte: todayStart } }),
      VisitorSessionModel.countDocuments({ lastActivityAt: { $gte: activeThreshold }, isActive: true }),
      PageViewModel.countDocuments({ enteredAt: { $gte: start, $lte: end } }),
      PageViewModel.countDocuments({ enteredAt: { $gte: prevStart, $lte: prevEnd } }),
      VisitorSessionModel.aggregate([
        { $match: sessionBaseMatch },
        {
          $group: {
            _id: null,
            avgDuration: { $avg: '$durationSeconds' },
            bounces: { $sum: { $cond: ['$isBounce', 1, 0] } },
          },
        },
      ]),
      VisitorSessionModel.aggregate([
        { $match: prevSessionMatch },
        {
          $group: {
            _id: null,
            avgDuration: { $avg: '$durationSeconds' },
            bounces: { $sum: { $cond: ['$isBounce', 1, 0] } },
          },
        },
      ]),
      UserModel.countDocuments({
        role: { $in: ['TEACHER', 'EMPLOYER'] },
        importedByAdmin: { $ne: true },
        createdAt: { $gte: start, $lte: end },
      }),
      UserModel.countDocuments({
        role: { $in: ['TEACHER', 'EMPLOYER'] },
        importedByAdmin: { $ne: true },
        createdAt: { $gte: prevStart, $lte: prevEnd },
      }),
      UserModel.countDocuments({ role: { $in: ['TEACHER', 'EMPLOYER'] } }),
    ]);

    const totalVisitors = await VisitorModel.countDocuments({
      lastVisitAt: { $gte: start, $lte: end },
    });
    const prevTotalVisitors = await VisitorModel.countDocuments({
      lastVisitAt: { $gte: prevStart, $lte: prevEnd },
    });
    const uniqueVisitors = Math.max(uniqueVisitorIds.length, totalVisitors);
    const prevUniqueVisitors = Math.max(prevUniqueVisitorIds.length, prevTotalVisitors);
    const convertedVisitorsCount = await VisitorModel.countDocuments({
      lastVisitAt: { $gte: start, $lte: end },
      $or: [
        { linkedUserId: { $exists: true, $ne: null } },
        { registrationStatus: { $in: ['COMPLETED', 'VERIFIED'] } },
      ],
    });

    const avgSessionDuration = Math.round(sessionStatsAgg[0]?.avgDuration || 0);
    const prevAvgSessionDuration = Math.round(prevSessionStatsAgg[0]?.avgDuration || 0);
    const bounceRate =
      totalSessions > 0 ? Number((((sessionStatsAgg[0]?.bounces || 0) / totalSessions) * 100).toFixed(1)) : 0;
    const prevBounceRate =
      prevTotalSessions > 0
        ? Number((((prevSessionStatsAgg[0]?.bounces || 0) / prevTotalSessions) * 100).toFixed(1))
        : 0;

    const convertedDenominator = Math.max(1, uniqueVisitors);
    const effectiveConverted = Math.min(uniqueVisitors, Math.max(convertedVisitorsCount, totalRegisteredInRange));
    const conversionRate =
      uniqueVisitors > 0 ? Math.min(100, Number(((effectiveConverted / convertedDenominator) * 100).toFixed(1))) : 0;
    const prevConversionRate =
      prevUniqueVisitors > 0
        ? Math.min(100, Number(((Math.min(prevUniqueVisitors, prevRegisteredInRange) / prevUniqueVisitors) * 100).toFixed(1)))
        : 0;

    // Growth Time Series (daily / weekly / monthly)
    const gran = filters.granularity || 'daily';
    const dateFormat = gran === 'monthly' ? '%Y-%m' : gran === 'weekly' ? '%Y-W%V' : '%Y-%m-%d';

    const [sessionGrowth, pvGrowth, trafficOverview, deviceBreakdown, browserBreakdown, osBreakdown, geoCountries, geoStates, geoCities, topPages] =
      await Promise.all([
        VisitorSessionModel.aggregate([
          { $match: sessionBaseMatch },
          {
            $group: {
              _id: { $dateToString: { format: dateFormat, date: '$startedAt' } },
              sessions: { $sum: 1 },
              visitorsSet: { $addToSet: '$visitorId' },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        PageViewModel.aggregate([
          { $match: { enteredAt: { $gte: start, $lte: end } } },
          {
            $group: {
              _id: { $dateToString: { format: dateFormat, date: '$enteredAt' } },
              pageViews: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        VisitorSessionModel.aggregate([
          { $match: sessionBaseMatch },
          { $group: { _id: '$trafficSource', value: { $sum: 1 }, visitors: { $addToSet: '$visitorId' } } },
          { $sort: { value: -1 } },
        ]),
        VisitorSessionModel.aggregate([
          { $match: sessionBaseMatch },
          { $group: { _id: '$deviceType', value: { $sum: 1 } } },
          { $sort: { value: -1 } },
        ]),
        VisitorSessionModel.aggregate([
          { $match: sessionBaseMatch },
          { $group: { _id: '$browser', value: { $sum: 1 } } },
          { $sort: { value: -1 } },
        ]),
        VisitorSessionModel.aggregate([
          { $match: sessionBaseMatch },
          { $group: { _id: '$os', value: { $sum: 1 } } },
          { $sort: { value: -1 } },
        ]),
        VisitorModel.aggregate([
          { $match: { lastVisitAt: { $gte: start, $lte: end } } },
          { $group: { _id: '$location.country', visitors: { $sum: 1 } } },
          { $sort: { visitors: -1 } },
          { $limit: 10 },
        ]),
        VisitorModel.aggregate([
          { $match: { lastVisitAt: { $gte: start, $lte: end } } },
          { $group: { _id: '$location.state', visitors: { $sum: 1 } } },
          { $sort: { visitors: -1 } },
          { $limit: 10 },
        ]),
        VisitorModel.aggregate([
          { $match: { lastVisitAt: { $gte: start, $lte: end } } },
          { $group: { _id: '$location.city', visitors: { $sum: 1 } } },
          { $sort: { visitors: -1 } },
          { $limit: 10 },
        ]),
        PageViewModel.aggregate([
          { $match: { enteredAt: { $gte: start, $lte: end } } },
          {
            $group: {
              _id: '$url',
              title: { $last: '$title' },
              totalViews: { $sum: 1 },
              uniqueSet: { $addToSet: '$visitorId' },
              avgTimeSpent: { $avg: '$durationSeconds' },
              exits: { $sum: { $cond: ['$isExit', 1, 0] } },
            },
          },
          { $sort: { totalViews: -1 } },
          { $limit: 15 },
        ]),
      ]);

    const pvMap = new Map<string, number>(pvGrowth.map((p: any) => [p._id, p.pageViews]));
    const growthSeries = sessionGrowth.map((g: any) => ({
      date: g._id,
      visitors: g.visitorsSet?.length || 0,
      uniqueVisitors: g.visitorsSet?.length || 0,
      returningVisitors: returningVisitors > 0 ? Math.min(g.visitorsSet?.length || 0, returningVisitors) : 0,
      sessions: g.sessions || 0,
      pageViews: pvMap.get(g._id) || 0,
    }));

    // Registration Conversion Funnel (Real recorded events + verified DB states)
    const funnel = await this.computeConversionFunnel(start, end);

    return {
      dateRange: { start, end },
      kpis: {
        totalVisitors: {
          value: totalVisitors,
          previous: prevTotalVisitors,
          deltaPct: pctDelta(totalVisitors, prevTotalVisitors),
          trend: growthSeries.slice(-7).map((d) => d.visitors),
        },
        uniqueVisitors: {
          value: uniqueVisitors,
          previous: prevUniqueVisitors,
          deltaPct: pctDelta(uniqueVisitors, prevUniqueVisitors),
          trend: growthSeries.slice(-7).map((d) => d.uniqueVisitors),
        },
        returningVisitors: {
          value: returningVisitors,
          previous: prevReturningVisitors,
          deltaPct: pctDelta(returningVisitors, prevReturningVisitors),
          trend: growthSeries.slice(-7).map((d) => d.returningVisitors),
        },
        newVisitorsToday: {
          value: newVisitorsToday,
          previous: 0,
          deltaPct: 0,
          trend: growthSeries.slice(-7).map((d) => d.visitors),
        },
        activeVisitorsNow: {
          value: activeVisitorsNow,
          previous: activeVisitorsNow,
          deltaPct: 0,
          trend: [activeVisitorsNow],
        },
        totalPageViews: {
          value: totalPageViews,
          previous: prevPageViews,
          deltaPct: pctDelta(totalPageViews, prevPageViews),
          trend: growthSeries.slice(-7).map((d) => d.pageViews),
        },
        totalSessions: {
          value: totalSessions,
          previous: prevTotalSessions,
          deltaPct: pctDelta(totalSessions, prevTotalSessions),
          trend: growthSeries.slice(-7).map((d) => d.sessions),
        },
        avgSessionDuration: {
          value: avgSessionDuration,
          previous: prevAvgSessionDuration,
          deltaPct: pctDelta(avgSessionDuration, prevAvgSessionDuration),
          trend: [],
        },
        bounceRate: {
          value: bounceRate,
          previous: prevBounceRate,
          deltaPct: pctDelta(bounceRate, prevBounceRate),
          trend: [],
        },
        totalRegisteredUsers: {
          value: totalRegisteredUsersAll,
          previous: prevRegisteredInRange,
          deltaPct: pctDelta(totalRegisteredInRange, prevRegisteredInRange),
          trend: [],
        },
        conversionRate: {
          value: conversionRate,
          previous: prevConversionRate,
          deltaPct: pctDelta(conversionRate, prevConversionRate),
          trend: [],
        },
      },
      growthSeries,
      trafficOverview: trafficOverview.map((t: any) => ({
        source: t._id || 'DIRECT',
        sessions: t.value,
        uniqueVisitors: t.visitors?.length || 0,
      })),
      devices: {
        deviceTypes: deviceBreakdown.map((d: any) => ({ name: d._id || 'DESKTOP', value: d.value })),
        browsers: browserBreakdown.map((b: any) => ({ name: b._id || 'Other', value: b.value })),
        operatingSystems: osBreakdown.map((o: any) => ({ name: o._id || 'Other', value: o.value })),
      },
      geography: {
        countries: geoCountries.map((c: any) => ({ name: c._id || 'Unknown', visitors: c.visitors })),
        states: geoStates.map((s: any) => ({ name: s._id || 'Unknown', visitors: s.visitors })),
        cities: geoCities.map((c: any) => ({ name: c._id || 'Unknown', visitors: c.visitors })),
      },
      mostVisitedPages: topPages.map((p: any) => ({
        url: p._id,
        title: p.title || p._id,
        totalViews: p.totalViews,
        uniqueVisitors: p.uniqueSet?.length || 0,
        avgTimeSpentSeconds: Math.round(p.avgTimeSpent || 0),
        exitRate: p.totalViews > 0 ? Number(((p.exits / p.totalViews) * 100).toFixed(1)) : 0,
      })),
      funnel,
    };
  }

  private async computeConversionFunnel(start: Date, end: Date) {
    const [
      websiteVisitors,
      signupPageVisits,
      regStartedSeeker,
      regStartedPoster,
      regCompletedSeeker,
      regCompletedPoster,
      verifiedSeeker,
      verifiedPoster,
      firstLoginSeeker,
      firstLoginPoster,
      appliedCount,
      postedCount,
    ] = await Promise.all([
      VisitorSessionModel.distinct('visitorId', { startedAt: { $gte: start, $lte: end } }),
      PageViewModel.distinct('visitorId', {
        url: { $in: ['/signup', '/register', '/auth'] },
        enteredAt: { $gte: start, $lte: end },
      }),
      AnalyticsEventModel.countDocuments({
        eventType: 'signup_started',
        userRole: { $in: ['TEACHER', undefined, null] },
        createdAt: { $gte: start, $lte: end },
      }),
      AnalyticsEventModel.countDocuments({
        eventType: 'signup_started',
        userRole: 'EMPLOYER',
        createdAt: { $gte: start, $lte: end },
      }),
      UserModel.countDocuments({ role: 'TEACHER', importedByAdmin: { $ne: true }, createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({ role: 'EMPLOYER', importedByAdmin: { $ne: true }, createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({
        role: 'TEACHER',
        importedByAdmin: { $ne: true },
        createdAt: { $gte: start, $lte: end },
        $or: [{ isVerified: true }, { emailVerified: true }, { phoneVerified: true }],
      }),
      UserModel.countDocuments({
        role: 'EMPLOYER',
        importedByAdmin: { $ne: true },
        createdAt: { $gte: start, $lte: end },
        $or: [{ isVerified: true }, { emailVerified: true }, { phoneVerified: true }],
      }),
      LoginHistoryModel.distinct('userId', {
        result: 'SUCCESS',
        userRole: 'TEACHER',
        loginAt: { $gte: start, $lte: end },
      }),
      LoginHistoryModel.distinct('userId', {
        result: 'SUCCESS',
        userRole: 'EMPLOYER',
        loginAt: { $gte: start, $lte: end },
      }),
      JobApplicationModel.distinct('teacherId', { createdAt: { $gte: start, $lte: end } }),
      JobVacancyModel.distinct('postedBy', { createdAt: { $gte: start, $lte: end } }),
    ]);

    const buildStages = (counts: Array<{ stage: string; count: number }>) => {
      const top = Math.max(1, counts[0].count);
      return counts.map((item, idx) => {
        const prev = idx === 0 ? item.count : Math.max(1, counts[idx - 1].count);
        const convFromPrev = idx === 0 ? 100 : Number(((item.count / prev) * 100).toFixed(1));
        const convOverall = Number(((item.count / top) * 100).toFixed(1));
        return {
          stage: item.stage,
          count: item.count,
          conversionRatePct: Math.min(100, convOverall),
          stepConversionPct: Math.min(100, convFromPrev),
          dropOffPct: idx === 0 ? 0 : Math.max(0, Number((100 - convFromPrev).toFixed(1))),
          dropOffCount: idx === 0 ? 0 : Math.max(0, counts[idx - 1].count - item.count),
        };
      });
    };

    const totalVisitors = websiteVisitors.length;
    const signupVisits = signupPageVisits.length;

    return {
      jobSeekers: buildStages([
        { stage: 'Website Visitors', count: totalVisitors },
        { stage: 'Signup Page Visits', count: signupVisits },
        { stage: 'Registration Started', count: regStartedSeeker },
        { stage: 'Registration Completed', count: regCompletedSeeker },
        { stage: 'Email / Phone Verified', count: verifiedSeeker },
        { stage: 'First Login', count: firstLoginSeeker.length },
        { stage: 'Applied for Job', count: appliedCount.length },
      ]),
      jobPosters: buildStages([
        { stage: 'Website Visitors', count: totalVisitors },
        { stage: 'Signup Page Visits', count: signupVisits },
        { stage: 'Registration Started', count: regStartedPoster },
        { stage: 'Registration Completed', count: regCompletedPoster },
        { stage: 'Email / Phone Verified', count: verifiedPoster },
        { stage: 'First Login', count: firstLoginPoster.length },
        { stage: 'Posted a Job', count: postedCount.length },
      ]),
    };
  }

  async getVisitorHistory(filters: AnalyticsFilterParams) {
    const { start, end } = resolveDateRange(filters);
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
    const query: Record<string, any> = {
      lastVisitAt: { $gte: start, $lte: end },
    };

    if (filters.visitorType && filters.visitorType !== 'ALL') query.visitorType = filters.visitorType;
    if (filters.deviceType && filters.deviceType !== 'ALL') query.deviceType = filters.deviceType;
    if (filters.trafficSource && filters.trafficSource !== 'ALL') query.trafficSource = filters.trafficSource;
    if (filters.registrationStatus && filters.registrationStatus !== 'ALL') {
      query.registrationStatus = filters.registrationStatus;
    }
    if (filters.location && filters.location.trim()) {
      const rx = new RegExp(filters.location.trim(), 'i');
      query.$or = [{ 'location.city': rx }, { 'location.state': rx }, { 'location.country': rx }];
    }
    if (filters.search && filters.search.trim()) {
      const rx = new RegExp(filters.search.trim(), 'i');
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { visitorId: rx },
          { landingPage: rx },
          { browser: rx },
          { os: rx },
          { 'location.city': rx },
        ],
      });
    }

    const sortField = filters.sortBy || 'lastVisitAt';
    const sortDir = filters.sortOrder === 'asc' ? 1 : -1;

    const [total, items] = await Promise.all([
      VisitorModel.countDocuments(query),
      VisitorModel.find(query)
        .sort({ [sortField]: sortDir })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    return { total, page, limit, pages: Math.ceil(total / limit), items };
  }

  async getVisitorDetail(visitorId: string) {
    const visitor = await VisitorModel.findOne({ visitorId }).lean();
    if (!visitor) return null;

    const [sessions, pageViews, events] = await Promise.all([
      VisitorSessionModel.find({ visitorId }).sort({ startedAt: -1 }).limit(25).lean(),
      PageViewModel.find({ visitorId }).sort({ enteredAt: 1 }).limit(150).lean(),
      AnalyticsEventModel.find({ visitorId }).sort({ createdAt: 1 }).limit(200).lean(),
    ]);

    const journey = events.map((ev: any) => ({
      id: ev.id,
      timestamp: ev.createdAt,
      eventType: ev.eventType,
      category: ev.eventCategory,
      pageUrl: ev.pageUrl,
      label: ev.targetLabel || ev.eventType.replace(/_/g, ' '),
      metadata: sanitizeMetadata(ev.metadata),
    }));

    return { visitor, sessions, pageViews, journey };
  }

  async getUserActivityList(filters: AnalyticsFilterParams) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 20));
    const userQuery: Record<string, any> = {};

    if (filters.role && filters.role !== 'ALL') {
      userQuery.role = filters.role;
    }
    if (filters.search && filters.search.trim()) {
      const rx = new RegExp(filters.search.trim(), 'i');
      userQuery.$or = [{ fullName: rx }, { email: rx }, { phone: rx }, { id: rx }];
    }

    const [total, users] = await Promise.all([
      UserModel.countDocuments(userQuery),
      UserModel.find(userQuery)
        .select('id fullName email phone role status isBlocked verificationStatus createdAt lastLoginAt')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const userIds = users.map((u: any) => u.id);

    const [sessionCounts, appCounts, jobCounts, teacherProfiles, latestActivities] = await Promise.all([
      VisitorSessionModel.aggregate([
        { $match: { userId: { $in: userIds } } },
        { $group: { _id: '$userId', sessions: { $sum: 1 }, pageViews: { $sum: '$pageViewCount' }, lastActive: { $max: '$lastActivityAt' } } },
      ]),
      JobApplicationModel.aggregate([
        { $match: { teacherId: { $in: userIds } } },
        { $group: { _id: '$teacherId', count: { $sum: 1 } } },
      ]),
      JobVacancyModel.aggregate([
        { $match: { postedBy: { $in: userIds } } },
        { $group: { _id: '$postedBy', count: { $sum: 1 } } },
      ]),
      TeacherProfileModel.find({ userId: { $in: userIds } })
        .select('userId profileCompletionScore')
        .lean(),
      UserActivityModel.aggregate([
        { $match: { userId: { $in: userIds } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$userId', lastActivityAt: { $first: '$createdAt' }, totalActivities: { $sum: 1 } } },
      ]),
    ]);

    const loginLastMap = new Map<string, Date>();
    const recentLogins: any[] = await LoginHistoryModel.aggregate([
      { $match: { userId: { $in: userIds }, result: 'SUCCESS' } },
      { $sort: { loginAt: -1 } },
      { $group: { _id: '$userId', lastLoginAt: { $first: '$loginAt' } } },
    ]);
    for (const l of recentLogins) loginLastMap.set(l._id, l.lastLoginAt);

    const sessMap = new Map(sessionCounts.map((s: any) => [s._id, s]));
    const appMap = new Map(appCounts.map((a: any) => [a._id, a.count]));
    const jobMap = new Map(jobCounts.map((j: any) => [j._id, j.count]));
    const profMap = new Map(teacherProfiles.map((p: any) => [p.userId, p.profileCompletionScore || 0]));
    const actMap = new Map(latestActivities.map((a: any) => [a._id, a]));

    const items = users.map((u: any) => {
      const s: any = sessMap.get(u.id);
      const act: any = actMap.get(u.id);
      const resolvedLogin = u.lastLoginAt || loginLastMap.get(u.id) || null;
      return {
        userId: u.id,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone || '—',
        role: u.role,
        registrationDate: u.createdAt,
        lastLogin: resolvedLogin,
        lastActive: act?.lastActivityAt || s?.lastActive || resolvedLogin || u.updatedAt || u.createdAt,
        totalSessions: s?.sessions || 0,
        pagesVisited: s?.pageViews || 0,
        totalApplications: appMap.get(u.id) || 0,
        jobsPosted: jobMap.get(u.id) || 0,
        profileCompletion: u.role === 'TEACHER' ? profMap.get(u.id) || 0 : null,
        accountStatus: u.isBlocked ? 'BLOCKED' : u.status || 'ACTIVE',
        totalRecordedEvents: act?.totalActivities || 0,
      };
    });

    return { total, page, limit, pages: Math.ceil(total / limit), items };
  }

  async getUserActivityDetail(userId: string) {
    const user: any = await UserModel.findOne({ id: userId })
      .select('id fullName email phone role status isBlocked verificationStatus emailVerified phoneVerified emailVerifiedAt phoneVerifiedAt createdAt updatedAt lastLoginAt')
      .lean();
    if (!user) return null;

    const [activities, logins, sessions, events, applications, jobs, interviews, institution, teacherProfile, auditActions] = await Promise.all([
      UserActivityModel.find({ userId }).sort({ createdAt: -1 }).limit(150).lean(),
      LoginHistoryModel.find({ userId }).sort({ loginAt: -1 }).limit(30).lean(),
      VisitorSessionModel.find({ userId }).sort({ startedAt: -1 }).limit(30).lean(),
      AnalyticsEventModel.find({ userId }).sort({ createdAt: -1 }).limit(100).lean(),
      user.role === 'TEACHER'
        ? JobApplicationModel.find({ teacherId: userId }).sort({ createdAt: -1 }).limit(30).lean()
        : Promise.resolve([]),
      user.role === 'EMPLOYER'
        ? JobVacancyModel.find({ postedBy: userId }).sort({ createdAt: -1 }).limit(30).lean()
        : Promise.resolve([]),
      InterviewModel.find({ $or: [{ teacherId: userId }, { institutionId: userId }] })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      user.role === 'EMPLOYER' ? InstitutionModel.findOne({ ownerId: userId }).lean() : Promise.resolve(null),
      user.role === 'TEACHER' ? TeacherProfileModel.findOne({ userId }).lean() : Promise.resolve(null),
      AuditLogModel.find({ $or: [{ userId }, { resourceId: userId }] }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);

    // Merge recorded UserActivity events + real DB lifecycle milestones cleanly sorted newest-first
    const timeline: any[] = activities.map((a: any) => ({
      id: a.id,
      timestamp: a.createdAt,
      actionType: a.actionType,
      category: a.category,
      title: a.title,
      description: a.description,
      pageUrl: a.pageUrl,
    }));

    timeline.push({
      id: `created-${user.id}`,
      timestamp: user.createdAt,
      actionType: 'ACCOUNT_CREATED',
      category: 'ACCOUNT',
      title: `${user.role} Account Created`,
      description: `Registered email: ${user.email}`,
    });

    if (user.emailVerified) {
      timeline.push({
        id: `ev-${user.id}`,
        timestamp: user.emailVerifiedAt || user.updatedAt || user.createdAt,
        actionType: 'EMAIL_VERIFIED',
        category: 'VERIFICATION',
        title: 'Email Address Verified',
        description: user.email,
      });
    }

    if (user.phoneVerified) {
      timeline.push({
        id: `pv-${user.id}`,
        timestamp: user.phoneVerifiedAt || user.updatedAt || user.createdAt,
        actionType: 'MOBILE_VERIFIED',
        category: 'VERIFICATION',
        title: 'Mobile Number Verified',
        description: user.phone || 'Verified via SMS OTP',
      });
    }

    if ((teacherProfile as any)?.resumeUrl) {
      timeline.push({
        id: `cv-${user.id}`,
        timestamp: (teacherProfile as any).updatedAt || user.updatedAt,
        actionType: 'CV_UPLOADED',
        category: 'PROFILE',
        title: 'CV / Resume Uploaded',
        description: (teacherProfile as any).resumeFileName || 'PDF Resume attached',
      });
    }

    if (institution) {
      timeline.push({
        id: `inst-${(institution as any).id}`,
        timestamp: (institution as any).createdAt || user.createdAt,
        actionType: 'INSTITUTION_REGISTERED',
        category: 'INSTITUTION',
        title: `Institution Registered: ${(institution as any).name}`,
        description: `Status: ${(institution as any).verificationStatus}`,
      });
    }

    for (const app of applications as any[]) {
      timeline.push({
        id: `app-${app.id}`,
        timestamp: app.createdAt,
        actionType: 'JOB_APPLIED',
        category: 'APPLICATION',
        title: `Applied for Job (${app.stage || 'APPLIED'})`,
        description: `Job ID: ${app.jobId}`,
      });
    }

    for (const job of jobs as any[]) {
      timeline.push({
        id: `job-${job.id}`,
        timestamp: job.createdAt,
        actionType: 'JOB_CREATED',
        category: 'JOB',
        title: `Posted Job: ${job.title}`,
        description: `${job.city || 'India'} • Status: ${job.status}`,
      });
    }

    for (const iv of interviews as any[]) {
      timeline.push({
        id: `iv-${iv.id}`,
        timestamp: iv.createdAt,
        actionType: 'INTERVIEW_SCHEDULED',
        category: 'INTERVIEW',
        title: `Interview Scheduled (${iv.interviewType || 'ONLINE'})`,
        description: `Scheduled for ${iv.scheduledTime}`,
      });
    }

    for (const aud of auditActions as any[]) {
      timeline.push({
        id: `aud-${aud.id}`,
        timestamp: aud.createdAt,
        actionType: aud.action,
        category: 'AUDIT',
        title: aud.action.replace(/_/g, ' '),
        description: `${aud.resourceType || 'System'} • ${aud.resourceId || ''}`,
      });
    }

    timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      user,
      institution,
      logins,
      sessions,
      eventsCount: events.length,
      timeline: timeline.slice(0, 150),
    };
  }

  async getLoginHistory(filters: AnalyticsFilterParams) {
    const { start, end } = resolveDateRange(filters);
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 25));

    const query: Record<string, any> = { loginAt: { $gte: start, $lte: end } };
    if (filters.loginResult && filters.loginResult !== 'ALL') query.result = filters.loginResult;
    if (filters.role && filters.role !== 'ALL') query.userRole = filters.role;
    if (filters.deviceType && filters.deviceType !== 'ALL') query.deviceType = filters.deviceType;
    if (filters.search && filters.search.trim()) {
      const rx = new RegExp(filters.search.trim(), 'i');
      query.$or = [{ userName: rx }, { userEmail: rx }, { ipAddress: rx }, { browser: rx }];
    }

    const [total, items, suspiciousCount, failedCount, successCount] = await Promise.all([
      LoginHistoryModel.countDocuments(query),
      LoginHistoryModel.find(query).sort({ loginAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      LoginHistoryModel.countDocuments({ ...query, isSuspicious: true }),
      LoginHistoryModel.countDocuments({ ...query, result: 'FAILED' }),
      LoginHistoryModel.countDocuments({ ...query, result: 'SUCCESS' }),
    ]);

    return {
      summary: { total, successCount, failedCount, suspiciousCount },
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      items,
    };
  }

  async getRegistrationAnalytics(filters: AnalyticsFilterParams) {
    const { start, end } = resolveDateRange(filters);
    const gran = filters.granularity || 'daily';
    const dateFormat = gran === 'monthly' ? '%Y-%m' : gran === 'weekly' ? '%Y-W%V' : '%Y-%m-%d';

    const [
      totalSeekers,
      totalPosters,
      verifiedEmail,
      verifiedMobile,
      fullyVerified,
      pendingVerification,
      signupStartedCount,
      regTimeline,
      funnel,
    ] = await Promise.all([
      UserModel.countDocuments({ role: 'TEACHER', createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({ role: 'EMPLOYER', createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({ role: { $in: ['TEACHER', 'EMPLOYER'] }, emailVerified: true, createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({ role: { $in: ['TEACHER', 'EMPLOYER'] }, phoneVerified: true, createdAt: { $gte: start, $lte: end } }),
      UserModel.countDocuments({
        role: { $in: ['TEACHER', 'EMPLOYER'] },
        verificationStatus: 'FULLY_VERIFIED',
        createdAt: { $gte: start, $lte: end },
      }),
      UserModel.countDocuments({
        role: { $in: ['TEACHER', 'EMPLOYER'] },
        verificationStatus: { $ne: 'FULLY_VERIFIED' },
        createdAt: { $gte: start, $lte: end },
      }),
      AnalyticsEventModel.countDocuments({
        eventType: 'signup_started',
        createdAt: { $gte: start, $lte: end },
      }),
      UserModel.aggregate([
        { $match: { role: { $in: ['TEACHER', 'EMPLOYER'] }, createdAt: { $gte: start, $lte: end } } },
        {
          $group: {
            _id: { date: { $dateToString: { format: dateFormat, date: '$createdAt' } }, role: '$role' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]),
      this.computeConversionFunnel(start, end),
    ]);

    const totalCompleted = totalSeekers + totalPosters;
    const abandonedCount = Math.max(0, signupStartedCount - totalCompleted);
    const completionRatePct =
      signupStartedCount > 0 ? Math.min(100, Number(((totalCompleted / signupStartedCount) * 100).toFixed(1))) : totalCompleted > 0 ? 100 : 0;

    const timelineMap = new Map<string, { date: string; jobSeekers: number; jobPosters: number }>();
    for (const row of regTimeline as any[]) {
      const d = row._id.date;
      if (!timelineMap.has(d)) timelineMap.set(d, { date: d, jobSeekers: 0, jobPosters: 0 });
      const entry = timelineMap.get(d)!;
      if (row._id.role === 'TEACHER') entry.jobSeekers = row.count;
      else entry.jobPosters = row.count;
    }

    return {
      summary: {
        totalSeekers,
        totalPosters,
        totalCompleted,
        verifiedEmail,
        verifiedMobile,
        fullyVerified,
        pendingVerification,
        signupStartedCount,
        abandonedCount,
        completionRatePct,
      },
      timeline: Array.from(timelineMap.values()),
      funnel,
    };
  }

  async getEngagementAnalytics(filters: AnalyticsFilterParams) {
    const { start, end } = resolveDateRange(filters);
    const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalTeachers,
      activeTeachers,
      jobsViewedCount,
      applicationsSubmitted,
      shortlistedCount,
      completedProfiles,
      cvUploadedCount,
      returningTeachers,
      totalEmployers,
      activeInstitutions,
      totalJobsPosted,
      activeVacancies,
      paidSubscriptions,
      mostViewedJobEvents,
      topJobSubjects,
      topTeachingLevels,
      topLocations,
    ] = await Promise.all([
      UserModel.countDocuments({ role: 'TEACHER' }),
      UserModel.countDocuments({ role: 'TEACHER', lastLoginAt: { $gte: activeSince } }),
      AnalyticsEventModel.countDocuments({ eventType: 'job_viewed', createdAt: { $gte: start, $lte: end } }),
      JobApplicationModel.countDocuments({ createdAt: { $gte: start, $lte: end } }),
      JobApplicationModel.countDocuments({ stage: 'SHORTLISTED', createdAt: { $gte: start, $lte: end } }),
      TeacherProfileModel.countDocuments({ profileCompletionScore: { $gte: 70 } }),
      TeacherProfileModel.countDocuments({ resumeUrl: { $exists: true, $ne: '' } }),
      VisitorModel.countDocuments({ linkedUserRole: 'TEACHER', totalSessions: { $gte: 2 } }),
      UserModel.countDocuments({ role: 'EMPLOYER' }),
      InstitutionModel.countDocuments({ verificationStatus: 'VERIFIED' }),
      JobVacancyModel.countDocuments({ createdAt: { $gte: start, $lte: end } }),
      JobVacancyModel.countDocuments({ status: 'ACTIVE' }),
      SubscriptionModel.countDocuments({ plan: { $ne: 'FREE' }, status: 'ACTIVE' }),
      AnalyticsEventModel.aggregate([
        { $match: { eventType: 'job_viewed', targetId: { $exists: true, $ne: '' }, createdAt: { $gte: start, $lte: end } } },
        { $group: { _id: '$targetId', title: { $last: '$targetLabel' }, views: { $sum: 1 } } },
        { $sort: { views: -1 } },
        { $limit: 10 },
      ]),
      JobVacancyModel.aggregate([
        { $match: { subject: { $exists: true, $ne: '' } } },
        { $group: { _id: '$subject', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      JobVacancyModel.aggregate([
        { $match: { teachingLevel: { $exists: true, $ne: '' } } },
        { $group: { _id: '$teachingLevel', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      JobVacancyModel.aggregate([
        { $match: { city: { $exists: true, $ne: '' } } },
        { $group: { _id: '$city', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
    ]);

    return {
      jobSeekers: {
        total: totalTeachers,
        active: activeTeachers,
        inactive: Math.max(0, totalTeachers - activeTeachers),
        jobsViewed: jobsViewedCount,
        applicationsSubmitted,
        shortlistRatePct:
          applicationsSubmitted > 0 ? Number(((shortlistedCount / applicationsSubmitted) * 100).toFixed(1)) : 0,
        profileCompletionRatePct:
          totalTeachers > 0 ? Number(((completedProfiles / totalTeachers) * 100).toFixed(1)) : 0,
        cvUploadRatePct:
          totalTeachers > 0 ? Number(((cvUploadedCount / totalTeachers) * 100).toFixed(1)) : 0,
        returningUsers: returningTeachers,
      },
      jobPosters: {
        totalEmployers,
        activeInstitutions,
        totalJobsPosted,
        activeVacancies,
        totalApplicationsReceived: applicationsSubmitted,
        avgApplicantsPerJob:
          totalJobsPosted > 0 ? Number((applicationsSubmitted / totalJobsPosted).toFixed(1)) : 0,
        subscriptionConversionRatePct:
          totalEmployers > 0 ? Number(((paidSubscriptions / totalEmployers) * 100).toFixed(1)) : 0,
      },
      platform: {
        mostViewedJobs: mostViewedJobEvents.map((j: any) => ({ jobId: j._id, title: j.title || j._id, views: j.views })),
        popularSubjects: topJobSubjects.map((s: any) => ({ name: s._id, count: s.count })),
        popularLevels: topTeachingLevels.map((l: any) => ({ name: l._id, count: l.count })),
        popularLocations: topLocations.map((l: any) => ({ name: l._id, count: l.count })),
        applicationConversionPct:
          jobsViewedCount > 0 ? Number(((applicationsSubmitted / jobsViewedCount) * 100).toFixed(1)) : 0,
      },
    };
  }

  async getAuditLogs(filters: AnalyticsFilterParams) {
    const { start, end } = resolveDateRange(filters);
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 25));

    const query: Record<string, any> = { createdAt: { $gte: start, $lte: end } };
    if (filters.actionType && filters.actionType !== 'ALL') {
      query.action = filters.actionType;
    }
    if (filters.search && filters.search.trim()) {
      const rx = new RegExp(filters.search.trim(), 'i');
      query.$or = [
        { userEmail: rx },
        { adminName: rx },
        { action: rx },
        { resourceType: rx },
        { resourceId: rx },
        { ipAddress: rx },
      ];
    }

    const [total, items] = await Promise.all([
      AuditLogModel.countDocuments(query),
      AuditLogModel.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);

    return { total, page, limit, pages: Math.ceil(total / limit), items };
  }

  async anonymizeVisitorOrUser(params: { visitorId?: string; userId?: string }) {
    if (params.visitorId) {
      await VisitorModel.updateOne(
        { visitorId: params.visitorId },
        {
          $set: {
            anonymized: true,
            consentGiven: false,
            linkedUserId: null,
            linkedUserRole: null,
            location: { country: 'Redacted', state: 'Redacted', city: 'Redacted', isApproximate: true },
          },
        }
      );
    }
    if (params.userId) {
      await VisitorModel.updateMany(
        { linkedUserId: params.userId },
        { $set: { anonymized: true, linkedUserId: null, linkedUserRole: null } }
      );
      await UserActivityModel.updateMany(
        { userId: params.userId },
        { $set: { actorName: 'Anonymized User' } }
      );
    }
  }
}

export const analyticsService = new AnalyticsService();
