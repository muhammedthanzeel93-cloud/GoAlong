import { healthRepository, HealthRepository } from './health.repository.js';
import { config } from '../../config/env.config.js';
import type { HealthCheckData } from './health.types.js';

export class HealthService {
  constructor(private readonly repository: HealthRepository = healthRepository) {}

  public getHealthStatus(): HealthCheckData {
    const dbStatus = this.repository.getDatabaseStatus();
    const isDegraded = dbStatus.status !== 'connected';

    return {
      status: isDegraded ? 'degraded' : 'ok',
      service: 'keram-backend-api',
      environment: config.env,
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbStatus,
    };
  }
}

export const healthService = new HealthService();
