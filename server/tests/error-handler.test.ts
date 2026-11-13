import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  InternalServerError,
} from '../src/shared/errors/index.js';

describe('Task 6 & 8: Centralized Error Hierarchy & Serialization', () => {
  it('should instantiate ValidationError with status 400 and code VALIDATION_ERROR', () => {
    const err = new ValidationError('Invalid email format', [{ field: 'email', message: 'Malformed' }]);
    assert.equal(err.statusCode, 400);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.message, 'Invalid email format');
    assert.equal(err.details?.length, 1);

    const serialized = err.serialize(false);
    assert.equal(serialized.success, false);
    assert.equal(serialized.code, 'VALIDATION_ERROR');
    assert.equal(serialized.errors?.[0].field, 'email');
    assert.equal(serialized.stack, undefined);
  });

  it('should instantiate UnauthorizedError with status 401', () => {
    const err = new UnauthorizedError();
    assert.equal(err.statusCode, 401);
    assert.equal(err.code, 'UNAUTHORIZED');
  });

  it('should instantiate ForbiddenError with status 403', () => {
    const err = new ForbiddenError();
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, 'FORBIDDEN');
  });

  it('should instantiate NotFoundError with status 404', () => {
    const err = new NotFoundError('Destination not found');
    assert.equal(err.statusCode, 404);
    assert.equal(err.code, 'NOT_FOUND');
    assert.equal(err.message, 'Destination not found');
  });

  it('should instantiate ConflictError with status 409', () => {
    const err = new ConflictError('User phone already registered');
    assert.equal(err.statusCode, 409);
    assert.equal(err.code, 'CONFLICT');
  });

  it('should instantiate InternalServerError with status 500', () => {
    const err = new InternalServerError();
    assert.equal(err.statusCode, 500);
    assert.equal(err.code, 'INTERNAL_SERVER_ERROR');
  });

  it('should suppress stack traces when includeStack is false', () => {
    const err = new AppError('General operational error', 400, 'BAD_REQUEST');
    const serializedNoStack = err.serialize(false);
    assert.equal(serializedNoStack.stack, undefined);

    const serializedWithStack = err.serialize(true);
    assert.ok(typeof serializedWithStack.stack === 'string');
  });
});
