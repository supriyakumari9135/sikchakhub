import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnalyticsService,
  classifyTrafficSource,
  parseUserAgent,
  resolveDateRange,
  sanitizeMetadata,
} from '../src/services/analyticsService';
import {
  AnalyticsEventModel,
  AuditLogModel,
  LoginHistoryModel,
  PageViewModel,
  UserActivityModel,
  UserModel,
  VisitorModel,
  VisitorSessionModel,
} from '../src/db/mongodb';
import { requireRole } from '../src/middleware/authMiddleware';

test('1. User-Agent, Traffic Source, Date Preset & Metadata Sanitization', () => {
  const mobileUa = parseUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  );
  assert.equal(mobileUa.deviceType, 'MOBILE');
  assert.equal(mobileUa.browser, 'Safari');
  assert.equal(mobileUa.os, 'iOS');

  const desktopUa = parseUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  );
  assert.equal(desktopUa.deviceType, 'DESKTOP');
  assert.equal(desktopUa.browser, 'Chrome');
  assert.equal(desktopUa.os, 'Windows');

  assert.equal(classifyTrafficSource({}), 'DIRECT');
  assert.equal(classifyTrafficSource({ referrer: 'https://www.google.com/search?q=teachers' }), 'ORGANIC_SEARCH');
  assert.equal(classifyTrafficSource({ referrer: 'https://www.linkedin.com/feed' }), 'SOCIAL');
  assert.equal(classifyTrafficSource({ utmMedium: 'cpc', utmCampaign: 'hiring_2026' }), 'CAMPAIGN');
  assert.equal(classifyTrafficSource({ referrer: 'https://partner-school.edu/jobs' }), 'REFERRAL');

  const { start, end, prevStart, prevEnd } = resolveDateRange({ preset: 'last_7_days' });
  assert.ok(end > start);
  assert.ok(prevEnd < start);
  assert.ok(prevStart < prevEnd);

  const sanitized = sanitizeMetadata({
    jobId: 'job-123',
    password: 'secret',
    otp: '123456',
    token: 'jwt_abc',
    cvText: 'private resume text',
    city: 'Pune',
  });
  assert.equal(sanitized.jobId, 'job-123');
  assert.equal(sanitized.city, 'Pune');
  assert.equal('password' in sanitized, false);
  assert.equal('otp' in sanitized, false);
  assert.equal('token' in sanitized, false);
  assert.equal('cvText' in sanitized, false);
});

test('2. Anonymous Visitor Tracking, Session Creation & 5-Second Deduplication', async () => {
  const service = new AnalyticsService();
  const visitors = new Map<string, any>();
  const sessions = new Map<string, any>();
  const pageViews: any[] = [];
  const events: any[] = [];

  // Lightweight in-memory Mongoose model stubs
  const origVisitorFindOne = VisitorModel.findOne;
  const origVisitorCreate = VisitorModel.create;
  const origVisitorUpdateOne = VisitorModel.updateOne;
  const origSessFindOne = VisitorSessionModel.findOne;
  const origSessCreate = VisitorSessionModel.create;
  const origSessUpdateOne = VisitorSessionModel.updateOne;
  const origPvFindOne = PageViewModel.findOne;
  const origPvUpdateMany = PageViewModel.updateMany;
  const origPvCreate = PageViewModel.create;
  const origEvFindOne = AnalyticsEventModel.findOne;
  const origEvCreate = AnalyticsEventModel.create;

  (VisitorModel as any).findOne = async ({ visitorId }: any) => visitors.get(visitorId) || null;
  (VisitorModel as any).create = async (doc: any) => {
    visitors.set(doc.visitorId, { ...doc });
    return doc;
  };
  (VisitorModel as any).updateOne = async ({ visitorId }: any, update: any) => {
    const v = visitors.get(visitorId);
    if (v) {
      Object.assign(v, update.$set || {});
      if (update.$inc) {
        for (const [k, val] of Object.entries(update.$inc)) v[k] = (v[k] || 0) + Number(val);
      }
      if (update.$addToSet?.pagesVisited && !v.pagesVisited.includes(update.$addToSet.pagesVisited)) {
        v.pagesVisited.push(update.$addToSet.pagesVisited);
      }
    }
  };

  (VisitorSessionModel as any).findOne = (query: any) => {
    const found = sessions.get(query.sessionId) || null;
    return {
      ...found,
      lean: async () => found,
      then: (cb: any) => Promise.resolve(found).then(cb),
    };
  };
  (VisitorSessionModel as any).create = async (doc: any) => {
    sessions.set(doc.sessionId, { ...doc });
    return doc;
  };
  (VisitorSessionModel as any).updateOne = async ({ sessionId }: any, update: any) => {
    const s = sessions.get(sessionId);
    if (s && update.$set) Object.assign(s, update.$set);
  };

  (PageViewModel as any).findOne = ({ dedupeKey }: any) => ({
    lean: async () => pageViews.find((p) => p.dedupeKey === dedupeKey) || null,
  });
  (PageViewModel as any).updateMany = async () => {};
  (PageViewModel as any).create = async (doc: any) => {
    pageViews.push({ ...doc });
    return doc;
  };

  (AnalyticsEventModel as any).findOne = ({ idempotencyKey }: any) => ({
    lean: async () => events.find((e) => e.idempotencyKey === idempotencyKey) || null,
  });
  (AnalyticsEventModel as any).create = async (doc: any) => {
    events.push({ ...doc });
    return doc;
  };

  try {
    const first = await service.trackPageView({ url: '/jobs', title: 'Find Jobs' });
    assert.ok(first.visitorId.startsWith('vis_'));
    assert.ok(first.sessionId.startsWith('sess_'));
    assert.equal(first.deduplicated, false);
    assert.equal(pageViews.length, 1);

    // Immediate duplicate hit within 5 seconds must be deduplicated
    const dup = await service.trackPageView({
      visitorId: first.visitorId,
      sessionId: first.sessionId,
      url: '/jobs',
      title: 'Find Jobs',
    });
    assert.equal(dup.deduplicated, true);
    assert.equal(pageViews.length, 1);

    // Second distinct page removes bounce status
    const secondPage = await service.trackPageView({
      visitorId: first.visitorId,
      sessionId: first.sessionId,
      url: '/signup',
      title: 'Signup',
    });
    assert.equal(secondPage.deduplicated, false);
    assert.equal(sessions.get(first.sessionId).pageViewCount, 2);
    assert.equal(sessions.get(first.sessionId).isBounce, false);
  } finally {
    VisitorModel.findOne = origVisitorFindOne;
    VisitorModel.create = origVisitorCreate;
    VisitorModel.updateOne = origVisitorUpdateOne;
    VisitorSessionModel.findOne = origSessFindOne;
    VisitorSessionModel.create = origSessCreate;
    VisitorSessionModel.updateOne = origSessUpdateOne;
    PageViewModel.findOne = origPvFindOne;
    PageViewModel.updateMany = origPvUpdateMany;
    PageViewModel.create = origPvCreate;
    AnalyticsEventModel.findOne = origEvFindOne;
    AnalyticsEventModel.create = origEvCreate;
  }
});

