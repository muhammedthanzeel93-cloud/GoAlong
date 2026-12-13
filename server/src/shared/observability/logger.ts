import { config } from '../../config/env.config.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|privatekey|signature|cvv|cardnumber|upi|pin|sessionkey|apikey|dsn/i;

const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

export function sanitizeStringValue(value: string): string {
  return value
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(JWT_PATTERN, '[REDACTED_JWT]');
}

export function sanitizeUrlPath(originalUrl: string): string {
  const qIdx = originalUrl.indexOf('?');
  if (qIdx === -1) return originalUrl;
  const basePath = originalUrl.slice(0, qIdx);
  const query = originalUrl.slice(qIdx + 1);
  if (!query) return basePath;
  const params = new URLSearchParams(query);
  const safeKeys: string[] = [];
  for (const [k, v] of params.entries()) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      safeKeys.push(`${k}=[REDACTED]`);
    } else {
      const cleaned = sanitizeStringValue(v).slice(0, 64);
      safeKeys.push(`${k}=${cleaned}`);
    }
  }
  return `${basePath}?${safeKeys.join('&')}`;
}

export function redactLogData(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';

  if (typeof value === 'string') {
    return sanitizeStringValue(value);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeStringValue(value.message),
      ...(config.isProduction ? {} : { stack: value.stack }),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactLogData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactLogData(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

class StructuredLogger {
  private shouldLog(level: LogLevel): boolean {
    const configured = config.observability.logLevel;
    return LOG_LEVEL_WEIGHT[level] >= LOG_LEVEL_WEIGHT[configured];
  }

  public log(
    level: LogLevel,
    event: string,
    meta: Record<string, unknown> = {}
  ): void {
    if (!this.shouldLog(level)) return;

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'keram-backend-api',
      env: config.env,
      event,
      ...(redactLogData(meta) as Record<string, unknown>),
    };

    const line =
      config.observability.logFormat === 'json'
        ? JSON.stringify(entry)
        : `[${entry.level.toUpperCase()}] ${entry.event} ${JSON.stringify(redactLogData(meta))}`;

    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  public debug(event: string, meta?: Record<string, unknown>): void {
    this.log('debug', event, meta);
  }

  public info(event: string, meta?: Record<string, unknown>): void {
    this.log('info', event, meta);
  }

  public warn(event: string, meta?: Record<string, unknown>): void {
    this.log('warn', event, meta);
  }

  public error(event: string, meta?: Record<string, unknown>): void {
    this.log('error', event, meta);
  }
}

export const logger = new StructuredLogger();
