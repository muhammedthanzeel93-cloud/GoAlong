import type { DatabaseHealthStatus } from '@keram/shared-types';

export interface HealthCheckData {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  uptime: number;
  timestamp: string;
  database: DatabaseHealthStatus;
}
