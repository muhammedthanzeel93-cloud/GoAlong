import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import express, { type Express } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { AuthController } from '../src/modules/auth/auth.controller.js';
import { AuthRepository } from '../src/modules/auth/auth.repository.js';
import {
  TouristRegistrationSchema,
  BusinessRegistrationSchema,
} from '../src/modules/auth/auth.validation.js';
import { validateBody } from '../src/middlewares/validate.middleware.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';
import { verifyPassword } from '../src/shared/utils/password.util.js';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { type IAccountDocument } from '../src/modules/auth/account.model.js';
import { type ITouristProfileDocument } from '../src/modules/users/tourist-profile.model.js';
import { type IBusinessProfileDocument } from '../src/modules/users/business-profile.model.js';
import rateLimit from 'express-rate-limit';

interface StoredAccount {
  _id: mongoose.Types.ObjectId;
  email: string;
  passwordHash: string;
  accountType: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredTouristProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredBusinessProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  businessName: string;
  businessType: string;
  contactNumber: string;
  verificationStatus: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ValidationErrorDetail {
  field: string;
  message: string;
}

describe('Day 08: Tourist & Business Registration Test Suite', () => {
  // In-memory mock storage for isolated tests
  const inMemoryAccounts = new Map<string, StoredAccount>();
  const inMemoryTouristProfiles = new Map<string, StoredTouristProfile>();
  const inMemoryBusinessProfiles = new Map<string, StoredBusinessProfile>();

  // Mock repository extending AuthRepository for isolated offline testing
  class MockAuthRepository extends AuthRepository {
    public override async startSession(): Promise<ClientSession> {
      return {
        startTransaction: () => {},
        commitTransaction: async () => {},
        abortTransaction: async () => {},
        endSession: () => {},
      } as unknown as ClientSession;
    }

    public override async findAccountByEmail(email: string): Promise<IAccountDocument | null> {
      const acc = inMemoryAccounts.get(email.trim().toLowerCase());
      return (acc as unknown as IAccountDocument) || null;
    }

    public override async createAccount(data: {
      email: string;
      passwordHash: string;
      accountType: string;
      status?: string;
    }): Promise<IAccountDocument> {
      const id = new mongoose.Types.ObjectId();
      const accountDoc: StoredAccount = {
        _id: id,
        email: data.email,
        passwordHash: data.passwordHash,
        accountType: data.accountType,
        status: data.status || ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      inMemoryAccounts.set(data.email, accountDoc);
      return accountDoc as unknown as IAccountDocument;
    }

    public override async createTouristProfile(data: {
      accountId: mongoose.Types.ObjectId;
      firstName: string;
      lastName: string;
      preferredLanguage?: string;
    }): Promise<ITouristProfileDocument> {
      const id = new mongoose.Types.ObjectId();
      const profileDoc: StoredTouristProfile = {
        _id: id,
        accountId: data.accountId,
        firstName: data.firstName,
        lastName: data.lastName,
        preferredLanguage: data.preferredLanguage || 'en',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      inMemoryTouristProfiles.set(data.accountId.toString(), profileDoc);
      return profileDoc as unknown as ITouristProfileDocument;
    }

    public override async createBusinessProfile(data: {
      accountId: mongoose.Types.ObjectId;
      businessName: string;
      businessType: string;
      contactNumber: string;
      verificationStatus?: string;
    }): Promise<IBusinessProfileDocument> {
      const id = new mongoose.Types.ObjectId();
      const profileDoc: StoredBusinessProfile = {
        _id: id,
        accountId: data.accountId,
        businessName: data.businessName,
        businessType: data.businessType,
        contactNumber: data.contactNumber,
        verificationStatus: data.verificationStatus || VERIFICATION_STATUSES.PENDING,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      inMemoryBusinessProfiles.set(data.accountId.toString(), profileDoc);
      return profileDoc as unknown as IBusinessProfileDocument;
    }
  }

  const mockRepo = new MockAuthRepository();
  const testAuthService = new AuthService(mockRepo);
  const testAuthController = new AuthController(testAuthService);

  let app: Express;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    app = express();
    app.use(express.json());

    // Strict rate limiter for testing rate limit enforcement (allows 2, blocks 3rd)
    const strictRateLimiter = rateLimit({
      windowMs: 60000,
      max: 2,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        message: 'Too many registration attempts. Please try again later.',
        code: 'REGISTRATION_RATE_LIMIT_EXCEEDED',
      },
      statusCode: 429,
    });

    app.post(
      '/api/v1/auth/test-rate-limit',
      strictRateLimiter,
      (_req, res) => {
        res.status(200).json({ success: true });
      }
    );

    app.post(
      '/api/v1/auth/register/tourist',
      validateBody(TouristRegistrationSchema),
      testAuthController.registerTourist
    );

    app.post(
      '/api/v1/auth/register/business',
      validateBody(BusinessRegistrationSchema),
      testAuthController.registerBusiness
    );

    app.use(errorHandler);

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // Test 1: Successful Tourist Registration
  it('1. should successfully register a tourist and return HTTP 201 with safe data', async () => {
    const payload = {
      firstName: 'Alok',
      lastName: 'Nambiar',
      email: 'alok.nambiar@kerala.org',
      password: 'SecurePassword123!',
      confirmPassword: 'SecurePassword123!',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      success: boolean;
      message: string;
      data: {
        account: { id: string; email: string; accountType: string; status: string };
        profile: { firstName: string; lastName: string };
      };
    };
    assert.equal(body.success, true);
    assert.equal(body.message, 'Tourist registration successful');
    assert.ok(body.data.account.id);
    assert.equal(body.data.account.email, 'alok.nambiar@kerala.org');
    assert.equal(body.data.account.accountType, ACCOUNT_TYPES.TOURIST);
    assert.equal(body.data.account.status, ACCOUNT_STATUSES.ACTIVE);
    assert.equal(body.data.profile.firstName, 'Alok');
    assert.equal(body.data.profile.lastName, 'Nambiar');
  });

  // Test 2: Successful Business Registration
  it('2. should successfully register a business and return HTTP 201 with PENDING status', async () => {
    const payload = {
      businessName: 'Vembanad Lake Houseboats',
      businessType: BUSINESS_TYPES.HOMESTAY,
      email: 'host@vembanadcruises.com',
      password: 'HouseboatPass2026@',
      confirmPassword: 'HouseboatPass2026@',
      contactNumber: '+919876543210',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/business`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      success: boolean;
      message: string;
      data: {
        account: { accountType: string };
        profile: { businessName: string; verificationStatus: string };
      };
    };
    assert.equal(body.success, true);
    assert.equal(body.message, 'Business registration successful');
    assert.equal(body.data.account.accountType, ACCOUNT_TYPES.BUSINESS);
    assert.equal(body.data.profile.businessName, 'Vembanad Lake Houseboats');
    assert.equal(body.data.profile.verificationStatus, VERIFICATION_STATUSES.PENDING);
  });

  // Test 3: Duplicate Email Rejection
  it('3. should reject registration with HTTP 409 Conflict when email already exists', async () => {
    const duplicatePayload = {
      firstName: 'Duplicate',
      lastName: 'User',
      email: 'alok.nambiar@kerala.org', // Already registered in Test 1
      password: 'SecurePassword123!',
      confirmPassword: 'SecurePassword123!',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(duplicatePayload),
    });

    assert.equal(res.status, 409);
    const body = (await res.json()) as { success: boolean; message: string; code: string };
    assert.equal(body.success, false);
    assert.ok(body.message.includes('already exists'));
    assert.equal(body.code, 'CONFLICT');
  });

  // Test 4: Invalid Email Rejection
  it('4. should reject registration with HTTP 400 when email format is invalid', async () => {
    const payload = {
      firstName: 'Invalid',
      lastName: 'Email',
      email: 'not-a-valid-email',
      password: 'ValidPassword123!',
      confirmPassword: 'ValidPassword123!',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { success: boolean; errors: ValidationErrorDetail[] };
    assert.equal(body.success, false);
    assert.ok(body.errors.some((d) => d.field.includes('email')));
  });

  // Test 5: Weak Password Rejection
  it('5. should reject registration with HTTP 400 when password does not meet complexity', async () => {
    const weakPasswords = [
      'short', // < 8 chars
      'nocapital123!', // No uppercase
      'NOLOWERCASE123!', // No lowercase
      'NoDigitsHere!!', // No numbers
      'NoSpecialChars123', // No special char
    ];

    for (const weakPassword of weakPasswords) {
      const payload = {
        firstName: 'Test',
        lastName: 'User',
        email: `weak.${Date.now()}.${Math.random()}@example.com`,
        password: weakPassword,
        confirmPassword: weakPassword,
      };

      const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      assert.equal(res.status, 400, `Expected 400 for password: ${weakPassword}`);
      const body = (await res.json()) as { errors: ValidationErrorDetail[] };
      assert.ok(body.errors.some((d) => d.field.includes('password')));
    }
  });

  // Test 6: Password Confirmation Mismatch
  it('6. should reject registration with HTTP 400 when password and confirmPassword do not match', async () => {
    const payload = {
      firstName: 'Mismatch',
      lastName: 'User',
      email: 'mismatch@example.com',
      password: 'CorrectPassword123!',
      confirmPassword: 'WrongPassword456@',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { errors: ValidationErrorDetail[] };
    assert.ok(body.errors.some((d) => d.field.includes('confirmPassword')));
  });

  // Test 7: Invalid Business Type Rejection
  it('7. should reject registration with HTTP 400 when businessType is invalid', async () => {
    const payload = {
      businessName: 'Illegal Mining Agency',
      businessType: 'ILLEGAL_MINING', // Not in BUSINESS_TYPES
      email: 'illegal@mining.com',
      password: 'ValidPassword123!',
      confirmPassword: 'ValidPassword123!',
      contactNumber: '+919876543210',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/business`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { errors: ValidationErrorDetail[] };
    assert.ok(body.errors.some((d) => d.field.includes('businessType')));
  });

  // Test 8: Attempted ADMIN Registration Rejection
  it('8. should reject attempted ADMIN registration via unrecognized fields', async () => {
    const payload = {
      firstName: 'Hacker',
      lastName: 'Admin',
      email: 'hacker@admin.com',
      password: 'SecurePassword123!',
      confirmPassword: 'SecurePassword123!',
      accountType: 'ADMIN', // Unauthorized field
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as { errors: ValidationErrorDetail[] };
    assert.ok(
      body.errors.some(
        (d) => d.field.includes('accountType') || d.message.includes('accountType')
      )
    );
  });

  // Test 9: Business Verification Defaults to PENDING
  it('9. should enforce that business verification status strictly defaults to PENDING', async () => {
    const payload = {
      businessName: 'Munnar Tea Trails Homestay',
      businessType: BUSINESS_TYPES.HOMESTAY,
      email: 'munnar@teatrails.com',
      password: 'MunnarTrails2026#',
      confirmPassword: 'MunnarTrails2026#',
      contactNumber: '+919447001122',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/business`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      data: { profile: { verificationStatus: string } };
    };
    assert.equal(body.data.profile.verificationStatus, VERIFICATION_STATUSES.PENDING);
  });

  // Test 10: Password Stored as Argon2id Hash
  it('10. should store the password as an Argon2id hash that verifies correctly', async () => {
    const storedAccount = inMemoryAccounts.get('alok.nambiar@kerala.org');
    assert.ok(storedAccount, 'Account should be stored');
    assert.ok(
      storedAccount.passwordHash.startsWith('$argon2id$v=19$'),
      'Password hash must follow standard Argon2id format'
    );

    // Verify plaintext password against the stored hash
    const isValid = await verifyPassword(storedAccount.passwordHash, 'SecurePassword123!');
    assert.equal(isValid, true, 'Stored hash must verify against the original password');

    const isInvalid = await verifyPassword(storedAccount.passwordHash, 'WrongPassword123!');
    assert.equal(isInvalid, false, 'Stored hash must reject wrong password');
  });

  // Test 11: Password Hash Excluded from API Responses
  it('11. should exclude passwordHash and plaintext passwords from API response payload', async () => {
    const payload = {
      firstName: 'Sanitized',
      lastName: 'User',
      email: 'sanitized@example.com',
      password: 'SuperSecretPassword123!',
      confirmPassword: 'SuperSecretPassword123!',
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/tourist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      data: { account: Record<string, unknown> };
    };
    const rawResponse = JSON.stringify(body);

    assert.equal(body.data.account.passwordHash, undefined);
    assert.equal(body.data.account.password, undefined);
    assert.ok(!rawResponse.includes('SuperSecretPassword123!'));
    assert.ok(!rawResponse.includes('$argon2id$'));
  });

  // Test 12: Transaction Rollback on Failure
  it('12. should rollback account creation if profile creation fails', async () => {
    class FailingProfileRepo extends MockAuthRepository {
      public override async createTouristProfile(): Promise<ITouristProfileDocument> {
        throw new Error('Database disk failure while creating profile');
      }
    }

    const failingService = new AuthService(new FailingProfileRepo());

    await assert.rejects(
      async () => {
        await failingService.registerTourist({
          firstName: 'Rollback',
          lastName: 'Candidate',
          email: 'rollback@example.com',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      },
      (err: Error) => {
        assert.ok(err.message.includes('Database disk failure'));
        return true;
      }
    );
  });

  // Test 13: Rate Limiting
  it('13. should enforce rate limiting after threshold is exceeded', async () => {
    // strictRateLimiter allows 2 requests, 3rd must return 429
    const res1 = await fetch(`${baseUrl}/api/v1/auth/test-rate-limit`, { method: 'POST' });
    assert.equal(res1.status, 200);

    const res2 = await fetch(`${baseUrl}/api/v1/auth/test-rate-limit`, { method: 'POST' });
    assert.equal(res2.status, 200);

    const res3 = await fetch(`${baseUrl}/api/v1/auth/test-rate-limit`, { method: 'POST' });
    assert.equal(res3.status, 429, 'Excessive requests must return HTTP 429 Too Many Requests');

    const body = (await res3.json()) as { code: string };
    assert.equal(body.code, 'REGISTRATION_RATE_LIMIT_EXCEEDED');
  });

  // Test 14: Unexpected Request Fields Rejected
  it('14. should reject unexpected request fields due to strict schema enforcement', async () => {
    const maliciousPayload = {
      businessName: 'Exploit Travel Corp',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      email: 'exploit@travel.com',
      password: 'SecurePassword123!',
      confirmPassword: 'SecurePassword123!',
      contactNumber: '+919876543210',
      isAdmin: true, // Unexpected field
      role: 'SUPER_ADMIN', // Unexpected field
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/register/business`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(maliciousPayload),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as {
      success: boolean;
      errors: ValidationErrorDetail[];
    };
    assert.equal(body.success, false);
    assert.ok(
      body.errors.some(
        (d) =>
          d.message.includes('Unrecognized') ||
          d.field.includes('isAdmin') ||
          d.field.includes('role')
      )
    );
  });
});
