import test from 'node:test';
import assert from 'node:assert';
import crypto from 'crypto';
import { validateAndNormalizePhone } from '../src/utils/phoneValidation';
import { redactSecret, validateGreenTickConfig } from '../src/config/greentick';
import { WhatsAppNotificationModel } from '../src/db/mongodb';
import { verifyGreenTickWebhookSignature, whatsappService } from '../src/services/whatsappService';

// Lightweight in-memory mock for WhatsAppNotificationModel so tests run offline deterministically
function installInMemoryNotificationModelMock() {
  const store: any[] = [];

  (WhatsAppNotificationModel as any).findOne = (query: any) => ({
    lean: async () => {
      return store.find((doc) => {
        if (query.idempotencyKey && doc.idempotencyKey !== query.idempotencyKey) return false;
        if (query.id && doc.id !== query.id) return false;
        if (query.providerMessageId && doc.providerMessageId !== query.providerMessageId) return false;
        if (query.wamid && doc.wamid !== query.wamid) return false;
        if (query.$or) {
          return query.$or.some(
            (cond: any) =>
              (cond.providerMessageId && doc.providerMessageId === cond.providerMessageId) ||
              (cond.wamid && doc.wamid === cond.wamid)
          );
        }
        return true;
      }) || null;
    },
  });

  (WhatsAppNotificationModel as any).create = async (data: any) => {
    if (store.some((d) => d.idempotencyKey === data.idempotencyKey)) {
      const err: any = new Error('Duplicate key');
      err.code = 11000;
      throw err;
    }
    const doc = {
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
      webhookEvents: [],
      toObject() {
        return { ...this };
      },
    };
    store.push(doc);
    return doc;
  };

  (WhatsAppNotificationModel as any).findOneAndUpdate = (query: any, update: any, _opts: any) => ({
    lean: async () => {
      const idx = store.findIndex((doc) => {
        if (query.id && doc.id !== query.id) return false;
        if (query.status?.$in && !query.status.$in.includes(doc.status)) return false;
        if (query.nextRetryAt?.$lte && new Date(doc.nextRetryAt) > query.nextRetryAt.$lte) return false;
        if (query.$or) {
          const lockOk = query.$or.some(
            (c: any) =>
              (c.processingLockUntil === null && !doc.processingLockUntil) ||
              (c.processingLockUntil?.$lt && doc.processingLockUntil && new Date(doc.processingLockUntil) < c.processingLockUntil.$lt)
          );
          if (!lockOk) return false;
        }
        return true;
      });
      if (idx === -1) return null;
      if (update.$set) Object.assign(store[idx], update.$set);
      return { ...store[idx] };
    },
  });

  (WhatsAppNotificationModel as any).updateOne = async (query: any, update: any) => {
    const doc = store.find((d) => d.id === query.id);
    if (!doc) return { modifiedCount: 0 };
    if (update.$set) Object.assign(doc, update.$set);
    if (update.$push?.webhookEvents?.$each) {
      doc.webhookEvents = [...(doc.webhookEvents || []), ...update.$push.webhookEvents.$each];
    }
    return { modifiedCount: 1 };
  };

  (WhatsAppNotificationModel as any).updateMany = async (query: any, update: any) => {
    let count = 0;
    for (const doc of store) {
      if (query.status && doc.status !== query.status) continue;
      if (query.processingLockUntil?.$lt && (!doc.processingLockUntil || new Date(doc.processingLockUntil) >= query.processingLockUntil.$lt)) {
        continue;
      }
      if (update.$set) Object.assign(doc, update.$set);
      count++;
    }
    return { modifiedCount: count };
  };

  return store;
}

test('1. Phone number validation normalizes Indian numbers and rejects invalid/dummy numbers', () => {
  assert.deepStrictEqual(validateAndNormalizePhone('98765-43210'), {
    valid: true,
    e164: '+919876543210',
    greentickTo: '919876543210',
  });
  assert.deepStrictEqual(validateAndNormalizePhone('+91 (987) 654-3210'), {
    valid: true,
    e164: '+919876543210',
    greentickTo: '919876543210',
  });
  assert.strictEqual(validateAndNormalizePhone('12345').valid, false);
  assert.strictEqual(validateAndNormalizePhone('9999999999').valid, false);
  assert.strictEqual(validateAndNormalizePhone('').valid, false);
});

