import { Types, type ClientSession } from 'mongoose';
import { AuditLogModel } from './audit-log.model.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from './audit-log.types.js';

export class AuditLogRepository {
  /**
   * Appends an immutable audit log record.
   */
  public async createLog(
    dto: CreateAuditLogDTO,
    session?: ClientSession
  ): Promise<IAuditLogDocument> {
    const log = new AuditLogModel({
      adminAccountId: new Types.ObjectId(dto.adminAccountId),
      targetAccountId: new Types.ObjectId(dto.targetAccountId),
      ...(dto.targetEntity ? { targetEntity: dto.targetEntity } : {}),
      ...(dto.targetId ? { targetId: new Types.ObjectId(dto.targetId) } : {}),
      action: dto.action,
      reason: dto.reason,
      metadata: dto.metadata || {},
    });

    return session ? log.save({ session }) : log.save();
  }

  /**
   * Retrieves audit records targeting a specific account.
   */
  public async findLogsByTarget(
    targetAccountId: string,
    limit = 50
  ): Promise<IAuditLogDocument[]> {
    if (!Types.ObjectId.isValid(targetAccountId)) return [];

    return AuditLogModel.find({
      targetAccountId: new Types.ObjectId(targetAccountId),
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /**
   * Retrieves audit records performed by a specific administrator.
   */
  public async findLogsByAdmin(
    adminAccountId: string,
    limit = 50
  ): Promise<IAuditLogDocument[]> {
    if (!Types.ObjectId.isValid(adminAccountId)) return [];

    return AuditLogModel.find({
      adminAccountId: new Types.ObjectId(adminAccountId),
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }
}

export const auditLogRepository = new AuditLogRepository();
