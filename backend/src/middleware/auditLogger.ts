import { Request } from 'express';
import { AuditLog } from '../types';
import { AuditLogModel } from '../db/mongodb';

export const inMemoryAuditLogs: AuditLog[] = [];

export function logAuditEvent(
  req: Request, 
  action: string, 
  resourceType: string, 
  resourceId: string, 
  details?: Record<string, any>
) {
  const ipAddress =
    (typeof req.headers['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    '127.0.0.1';

  const log: AuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    userId: req.user?.id || 'system',
    userEmail: req.user?.email || 'anonymous',
    action,
    resourceType,
    resourceId,
    ipAddress,
    userAgent: req.headers['user-agent'] || 'unknown',
    details,
    createdAt: new Date().toISOString(),
  };

  inMemoryAuditLogs.unshift(log);
  if (inMemoryAuditLogs.length > 500) {
    inMemoryAuditLogs.pop();
  }

  // Persist append-only audit log to MongoDB asynchronously when available
  if (process.env.NODE_ENV !== 'test') {
    AuditLogModel.create({
      id: log.id,
      userId: log.userId,
      userEmail: log.userEmail,
      adminName: req.user?.fullName || undefined,
      adminRole: req.user?.role || undefined,
      action: log.action,
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      ipAddress: log.ipAddress,
      userAgent: log.userAgent,
      result: 'SUCCESS',
      details: details || {},
    }).catch(() => {});
  }
}

