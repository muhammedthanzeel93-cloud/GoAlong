import { healthRepository, HealthRepository } from '../repositories/health.repository.js';
import type { HealthResponseData } from '@keram/shared-types';

export class HealthService {
  constructor(private readonly repository: HealthRepository = healthRepository) {}

  public getHealthData(): HealthResponseData {
    const dbStatus = this.repository.getDatabaseStatus();
    const isDegraded = dbStatus.status !== 'connected';

    return {
      service: 'keram-backend-api',
      version: '1.0.0',
      status: isDegraded ? 'degraded' : 'ok',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbStatus,
    };
  }
}

export const healthService = new HealthService();
