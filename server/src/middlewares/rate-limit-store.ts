import net from 'node:net';
import tls from 'node:tls';
import type { IncrementResponse, Options, Store } from 'express-rate-limit';
import { config } from '../config/env.config.js';

interface MemoryBucket {
  hits: number;
  resetAtMs: number;
}

/**
 * Lightweight Redis RESP2 fixed-window rate-limit store using Node built-in net/tls.
 * When Redis is unreachable or times out (>1000ms), fails open cleanly into its per-limiter
 * bounded in-memory bucket so traffic handling never hangs on a cache outage.
 */
export class RedisRateLimitStore implements Store {
  public readonly localKeys = false;
  public readonly prefix: string;
  private windowMs = 60_000;
  private readonly fallbackBuckets = new Map<string, MemoryBucket>();
  private readonly parsedUrl: URL;

  constructor(
    redisUrl: string,
    prefix: string,
    private readonly commandTimeoutMs = 1000
  ) {
    this.prefix = prefix;
    this.parsedUrl = new URL(redisUrl);
  }

  public init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  public async increment(key: string): Promise<IncrementResponse> {
    const namespacedKey = `${this.prefix}${key}`;
    try {
      const [hitsReply, ttlReply] = await this.execRedisCommands([
        ['INCR', namespacedKey],
        ['PTTL', namespacedKey],
      ]);

      const totalHits = Number(hitsReply);
      let pttl = Number(ttlReply);

      if (!Number.isFinite(totalHits) || totalHits < 1) {
        return this.incrementFallback(key);
      }

      if (!Number.isFinite(pttl) || pttl < 0) {
        await this.execRedisCommands([['PEXPIRE', namespacedKey, String(this.windowMs)]]);
        pttl = this.windowMs;
      }

      return {
        totalHits,
        resetTime: new Date(Date.now() + pttl),
      };
    } catch {
      return this.incrementFallback(key);
    }
  }

  public async decrement(key: string): Promise<void> {
    const namespacedKey = `${this.prefix}${key}`;
    try {
      await this.execRedisCommands([['DECR', namespacedKey]]);
    } catch {
      const bucket = this.fallbackBuckets.get(key);
      if (bucket && bucket.hits > 0) {
        bucket.hits -= 1;
      }
    }
  }

  public async resetKey(key: string): Promise<void> {
    const namespacedKey = `${this.prefix}${key}`;
    this.fallbackBuckets.delete(key);
    try {
      await this.execRedisCommands([['DEL', namespacedKey]]);
    } catch {
      // Ignore Redis cleanup failure
    }
  }

  private incrementFallback(key: string): IncrementResponse {
    const now = Date.now();
    const existing = this.fallbackBuckets.get(key);

    if (!existing || existing.resetAtMs <= now) {
      if (this.fallbackBuckets.size >= 5000) {
        const oldestKey = this.fallbackBuckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.fallbackBuckets.delete(oldestKey);
        }
      }
      const next: MemoryBucket = { hits: 1, resetAtMs: now + this.windowMs };
      this.fallbackBuckets.set(key, next);
      return { totalHits: 1, resetTime: new Date(next.resetAtMs) };
    }

    existing.hits += 1;
    return { totalHits: existing.hits, resetTime: new Date(existing.resetAtMs) };
  }

  private encodeCommand(args: string[]): string {
    const parts = [`*${args.length}\r\n`];
    for (const arg of args) {
      const bufLen = Buffer.byteLength(arg, 'utf8');
      parts.push(`$${bufLen}\r\n${arg}\r\n`);
    }
    return parts.join('');
  }

  private parseReplies(buffer: string, expectedCount: number): Array<string | number | null> | null {
    const results: Array<string | number | null> = [];
    let offset = 0;

    for (let i = 0; i < expectedCount; i++) {
      if (offset >= buffer.length) return null;
      const prefix = buffer[offset];
      const lineEnd = buffer.indexOf('\r\n', offset);
      if (lineEnd === -1) return null;

      const line = buffer.slice(offset + 1, lineEnd);
      offset = lineEnd + 2;

      if (prefix === ':') {
        results.push(Number.parseInt(line, 10));
      } else if (prefix === '+') {
        results.push(line);
      } else if (prefix === '-') {
        throw new Error(`Redis error: ${line}`);
      } else if (prefix === '$') {
        const len = Number.parseInt(line, 10);
        if (len === -1) {
          results.push(null);
        } else {
          if (offset + len + 2 > buffer.length) return null;
          results.push(buffer.slice(offset, offset + len));
          offset += len + 2;
        }
      } else {
        throw new Error(`Unsupported RESP prefix: ${prefix}`);
      }
    }

    return results;
  }

  private execRedisCommands(commands: string[][]): Promise<Array<string | number | null>> {
    return new Promise((resolve, reject) => {
      const port = Number.parseInt(this.parsedUrl.port || '6379', 10);
      const host = this.parsedUrl.hostname;
      const isTls = this.parsedUrl.protocol === 'rediss:';

      const preCommands: string[][] = [];
      if (this.parsedUrl.password) {
        const password = decodeURIComponent(this.parsedUrl.password);
        if (this.parsedUrl.username) {
          preCommands.push(['AUTH', decodeURIComponent(this.parsedUrl.username), password]);
        } else {
          preCommands.push(['AUTH', password]);
        }
      }
      const dbMatch = this.parsedUrl.pathname.match(/^\/(\d+)$/);
      if (dbMatch && dbMatch[1] !== '0') {
        preCommands.push(['SELECT', dbMatch[1]]);
      }

      const allCommands = [...preCommands, ...commands];
      const payload = allCommands.map((cmd) => this.encodeCommand(cmd)).join('');

      const socket = isTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      let raw = '';
      let settled = false;

      const cleanup = () => {
        socket.removeAllListeners();
        socket.destroy();
      };

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      socket.setTimeout(this.commandTimeoutMs, () => {
        fail(new Error('Redis command timeout'));
      });

      socket.on('error', fail);

      socket.on('connect', () => {
        socket.write(payload);
      });

      socket.on('data', (chunk: Buffer) => {
        raw += chunk.toString('utf8');
        try {
          const parsed = this.parseReplies(raw, allCommands.length);
          if (parsed) {
            settled = true;
            cleanup();
            resolve(parsed.slice(preCommands.length));
          }
        } catch (err) {
          fail(err instanceof Error ? err : new Error('Redis parse error'));
        }
      });
    });
  }
}

/**
 * Returns a Redis-backed Store when REDIS_URL is configured (safe multi-instance scaling),
 * or `undefined` so express-rate-limit allocates an isolated per-limiter MemoryStore.
 */
export function createRateLimitStore(prefix: string): Store | undefined {
  if (!config.redisUrl || config.isTest) {
    return undefined;
  }
  return new RedisRateLimitStore(config.redisUrl, `keram:rl:${prefix}:`);
}