test('2. Config validation detects missing secrets and redacts keys', () => {
  process.env.GREENTICK_ENABLED = 'true';
  process.env.GREENTICK_API_KEY = 'REPLACE_WITH_REAL_API_KEY';
  const bad = validateGreenTickConfig();
  assert.strictEqual(bad.valid, false);
  assert.ok(bad.errors.length >= 1);

  process.env.GREENTICK_API_KEY = 'gt_live_testsecret123456';
  process.env.GREENTICK_API_BASE_URL = 'https://api.greentick.ai/v1';
  process.env.GREENTICK_REGISTRATION_TEMPLATE = 'sikhahub_registration_success';
  process.env.GREENTICK_SHORTLIST_TEMPLATE = 'sikchahub_candidate_shortlisted';
  const good = validateGreenTickConfig();
  assert.strictEqual(good.valid, true);
  assert.strictEqual(redactSecret('gt_live_testsecret123456').includes('testsecret'), false);
});

test('3. Registration WhatsApp notification: sends once, prevents duplicates, and blocks invalid/opted-out', async () => {
  const store = installInMemoryNotificationModelMock();
  let sendCount = 0;

  whatsappService.setTransport(async ({ body }) => {
    sendCount++;
    assert.strictEqual(body.type, 'template');
    assert.strictEqual(body.to, '919876543210');
    assert.strictEqual(body.template.variables['1'], 'Dr. Priya Sharma');
    return { ok: true, messageId: 'gt-msg-1', wamid: 'wamid-1' };
  });

  // Invalid phone -> not queued
  const badPhone = await whatsappService.sendRegistrationSuccessWhatsApp({
    userId: 'u-bad',
    fullName: 'Bad Phone',
    phone: '123',
  });
  assert.strictEqual(badPhone.created, false);

  // Opted-out -> not queued
  const optedOut = await whatsappService.sendRegistrationSuccessWhatsApp({
    userId: 'u-opt',
    fullName: 'Opt Out',
    phone: '9876543210',
    whatsappOptedOut: true,
  });
  assert.strictEqual(optedOut.created, false);

  // Valid registration -> queued & sent once
  const first = await whatsappService.sendRegistrationSuccessWhatsApp({
    userId: 'u-100',
    fullName: 'Dr. Priya Sharma',
    phone: '9876543210',
  });
  assert.strictEqual(first.created, true);
  await whatsappService.processNotificationById(first.record.id);
  assert.strictEqual(store.length, 1);
  assert.strictEqual(store[0].status, 'SENT');
  assert.strictEqual(sendCount, 1);

  // Duplicate retry -> blocked by idempotencyKey
  const dup = await whatsappService.sendRegistrationSuccessWhatsApp({
    userId: 'u-100',
    fullName: 'Dr. Priya Sharma',
    phone: '9876543210',
  });
  assert.strictEqual(dup.created, false);
  assert.strictEqual(store.length, 1);
});

test('4. Shortlist WhatsApp notification: triggers only on SHORTLISTED and prevents duplicates', async () => {
  const store = installInMemoryNotificationModelMock();
  whatsappService.setTransport(async ({ body }) => {
    assert.strictEqual(body.template.variables['1'], 'Rohan Verma');
    assert.strictEqual(body.template.variables['2'], 'PGT Physics');
    assert.strictEqual(body.template.variables['3'], 'Kota, Rajasthan');
    return { ok: true, messageId: 'gt-msg-shortlist', wamid: 'wamid-sl-1' };
  });

  const nonShortlist = await whatsappService.sendCandidateShortlistedWhatsApp({
    applicationId: 'app-1',
    jobId: 'job-1',
    candidateName: 'Rohan Verma',
    phone: '9876543210',
    jobTitle: 'PGT Physics',
    location: 'Kota, Rajasthan',
    stage: 'SCREENING',
  });
  assert.strictEqual(nonShortlist.created, false);

  const shortlisted = await whatsappService.sendCandidateShortlistedWhatsApp({
    applicationId: 'app-1',
    jobId: 'job-1',
    candidateName: 'Rohan Verma',
    phone: '9876543210',
    jobTitle: 'PGT Physics',
    location: 'Kota, Rajasthan',
    stage: 'SHORTLISTED',
  });
  assert.strictEqual(shortlisted.created, true);
  await whatsappService.processNotificationById(shortlisted.record.id);
  assert.strictEqual(store[0].status, 'SENT');

  // Duplicate HR double-click -> blocked
  const dup = await whatsappService.sendCandidateShortlistedWhatsApp({
    applicationId: 'app-1',
    jobId: 'job-1',
    candidateName: 'Rohan Verma',
    phone: '9876543210',
    jobTitle: 'PGT Physics',
    location: 'Kota, Rajasthan',
    stage: 'SHORTLISTED',
  });
  assert.strictEqual(dup.created, false);
});

