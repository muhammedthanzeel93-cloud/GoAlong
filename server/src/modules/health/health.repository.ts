import { databaseManager } from '../../config/database.js';
import type { DatabaseHealthStatus } from '@keram/shared-types';

export class HealthRepository {
  public getDatabaseStatus(): DatabaseHealthStatus {
    return databaseManager.getStatus();
  }
}

export const healthRepository = new HealthRepository();
