import crypto from 'crypto';
import { WhatsAppNotificationModel } from '../db/mongodb';
import { getGreenTickConfig, isValidHttpsApiUrl, redactSecret } from '../config/greentick';
import { validateAndNormalizePhone } from '../utils/phoneValidation';

export type WhatsAppEventType =
  | 'REGISTRATION_SUCCESS'
  | 'CANDIDATE_SHORTLISTED'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEW_RESCHEDULED'
  | 'APPLICATION_SUBMITTED'
  | 'CANDIDATE_SELECTED'
  | 'JOB_OFFER'
  | 'ACCOUNT_VERIFICATION'
  | 'JOB_ALERT';

export type WhatsAppStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'FAILED'
  | 'RETRYING';

export interface EnqueueWhatsAppInput {
  idempotencyKey: string;
  userId?: string;
  recipientPhone: string;
  recipientName?: string;
  eventType: WhatsAppEventType;
  templateName: string;
  templateLanguage?: string;
  templateVariables: Record<string, string>;
  metadata?: Record<string, any>;
  whatsappConsent?: boolean;
  whatsappOptedOut?: boolean;
}

export interface ProviderSendResult {
  ok: boolean;
  httpStatus?: number;
  messageId?: string;
  wamid?: string;
  conversationId?: string;
  errorCode?: string;
  errorMessage?: string;
  isPermanent?: boolean;
}

export type GreenTickTransport = (payload: {
  url: string;
  apiKey: string;
  timeoutMs: number;
  body: Record<string, any>;
}) => Promise<ProviderSendResult>;

const STATUS_RANK: Record<WhatsAppStatus, number> = {
  PENDING: 1,
  RETRYING: 2,
  PROCESSING: 3,
  FAILED: 4,
  SENT: 5,
  DELIVERED: 6,
  READ: 7,
};

