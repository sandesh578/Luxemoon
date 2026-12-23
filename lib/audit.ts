import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { logger } from './logger';

interface AuditEntry {
  adminEmail: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

/**
 * Persist an admin audit record without interrupting the primary request flow.
 */
export async function recordAdminAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminEmail: entry.adminEmail,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        details: entry.details ? (entry.details as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: entry.ipAddress ?? null,
      },
    });
  } catch (error) {
    logger.error('Failed to persist AdminAuditLog', error, {
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
    });
  }
}
