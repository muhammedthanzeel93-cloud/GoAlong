import mongoose, { type ClientSession } from 'mongoose';
import { HTTP_STATUS } from '@keram/constants';
import { config } from '../../config/env.config.js';
import { AppError } from '../errors/app.error.js';

export class TransactionUnavailableError extends AppError {
  constructor(
    message = 'Database replica-set transactions are required and unavailable for this operation'
  ) {
    super(message, HTTP_STATUS.SERVICE_UNAVAILABLE, 'TRANSACTION_UNAVAILABLE');
  }
}

export interface TransactionRunnerOptions {
  startSession?: () => Promise<ClientSession>;
  isProduction?: boolean;
}

const isUnsupportedTransactionError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: number; codeName?: string; message?: string };
  if (errObj.code === 20 || errObj.codeName === 'IllegalOperation') {
    return true;
  }
  const msg = typeof errObj.message === 'string' ? errObj.message : '';
  return /Transactions are not supported|Transaction numbers are only allowed on a replica set member|sessions are not supported/i.test(
    msg
  );
};

/**
 * Executes an atomic multi-document operation strictly inside a MongoDB replica-set transaction.
 * Fails closed when transaction support is unavailable rather than falling back to compensating writes.
 */
export async function runInReplicaSetTransaction<T>(
  operation: (session: ClientSession) => Promise<T>,
  options: TransactionRunnerOptions = {}
): Promise<T> {
  const sessionFactory = options.startSession ?? (() => mongoose.startSession());
  const isProd = options.isProduction ?? config.isProduction;

  let session: ClientSession;
  try {
    session = await sessionFactory();
  } catch (err: unknown) {
    if (isUnsupportedTransactionError(err) || isProd) {
      throw new TransactionUnavailableError();
    }
    throw new TransactionUnavailableError(
      err instanceof Error ? err.message : 'Unable to start MongoDB transaction session'
    );
  }

  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } catch (err: unknown) {
    if (isUnsupportedTransactionError(err)) {
      throw new TransactionUnavailableError(
        isProd
          ? 'Transactional database support is required in production'
          : 'MongoDB replica-set transactions are required for atomic multi-document writes'
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
