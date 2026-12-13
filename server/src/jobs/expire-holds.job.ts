import { databaseManager } from '../config/database.js';
import { holdExpiryService } from '../modules/bookings/hold-expiry.service.js';

/**
 * Standalone CLI runner for releasing expired inventory holds.
 * Usage: npm run job:expire-holds --workspace=@keram/server
 */
export async function runHoldExpiryJob(batchSize = 50): Promise<void> {
  await databaseManager.connect();
  try {
    let totalExpired = 0;
    let totalSkipped = 0;
    let totalFailed = 0;

    // Drain up to 20 bounded batches per cron invocation to avoid unbounded execution
    for (let iteration = 0; iteration < 20; iteration++) {
      const result = await holdExpiryService.processExpiredHoldsBatch({ batchSize });
      totalExpired += result.expiredCount;
      totalSkipped += result.skippedCount;
      totalFailed += result.failedCount;

      if (result.scannedCount < batchSize) {
        break;
      }
    }

    console.info(
      `[HoldExpiryJob] Completed batch run: expired=${totalExpired}, skipped=${totalSkipped}, failed=${totalFailed}`
    );
  } finally {
    await databaseManager.disconnect();
  }
}

if (process.env.NODE_ENV !== 'test') {
  runHoldExpiryJob().catch((err) => {
    console.error('[HoldExpiryJob] Aborted with error:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
