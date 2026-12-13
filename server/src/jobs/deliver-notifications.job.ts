import { databaseManager } from '../config/database.js';
import { notificationDeliveryWorker } from '../modules/notifications/notification-delivery.worker.js';

/**
 * Standalone CLI runner for draining the notification outbox and delivering FCM pushes.
 * Usage: npm run job:deliver-notifications --workspace=@keram/server
 */
export async function runDeliverNotificationsJob(batchSize = 50): Promise<void> {
  await databaseManager.connect();
  try {
    let totalClaimed = 0;
    let totalSent = 0;
    let totalPartial = 0;
    let totalSkipped = 0;
    let totalRetried = 0;
    let totalFailed = 0;
    let totalDeactivated = 0;

    for (let iteration = 0; iteration < 20; iteration++) {
      const batch = await notificationDeliveryWorker.processBatch({ batchSize });
      totalClaimed += batch.claimedCount;
      totalSent += batch.sentCount;
      totalPartial += batch.partialCount;
      totalSkipped += batch.skippedCount;
      totalRetried += batch.retriedCount;
      totalFailed += batch.failedCount;
      totalDeactivated += batch.deactivatedTokenCount;

      if (batch.claimedCount < batchSize) {
        break;
      }
    }

    console.info(
      `[NotificationDeliveryJob] claimed=${totalClaimed}, sent=${totalSent}, partial=${totalPartial}, skipped=${totalSkipped}, retried=${totalRetried}, failed=${totalFailed}, deactivatedTokens=${totalDeactivated}`
    );
  } finally {
    await databaseManager.disconnect();
  }
}

if (process.env.NODE_ENV !== 'test') {
  runDeliverNotificationsJob().catch((err) => {
    console.error(
      '[NotificationDeliveryJob] Aborted with error:',
      err instanceof Error ? err.message : err
    );
    process.exit(1);
  });
}
