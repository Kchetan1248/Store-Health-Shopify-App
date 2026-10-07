import prisma from "../../db.server";

export interface AuditLogData {
  storeId: string;
  entity: string;
  entityId: string;
  action: string;
  beforeState?: Record<string, any>;
  afterState?: Record<string, any>;
  triggeredBy: "MERCHANT" | "AUTOMATION";
}

/**
 * Creates an audit log entry for compliance and tracking.
 */
export async function logAction(data: AuditLogData) {
  return await prisma.auditLog.create({
    data: {
      storeId: data.storeId,
      entity: data.entity,
      entityId: data.entityId,
      action: data.action,
      beforeState: data.beforeState ? JSON.stringify(data.beforeState) : null,
      afterState: data.afterState ? JSON.stringify(data.afterState) : null,
      triggeredBy: data.triggeredBy,
    },
  });
}