test('3. Login History Suspicious Attempt Flagging & Logout Tracking', async () => {
  const service = new AnalyticsService();
  const logins: any[] = [];
  const activities: any[] = [];

  const origCount = LoginHistoryModel.countDocuments;
  const origCreate = LoginHistoryModel.create;
  const origFindOne = LoginHistoryModel.findOne;
  const origUpdateOne = LoginHistoryModel.updateOne;
  const origUserUpdate = UserModel.updateOne;
  const origActCreate = UserActivityModel.create;

  (LoginHistoryModel as any).countDocuments = async (query: any) => {
    const email = query?.$or?.[0]?.userEmail || query?.userEmail;
    return logins.filter((l) => l.result === query?.result && (!email || l.userEmail === email)).length;
  };
  (LoginHistoryModel as any).create = async (doc: any) => {
    logins.push({ ...doc });
    return doc;
  };
  (LoginHistoryModel as any).findOne = () => ({
    sort: async () => logins.find((l) => l.result === 'SUCCESS' && l.sessionStatus === 'ACTIVE') || null,
  });
  (LoginHistoryModel as any).updateOne = async ({ id }: any, update: any) => {
    const row = logins.find((l) => l.id === id);
    if (row && update.$set) Object.assign(row, update.$set);
  };
  (UserModel as any).updateOne = async () => {};
  (UserActivityModel as any).create = async (doc: any) => {
    activities.push(doc);
    return doc;
  };

  try {
    await service.recordLoginAttempt({ userEmail: 'test@example.com', result: 'FAILED', failureReason: 'Bad password' });
    await service.recordLoginAttempt({ userEmail: 'test@example.com', result: 'FAILED', failureReason: 'Bad password' });
    const third = await service.recordLoginAttempt({
      userEmail: 'test@example.com',
      result: 'FAILED',
      failureReason: 'Bad password',
    });
    assert.equal(third.isSuspicious, true);

    const ok = await service.recordLoginAttempt({
      userId: 'usr-1',
      userName: 'Teacher One',
      userEmail: 'teacher@example.com',
      userRole: 'TEACHER',
      result: 'SUCCESS',
    });
    assert.equal(ok.sessionStatus, 'ACTIVE');
    assert.equal(activities.length, 1);

    await service.recordLogout({ userId: 'usr-1', userRole: 'TEACHER' });
    const ended = logins.find((l) => l.userId === 'usr-1');
    assert.equal(ended.sessionStatus, 'ENDED');
    assert.ok(ended.logoutAt);
    assert.equal(activities.length, 2);
  } finally {
    LoginHistoryModel.countDocuments = origCount;
    LoginHistoryModel.create = origCreate;
    LoginHistoryModel.findOne = origFindOne;
    LoginHistoryModel.updateOne = origUpdateOne;
    UserModel.updateOne = origUserUpdate;
    UserActivityModel.create = origActCreate;
  }
});

test('4. Super Admin RBAC Enforcement & Append-Only Audit Recording', async () => {
  const guard = requireRole(['ADMIN']);
  let statusCode = 200;
  let calledNext = false;

  const mockRes: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  };

  guard({ user: { role: 'HR' } } as any, mockRes, () => {
    calledNext = true;
  });
  assert.equal(statusCode, 403);
  assert.equal(calledNext, false);

  statusCode = 200;
  guard({ user: { role: 'ADMIN' } } as any, mockRes, () => {
    calledNext = true;
  });
  assert.equal(calledNext, true);

  const audits: any[] = [];
  const origAuditCreate = AuditLogModel.create;
  (AuditLogModel as any).create = async (doc: any) => {
    audits.push(doc);
    return doc;
  };
  try {
    const service = new AnalyticsService();
    await service.recordAdminAudit({
      adminId: 'adm-1',
      adminName: 'Super Admin',
      adminEmail: 'sikchakhub@gmail.com',
      action: 'ANALYTICS_REPORT_EXPORTED',
      resourceType: 'VISITOR_HISTORY',
      resourceId: 'CSV',
    });
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, 'ANALYTICS_REPORT_EXPORTED');
  } finally {
    AuditLogModel.create = origAuditCreate;
  }
});