function sanitizeErrorMessage(raw?: string | null): string {
  if (!raw) return 'Provider request failed.';
  return String(raw)
    .replace(/gt_live_[a-zA-Z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

function classifyProviderError(httpStatus: number, rawMsg: string): { isPermanent: boolean; sanitized: string } {
  const lower = rawMsg.toLowerCase();
  const sanitized = sanitizeErrorMessage(rawMsg);

  if (httpStatus === 401 || httpStatus === 403 || lower.includes('invalid api key') || lower.includes('unauthorized')) {
    return { isPermanent: true, sanitized: `Authentication error (${httpStatus}): Invalid GreenTick API credentials.` };
  }
  if (httpStatus === 402 || lower.includes('balance') || lower.includes('insufficient')) {
    return { isPermanent: true, sanitized: 'Provider billing error: Insufficient GreenTick account balance.' };
  }
  if (httpStatus === 400 || httpStatus === 422 || httpStatus === 404) {
    if (lower.includes('template')) {
      return { isPermanent: true, sanitized: `Template error (${httpStatus}): ${sanitized}` };
    }
    if (lower.includes('phone') || lower.includes('recipient') || lower.includes('number')) {
      return { isPermanent: true, sanitized: `Invalid recipient phone number (${httpStatus}).` };
    }
    if (lower.includes('variable') || lower.includes('param')) {
      return { isPermanent: true, sanitized: `Template parameter mismatch (${httpStatus}).` };
    }
    return { isPermanent: true, sanitized: `Bad request (${httpStatus}): ${sanitized}` };
  }
  if (httpStatus === 429 || lower.includes('rate limit')) {
    return { isPermanent: false, sanitized: 'Provider rate limit (429). Scheduled for retry.' };
  }
  if (httpStatus >= 500) {
    return { isPermanent: false, sanitized: `GreenTick server error (${httpStatus}). Scheduled for retry.` };
  }

  return { isPermanent: false, sanitized };
}

/**
 * Default HTTP transport calling GreenTick's official POST /v1/messages endpoint.
 */
export const defaultGreenTickTransport: GreenTickTransport = async ({ url, apiKey, timeoutMs, body }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { message: text };
    }

    if (!res.ok) {
      const rawErr = json?.message || json?.error?.message || json?.error || `HTTP ${res.status}`;
      const classified = classifyProviderError(res.status, String(rawErr));
      return {
        ok: false,
        httpStatus: res.status,
        errorMessage: classified.sanitized,
        isPermanent: classified.isPermanent,
      };
    }

    return {
      ok: true,
      httpStatus: res.status,
      messageId: json?.messageId || json?.data?.messageId || json?.id,
      wamid: json?.wamid || json?.data?.wamid,
      conversationId: json?.conversationId || json?.data?.conversationId,
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 0,
      errorMessage: isTimeout ? 'GreenTick API request timed out.' : sanitizeErrorMessage(err?.message || 'Connection error.'),
      isPermanent: false,
    };
  } finally {
    clearTimeout(timer);
  }
};

export function verifyGreenTickWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!secret || !signatureHeader) return false;

  const parts = Object.fromEntries(
    String(signatureHeader)
      .split(',')
      .map((part) => part.trim().split('='))
      .filter((pair) => pair.length === 2)
  );

  const timestamp = parts.t;
  const received = parts.v1;
  if (!timestamp || !received) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return false;
  }

  const rawString = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawString}`)
    .digest('hex');

  try {
    const a = Buffer.from(received, 'hex');
    const b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

class WhatsAppService {
  private transport: GreenTickTransport = defaultGreenTickTransport;
  private workerTimer: NodeJS.Timeout | null = null;
  private isWorkerTickRunning = false;

  setTransport(customTransport: GreenTickTransport) {
    this.transport = customTransport;
  }

  resetTransport() {
    this.transport = defaultGreenTickTransport;
  }

  validatePhoneNumber(phone?: string | null) {
    return validateAndNormalizePhone(phone);
  }

  /**
   * Idempotently persists a notification record before any API call is made.
   */
  async createNotificationRecord(input: EnqueueWhatsAppInput): Promise<{ created: boolean; record: any | null; reason?: string }> {
    if (input.whatsappOptedOut) {
      return { created: false, record: null, reason: 'User opted out of WhatsApp notifications.' };
    }
    if (input.whatsappConsent === false) {
      return { created: false, record: null, reason: 'User has not granted WhatsApp notification consent.' };
    }

    const phoneCheck = this.validatePhoneNumber(input.recipientPhone);
    if (!phoneCheck.valid || !phoneCheck.e164) {
      return { created: false, record: null, reason: phoneCheck.error || 'Invalid phone number.' };
    }

    const existing = await WhatsAppNotificationModel.findOne({ idempotencyKey: input.idempotencyKey }).lean();
    if (existing) {
      return { created: false, record: existing, reason: 'Duplicate notification prevented by idempotency key.' };
    }

    const cfg = getGreenTickConfig();
    const docData = {
      id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      idempotencyKey: input.idempotencyKey,
      userId: input.userId,
      recipientPhone: phoneCheck.e164,
      recipientName: input.recipientName || '',
      eventType: input.eventType,
      templateName: input.templateName,
      templateLanguage: input.templateLanguage || cfg.templateLanguage,
      templateVariables: input.templateVariables || {},
      status: 'PENDING' as WhatsAppStatus,
      retryCount: 0,
      maxRetries: cfg.maxRetries,
      nextRetryAt: new Date(),
      metadata: input.metadata || {},
    };

    try {
      const createdDoc = await WhatsAppNotificationModel.create(docData);
      return { created: true, record: createdDoc.toObject() };
    } catch (err: any) {
      // Handle race-condition duplicate key error (Mongo E11000)
      if (err?.code === 11000) {
        const dup = await WhatsAppNotificationModel.findOne({ idempotencyKey: input.idempotencyKey }).lean();
        return { created: false, record: dup, reason: 'Duplicate notification prevented by unique index.' };
      }
      throw err;
    }
  }

  async enqueueNotification(input: EnqueueWhatsAppInput) {
    const res = await this.createNotificationRecord(input);
    if (res.created && res.record) {
      // Process immediately in background (non-blocking)
      setImmediate(() => {
        this.processNotificationById(res.record.id).catch((err) => {
          console.warn('[GreenTick] Background dispatch error:', sanitizeErrorMessage(err?.message));
        });
      });
    }
    return res;
  }

  async sendRegistrationSuccessWhatsApp(params: {
    userId: string;
    fullName: string;
    phone?: string | null;
    whatsappConsent?: boolean;
    whatsappOptedOut?: boolean;
  }) {
    const cfg = getGreenTickConfig();
    const safeName = (params.fullName || 'Educator').trim().slice(0, 60);

    return this.enqueueNotification({
      idempotencyKey: `reg:${params.userId}`,
      userId: params.userId,
      recipientPhone: params.phone || '',
      recipientName: safeName,
      eventType: 'REGISTRATION_SUCCESS',
      templateName: cfg.registrationTemplate,
      templateLanguage: cfg.templateLanguage,
      templateVariables: {
        '1': safeName,
      },
      metadata: { source: 'registration' },
      whatsappConsent: params.whatsappConsent,
      whatsappOptedOut: params.whatsappOptedOut,
    });
  }

  async sendCandidateShortlistedWhatsApp(params: {
    applicationId: string;
    jobId: string;
    candidateUserId?: string;
    candidateName: string;
    phone?: string | null;
    jobTitle: string;
    location: string;
    stage: string;
    interviewScheduledAt?: string;
    whatsappConsent?: boolean;
    whatsappOptedOut?: boolean;
  }) {
    if (params.stage !== 'SHORTLISTED') {
      return { created: false, record: null, reason: 'Stage is not SHORTLISTED.' };
    }

    const cfg = getGreenTickConfig();
    const safeName = (params.candidateName || 'Candidate').trim().slice(0, 60);
    const safeTitle = (params.jobTitle || 'Teaching Position').trim().slice(0, 80);
    const safeLocation = (params.location || 'India').trim().slice(0, 60);

    return this.enqueueNotification({
      idempotencyKey: `shortlist:${params.applicationId}:${params.jobId}`,
      userId: params.candidateUserId,
      recipientPhone: params.phone || '',
      recipientName: safeName,
      eventType: 'CANDIDATE_SHORTLISTED',
      templateName: cfg.shortlistTemplate,
      templateLanguage: cfg.templateLanguage,
      templateVariables: {
        '1': safeName,
        '2': safeTitle,
        '3': safeLocation,
      },
      metadata: {
        applicationId: params.applicationId,
        jobId: params.jobId,
        jobTitle: safeTitle,
        location: safeLocation,
        stage: params.stage,
        ...(params.interviewScheduledAt ? { interviewScheduledAt: params.interviewScheduledAt } : {}),
      },
      whatsappConsent: params.whatsappConsent,
      whatsappOptedOut: params.whatsappOptedOut,
    });
  }

  async sendWhatsAppTemplate(record: any): Promise<ProviderSendResult> {
    const cfg = getGreenTickConfig();
    if (!cfg.enabled) {
      return {
        ok: false,
        errorMessage: 'GreenTick integration is disabled (GREENTICK_ENABLED=false).',
        isPermanent: false,
      };
    }
    if (!cfg.apiKey || cfg.apiKey.includes('REPLACE_WITH')) {
      return {
        ok: false,
        httpStatus: 401,
        errorMessage: 'GREENTICK_API_KEY is not configured.',
        isPermanent: true,
      };
    }
    if (!isValidHttpsApiUrl(cfg.apiBaseUrl)) {
      return {
        ok: false,
        httpStatus: 400,
        errorMessage: 'Invalid GREENTICK_API_BASE_URL.',
        isPermanent: true,
      };
    }

    const phoneCheck = this.validatePhoneNumber(record.recipientPhone);
    if (!phoneCheck.valid || !phoneCheck.greentickTo) {
      return {
        ok: false,
        httpStatus: 400,
        errorMessage: phoneCheck.error || 'Invalid recipient phone number.',
        isPermanent: true,
      };
    }

    const payload: Record<string, any> = {
      to: phoneCheck.greentickTo,
      type: 'template',
      template: {
        name: record.templateName,
        language: record.templateLanguage || cfg.templateLanguage,
        variables: record.templateVariables || {},
      },
    };

    if (cfg.phoneNumberRef && !cfg.phoneNumberRef.includes('REPLACE_WITH')) {
      payload.phoneNumberRef = cfg.phoneNumberRef;
    }

    const endpoint = `${cfg.apiBaseUrl}/messages`;
    return this.transport({
      url: endpoint,
      apiKey: cfg.apiKey,
      timeoutMs: cfg.requestTimeoutMs,
      body: payload,
    });
  }

  private async dispatchLockedRecord(locked: any) {
    const result = await this.sendWhatsAppTemplate(locked);

    if (result.ok) {
      await WhatsAppNotificationModel.updateOne(
        { id: locked.id },
        {
          $set: {
            status: 'SENT',
            providerMessageId: result.messageId || locked.providerMessageId,
            wamid: result.wamid || locked.wamid,
            conversationId: result.conversationId || locked.conversationId,
            sentAt: new Date(),
            sanitizedError: null,
            isPermanentError: false,
            processingLockUntil: null,
          },
        }
      );
      return { success: true, status: 'SENT' };
    }

    const currentRetry = Number(locked.retryCount || 0);
    const maxRetries = Number(locked.maxRetries || 4);
    const canRetry = !result.isPermanent && currentRetry < maxRetries;

    if (canRetry) {
      const backoffMs = Math.min(30 * 60 * 1000, 30 * 1000 * Math.pow(2, currentRetry));
      await WhatsAppNotificationModel.updateOne(
        { id: locked.id },
        {
          $set: {
            status: 'RETRYING',
            retryCount: currentRetry + 1,
            nextRetryAt: new Date(Date.now() + backoffMs),
            sanitizedError: result.errorMessage || 'Temporary error. Retrying.',
            isPermanentError: false,
            processingLockUntil: null,
          },
        }
      );
      return { success: false, status: 'RETRYING' };
    }

    await WhatsAppNotificationModel.updateOne(
      { id: locked.id },
      {
        $set: {
          status: 'FAILED',
          failedAt: new Date(),
          sanitizedError: result.errorMessage || 'Delivery failed.',
          isPermanentError: Boolean(result.isPermanent),
          processingLockUntil: null,
        },
      }
    );
    return { success: false, status: 'FAILED' };
  }

  async processNotificationById(notificationId: string) {
    const now = new Date();
    const lockUntil = new Date(now.getTime() + 60 * 1000);

    // Atomic lock prevents concurrent workers from processing the same record
    const locked = await WhatsAppNotificationModel.findOneAndUpdate(
      {
        id: notificationId,
        status: { $in: ['PENDING', 'RETRYING'] },
        $or: [{ processingLockUntil: null }, { processingLockUntil: { $lt: now } }],
      },
      {
        $set: {
          status: 'PROCESSING',
          processingLockUntil: lockUntil,
        },
      },
      { new: true }
    ).lean();

    if (!locked) return null;
    return this.dispatchLockedRecord(locked);
  }

  async processNotificationQueue(batchLimit = 20): Promise<number> {
    let processed = 0;
    const now = new Date();

    // Recover stale PROCESSING locks (e.g. from backend crash/restart) back to RETRYING
    await WhatsAppNotificationModel.updateMany(
      {
        status: 'PROCESSING',
        processingLockUntil: { $lt: now },
      },
      {
        $set: {
          status: 'RETRYING',
          nextRetryAt: now,
          processingLockUntil: null,
        },
      }
    );

    for (let i = 0; i < batchLimit; i++) {
      const lockUntil = new Date(Date.now() + 60 * 1000);
      const locked = await WhatsAppNotificationModel.findOneAndUpdate(
        {
          status: { $in: ['PENDING', 'RETRYING'] },
          nextRetryAt: { $lte: new Date() },
          $or: [{ processingLockUntil: null }, { processingLockUntil: { $lt: new Date() } }],
        },
        {
          $set: {
            status: 'PROCESSING',
            processingLockUntil: lockUntil,
          },
        },
        { sort: { nextRetryAt: 1, createdAt: 1 }, new: true }
      ).lean();

      if (!locked) break;
      await this.dispatchLockedRecord(locked);
      processed++;
    }

    return processed;
  }

  async retryFailedNotification(notificationId: string): Promise<{ success: boolean; message: string; notification?: any }> {
    const record: any = await WhatsAppNotificationModel.findOne({ id: notificationId }).lean();
    if (!record) {
      return { success: false, message: 'Notification record not found.' };
    }
    if (['SENT', 'DELIVERED', 'READ'].includes(record.status)) {
      return { success: false, message: `Notification is already ${record.status}.` };
    }
    if (record.status === 'PROCESSING') {
      return { success: false, message: 'Notification is currently processing.' };
    }

    const updated = await WhatsAppNotificationModel.findOneAndUpdate(
      { id: notificationId, status: { $in: ['FAILED', 'RETRYING', 'PENDING'] } },
      {
        $set: {
          status: 'RETRYING',
          nextRetryAt: new Date(),
          processingLockUntil: null,
          maxRetries: Math.max(Number(record.maxRetries || 4), Number(record.retryCount || 0) + 1),
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      return { success: false, message: 'Could not lock notification for retry.' };
    }

    await this.processNotificationById(notificationId);
    const refreshed = (await WhatsAppNotificationModel.findOne({ id: notificationId }).lean()) as Record<string, any> | null;
    return {
      success: true,
      message: `Retry executed (status: ${refreshed?.status || 'UNKNOWN'}).`,
      notification: refreshed,
    };
  }

  async handleWebhookEvent(payload: any): Promise<{ matched: boolean; updated: boolean; reason?: string }> {
    const eventName = String(payload?.event || payload?.type || '').toLowerCase();
    const data = payload?.data || payload || {};
    const messageId = data?.messageId || payload?.messageId;
    const wamid = data?.wamid || payload?.wamid;
    const eventTimestamp = String(payload?.timestamp || data?.timestamp || '');

    if (!messageId && !wamid) {
      return { matched: false, updated: false, reason: 'No messageId or wamid in webhook payload.' };
    }

    let nextStatus: WhatsAppStatus | null = null;
    if (eventName === 'message.sent' || data?.status === 'sent') nextStatus = 'SENT';
    else if (eventName === 'message.delivered' || data?.status === 'delivered') nextStatus = 'DELIVERED';
    else if (eventName === 'message.read' || data?.status === 'read') nextStatus = 'READ';
    else if (eventName === 'message.failed' || data?.status === 'failed') nextStatus = 'FAILED';

    if (!nextStatus) {
      return { matched: false, updated: false, reason: `Ignored webhook event: ${eventName || 'unknown'}` };
    }

    const query: any = messageId && wamid
      ? { $or: [{ providerMessageId: messageId }, { wamid }] }
      : messageId
        ? { providerMessageId: messageId }
        : { wamid };

    const record: any = await WhatsAppNotificationModel.findOne(query).lean();
    if (!record) {
      return { matched: false, updated: false, reason: 'No matching notification record found.' };
    }

    // Deduplicate identical webhook event
    const alreadySeen = (record.webhookEvents || []).some(
      (ev: any) => ev.event === eventName && ev.timestamp === eventTimestamp
    );
    if (alreadySeen) {
      return { matched: true, updated: false, reason: 'Duplicate webhook event ignored.' };
    }

    const currentRank = STATUS_RANK[record.status as WhatsAppStatus] || 0;
    const nextRank = STATUS_RANK[nextStatus];
    const updateSet: any = {};

    // Never downgrade READ -> DELIVERED -> SENT
    if (nextRank >= currentRank || nextStatus === 'FAILED') {
      updateSet.status = nextStatus;
      if (nextStatus === 'SENT' && !record.sentAt) updateSet.sentAt = new Date();
      if (nextStatus === 'DELIVERED') updateSet.deliveredAt = new Date();
      if (nextStatus === 'READ') updateSet.readAt = new Date();
      if (nextStatus === 'FAILED') {
        updateSet.failedAt = new Date();
        updateSet.sanitizedError = sanitizeErrorMessage(data?.error?.message || data?.reason || 'Delivery failed via webhook.');
      }
    }

    await WhatsAppNotificationModel.updateOne(
      { id: record.id },
      {
        ...(Object.keys(updateSet).length ? { $set: updateSet } : {}),
        $push: {
          webhookEvents: {
            $each: [{ event: eventName || nextStatus.toLowerCase(), timestamp: eventTimestamp, receivedAt: new Date() }],
            $slice: -20,
          },
        },
      }
    );

    return { matched: true, updated: true };
  }

  startQueueWorker(intervalMs = 30000) {
    if (this.workerTimer || process.env.NODE_ENV === 'test') return;
    this.workerTimer = setInterval(async () => {
      if (this.isWorkerTickRunning) return;
      this.isWorkerTickRunning = true;
      try {
        await this.processNotificationQueue(20);
      } catch (err: any) {
        console.warn('[GreenTick] Queue worker tick error:', sanitizeErrorMessage(err?.message));
      } finally {
        this.isWorkerTickRunning = false;
      }
    }, intervalMs);

    // Run one startup sweep after 5s to recover any pending/retrying jobs from before restart
    setTimeout(() => {
      this.processNotificationQueue(20).catch(() => {});
    }, 5000);
  }

  stopQueueWorker() {
    if (this.workerTimer) {
      clearInterval(this.workerTimer);
      this.workerTimer = null;
    }
  }
}

export const whatsappService = new WhatsAppService();
export { redactSecret };
