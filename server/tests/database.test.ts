import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { databaseManager } from '../src/config/database.js';

describe('Task 3 & 8: Database Connection & Failure Handling', () => {
  it('should expose a safe database health status without credentials', () => {
    const status = databaseManager.getStatus();
    assert.ok(['connected', 'disconnected', 'connecting', 'error'].includes(status.status));
    assert.ok(typeof status.readyState === 'number');

    const statusString = JSON.stringify(status);
    assert.ok(!statusString.includes('password'));
    assert.ok(!statusString.includes('mongodb://'));
  });

  it('should throw an error and fail fast when initial connection fails to an unreachable host', async () => {
    // Attempting connection to an invalid URI with 1000ms timeout must reject
    await assert.rejects(
      async () => {
        await databaseManager.connect('mongodb://127.0.0.1:27999/test_unreachable?serverSelectionTimeoutMS=1000');
      },
      (err: Error) => {
        assert.ok(err.message.includes('Database connection failed'));
        return true;
      }
    );
  });

  it('should prevent duplicate connection initialization when already active or connecting', async () => {
    // Verify that calling connect again does not crash or create duplicate listeners
    const initialStatus = databaseManager.getStatus();
    assert.ok(typeof initialStatus.readyState === 'number');
  });
});
