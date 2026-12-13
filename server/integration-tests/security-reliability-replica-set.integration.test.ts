/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
  AGENCY_CATEGORIES,
  AGENCY_DOCUMENT_MIME_TYPES,
  AGENCY_DOCUMENT_TYPES,
  BOOKING_STATUSES,
  BUSINESS_TYPES,
  DEVICE_PLATFORMS,
  MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  PROPERTY_TYPES,
  RAZORPAY_WEBHOOK_EVENTS,
  ROOM_CATEGORIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  VERIFICATION_STATUSES,
} from '@keram/constants';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;
const TEST_KEY_ID = 'rzp_test_day27_sec_key';
const TEST_KEY_SECRET = 'rzp_test_day27_sec_secret_abcdef';
const TEST_WEBHOOK_SECRET = 'rzp_test_day27_sec_webhook_abcdef';

process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

function signWebhook(rawBody: string | Buffer): string {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

describe('Day 27: OWASP API Security, BOLA, Concurrency & Reliability Suite', () => {
  let server: http.Server;
  let baseUrl: string;
  const originalFetch = globalThis.fetch;
  let razorpayOrderSeq = 0;

  let AccountModel: any;
  let AdminProfileModel: any;
  let BusinessProfileModel: any;
  let TouristProfileModel: any;
  let SessionModel: any;
  let MediaModel: any;
  let PropertyModel: any;
  let RoomTypeModel: any;
  let RoomInventoryModel: any;
  let BookingModel: any;
  let InventoryHoldModel: any;
  let BookingIdempotencyModel: any;
  let PaymentModel: any;
  let PaymentWebhookEventModel: any;
  let PaymentIdempotencyModel: any;
  let DeviceTokenModel: any;
  let NotificationModel: any;
  let NotificationOutboxModel: any;
  let NotificationPreferenceModel: any;
  let AuditLogModel: any;
  let InventoryService: any;
  let InventoryRepository: any;
  let NotificationDeliveryWorker: any;
  let NotificationRepository: any;
  let AuditLogService: any;
  let config: any;
  let hashPassword: (pw: string) => Promise<string>;
  let addDaysToIsoDate: (iso: string, days: number) => string;
  let getTodayInIST: () => string;

  async function apiJson<T = any>(
    urlPath: string,
    options: {
      method?: string;
      token?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {}
  ): Promise<{ status: number; body: T; text: string }> {
    const headers: Record<string, string> = {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    };

    const res = await originalFetch(`${baseUrl}${urlPath}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: res.status, body, text };
  }

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error('MONGO_REPLICA_TEST_URL is required for Day 27 Security & Reliability tests');
    }

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith('https://api.razorpay.com/v1/orders') && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body ?? '{}'));
        razorpayOrderSeq += 1;
        return new Response(
          JSON.stringify({
            id: `order_sec27_${String(razorpayOrderSeq).padStart(4, '0')}`,
            amount: parsed.amount,
            currency: parsed.currency,
            status: 'created',
            receipt: parsed.receipt,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input as any, init);
    }) as typeof fetch;

    const [
      appMod,
      envMod,
      accountMod,
      adminMod,
      bizMod,
      touristMod,
      sessMod,
      mediaMod,
      propMod,
      roomTypeMod,
      roomInvMod,
      bookingMod,
      holdMod,
      bookingIdempMod,
      paymentMod,
      webhookMod,
      payIdempMod,
      devMod,
      notifMod,
      outboxMod,
      prefMod,
      auditMod,
      roomSvcMod,
      roomRepoMod,
      notifWorkerMod,
      notifRepoMod,
      auditSvcMod,
      pwUtilMod,
      dateUtilMod,
    ] = await Promise.all([
      import('../src/app.js'),
      import('../src/config/env.config.js'),
      import('../src/modules/auth/account.model.js'),
      import('../src/modules/users/admin-profile.model.js'),
      import('../src/modules/users/business-profile.model.js'),
      import('../src/modules/users/tourist-profile.model.js'),
      import('../src/modules/auth/session.model.js'),
      import('../src/modules/media/media.model.js'),
      import('../src/modules/properties/property.model.js'),
      import('../src/modules/rooms/room-type.model.js'),
      import('../src/modules/rooms/inventory.model.js'),
      import('../src/modules/bookings/booking.model.js'),
      import('../src/modules/bookings/inventory-hold.model.js'),
      import('../src/modules/bookings/booking-idempotency.model.js'),
      import('../src/modules/payments/payment.model.js'),
      import('../src/modules/payments/payment-webhook-event.model.js'),
      import('../src/modules/payments/payment-idempotency.model.js'),
      import('../src/modules/notifications/device-token.model.js'),
      import('../src/modules/notifications/notification.model.js'),
      import('../src/modules/notifications/notification-outbox.model.js'),
      import('../src/modules/notifications/notification-preference.model.js'),
      import('../src/modules/audit/audit-log.model.js'),
      import('../src/modules/rooms/inventory.service.js'),
      import('../src/modules/rooms/inventory.repository.js'),
      import('../src/modules/notifications/notification-delivery.worker.js'),
      import('../src/modules/notifications/notification.repository.js'),
      import('../src/modules/audit/audit-log.service.js'),
      import('../src/shared/utils/password.util.js'),
      import('../src/modules/rooms/room-date.util.js'),
    ]);

    config = envMod.config;
    AccountModel = accountMod.AccountModel;
    AdminProfileModel = adminMod.AdminProfileModel;
    BusinessProfileModel = bizMod.BusinessProfileModel;
    TouristProfileModel = touristMod.TouristProfileModel;
    SessionModel = sessMod.SessionModel;
    MediaModel = mediaMod.MediaModel;
    PropertyModel = propMod.PropertyModel;
    RoomTypeModel = roomTypeMod.RoomTypeModel;
    RoomInventoryModel = roomInvMod.RoomInventoryModel;
    BookingModel = bookingMod.BookingModel;
    InventoryHoldModel = holdMod.InventoryHoldModel;
    BookingIdempotencyModel = bookingIdempMod.BookingIdempotencyModel;
    PaymentModel = paymentMod.PaymentModel;
    PaymentWebhookEventModel = webhookMod.PaymentWebhookEventModel;
    PaymentIdempotencyModel = payIdempMod.PaymentIdempotencyModel;
    DeviceTokenModel = devMod.DeviceTokenModel;
    NotificationModel = notifMod.NotificationModel;
    NotificationOutboxModel = outboxMod.NotificationOutboxModel;
    NotificationPreferenceModel = prefMod.NotificationPreferenceModel;
    AuditLogModel = auditMod.AuditLogModel;
    InventoryService = roomSvcMod.InventoryService;
    InventoryRepository = roomRepoMod.InventoryRepository;
    NotificationDeliveryWorker = notifWorkerMod.NotificationDeliveryWorker;
    NotificationRepository = notifRepoMod.NotificationRepository;
    AuditLogService = auditSvcMod.AuditLogService;
    hashPassword = pwUtilMod.hashPassword;
    addDaysToIsoDate = dateUtilMod.addDaysToIsoDate;
    getTodayInIST = dateUtilMod.getTodayInIST;

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day27_security_test',
      serverSelectionTimeoutMS: 5000,
    });

    await Promise.all([
      AccountModel.createIndexes(),
      AdminProfileModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      TouristProfileModel.createIndexes(),
      SessionModel.createIndexes(),
      MediaModel.createIndexes(),
      PropertyModel.createIndexes(),
      RoomTypeModel.createIndexes(),
      RoomInventoryModel.createIndexes(),
      BookingModel.createIndexes(),
      InventoryHoldModel.createIndexes(),
      BookingIdempotencyModel.createIndexes(),
      PaymentModel.createIndexes(),
      PaymentWebhookEventModel.createIndexes(),
      PaymentIdempotencyModel.createIndexes(),
      DeviceTokenModel.createIndexes(),
      NotificationModel.createIndexes(),
      NotificationOutboxModel.createIndexes(),
      NotificationPreferenceModel.createIndexes(),
      AuditLogModel.createIndexes(),
    ]);

    const app = appMod.createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    razorpayOrderSeq = 0;
    await Promise.all([
      AccountModel.deleteMany({}),
      AdminProfileModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      TouristProfileModel.deleteMany({}),
      SessionModel.deleteMany({}),
      MediaModel.deleteMany({}),
      PropertyModel.deleteMany({}),
      RoomTypeModel.deleteMany({}),
      RoomInventoryModel.deleteMany({}),
      BookingModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      BookingIdempotencyModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      PaymentWebhookEventModel.deleteMany({}),
      PaymentIdempotencyModel.deleteMany({}),
      DeviceTokenModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      NotificationOutboxModel.deleteMany({}),
      NotificationPreferenceModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
  });

  it('Authentication Security: JWT tampering, expired tokens, replay reuse detection, concurrent refresh & logout validation', async () => {
    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Sec',
        lastName: 'Tourist',
        email: 'sectourist@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const login = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'sectourist@example.com', password: 'Password!2026' },
    });
    const accountId = login.body.data.account.id as string;
    const validAccess = login.body.data.tokens.accessToken as string;
    const rt1 = login.body.data.tokens.refreshToken as string;

    // 1. Missing / malformed / invalid-signature / expired JWT tokens rejected with 401
    assert.equal((await apiJson('/api/v1/auth/me')).status, 401);
    assert.equal((await apiJson('/api/v1/auth/me', { token: 'malformed.jwt.token' })).status, 401);
    const forgedToken = jwt.sign(
      { sub: accountId, accountType: ACCOUNT_TYPES.TOURIST, type: 'access' },
      'wrong-attacker-signing-secret-0123456789abcdef',
      { issuer: config.jwt.issuer, audience: config.jwt.audience, expiresIn: '15m' }
    );
    assert.equal((await apiJson('/api/v1/auth/me', { token: forgedToken })).status, 401);

    const expiredToken = jwt.sign(
      { sub: accountId, accountType: ACCOUNT_TYPES.TOURIST, type: 'access' },
      config.jwt.accessSecret,
      { issuer: config.jwt.issuer, audience: config.jwt.audience, expiresIn: '-10s' }
    );
    assert.equal((await apiJson('/api/v1/auth/me', { token: expiredToken })).status, 401);

    // 2. Concurrent refresh race: at most 1 succeeds and family compromise revokes ALL tokens
    const [refA, refB] = await Promise.all([
      apiJson('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: rt1 } }),
      apiJson('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: rt1 } }),
    ]);
    const refStatuses = [refA.status, refB.status].sort();
    assert.ok(
      (refStatuses[0] === 200 && refStatuses[1] === 401) ||
        (refStatuses[0] === 401 && refStatuses[1] === 401)
    );

    // Subsequent attempt using any rotated token fails because family was compromised/revoked
    const winner = refA.status === 200 ? refA : refB.status === 200 ? refB : null;
    if (winner) {
      const winnerRt = winner.body.data.tokens.refreshToken as string;
      const postRaceCheck = await apiJson('/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: winnerRt },
      });
      assert.equal(postRaceCheck.status, 401);
    }
    const remainingActiveSessions = await SessionModel.countDocuments({
      accountId: new Types.ObjectId(accountId),
      revokedAt: null,
    });
    assert.equal(remainingActiveSessions, 0);

    // 3. NoSQL injection / non-string payload on /auth/logout rejected cleanly with 400 (no 500 TypeError)
    const sqRes = await apiJson('/api/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken: { $ne: '' } },
    });
    assert.equal(sqRes.status, 400);

    // 4. Suspended / Deactivated accounts rejected with 403
    await AccountModel.updateOne(
      { _id: new Types.ObjectId(accountId) },
      { $set: { status: ACCOUNT_STATUSES.SUSPENDED } }
    );
    assert.equal((await apiJson('/api/v1/tourist/profile', { token: validAccess })).status, 403);
  });

  it('RBAC, BOLA/IDOR, Mass-Assignment, Unvalidated Params Regression & Privacy Controls', async () => {
    const adminPass = await hashPassword('AdminSec!2026');
    const supportAdminAcc = await AccountModel.create({
      email: 'support.sec@keram.gov.in',
      passwordHash: adminPass,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    await AdminProfileModel.create({
      accountId: supportAdminAcc._id,
      displayName: 'Support Security Admin',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_USERS], // No VIEW_DASHBOARD, SUSPEND_USERS, VERIFY_BUSINESSES, VERIFY_DESTINATIONS
    });
    const superAdminAcc = await AccountModel.create({
      email: 'super.sec@keram.gov.in',
      passwordHash: adminPass,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    await AdminProfileModel.create({
      accountId: superAdminAcc._id,
      displayName: 'Super Security Admin',
      adminLevel: ADMIN_LEVELS.SUPER_ADMIN,
      permissions: Object.values(ADMIN_PERMISSIONS),
    });

    const supportToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'support.sec@keram.gov.in', password: 'AdminSec!2026' },
      })
    ).body.data.tokens.accessToken as string;
    const superToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'super.sec@keram.gov.in', password: 'AdminSec!2026' },
      })
    ).body.data.tokens.accessToken as string;

    // Tourist + Business registration
    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'T1',
        lastName: 'User',
        email: 't1.bola@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const t1Token = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 't1.bola@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;

    const bizAReg = await apiJson('/api/v1/auth/register/business', {
      method: 'POST',
      body: {
        businessName: 'Biz A Travels',
        businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
        email: 'biza@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
        contactNumber: '+919847010101',
      },
    });
    const bizBReg = await apiJson('/api/v1/auth/register/business', {
      method: 'POST',
      body: {
        businessName: 'Biz B Hotels',
        businessType: BUSINESS_TYPES.HOTEL,
        email: 'bizb@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
        contactNumber: '+919847010102',
      },
    });
    const bizAToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'biza@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;
    const bizBToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'bizb@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;

    // 1. Admin permission boundaries
    assert.equal((await apiJson('/api/v1/admin/dashboard/overview', { token: supportToken })).status, 403);
    assert.equal((await apiJson(`/api/v1/admin/users/${bizAReg.body.data.account.id}/suspend`, {
      method: 'PATCH',
      token: supportToken,
      body: { reason: 'Unauthorized attempt' },
    })).status, 403);
    assert.equal((await apiJson('/api/v1/admin/dashboard/overview', { token: t1Token })).status, 403);

    // 2. Unvalidated ObjectId parameter regressions -> strictly 400 VALIDATION_ERROR (never 500 CastError)
    assert.equal((await apiJson('/api/v1/tourist/destination-submissions/not-an-id', { token: t1Token })).status, 400);
    assert.equal((await apiJson('/api/v1/admin/destination-submissions/not-an-id/review', {
      method: 'PATCH',
      token: superToken,
      body: { action: 'REJECT', notes: 'Invalid id' },
    })).status, 400);
    assert.equal((await apiJson('/api/v1/admin/destinations/not-an-id/publish', {
      method: 'PATCH',
      token: superToken,
    })).status, 400);
    assert.equal((await apiJson('/api/v1/admin/businesses/not-an-id/verify', {
      method: 'PATCH',
      token: superToken,
      body: { status: VERIFICATION_STATUSES.VERIFIED },
    })).status, 400);

    // 3. Mass assignment / client spoofing rejected by Zod .strict()
    assert.equal((await apiJson('/api/v1/tourist/profile', {
      method: 'PATCH',
      token: t1Token,
      body: { firstName: 'Hacked', accountType: 'ADMIN', accountId: superAdminAcc._id.toString() },
    })).status, 400);
    assert.equal((await apiJson('/api/v1/business/profile', {
      method: 'PATCH',
      token: bizBToken,
      body: { businessName: 'Hacked', verificationStatus: VERIFICATION_STATUSES.VERIFIED },
    })).status, 400);
    assert.equal((await apiJson('/api/v1/tourist/devices', {
      method: 'POST',
      token: t1Token,
      body: {
        deviceToken: 'fcm_spoof_test_1234567890',
        platform: DEVICE_PLATFORMS.ANDROID,
        accountId: superAdminAcc._id.toString(),
      },
    })).status, 400);

    // 4. Forged document signature mismatch rejected (PNG MIME with plain text signature)
    await apiJson('/api/v1/business/agency', {
      method: 'POST',
      token: bizAToken,
      body: {
        agencyName: 'Sec Test Agency',
        registrationNumber: 'KL-SEC-2026-009',
        businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
        description: 'Testing strict file magic signature validation.',
        contactEmail: 'sec@agency.example.com',
        contactPhone: '+919847010101',
        address: 'MG Road, Kochi',
        district: 'Ernakulam',
        pincode: '682016',
      },
    });
    const badFileSig = await apiJson('/api/v1/business/agency/documents', {
      method: 'POST',
      token: bizAToken,
      body: {
        documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
        fileName: 'fake-cert.png',
        mimeType: AGENCY_DOCUMENT_MIME_TYPES.PNG,
        fileSizeBytes: 1024,
        fileContentBase64: Buffer.from('plain-text-not-a-png').toString('base64'),
      },
    });
    assert.equal(badFileSig.status, 400);

    // 5. Cross-business property BOLA check
    await apiJson(`/api/v1/admin/businesses/${bizBReg.body.data.profile.id}/verify`, {
      method: 'PATCH',
      token: superToken,
      body: { status: VERIFICATION_STATUSES.VERIFIED },
    });
    const bizB2Reg = await apiJson('/api/v1/auth/register/business', {
      method: 'POST',
      body: {
        businessName: 'Biz B2 Other Resort',
        businessType: BUSINESS_TYPES.RESORT,
        email: 'bizb2@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
        contactNumber: '+919847010103',
      },
    });
    await apiJson(`/api/v1/admin/businesses/${bizB2Reg.body.data.profile.id}/verify`, {
      method: 'PATCH',
      token: superToken,
      body: { status: VERIFICATION_STATUSES.VERIFIED },
    });
    const bizB2Token = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'bizb2@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;

    const mediaB = await MediaModel.create({
      uploaderId: new Types.ObjectId(bizBReg.body.data.account.id),
      entityType: 'PROPERTY',
      entityId: new Types.ObjectId(bizBReg.body.data.profile.id),
      storageProvider: 'TEST_STORAGE',
      storageKey: 'properties/bizb-secret-key.jpg',
      url: 'https://cdn.keram.example.com/properties/bizb.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 100000,
    });
    const propB = await apiJson('/api/v1/business/properties', {
      method: 'POST',
      token: bizBToken,
      body: {
        name: 'Biz B Heritage Inn',
        propertyType: PROPERTY_TYPES.HOTEL,
        shortDescription: 'Coastal heritage hotel in Kochi.',
        description: 'Classic heritage inn located near Fort Kochi waterfront.',
        address: 'Princess Street, Fort Kochi',
        district: 'Ernakulam',
        city: 'Kochi',
        postalCode: '682001',
        location: { type: 'Point', coordinates: [76.2435, 9.9658] },
        contactPhone: '+919847010102',
        contactEmail: 'inn@bizb.example.com',
        coverMediaId: mediaB._id.toString(),
      },
    });
    assert.equal(propB.status, 201);
    const propBId = propB.body.data.id as string;

    // Biz B2 cannot read or modify Biz B's draft property
    assert.equal((await apiJson(`/api/v1/business/properties/${propBId}`, { token: bizB2Token })).status, 404);
    assert.equal((await apiJson(`/api/v1/business/properties/${propBId}`, {
      method: 'PATCH',
      token: bizB2Token,
      body: { name: 'Hijacked Property Name' },
    })).status, 404);

    // ReDoS-pattern search & oversized payload tests
    const redosRes = await apiJson('/api/v1/destinations/search?q=(a%2B)%2B%24%5B%5C');
    assert.equal(redosRes.status, 200);
    assert.equal((await apiJson('/api/v1/properties?limit=500')).status, 400);

    const largeJsonBody = JSON.stringify({ content: 'x'.repeat(1_200_000) });
    const tooLargeRes = await originalFetch(`${baseUrl}/api/v1/tourist/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${t1Token}`,
      },
      body: largeJsonBody,
    });
    assert.equal(tooLargeRes.status, 413);
  });

  it('Payment Security, Client Price Immunity, Idempotency Conflicts & Concurrency Reliability', async () => {
    const bizAcc = await AccountModel.create({
      email: 'sec-pay-hotel@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    const bizProfile = await BusinessProfileModel.create({
      accountId: bizAcc._id,
      businessName: 'Munnar Ridge Suites',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847022334',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    const prop = await PropertyModel.create({
      businessProfileId: bizProfile._id,
      accountId: bizAcc._id,
      createdBy: bizAcc._id,
      updatedBy: bizAcc._id,
      name: 'Munnar Ridge Suites',
      slug: 'munnar-ridge-suites',
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Mountain ridge resort in Munnar.',
      description: 'Tea plantation facing suites across Devikulam hills.',
      address: 'Devikulam Road, Munnar',
      district: 'Idukki',
      city: 'Munnar',
      state: 'Kerala',
      postalCode: '685613',
      location: { type: 'Point', coordinates: [77.0595, 10.0889] },
      contactPhone: '+919847022334',
      contactEmail: 'stay@munnarridge.example.com',
      coverMediaId: new Types.ObjectId(),
      status: 'PUBLISHED',
      publishedAt: new Date(),
    });
    const room = await RoomTypeModel.create({
      propertyId: prop._id,
      businessProfileId: bizProfile._id,
      accountId: bizAcc._id,
      createdBy: bizAcc._id,
      updatedBy: bizAcc._id,
      name: 'Ridge Deluxe',
      slug: 'ridge-deluxe',
      description: 'Deluxe mountain suite with tea garden view.',
      roomCategory: ROOM_CATEGORIES.DELUXE,
      maxAdults: 2,
      maxChildren: 0,
      maxOccupancy: 2,
      bedConfiguration: '1 Queen Bed',
      bedCount: 1,
      roomSize: 380,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 450000,
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: 'ACTIVE',
    });

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 12);
    const d2 = addDaysToIsoDate(today, 13);
    await RoomInventoryModel.create({
      propertyId: prop._id,
      roomTypeId: room._id,
      businessProfileId: bizProfile._id,
      date: new Date(`${d1}T00:00:00.000Z`),
      totalUnits: 3,
      availableUnits: 3,
      blockedUnits: 0,
      maintenanceUnits: 0,
    });

    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Anil',
        lastName: 'K',
        email: 'anil.paysec@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const anilToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'anil.paysec@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;

    // 1. Client price spoofing rejected via Zod .strict()
    const spoofPriceHold = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: anilToken,
      headers: { 'Idempotency-Key': 'sec27_spoof_price_01' },
      body: {
        propertyId: prop._id.toString(),
        roomTypeId: room._id.toString(),
        checkInDate: d1,
        checkOutDate: d2,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        grandTotalPaise: 100,
        guestDetails: {
          primaryGuestName: 'Anil K',
          contactEmail: 'anil@example.com',
          contactPhone: '+919847055443',
        },
      },
    });
    assert.equal(spoofPriceHold.status, 400);

    // 2. Valid hold + Idempotency-Key conflict on mismatched payload
    const validHoldPayload = {
      propertyId: prop._id.toString(),
      roomTypeId: room._id.toString(),
      checkInDate: d1,
      checkOutDate: d2,
      numberOfRooms: 1,
      adults: 2,
      children: 0,
      guestDetails: {
        primaryGuestName: 'Anil K',
        contactEmail: 'anil@example.com',
        contactPhone: '+919847055443',
      },
    };
    const holdOk = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: anilToken,
      headers: { 'Idempotency-Key': 'sec27_idemp_conflict_01' },
      body: validHoldPayload,
    });
    assert.equal(holdOk.status, 201);
    const holdMismatch = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: anilToken,
      headers: { 'Idempotency-Key': 'sec27_idemp_conflict_01' },
      body: { ...validHoldPayload, numberOfRooms: 2 },
    });
    assert.equal(holdMismatch.status, 409);
    assert.equal(holdMismatch.body.code, 'IDEMPOTENCY_KEY_CONFLICT');

    // 3. Initiate payment -> forged webhook signature rejected (401) -> valid capture -> stale failed webhook ignored
    const bookingId = holdOk.body.data.booking.id as string;
    const payInit = await apiJson(`/api/v1/tourist/bookings/${bookingId}/payments`, {
      method: 'POST',
      token: anilToken,
      headers: { 'Idempotency-Key': 'sec27_pay_01' },
      body: {},
    });
    assert.equal(payInit.status, 201);
    const orderId = payInit.body.data.checkout.orderId as string;
    const amountPaise = payInit.body.data.payment.amountPaise as number;

    const capturedBody = JSON.stringify({
      event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
      payload: {
        payment: {
          entity: {
            id: 'pay_sec27_001',
            order_id: orderId,
            amount: amountPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    const forgedWh = await originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': '0'.repeat(64),
        'x-razorpay-event-id': 'evt_sec27_forged',
      },
      body: capturedBody,
    });
    assert.equal(forgedWh.status, 401);

    const validWh = await originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(capturedBody),
        'x-razorpay-event-id': 'evt_sec27_captured',
      },
      body: capturedBody,
    });
    assert.equal(validWh.status, 200);

    // Out-of-order / stale failed webhook after capture MUST be ignored & keep booking CONFIRMED
    const staleFailedBody = JSON.stringify({
      event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_FAILED,
      payload: {
        payment: {
          entity: {
            id: 'pay_sec27_001',
            order_id: orderId,
            amount: amountPaise,
            currency: 'INR',
            status: 'failed',
            error_code: 'BAD_REQUEST_ERROR',
          },
        },
      },
    });
    const staleFailedWh = await originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(staleFailedBody),
        'x-razorpay-event-id': 'evt_sec27_stale_failed',
      },
      body: staleFailedBody,
    });
    assert.equal(staleFailedWh.status, 200);
    const staleJson = await staleFailedWh.json();
    assert.equal(staleJson.data.ignored, true);
    assert.equal(staleJson.data.reasonCode, 'STALE_FAILED_AFTER_CAPTURE');
    assert.equal((await BookingModel.findById(bookingId).lean()).status, BOOKING_STATUSES.CONFIRMED);
    assert.equal((await PaymentModel.findById(payInit.body.data.payment.id).lean()).status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);

    // 4. Concurrent RoomInventory maintenance blocks race cleanly via transactions without negative availableUnits
    const invSvc = new InventoryService(new InventoryRepository(), new AuditLogService());
    await Promise.allSettled([
      invSvc.blockDates(bizAcc._id.toString(), bizProfile, room._id.toString(), {
        startDate: d1,
        endDate: d1,
        units: 2,
        blockType: 'MAINTENANCE',
        reason: 'Maintenance test block 1',
      }),
      invSvc.blockDates(bizAcc._id.toString(), bizProfile, room._id.toString(), {
        startDate: d1,
        endDate: d1,
        units: 2,
        blockType: 'MAINTENANCE',
        reason: 'Maintenance test block 2',
      }),
    ]);
    const postRaceInv = await RoomInventoryModel.findOne({ roomTypeId: room._id, date: new Date(`${d1}T00:00:00.000Z`) }).lean();
    assert.ok(postRaceInv && postRaceInv.availableUnits >= 0);

    // 5. Notification Dead-Letter exhaustion + Stale PROCESSING crash recovery
    const touristObjId = new Types.ObjectId((await AccountModel.findOne({ email: 'anil.paysec@example.com' }))._id);
    await DeviceTokenModel.create({
      accountId: touristObjId,
      deviceToken: 'fcm_anil_dead_letter_token_123456',
      tokenHash: crypto.createHash('sha256').update('fcm_anil_dead_letter_token_123456').digest('hex'),
      maskedToken: 'fcm_...3456',
      platform: DEVICE_PLATFORMS.IOS,
      isActive: true,
    });
    const staleLockedTime = new Date(Date.now() - 10 * 60 * 1000);
    await NotificationOutboxModel.create({
      dedupKey: 'sec27_dead_letter_stale_lock',
      recipientAccountId: touristObjId,
      notificationType: NOTIFICATION_TYPES.PAYMENT_FAILED,
      category: NOTIFICATION_CATEGORIES.PAYMENT,
      isEssential: false,
      title: 'Retry Exhaustion Test',
      body: 'Testing dead-letter threshold and stale PROCESSING lock recovery.',
      relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
      relatedResourceId: bookingId,
      dataPayload: {
        type: NOTIFICATION_TYPES.PAYMENT_FAILED,
        category: NOTIFICATION_CATEGORIES.PAYMENT,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: bookingId,
        bookingId,
      },
      status: OUTBOX_EVENT_STATUSES.PROCESSING,
      lockedAt: staleLockedTime,
      attempts: MAX_NOTIFICATION_DELIVERY_ATTEMPTS - 1,
      maxAttempts: MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
      nextAttemptAt: staleLockedTime,
    });

    const failingWorker = new NotificationDeliveryWorker(new NotificationRepository(), {
      isConfigured: () => true,
      sendMulticast: async (msg: any) => ({
        successCount: 0,
        failureCount: msg.tokens.length,
        invalidTokens: [],
        transientErrors: msg.tokens.map((t: string) => ({ token: t, code: 'messaging/internal-error' })),
      }),
    });
    const dlBatch = await failingWorker.processBatch({ batchSize: 10 });
    assert.equal(dlBatch.failedCount, 1);
    const deadDoc = await NotificationOutboxModel.findOne({ dedupKey: 'sec27_dead_letter_stale_lock' }).lean();
    assert.equal(deadDoc?.attempts, MAX_NOTIFICATION_DELIVERY_ATTEMPTS);
    assert.equal(deadDoc?.status, OUTBOX_EVENT_STATUSES.FAILED);
    // Re-running worker will NOT re-claim exhausted outbox record
    assert.equal((await failingWorker.processBatch({ batchSize: 10 })).claimedCount, 0);

    // 6. Verify Health check, Notification inbox state & AuditLog secret sanitization
    const healthRes = await apiJson('/api/v1/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.success, true);

    const notifCount = await NotificationModel.countDocuments({
      recipientAccountId: touristObjId,
    });
    assert.ok(notifCount >= 1);

    const auditDump = JSON.stringify(await AuditLogModel.find({}).lean());
    assert.equal(auditDump.includes('passwordHash'), false);
    assert.equal(auditDump.includes(TEST_KEY_SECRET), false);
    assert.equal(auditDump.includes(TEST_WEBHOOK_SECRET), false);
    assert.equal(auditDump.includes('fcm_anil_dead_letter'), false);

    // 7. Client source & static privacy scan: zero private backend secrets in apps/mobile/src or apps/web/src
    const repoRoot = fs.existsSync(path.join(process.cwd(), 'apps'))
      ? process.cwd()
      : path.resolve(process.cwd(), '..');
    const clientDirs = [path.join(repoRoot, 'apps', 'mobile', 'src'), path.join(repoRoot, 'apps', 'web', 'src')];
    for (const dir of clientDirs) {
      if (!fs.existsSync(dir)) continue;
      const walk = (d: string): string[] =>
        fs.readdirSync(d, { withFileTypes: true }).flatMap((entry) => {
          const full = path.join(d, entry.name);
          return entry.isDirectory() ? walk(full) : /\.(ts|tsx|js|jsx)$/.test(entry.name) ? [full] : [];
        });
      for (const file of walk(dir)) {
        const content = fs.readFileSync(file, 'utf8');
        assert.equal(content.includes('RAZORPAY_KEY_SECRET'), false, `Secret leak in ${file}`);
        assert.equal(content.includes('RAZORPAY_WEBHOOK_SECRET'), false, `Webhook secret leak in ${file}`);
        assert.equal(content.includes('FIREBASE_PRIVATE_KEY'), false, `Firebase secret leak in ${file}`);
        assert.equal(content.includes('BEGIN PRIVATE KEY'), false, `Private key leak in ${file}`);
      }
    }
  });
});
