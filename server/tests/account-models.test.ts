import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { TouristProfileModel } from '../src/modules/users/tourist-profile.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { AdminProfileModel } from '../src/modules/users/admin-profile.model.js';

describe('Day 07: Core Account-Related MongoDB Models Test Suite', () => {
  const dummyObjectId = new mongoose.Types.ObjectId();

  // Test 1: Account Creation
  it('1. should create and validate a valid Account document', async () => {
    const account = new AccountModel({
      email: 'traveler@keralatourism.org',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$v7aDUMMYHASH',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    const validationError = account.validateSync();
    assert.equal(validationError, undefined, 'Valid account should pass validation');
    assert.equal(account.email, 'traveler@keralatourism.org');
    assert.equal(account.accountType, 'TOURIST');
    assert.equal(account.status, 'ACTIVE');
    assert.equal(account.emailVerifiedAt, null);
    assert.equal(account.lastLoginAt, null);

    // Verify passwordHash is hidden from JSON serialization
    const json = account.toJSON();
    assert.equal(json.passwordHash, undefined, 'passwordHash must be omitted in toJSON');
  });

  // Test 2: Duplicate Email Rejection (Index Specification)
  it('2. should enforce unique index on Account email', () => {
    const indexes = AccountModel.schema.indexes();
    const emailIndex = indexes.find(([fields]) => fields.email === 1);
    assert.ok(emailIndex, 'Index on email field must exist');
    assert.equal(emailIndex[1]?.unique, true, 'Email index must be unique');
  });

  // Test 3: Email Normalization
  it('3. should normalize email addresses (lowercase and trim)', async () => {
    const account = new AccountModel({
      email: '  Ravi.Menon@KERALA.Org  ',
      passwordHash: 'dummyHash1234567890',
      accountType: ACCOUNT_TYPES.TOURIST,
    });

    assert.equal(
      account.email,
      'ravi.menon@kerala.org',
      'Email must be normalized on assignment via schema setter'
    );
  });

  // Test 4: Invalid Account Type Rejection
  it('4. should fail validation when accountType is invalid', () => {
    const account = new AccountModel({
      email: 'user@example.com',
      passwordHash: 'dummyHash',
      accountType: 'INVALID_TYPE' as unknown as typeof ACCOUNT_TYPES.TOURIST,
    });

    const err = account.validateSync();
    assert.ok(err, 'Validation error should be triggered');
    assert.ok(err.errors.accountType, 'accountType should have validation error');
  });

  // Test 5: Tourist Profile Creation
  it('5. should create and validate a TouristProfile document', () => {
    const profile = new TouristProfileModel({
      accountId: dummyObjectId,
      firstName: 'Anjali',
      lastName: 'Nair',
      phoneNumber: '+919876543210',
      preferredLanguage: 'ml',
      bio: 'Lover of Wayanad misty trails and Kathakali heritage.',
    });

    const err = profile.validateSync();
    assert.equal(err, undefined, 'TouristProfile should pass validation');
    assert.equal(profile.fullName, 'Anjali Nair', 'Virtual fullName must concatenate first and last name');
    assert.equal(profile.preferredLanguage, 'ml');
  });

  // Test 6: Duplicate Tourist Profile Rejection (Index Specification)
  it('6. should enforce unique index on TouristProfile accountId', () => {
    const indexes = TouristProfileModel.schema.indexes();
    const accountIdIndex = indexes.find(([fields]) => fields.accountId === 1);
    assert.ok(accountIdIndex, 'Index on accountId must exist');
    assert.equal(accountIdIndex[1]?.unique, true, 'accountId index must be unique to enforce 1 profile per account');
  });

  // Test 7: Business Profile Verification Status & Secure Storage
  it('7. should enforce default PENDING verificationStatus and reject public URLs in document storage keys', () => {
    const validProfile = new BusinessProfileModel({
      accountId: dummyObjectId,
      businessName: 'Kumarakom Backwater Heritage Homestay',
      businessType: BUSINESS_TYPES.HOMESTAY,
      businessAddress: {
        street: 'Lake Road, Kavanattinkara',
        city: 'Kumarakom',
        district: 'Kottayam',
        state: 'Kerala',
        pincode: '686563',
      },
      contactNumber: '+919447123456',
      documents: [
        {
          documentType: 'HOMESTAY_CLASSIFICATION',
          storageKey: 'secure-vault/homestays/2026/cert-889.pdf',
          fileName: 'classification_cert.pdf',
          mimeType: 'application/pdf',
        },
      ],
    });

    const err = validProfile.validateSync();
    assert.equal(err, undefined, 'Valid business profile must pass validation');
    assert.equal(
      validProfile.verificationStatus,
      VERIFICATION_STATUSES.PENDING,
      'Default verification status must be PENDING'
    );

    // Test rejection of public HTTP URL in storageKey
    const invalidProfile = new BusinessProfileModel({
      accountId: dummyObjectId,
      businessName: 'Test Resort',
      businessType: BUSINESS_TYPES.RESORT,
      businessAddress: {
        street: 'Beach Rd',
        city: 'Kovalam',
        district: 'Thiruvananthapuram',
        state: 'Kerala',
        pincode: '695527',
      },
      contactNumber: '+919447000000',
      documents: [
        {
          documentType: 'GST_CERTIFICATE',
          storageKey: 'https://public-cdn.com/my-gst.pdf', // Public URL violation
          fileName: 'gst.pdf',
          mimeType: 'application/pdf',
        },
      ],
    });

    const invalidErr = invalidProfile.validateSync();
    assert.ok(invalidErr, 'Validation must fail when storageKey is a public URL');
    assert.ok(
      invalidErr.errors['documents.0.storageKey'],
      'documents.0.storageKey must fail validation'
    );
  });

  // Test 8: Admin Profile Validation
  it('8. should validate AdminProfile permissions and enforce non-empty valid permissions array', () => {
    const validAdmin = new AdminProfileModel({
      accountId: dummyObjectId,
      displayName: 'Kerala RT Mission Supervisor',
      permissions: [ADMIN_PERMISSIONS.VERIFY_BUSINESS, ADMIN_PERMISSIONS.VIEW_AUDIT_LOGS],
      adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
      mfaEnabled: true,
    });

    const err = validAdmin.validateSync();
    assert.equal(err, undefined, 'Valid admin profile must pass validation');

    // Test rejection of empty permissions
    const invalidAdmin = new AdminProfileModel({
      accountId: dummyObjectId,
      displayName: 'Unauthorized Admin',
      permissions: [],
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
    });

    const emptyPermErr = invalidAdmin.validateSync();
    assert.ok(emptyPermErr, 'Admin profile with empty permissions must fail validation');
    assert.ok(emptyPermErr.errors.permissions, 'permissions field must report error');
  });

  // Test 9: Session Expiration & Revocation Method
  it('9. should configure TTL index on expiresAt and verify isRevoked() logic', () => {
    const indexes = SessionModel.schema.indexes();
    const expiresAtIndex = indexes.find(([fields]) => fields.expiresAt === 1);
    assert.ok(expiresAtIndex, 'Index on expiresAt must exist');
    assert.equal(
      expiresAtIndex[1]?.expireAfterSeconds,
      0,
      'expiresAt must have TTL expireAfterSeconds: 0'
    );

    // Active session
    const futureDate = new Date(Date.now() + 3600000); // +1 hour
    const activeSession = new SessionModel({
      accountId: dummyObjectId,
      refreshTokenHash: 'a'.repeat(64),
      expiresAt: futureDate,
    });
    assert.equal(activeSession.isRevoked(), false, 'Future session without revokedAt must not be revoked');

    // Manually revoked session
    activeSession.revokedAt = new Date();
    assert.equal(activeSession.isRevoked(), true, 'Session with revokedAt must report isRevoked() === true');

    // Expired session
    const pastDate = new Date(Date.now() - 3600000); // -1 hour
    const expiredSession = new SessionModel({
      accountId: dummyObjectId,
      refreshTokenHash: 'b'.repeat(64),
      expiresAt: pastDate,
    });
    assert.equal(expiredSession.isRevoked(), true, 'Session with past expiresAt must report isRevoked() === true');
  });

  // Test 10: Session Token Hash Storage
  it('10. should enforce 64-character SHA-256 hexadecimal hash on refreshTokenHash and unique index', () => {
    const indexes = SessionModel.schema.indexes();
    const tokenHashIndex = indexes.find(([fields]) => fields.refreshTokenHash === 1);
    assert.ok(tokenHashIndex, 'Index on refreshTokenHash must exist');
    assert.equal(tokenHashIndex[1]?.unique, true, 'refreshTokenHash index must be unique');

    // Reject non-hexadecimal or wrong length token
    const invalidSession = new SessionModel({
      accountId: dummyObjectId,
      refreshTokenHash: 'plaintext-token-not-a-hash',
      expiresAt: new Date(Date.now() + 10000),
    });

    const err = invalidSession.validateSync();
    assert.ok(err, 'Plaintext token must fail validation');
    assert.ok(err.errors.refreshTokenHash, 'refreshTokenHash must report format error');

    // Accept valid 64-character hex hash
    const validSession = new SessionModel({
      accountId: dummyObjectId,
      refreshTokenHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      expiresAt: new Date(Date.now() + 10000),
      deviceInformation: {
        platform: 'iOS',
        userAgent: 'KeramMobileApp/1.0.0',
      },
    });

    const validErr = validSession.validateSync();
    assert.equal(validErr, undefined, 'Valid 64-char SHA-256 hash must pass validation');
  });
});
