import { Router, Request, Response } from 'express';
import { authenticateJWT, requireRole } from '../middleware/authMiddleware';
import { UserModel, WhatsAppNotificationModel } from '../db/mongodb';
import { getGreenTickConfig } from '../config/greentick';
import { verifyGreenTickWebhookSignature, whatsappService } from '../services/whatsappService';
import { logAuditEvent } from '../middleware/auditLogger';

const router = Router();

// Simple sliding-window rate limiter for user/admin WhatsApp endpoints
const waRateMap = new Map<string, { count: number; resetAt: number }>();
function waRateLimiter(maxPerMin = 30) {
  return (req: Request, res: Response, next: any) => {
    const key = req.user?.id || req.ip || 'anon';
    const now = Date.now();
    const entry = waRateMap.get(key);
    if (entry && now < entry.resetAt) {
      if (entry.count >= maxPerMin) {
        return res.status(429).json({ success: false, message: 'Too many WhatsApp requests. Please slow down.' });
      }
      entry.count++;
    } else {
      waRateMap.set(key, { count: 1, resetAt: now + 60 * 1000 });
    }
    next();
  };
}

/**
 * POST /api/v1/whatsapp/webhook
 * Official GreenTick delivery status webhook endpoint.
 * Verifies X-GreenTick-Signature (t=...,v1=...) using raw request body bytes.
 */
router.post('/webhook', async (req: Request, res: Response) => {
  const cfg = getGreenTickConfig();
  if (!cfg.webhookSecret || cfg.webhookSecret.includes('REPLACE_WITH')) {
    return res.status(503).json({ success: false, message: 'Webhook secret is not configured.' });
  }

  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const signatureHeader = req.headers['x-greentick-signature'] as string | undefined;

  if (!verifyGreenTickWebhookSignature(rawBody, signatureHeader, cfg.webhookSecret)) {
    return res.status(401).json({ success: false, message: 'Invalid or expired webhook signature.' });
  }

  // Acknowledge within 10s and process status update safely
  try {
    const result = await whatsappService.handleWebhookEvent(req.body);
    return res.status(200).json({ success: true, ...result });
  } catch (err: any) {
    console.error('[GreenTick] Webhook processing error:', err?.message);
    return res.status(200).json({ success: true, warning: 'Accepted with processing notice.' });
  }
});

/**
 * POST /api/v1/whatsapp/opt-out
 * Allows authenticated users to opt out or opt back in to WhatsApp notifications.
 */
router.post('/opt-out', authenticateJWT, waRateLimiter(15), async (req: Request, res: Response) => {
  try {
    const optedOut = req.body?.optedOut !== false;
    await UserModel.updateOne(
      { id: req.user!.id },
      { $set: { whatsappOptedOut: optedOut, whatsappConsent: !optedOut } }
    );
    return res.json({
      success: true,
      whatsappOptedOut: optedOut,
      message: optedOut
        ? 'You have been opted out of WhatsApp notifications.'
        : 'WhatsApp notifications re-enabled.',
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to update WhatsApp preference.' });
  }
});

/**
 * GET /api/v1/whatsapp/admin/notifications
 * Super Admin / HR monitoring dashboard for WhatsApp queue & delivery statuses.
 */
router.get(
  '/admin/notifications',
  authenticateJWT,
  requireRole(['ADMIN', 'HR']),
  async (req: Request, res: Response) => {
    try {
      const { status, eventType, recipient, dateFrom, dateTo } = req.query as Record<string, string | undefined>;
      const query: any = {};

      if (status && status !== 'ALL') query.status = status;
      if (eventType && eventType !== 'ALL') query.eventType = eventType;
      if (recipient && recipient.trim()) {
        const escaped = recipient.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.$or = [
          { recipientPhone: { $regex: escaped, $options: 'i' } },
          { recipientName: { $regex: escaped, $options: 'i' } },
        ];
      }
      if (dateFrom || dateTo) {
        query.createdAt = {};
        if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
        if (dateTo) {
          const end = new Date(dateTo);
          end.setHours(23, 59, 59, 999);
          query.createdAt.$lte = end;
        }
      }

      const [notifications, allStatuses] = await Promise.all([
        WhatsAppNotificationModel.find(query)
          .sort({ createdAt: -1 })
          .limit(100)
          .select('-webhookEvents')
          .lean(),
        WhatsAppNotificationModel.find({}).select('status').lean(),
      ]);

      const stats = {
        total: allStatuses.length,
        pending: 0,
        processing: 0,
        sent: 0,
        delivered: 0,
        read: 0,
        failed: 0,
        retrying: 0,
      };
      for (const n of allStatuses as any[]) {
        const s = String(n.status || '').toLowerCase() as keyof typeof stats;
        if (s in stats && s !== 'total') stats[s]++;
      }

      return res.json({
        success: true,
        stats,
        notifications,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: 'Failed to load WhatsApp notification logs.' });
    }
  }
);

/**
 * POST /api/v1/whatsapp/admin/notifications/:id/retry
 * Secure manual retry for failed WhatsApp notifications (Admin only, audit logged).
 */
router.post(
  '/admin/notifications/:id/retry',
  authenticateJWT,
  requireRole(['ADMIN']),
  waRateLimiter(20),
  async (req: Request, res: Response) => {
    try {
      const result = await whatsappService.retryFailedNotification(req.params.id);
      logAuditEvent(req, 'WHATSAPP_MANUAL_RETRY', 'WhatsAppNotification', req.params.id, {
        success: result.success,
        status: result.notification?.status,
      });

      if (!result.success) {
        return res.status(400).json({ success: false, message: result.message });
      }
      return res.json({
        success: true,
        message: result.message,
        notification: result.notification,
      });
    } catch {
      return res.status(500).json({ success: false, message: 'Failed to retry WhatsApp notification.' });
    }
  }
);

export default router;
