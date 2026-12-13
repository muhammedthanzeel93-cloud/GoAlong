import { redactLogData } from './logger.js';

export interface ErrorCaptureContext {
  requestId?: string;
  correlationId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  code?: string;
  accountId?: string;
}

/**
 * Provider-independent error tracking abstraction.
 * Integrates with Sentry / OpenTelemetry when configured in deployment.
 */
export interface IErrorTracker {
  captureException(error: Error, context?: ErrorCaptureContext): void;
}

export class NoopErrorTracker implements IErrorTracker {
  public captureException(error: Error, context?: ErrorCaptureContext): void {
    // Intentionally a no-op until Sentry SDK (@sentry/node) is enabled in deployment.
    // Callers still emit redacted structured error logs via logger.error.
    void error;
    void redactLogData(context);
  }
}

let activeErrorTracker: IErrorTracker = new NoopErrorTracker();

export function setErrorTracker(tracker: IErrorTracker): void {
  activeErrorTracker = tracker;
}

export function getErrorTracker(): IErrorTracker {
  return activeErrorTracker;
}
