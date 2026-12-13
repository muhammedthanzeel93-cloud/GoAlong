import type { ClientSession } from 'mongoose';
import { AuditLogRepository, auditLogRepository as defaultRepo } from './audit-log.repository.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from './audit-log.types.js';

const SENSITIVE_METADATA_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'refreshToken',
  'refreshTokenHash',
  'accessToken',
  'authorization',
  'storageKey',
  'bucketPath',
  'storageProvider',
  'fileSignatureHex',
  'fileHeaderBase64',
  'fileContentBase64',
  'documents',
]);

function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item, depth + 1));
  }

  if (value instanceof Date) {
    return value;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, nestedVal] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_METADATA_KEYS.has(key)) {
      continue;
    }
    sanitized[key] = sanitizeAuditValue(nestedVal, depth + 1);
  }
  return sanitized;
}

export class AuditLogService {
  constructor(private readonly repository: AuditLogRepository = defaultRepo) {}

  /**
   * Sanitizes and creates an immutable audit record.
   */
  public async createLog(
    dto: CreateAuditLogDTO,
    session?: ClientSession
  ): Promise<IAuditLogDocument> {
    // Defensive sanitization: never record passwords, tokens, private storage keys, or raw document bytes
    const sanitizedMeta = sanitizeAuditValue(dto.metadata || {}) as Record<string, unknown>;

    return this.repository.createLog(
      {
        ...dto,
        metadata: sanitizedMeta,
      },
      session
    );
  }

  public async getTargetAuditHistory(
    targetAccountId: string,
    limit = 50
  ): Promise<IAuditLogDocument[]> {
    return this.repository.findLogsByTarget(targetAccountId, limit);
  }
}

export const auditLogService = new AuditLogService();