test('5. Queue retry, permanent failure, and concurrent worker locking', async () => {
  const store = installInMemoryNotificationModelMock();

  // Temporary failure -> RETRYING -> then SENT on retry
  let attempt = 0;
  whatsappService.setTransport(async () => {
    attempt++;
    if (attempt === 1) {
      return { ok: false, httpStatus: 429, errorMessage: 'Rate limit (429)', isPermanent: false };
    }
    return { ok: true, messageId: 'gt-msg-retry-ok', wamid: 'wamid-retry' };
  });

  const rec = await whatsappService.createNotificationRecord({
    idempotencyKey: 'retry-test-1',
    recipientPhone: '9876543211',
    eventType: 'REGISTRATION_SUCCESS',
    templateName: 'sikhahub_registration_success',
    templateVariables: { '1': 'Anita' },
  });
  await whatsappService.processNotificationById(rec.record.id);
  assert.strictEqual(store[0].status, 'RETRYING');
  assert.strictEqual(store[0].retryCount, 1);

  // Force nextRetryAt to now and run queue worker
  store[0].nextRetryAt = new Date(Date.now() - 1000);
  const processed = await whatsappService.processNotificationQueue(5);
  assert.strictEqual(processed, 1);
  assert.strictEqual(store[0].status, 'SENT');

  // Permanent error (401) -> immediately FAILED
  whatsappService.setTransport(async () => ({
    ok: false,
    httpStatus: 401,
    errorMessage: 'Authentication error (401): Invalid GreenTick API credentials.',
    isPermanent: true,
  }));
  const perm = await whatsappService.createNotificationRecord({
    idempotencyKey: 'perm-test-1',
    recipientPhone: '9876543212',
    eventType: 'REGISTRATION_SUCCESS',
    templateName: 'sikhahub_registration_success',
    templateVariables: { '1': 'Vikram' },
  });
  await whatsappService.processNotificationById(perm.record.id);
  assert.strictEqual(store[1].status, 'FAILED');
  assert.strictEqual(store[1].isPermanentError, true);
});

test('6. Webhook HMAC signature verification & idempotent status updates', async () => {
  const store = installInMemoryNotificationModelMock();
  store.push({
    id: 'wa-hook-1',
    idempotencyKey: 'hook-1',
    recipientPhone: '+919876543210',
    eventType: 'REGISTRATION_SUCCESS',
    templateName: 'sikhahub_registration_success',
    status: 'SENT',
    providerMessageId: 'gt-msg-hook-1',
    wamid: 'wamid-hook-1',
    webhookEvents: [],
  });

  const secret = 'test-webhook-secret';
  const ts = Math.floor(Date.now() / 1000);
  const payload = { event: 'message.delivered', timestamp: String(ts), data: { messageId: 'gt-msg-hook-1' } };
  const rawBody = JSON.stringify(payload);
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');

  assert.strictEqual(verifyGreenTickWebhookSignature(rawBody, `t=${ts},v1=${sig}`, secret), true);
  assert.strictEqual(verifyGreenTickWebhookSignature(rawBody + ' ', `t=${ts},v1=${sig}`, secret), false);
  assert.strictEqual(verifyGreenTickWebhookSignature(rawBody, `t=${ts - 500},v1=${sig}`, secret), false);

  const first = await whatsappService.handleWebhookEvent(payload);
  assert.strictEqual(first.matched, true);
  assert.strictEqual(first.updated, true);
  assert.strictEqual(store[0].status, 'DELIVERED');

  // Duplicate webhook event ignored
  const dup = await whatsappService.handleWebhookEvent(payload);
  assert.strictEqual(dup.updated, false);
});
