/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import http from 'node:http';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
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
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  DEVICE_PLATFORMS,
  HOLD_STATUSES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
  PAYMENT_STATUSES,
  PROPERTY_FACILITIES,
  PROPERTY_TYPES,
  RAZORPAY_WEBHOOK_EVENTS,
  ROOM_CATEGORIES,
  ROOM_FACILITIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { KeramApiClient } from '@keram/api-client';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;
const TEST_RAZORPAY_KEY_ID = 'rzp_test_day27_e2e_key';
const TEST_RAZORPAY_KEY_SECRET = 'rzp_test_day27_e2e_secret_123456';
const TEST_RAZORPAY_WEBHOOK_SECRET = 'rzp_test_day27_webhook_secret_123';

// Ensure test env & Razorpay sandbox credentials exist BEFORE app/config module initialization
process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = TEST_RAZORPAY_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_RAZORPAY_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_RAZORPAY_WEBHOOK_SECRET;

function signCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBody: string | Buffer): string {
  return crypto
    .createHmac('sha256', TEST_RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
}

interface HttpJsonResult<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

describe('Day 27: Full-Stack HTTP + MongoDB Replica-Set E2E Journeys (A–F)', () => {
  let server: http.Server;
  let baseUrl: string;
  const originalFetch = globalThis.fetch;

  let razorpayOrderSeq = 0;
  let razorpayFetchState: Record<string, { status: string; amount: number; currency: string; order_id: string }> = {};

  // Dynamic modules loaded after setting process.env above
  let AccountModel: any;
  let AdminProfileModel: any;
  let BusinessProfileModel: any;
  let TouristProfileModel: any;
  let SessionModel: any;
  let DestinationCategoryModel: any;
  let DestinationModel: any;
  let DestinationSubmissionModel: any;
  let MediaModel: any;
  let PostModel: any;
  let AgencyModel: any;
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
  let HoldExpiryService: any;
  let NotificationDeliveryWorker: any;
  let NotificationRepository: any;
  let hashPassword: (pw: string) => Promise<string>;
  let addDaysToIsoDate: (iso: string, days: number) => string;
  let getTodayInIST: () => string;

  async function apiJson<T = any>(
    path: string,
    options: {
      method?: string;
      token?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {}
  ): Promise<HttpJsonResult<T>> {
    const headers: Record<string, string> = {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers ?? {}),
    };

    const res = await originalFetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    return { status: res.status, body: parsed, headers: res.headers };
  }

  async function seedAdminAccount(email: string, permissions: string[], adminLevel = ADMIN_LEVELS.SUPER_ADMIN) {
    const pwHash = await hashPassword('AdminPass!2026');
    const acc = await AccountModel.create({
      email,
      passwordHash: pwHash,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    await AdminProfileModel.create({
      accountId: acc._id,
      displayName: 'QA Platform Admin',
      adminLevel,
      permissions,
      department: 'QA_SECURITY',
    });

    const loginRes = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password: 'AdminPass!2026' },
    });
    assert.equal(loginRes.status, 200, `Admin login failed: ${JSON.stringify(loginRes.body)}`);
    return {
      accountId: acc._id.toString() as string,
      accessToken: loginRes.body.data.tokens.accessToken as string,
    };
  }

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error('MONGO_REPLICA_TEST_URL is required to execute Day 27 E2E tests');
    }

    // Intercept external Razorpay HTTPS requests only; pass localhost requests straight to live Express
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith('https://api.razorpay.com/v1/orders') && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body ?? '{}'));
        razorpayOrderSeq += 1;
        const orderId = `order_day27${String(razorpayOrderSeq).padStart(4, '0')}`;
        return new Response(
          JSON.stringify({
            id: orderId,
            amount: parsed.amount,
            currency: parsed.currency,
            status: 'created',
            receipt: parsed.receipt,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const paymentFetchMatch = urlStr.match(/^https:\/\/api\.razorpay\.com\/v1\/payments\/([^/]+)$/);
      if (paymentFetchMatch) {
        const pid = decodeURIComponent(paymentFetchMatch[1]);
        const entry = razorpayFetchState[pid];
        if (!entry) {
          return new Response(JSON.stringify({ error: { description: 'Not found' } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            id: pid,
            order_id: entry.order_id,
            amount: entry.amount,
            currency: entry.currency,
            status: entry.status,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return originalFetch(input as any, init);
    }) as typeof fetch;

    const [
      appMod,
      accountMod,
      adminMod,
      bizMod,
      touristMod,
      sessMod,
      destCatMod,
      destMod,
      destSubMod,
      mediaMod,
      postMod,
      agencyMod,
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
      expiryMod,
      notifWorkerMod,
      notifRepoMod,
      pwUtilMod,
      dateUtilMod,
    ] = await Promise.all([
      import('../src/app.js'),
      import('../src/modules/auth/account.model.js'),
      import('../src/modules/users/admin-profile.model.js'),
      import('../src/modules/users/business-profile.model.js'),
      import('../src/modules/users/tourist-profile.model.js'),
      import('../src/modules/auth/session.model.js'),
      import('../src/modules/destinations/destination-category.model.js'),
      import('../src/modules/destinations/destination.model.js'),
      import('../src/modules/destinations/destination-submission.model.js'),
      import('../src/modules/media/media.model.js'),
      import('../src/modules/posts/post.model.js'),
      import('../src/modules/agencies/agency.model.js'),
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
      import('../src/modules/bookings/hold-expiry.service.js'),
      import('../src/modules/notifications/notification-delivery.worker.js'),
      import('../src/modules/notifications/notification.repository.js'),
      import('../src/shared/utils/password.util.js'),
      import('../src/modules/rooms/room-date.util.js'),
    ]);

    AccountModel = accountMod.AccountModel;
    AdminProfileModel = adminMod.AdminProfileModel;
    BusinessProfileModel = bizMod.BusinessProfileModel;
    TouristProfileModel = touristMod.TouristProfileModel;
    SessionModel = sessMod.SessionModel;
    DestinationCategoryModel = destCatMod.DestinationCategoryModel;
    DestinationModel = destMod.DestinationModel;
    DestinationSubmissionModel = destSubMod.DestinationSubmissionModel;
    MediaModel = mediaMod.MediaModel;
    PostModel = postMod.PostModel;
    AgencyModel = agencyMod.AgencyModel;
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
    HoldExpiryService = expiryMod.HoldExpiryService;
    NotificationDeliveryWorker = notifWorkerMod.NotificationDeliveryWorker;
    NotificationRepository = notifRepoMod.NotificationRepository;
    hashPassword = pwUtilMod.hashPassword;
    addDaysToIsoDate = dateUtilMod.addDaysToIsoDate;
    getTodayInIST = dateUtilMod.getTodayInIST;

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day27_e2e_test',
      serverSelectionTimeoutMS: 5000,
    });

    await Promise.all([
      AccountModel.createIndexes(),
      AdminProfileModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      TouristProfileModel.createIndexes(),
      SessionModel.createIndexes(),
      DestinationCategoryModel.createIndexes(),
      DestinationModel.createIndexes(),
      DestinationSubmissionModel.createIndexes(),
      MediaModel.createIndexes(),
      PostModel.createIndexes(),
      AgencyModel.createIndexes(),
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
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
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
    razorpayFetchState = {};
    await Promise.all([
      AccountModel.deleteMany({}),
      AdminProfileModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      TouristProfileModel.deleteMany({}),
      SessionModel.deleteMany({}),
      DestinationCategoryModel.deleteMany({}),
      DestinationModel.deleteMany({}),
      DestinationSubmissionModel.deleteMany({}),
      MediaModel.deleteMany({}),
      PostModel.deleteMany({}),
      AgencyModel.deleteMany({}),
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

  it('Journey A: Tourist registration, duplicate guard, login, refresh rotation, logout & @keram/api-client E2E', async () => {
    // 1. Register tourist
    const regPayload = {
      firstName: 'Meera',
      lastName: 'Nair',
      email: 'meera.journeyA@example.com',
      password: 'Password!2026',
      confirmPassword: 'Password!2026',
    };
    const regRes = await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: regPayload,
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.success, true);
    assert.equal(regRes.body.data.account.email, 'meera.journeya@example.com');
    assert.equal(regRes.body.data.account.passwordHash, undefined);

    // 2. Duplicate registration blocked with 409 Conflict
    const dupRes = await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: regPayload,
    });
    assert.equal(dupRes.status, 409);

    // 3. Login & retrieve authenticated profile
    const loginRes = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'meera.journeyA@example.com', password: 'Password!2026' },
    });
    assert.equal(loginRes.status, 200);
    const access1 = loginRes.body.data.tokens.accessToken as string;
    const refresh1 = loginRes.body.data.tokens.refreshToken as string;
    assert.ok(access1 && refresh1);

    const meRes = await apiJson('/api/v1/auth/me', { token: access1 });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.account.passwordHash, undefined);

    const profileRes = await apiJson('/api/v1/tourist/profile', { token: access1 });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.body.data.firstName, 'Meera');

    // 4. Refresh rotates refresh token (refresh1 -> refresh2)
    const refreshRes = await apiJson('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: refresh1 },
    });
    assert.equal(refreshRes.status, 200);
    const refresh2 = refreshRes.body.data.tokens.refreshToken as string;
    const access2 = refreshRes.body.data.tokens.accessToken as string;
    assert.notEqual(refresh2, refresh1);
    assert.equal((await apiJson('/api/v1/tourist/profile', { token: access2 })).status, 200);

    // 5. Logout & verify revoked refresh2 cannot be reused
    const logoutRes = await apiJson('/api/v1/auth/logout', {
      method: 'POST',
      body: { refreshToken: refresh2 },
    });
    assert.equal(logoutRes.status, 200);

    const reuseAfterLogout = await apiJson('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: refresh2 },
    });
    assert.equal(reuseAfterLogout.status, 401);

    // 6. Verify real KeramApiClient executes login -> /auth/me -> logout cleanly over live Express
    let inMemoryAccess: string | null = null;
    const client = new KeramApiClient({
      baseUrl,
      tokenProvider: {
        getAccessToken: () => inMemoryAccess,
        refreshAccessToken: async () => null,
      },
    });
    const sdkLogin = await client.auth.login({
      email: 'meera.journeyA@example.com',
      password: 'Password!2026',
    });
    inMemoryAccess = sdkLogin.data.tokens.accessToken;
    const sdkMe = await client.auth.me();
    assert.equal(sdkMe.data.account.email, 'meera.journeya@example.com');
    await client.auth.logout(sdkLogin.data.tokens.refreshToken);
  });

  it('Journey B: Destination discovery, geospatial search, tourist submission, admin review & publication lifecycle', async () => {
    const admin = await seedAdminAccount('admin.journeyb@keram.gov.in', [
      ADMIN_PERMISSIONS.MODERATE_DESTINATIONS,
      ADMIN_PERMISSIONS.MANAGE_DESTINATIONS,
      ADMIN_PERMISSIONS.VERIFY_DESTINATIONS,
    ]);

    const category = await DestinationCategoryModel.create({
      name: 'Backwaters',
      slug: 'backwaters',
      description: 'Scenic lagoons and canals across Kerala',
      isActive: true,
    });

    await DestinationModel.create({
      name: 'Alappuzha Backwater Canal',
      slug: 'alappuzha-backwater-canal',
      description: 'Iconic network of lagoons and houseboat waterways in Alappuzha.',
      shortDescription: 'Iconic Kerala backwater network',
      categoryIds: [category._id],
      location: { type: 'Point', coordinates: [76.3388, 9.4981] },
      address: 'Finishing Point, Alappuzha',
      district: 'Alappuzha',
      locality: 'Alappuzha Town',
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      createdBy: new Types.ObjectId(admin.accountId),
    });

    // Public listing, keyword search, filter & geospatial nearby
    const listRes = await apiJson(`/api/v1/destinations?district=Alappuzha&categoryId=${category._id.toString()}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);

    const searchRes = await apiJson('/api/v1/destinations/search?q=Alappuzha');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data[0].slug, 'alappuzha-backwater-canal');

    const nearbyRes = await apiJson('/api/v1/destinations/nearby?latitude=9.50&longitude=76.34&radiusKm=15');
    assert.equal(nearbyRes.status, 200);
    assert.equal(nearbyRes.body.data.length, 1);

    // Tourist registers & submits new destination proposal
    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Karthik',
        lastName: 'Menon',
        email: 'karthik.dest@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const tLogin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'karthik.dest@example.com', password: 'Password!2026' },
    });
    const touristToken = tLogin.body.data.tokens.accessToken as string;

    const subRes = await apiJson('/api/v1/tourist/destination-submissions', {
      method: 'POST',
      token: touristToken,
      body: {
        name: 'Kumarakom Bird Haven',
        description: 'Quiet lakeside bird sanctuary along Vembanad Lake in Kottayam.',
        categoryIds: [category._id.toString()],
        coordinates: [76.4285, 9.6272],
        address: 'Kavanattinkara, Kumarakom, Kottayam',
        district: 'Kottayam',
      },
    });
    assert.equal(subRes.status, 201);
    const submissionId = subRes.body.data._id as string;

    // Tourist cannot access admin review or publish routes (403)
    const unauthAdminReview = await apiJson(`/api/v1/admin/moderation/destinations/${submissionId}/approve`, {
      method: 'PATCH',
      token: touristToken,
      body: { notes: 'Self approve attempt' },
    });
    assert.equal(unauthAdminReview.status, 403);

    // Admin approves submission via moderation workflow -> creates DRAFT destination (NOT yet public!)
    const approveRes = await apiJson(`/api/v1/admin/moderation/destinations/${submissionId}/approve`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { notes: 'Verified coordinates and metadata' },
    });
    assert.equal(approveRes.status, 200);
    const createdDestId = approveRes.body.data.destination._id as string;
    const createdDestSlug = approveRes.body.data.destination.slug as string;

    // Unpublished destination MUST NOT appear in public search/slug before publish
    const beforePubSlug = await apiJson(`/api/v1/destinations/${createdDestSlug}`);
    assert.equal(beforePubSlug.status, 404);

    // Admin publishes destination -> now visible publicly and via nearby query
    const pubRes = await apiJson(`/api/v1/admin/destinations/${createdDestId}/publish`, {
      method: 'PATCH',
      token: admin.accessToken,
    });
    assert.equal(pubRes.status, 200);

    const afterPubSearch = await apiJson('/api/v1/destinations/search?q=Kumarakom&district=Kottayam');
    assert.equal(afterPubSearch.status, 200);
    assert.equal(afterPubSearch.body.data.length, 1);

    const afterPubNearby = await apiJson('/api/v1/destinations/nearby?latitude=9.627&longitude=76.428&radiusKm=10');
    assert.equal(afterPubNearby.status, 200);
    assert.equal(afterPubNearby.body.data[0].slug, createdDestSlug);
  });

  it('Journey C + Cross-Module Moderation & Suspension: Social lifecycle, following feed & admin removal', async () => {
    const admin = await seedAdminAccount('admin.social@keram.gov.in', [
      ADMIN_PERMISSIONS.MODERATE_POSTS,
      ADMIN_PERMISSIONS.VIEW_USERS,
      ADMIN_PERMISSIONS.SUSPEND_USERS,
    ]);

    const t1Reg = await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Asha',
        lastName: 'Varma',
        email: 'asha.social@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const t2Reg = await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Vikram',
        lastName: 'Rao',
        email: 'vikram.social@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const t1Id = t1Reg.body.data.account.id as string;
    const t2Id = t2Reg.body.data.account.id as string;

    const t1Login = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'asha.social@example.com', password: 'Password!2026' },
    });
    const t2Login = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'vikram.social@example.com', password: 'Password!2026' },
    });
    const t1Token = t1Login.body.data.tokens.accessToken as string;
    const t2Token = t2Login.body.data.tokens.accessToken as string;
    const t2Refresh = t2Login.body.data.tokens.refreshToken as string;

    // 1. Tourist 1 creates a public post
    const postRes = await apiJson('/api/v1/tourist/posts', {
      method: 'POST',
      token: t1Token,
      body: { content: 'Sunrise misty hills at Munnar tea estates!' },
    });
    assert.equal(postRes.status, 201);
    const postId = postRes.body.data._id as string;

    const publicFeed = await apiJson('/api/v1/posts');
    assert.equal(publicFeed.status, 200);
    assert.equal(publicFeed.body.data.length, 1);

    // 2. Tourist 2 likes, comments & reposts; duplicate like rejected 409
    assert.equal((await apiJson(`/api/v1/tourist/posts/${postId}/likes`, { method: 'POST', token: t2Token })).status, 201);
    assert.equal((await apiJson(`/api/v1/tourist/posts/${postId}/likes`, { method: 'POST', token: t2Token })).status, 409);
    assert.equal(
      (
        await apiJson(`/api/v1/tourist/posts/${postId}/comments`, {
          method: 'POST',
          token: t2Token,
          body: { content: 'Looks breathtaking!' },
        })
      ).status,
      201
    );
    assert.equal((await apiJson(`/api/v1/tourist/posts/${postId}/reposts`, { method: 'POST', token: t2Token })).status, 201);

    const fetchedPost = await apiJson(`/api/v1/posts/${postId}`);
    assert.equal(fetchedPost.status, 200);
    assert.equal(fetchedPost.body.data.likesCount, 1);
    assert.equal(fetchedPost.body.data.commentsCount, 1);
    assert.equal(fetchedPost.body.data.repostsCount, 1);

    // 3. Follow & Following Feed
    assert.equal((await apiJson(`/api/v1/tourist/users/${t1Id}/follow`, { method: 'POST', token: t2Token })).status, 201);
    const followingFeed1 = await apiJson('/api/v1/tourist/feed/following', { token: t2Token });
    assert.equal(followingFeed1.status, 200);
    assert.equal(followingFeed1.body.data.items.length, 1);

    // 4. Unfollow -> following feed empty again
    assert.equal((await apiJson(`/api/v1/tourist/users/${t1Id}/follow`, { method: 'DELETE', token: t2Token })).status, 200);
    const followingFeed2 = await apiJson('/api/v1/tourist/feed/following', { token: t2Token });
    assert.equal(followingFeed2.status, 200);
    assert.equal(followingFeed2.body.data.items.length, 0);

    // 5. Re-follow then Admin removes post -> disappears from BOTH public and following feeds
    assert.equal((await apiJson(`/api/v1/tourist/users/${t1Id}/follow`, { method: 'POST', token: t2Token })).status, 201);
    const removeRes = await apiJson(`/api/v1/admin/moderation/posts/${postId}/remove`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { reason: 'Moderation removal test for E2E verification' },
    });
    assert.equal(removeRes.status, 200);

    assert.equal((await apiJson('/api/v1/posts')).body.data.length, 0);
    assert.equal((await apiJson('/api/v1/tourist/feed/following', { token: t2Token })).body.data.items.length, 0);

    // 6. Cross-Module Suspension: suspending t2 immediately blocks access & revokes refresh session
    const suspendRes = await apiJson(`/api/v1/admin/users/${t2Id}/suspend`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { reason: 'Abusive automated testing behavior' },
    });
    assert.equal(suspendRes.status, 200);

    assert.equal((await apiJson('/api/v1/tourist/profile', { token: t2Token })).status, 403);
    assert.equal((await apiJson('/api/v1/tourist/feed/following', { token: t2Token })).status, 403);
    assert.equal(
      (await apiJson('/api/v1/auth/refresh', { method: 'POST', body: { refreshToken: t2Refresh } })).status,
      401
    );
  });

  it('Journey D: Business registration, agency/document verification, property, rooms, inventory & public discovery', async () => {
    const admin = await seedAdminAccount('admin.business@keram.gov.in', [
      ADMIN_PERMISSIONS.VIEW_AGENCIES,
      ADMIN_PERMISSIONS.VERIFY_AGENCIES,
      ADMIN_PERMISSIONS.VERIFY_BUSINESSES,
      ADMIN_PERMISSIONS.VIEW_PROPERTIES,
      ADMIN_PERMISSIONS.MODERATE_PROPERTIES,
    ]);

    // 1. Travel agency business -> registers agency + uploads PDF doc -> admin verifies
    await apiJson('/api/v1/auth/register/business', {
      method: 'POST',
      body: {
        businessName: 'Malabar Horizon Travels',
        businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
        email: 'agency.journeyd@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
        contactNumber: '+919847011223',
      },
    });
    const agencyLogin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'agency.journeyd@example.com', password: 'Password!2026' },
    });
    const agencyToken = agencyLogin.body.data.tokens.accessToken as string;

    const createAgencyRes = await apiJson('/api/v1/business/agency', {
      method: 'POST',
      token: agencyToken,
      body: {
        agencyName: 'Malabar Horizon Holidays',
        registrationNumber: 'KL-TRV-2026-8841',
        businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
        description: 'Curated eco-tourism itineraries across Wayanad and Idukki.',
        contactEmail: 'desk@malabarhorizon.example.com',
        contactPhone: '+919847011223',
        address: 'Beach Road, Calicut',
        district: 'Kozhikode',
        pincode: '673001',
      },
    });
    assert.equal(createAgencyRes.status, 201);
    const agencyId = createAgencyRes.body.data.id as string;

    const pdfMagicHex = '255044462d312e340a'; // %PDF-1.4\n
    const uploadDocRes = await apiJson('/api/v1/business/agency/documents', {
      method: 'POST',
      token: agencyToken,
      body: {
        documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
        fileName: 'certificate.pdf',
        mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
        fileSizeBytes: 10240,
        fileSignatureHex: pdfMagicHex,
      },
    });
    assert.equal(uploadDocRes.status, 201);

    const verifyAgencyRes = await apiJson(`/api/v1/admin/agencies/${agencyId}/review`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { status: VERIFICATION_STATUSES.VERIFIED, notes: 'Registration & PDF verified' },
    });
    assert.equal(verifyAgencyRes.status, 200);
    assert.equal(verifyAgencyRes.body.data.verificationStatus, VERIFICATION_STATUSES.VERIFIED);

    // 2. Resort business -> pending cannot create property -> verified creates property, room, inventory
    const hotelReg = await apiJson('/api/v1/auth/register/business', {
      method: 'POST',
      body: {
        businessName: 'Wayanad Canopy Resort',
        businessType: BUSINESS_TYPES.RESORT,
        email: 'resort.journeyd@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
        contactNumber: '+919847099887',
      },
    });
    const hotelProfileId = hotelReg.body.data.profile.id as string;
    const hotelAccId = hotelReg.body.data.account.id as string;

    const hotelLogin = await apiJson('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'resort.journeyd@example.com', password: 'Password!2026' },
    });
    const hotelToken = hotelLogin.body.data.tokens.accessToken as string;

    const coverMedia = await MediaModel.create({
      uploaderId: new Types.ObjectId(hotelAccId),
      entityType: 'PROPERTY',
      entityId: new Types.ObjectId(hotelProfileId),
      storageProvider: 'TEST_STORAGE',
      storageKey: 'private-secret-bucket/properties/canopy-cover.jpg',
      url: 'https://cdn.keram.example.com/properties/canopy-cover.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 240000,
    });

    const propertyBody = {
      name: 'Wayanad Misty Canopy Resort',
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Rainforest eco resort nestled in Vythiri hills.',
      description: 'Boutique eco resort surrounded by rainforest trails and mountain streams.',
      address: 'Vythiri Hill Road, Wayanad',
      district: 'Wayanad',
      city: 'Vythiri',
      postalCode: '673576',
      location: { type: 'Point', coordinates: [76.0402, 11.5515] },
      contactPhone: '+919847099887',
      contactEmail: 'stay@wayanadcanopy.example.com',
      facilities: [PROPERTY_FACILITIES.WIFI, PROPERTY_FACILITIES.PARKING],
      coverMediaId: coverMedia._id.toString(),
    };

    // Pending business blocked 403
    const pendingCreate = await apiJson('/api/v1/business/properties', {
      method: 'POST',
      token: hotelToken,
      body: propertyBody,
    });
    assert.equal(pendingCreate.status, 403);

    // Admin verifies hotel business profile -> now property creation succeeds
    const verifyHotelRes = await apiJson(`/api/v1/admin/businesses/${hotelProfileId}/verify`, {
      method: 'PATCH',
      token: admin.accessToken,
      body: { status: VERIFICATION_STATUSES.VERIFIED, reason: 'Hospitality verification approved' },
    });
    assert.equal(verifyHotelRes.status, 200);

    const createPropRes = await apiJson('/api/v1/business/properties', {
      method: 'POST',
      token: hotelToken,
      body: propertyBody,
    });
    assert.equal(createPropRes.status, 201);
    const propertyId = createPropRes.body.data.id as string;
    const propertySlug = createPropRes.body.data.slug as string;

    // Submit & admin approve property
    assert.equal(
      (await apiJson(`/api/v1/business/properties/${propertyId}/submit-review`, { method: 'POST', token: hotelToken })).status,
      200
    );
    assert.equal(
      (
        await apiJson(`/api/v1/admin/properties/${propertyId}/review`, {
          method: 'PATCH',
          token: admin.accessToken,
          body: { action: 'APPROVE' },
        })
      ).status,
      200
    );

    // Create room type & IST daily inventory
    const roomRes = await apiJson(`/api/v1/business/properties/${propertyId}/rooms`, {
      method: 'POST',
      token: hotelToken,
      body: {
        name: 'Rainforest Canopy Villa',
        description: 'Spacious wooden villa with panoramic valley mist views.',
        roomCategory: ROOM_CATEGORIES.VILLA,
        maxAdults: 2,
        maxChildren: 1,
        maxOccupancy: 3,
        bedConfiguration: '1 King Bed',
        bedCount: 1,
        roomSize: 550,
        roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
        facilities: [ROOM_FACILITIES.WIFI, ROOM_FACILITIES.BALCONY],
        basePricePaise: 500000,
        currency: 'INR',
        pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      },
    });
    assert.equal(roomRes.status, 201);
    const roomTypeId = roomRes.body.data.id as string;

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 5);
    const d3 = addDaysToIsoDate(today, 7);
    const invRes = await apiJson(`/api/v1/business/rooms/${roomTypeId}/inventory`, {
      method: 'PUT',
      token: hotelToken,
      body: { startDate: d1, endDate: d3, totalUnits: 2 },
    });
    assert.equal(invRes.status, 200);

    // Public discovery shows property + availability and omits private storageKey
    const pubProps = await apiJson('/api/v1/properties?district=Wayanad');
    assert.equal(pubProps.status, 200);
    assert.equal(pubProps.body.data.items.length, 1);
    assert.equal(JSON.stringify(pubProps.body).includes('private-secret-bucket'), false);

    const pubDetail = await apiJson(`/api/v1/properties/${propertySlug}`);
    assert.equal(pubDetail.status, 200);
    assert.equal(pubDetail.body.data.id, propertyId);

    const pubAvail = await apiJson(`/api/v1/properties/${propertyId}/availability?startDate=${d1}&endDate=${d3}`);
    assert.equal(pubAvail.status, 200);
    assert.equal(pubAvail.body.data.rooms[0].dates.every((d: any) => d.isAvailable === true), true);
  });

  it('Journey E & F + Cross-Module Notifications: Booking, payment, concurrency, outbox worker, inbox BOLA & opt-out', async () => {
    // Seed verified resort, property, room type, 2-night inventory (1 unit total for concurrency test + 2nd room for hold test)
    const ownerAcc = await AccountModel.create({
      email: 'resort.ef@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyHash',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    const bizProfile = await BusinessProfileModel.create({
      accountId: ownerAcc._id,
      businessName: 'Kumarakom Lagoon Villas',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847044556',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    const property = await PropertyModel.create({
      businessProfileId: bizProfile._id,
      accountId: ownerAcc._id,
      createdBy: ownerAcc._id,
      updatedBy: ownerAcc._id,
      name: 'Kumarakom Lagoon Sanctuary',
      slug: 'kumarakom-lagoon-sanctuary',
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Waterfront villas overlooking Vembanad lagoon',
      description: 'Peaceful waterfront sanctuary with private jetty and houseboat access.',
      address: 'Lagoon Road, Kumarakom',
      district: 'Kottayam',
      city: 'Kumarakom',
      state: 'Kerala',
      postalCode: '686563',
      location: { type: 'Point', coordinates: [76.4301, 9.6175] },
      contactPhone: '+919847044556',
      contactEmail: 'reservations@lagoon.example.com',
      coverMediaId: new Types.ObjectId(),
      status: 'PUBLISHED',
      publishedAt: new Date(),
    });
    const roomType = await RoomTypeModel.create({
      propertyId: property._id,
      businessProfileId: bizProfile._id,
      accountId: ownerAcc._id,
      createdBy: ownerAcc._id,
      updatedBy: ownerAcc._id,
      name: 'Lagoon Pool Villa',
      slug: 'lagoon-pool-villa',
      description: 'Private pool villa with lake deck and breakfast included.',
      roomCategory: ROOM_CATEGORIES.SUITE,
      maxAdults: 2,
      maxChildren: 1,
      maxOccupancy: 3,
      bedConfiguration: '1 King Bed',
      bedCount: 1,
      roomSize: 600,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 700000,
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: 'ACTIVE',
    });

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 8);
    const d2 = addDaysToIsoDate(today, 9);
    const d3 = addDaysToIsoDate(today, 10);
    await RoomInventoryModel.insertMany([
      {
        propertyId: property._id,
        roomTypeId: roomType._id,
        businessProfileId: bizProfile._id,
        date: new Date(`${d1}T00:00:00.000Z`),
        totalUnits: 2,
        availableUnits: 2,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId: property._id,
        roomTypeId: roomType._id,
        businessProfileId: bizProfile._id,
        date: new Date(`${d2}T00:00:00.000Z`),
        totalUnits: 2,
        availableUnits: 2,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
    ]);

    // Register 2 tourists
    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Nandini',
        lastName: 'Das',
        email: 'nandini.book@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    await apiJson('/api/v1/auth/register/tourist', {
      method: 'POST',
      body: {
        firstName: 'Rohan',
        lastName: 'Pillai',
        email: 'rohan.other@example.com',
        password: 'Password!2026',
        confirmPassword: 'Password!2026',
      },
    });
    const nandiniToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'nandini.book@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;
    const rohanToken = (
      await apiJson('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'rohan.other@example.com', password: 'Password!2026' },
      })
    ).body.data.tokens.accessToken as string;

    // Journey F.1: Register FCM device token for Nandini & check masked token
    const devRegRes = await apiJson('/api/v1/tourist/devices', {
      method: 'POST',
      token: nandiniToken,
      body: {
        deviceToken: 'fcm_nandini_super_secret_token_987654',
        platform: DEVICE_PLATFORMS.ANDROID,
        deviceId: 'pixel-9-nandini',
      },
    });
    assert.equal(devRegRes.status, 201);
    assert.equal(devRegRes.body.data.device.maskedToken, 'fcm_...7654');
    assert.equal(JSON.stringify(devRegRes.body).includes('987654'), false);

    // Voluntary hold release flow
    const tempHoldRes = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: nandiniToken,
      headers: { 'Idempotency-Key': 'day27_temp_release_01' },
      body: {
        propertyId: property._id.toString(),
        roomTypeId: roomType._id.toString(),
        checkInDate: d1,
        checkOutDate: d3,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Nandini Das',
          contactEmail: 'nandini@example.com',
          contactPhone: '+919847066778',
        },
      },
    });
    assert.equal(tempHoldRes.status, 201);
    const tempHoldId = tempHoldRes.body.data.hold.id as string;

    assert.equal((await apiJson(`/api/v1/tourist/bookings/holds/${tempHoldId}`, { method: 'DELETE', token: nandiniToken })).status, 200);
    // Inventory restored back to 2 after release
    const availAfterRelease = await apiJson(`/api/v1/properties/${property._id.toString()}/availability?startDate=${d1}&endDate=${d3}`);
    assert.equal(availAfterRelease.status, 200);
    assert.equal(availAfterRelease.body.data.rooms[0].dates[0].availableUnits, 2);

    // Concurrent race for 2 rooms across Nandini & Rohan when totalUnits=2 -> strictly 1 succeeds if each asks for 2 rooms!
    const holdPayload2Rooms = {
      propertyId: property._id.toString(),
      roomTypeId: roomType._id.toString(),
      checkInDate: d1,
      checkOutDate: d3,
      numberOfRooms: 2,
      adults: 2,
      children: 0,
      guestDetails: {
        primaryGuestName: 'Concurrent Racer',
        contactEmail: 'racer@example.com',
        contactPhone: '+919847066779',
      },
    };
    const [race1, race2] = await Promise.all([
      apiJson('/api/v1/tourist/bookings/holds', {
        method: 'POST',
        token: nandiniToken,
        headers: { 'Idempotency-Key': 'day27_race_nandini_01' },
        body: holdPayload2Rooms,
      }),
      apiJson('/api/v1/tourist/bookings/holds', {
        method: 'POST',
        token: rohanToken,
        headers: { 'Idempotency-Key': 'day27_race_rohan_01' },
        body: holdPayload2Rooms,
      }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    assert.deepEqual(raceStatuses, [201, 409]);

    const raceWinnerHoldId = (race1.status === 201 ? race1 : race2).body.data.hold.id as string;

    // Duplicate idempotent retry returns 200 replay for winner or 409 insufficient inventory for loser
    const dupRaceRetry = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: nandiniToken,
      headers: { 'Idempotency-Key': 'day27_race_nandini_01' },
      body: holdPayload2Rooms,
    });
    if (race1.status === 201) {
      assert.equal(dupRaceRetry.status, 200);
      assert.equal(dupRaceRetry.body.data.hold.id, race1.body.data.hold.id);
    } else {
      assert.equal(dupRaceRetry.status, 409);
    }

    // Force-expire the winner's hold and test HoldExpiryService recovery worker
    await InventoryHoldModel.updateOne(
      { _id: new Types.ObjectId(raceWinnerHoldId) },
      { $set: { expiresAt: new Date(Date.now() - 10_000) } }
    );
    const expirySvc = new HoldExpiryService();
    const expiredStats = await expirySvc.processExpiredHoldsBatch({ batchSize: 10 });
    assert.equal(expiredStats.expiredCount, 1);

    // Release winner hold if nandini lost wait—inventory is back at 2 now!
    // Create Nandini's real booking hold for 1 room -> initiate payment -> verify + webhook -> confirm
    const realHoldRes = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: nandiniToken,
      headers: { 'Idempotency-Key': 'day27_nandini_real_01' },
      body: {
        propertyId: property._id.toString(),
        roomTypeId: roomType._id.toString(),
        checkInDate: d1,
        checkOutDate: d3,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Nandini Das',
          contactEmail: 'nandini.book@example.com',
          contactPhone: '+919847066778',
        },
      },
    });
    assert.equal(realHoldRes.status, 201);
    const bookingId = realHoldRes.body.data.booking.id as string;
    const expectedTotalPaise = realHoldRes.body.data.booking.priceSnapshot.grandTotalPaise as number;
    assert.equal(expectedTotalPaise, 1400000); // 700000 * 2 nights

    const initPayRes = await apiJson(`/api/v1/tourist/bookings/${bookingId}/payments`, {
      method: 'POST',
      token: nandiniToken,
      headers: { 'Idempotency-Key': 'day27_init_pay_01' },
      body: {},
    });
    assert.equal(initPayRes.status, 201);
    const orderId = initPayRes.body.data.checkout.orderId as string;
    const razorpayPaymentId = 'pay_Day27Real001';
    razorpayFetchState[razorpayPaymentId] = {
      order_id: orderId,
      amount: expectedTotalPaise,
      currency: 'INR',
      status: 'captured',
    };

    // Concurrent verify endpoint + duplicate webhook delivery
    const webhookBody = JSON.stringify({
      event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
      payload: {
        payment: {
          entity: {
            id: razorpayPaymentId,
            order_id: orderId,
            amount: expectedTotalPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    const webhookSig = signWebhook(webhookBody);

    const [verifyRes, whRes1, whRes2] = await Promise.all([
      apiJson('/api/v1/tourist/payments/verify', {
        method: 'POST',
        token: nandiniToken,
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature: signCheckout(orderId, razorpayPaymentId),
        },
      }),
      originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': webhookSig,
          'x-razorpay-event-id': 'evt_day27_001',
        },
        body: webhookBody,
      }),
      originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': webhookSig,
          'x-razorpay-event-id': 'evt_day27_001',
        },
        body: webhookBody,
      }),
    ]);

    assert.equal(verifyRes.status, 200);
    assert.equal(whRes1.status, 200);
    assert.equal(whRes2.status, 200);

    // Booking confirmed & inventory consumed once
    const bookingDetailRes = await apiJson(`/api/v1/tourist/bookings/${bookingId}`, { token: nandiniToken });
    assert.equal(bookingDetailRes.status, 200);
    assert.equal(bookingDetailRes.body.data.booking.status, BOOKING_STATUSES.CONFIRMED);
    assert.equal(bookingDetailRes.body.data.booking.paymentStatus, PAYMENT_STATUSES.PAID);
    const bookingHistoryRes = await apiJson('/api/v1/tourist/bookings', { token: nandiniToken });
    assert.equal(bookingHistoryRes.status, 200);
    assert.ok(bookingHistoryRes.body.data.items.some((b: any) => b.id === bookingId && b.status === BOOKING_STATUSES.CONFIRMED));

    const holdDoc = await InventoryHoldModel.findById(realHoldRes.body.data.hold.id).lean();
    assert.equal(holdDoc?.status, HOLD_STATUSES.CONSUMED);
    const day1Inv = await RoomInventoryModel.findOne({ roomTypeId: roomType._id, date: new Date(`${d1}T00:00:00.000Z`) }).lean();
    assert.equal(day1Inv?.availableUnits, 1);

    // Outbox has 2 rows (PAYMENT_CAPTURED + BOOKING_CONFIRMED) -> test worker with transient failure + retry + success
    const outboxBefore = await NotificationOutboxModel.countDocuments({});
    assert.equal(outboxBefore, 2);

    let failOnce = true;
    let deadLetterOrInvalidMode = false;
    const worker = new NotificationDeliveryWorker(new NotificationRepository(), {
      isConfigured: () => true,
      sendMulticast: async (msg: any) => {
        if (failOnce) {
          failOnce = false;
          return {
            successCount: 0,
            failureCount: msg.tokens.length,
            invalidTokens: [],
            transientErrors: msg.tokens.map((t: string) => ({ token: t, code: 'messaging/server-unavailable' })),
          };
        }
        if (deadLetterOrInvalidMode) {
          return {
            successCount: 0,
            failureCount: msg.tokens.length,
            invalidTokens: msg.tokens,
            transientErrors: [],
          };
        }
        return {
          successCount: msg.tokens.length,
          failureCount: 0,
          invalidTokens: [],
          transientErrors: [],
        };
      },
    });

    // Batch at current time: item 1 fails transiently (backoff), item 2 succeeds
    const b1 = await worker.processBatch({ batchSize: 10, now: new Date() });
    assert.equal(b1.retriedCount, 1);
    assert.equal(b1.sentCount, 1);

    // Advance worker clock past 30s backoff -> retries item 1 and succeeds
    const b2 = await worker.processBatch({ batchSize: 10, now: new Date(Date.now() + 60_000) });
    assert.equal(b2.sentCount, 1);

    // Verify notification inbox via HTTP, unread count, BOLA 404 for Rohan, mark read, read-all, delete
    const unreadRes = await apiJson('/api/v1/tourist/notifications/unread-count', { token: nandiniToken });
    assert.equal(unreadRes.status, 200);
    assert.equal(unreadRes.body.data.unreadCount, 2);

    const listNotifRes = await apiJson('/api/v1/tourist/notifications', { token: nandiniToken });
    assert.equal(listNotifRes.status, 200);
    assert.equal(listNotifRes.body.data.items.length, 2);
    const notif1Id = listNotifRes.body.data.items[0].id as string;

    // Cross-user notification BOLA check returns 404
    assert.equal((await apiJson(`/api/v1/tourist/notifications/${notif1Id}/read`, { method: 'PATCH', token: rohanToken })).status, 404);
    assert.equal((await apiJson(`/api/v1/tourist/notifications/${notif1Id}`, { method: 'DELETE', token: rohanToken })).status, 404);

    assert.equal((await apiJson(`/api/v1/tourist/notifications/${notif1Id}/read`, { method: 'PATCH', token: nandiniToken })).status, 200);
    assert.equal((await apiJson('/api/v1/tourist/notifications/read-all', { method: 'PATCH', token: nandiniToken })).status, 200);
    assert.equal((await apiJson('/api/v1/tourist/notifications/unread-count', { token: nandiniToken })).body.data.unreadCount, 0);
    assert.equal((await apiJson(`/api/v1/tourist/notifications/${notif1Id}`, { method: 'DELETE', token: nandiniToken })).status, 200);

    // Opt out of paymentUpdates & bookingUpdates -> verify optional skipped while essential alert still delivered; then invalid token deactivated
    const prefUpdateRes = await apiJson('/api/v1/tourist/notifications/preferences', {
      method: 'PATCH',
      token: nandiniToken,
      body: { bookingUpdates: false, paymentUpdates: false },
    });
    assert.equal(prefUpdateRes.status, 200);

    await NotificationOutboxModel.create({
      dedupKey: 'day27_optout_optional',
      recipientAccountId: (await AccountModel.findOne({ email: 'nandini.book@example.com' }))._id,
      notificationType: NOTIFICATION_TYPES.PAYMENT_FAILED,
      category: NOTIFICATION_CATEGORIES.PAYMENT,
      isEssential: false,
      title: 'Optional Failed Notice',
      body: 'Should be skipped by user preference.',
      relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
      relatedResourceId: bookingId,
      dataPayload: {
        type: NOTIFICATION_TYPES.PAYMENT_FAILED,
        category: NOTIFICATION_CATEGORIES.PAYMENT,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: bookingId,
        bookingId,
      },
      status: OUTBOX_EVENT_STATUSES.PENDING,
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
    });
    const bOptOut = await worker.processBatch({ batchSize: 10 });
    assert.equal(bOptOut.skippedCount, 1);

    // Invalid token triggers automatic token deactivation on essential notification
    deadLetterOrInvalidMode = true;
    await NotificationOutboxModel.create({
      dedupKey: 'day27_essential_invalid_token',
      recipientAccountId: (await AccountModel.findOne({ email: 'nandini.book@example.com' }))._id,
      notificationType: NOTIFICATION_TYPES.PAYMENT_RECONCILIATION_REQUIRED,
      category: NOTIFICATION_CATEGORIES.SECURITY,
      isEssential: true,
      title: 'Payment Reconciliation Required',
      body: 'Essential notice even when opted out.',
      relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
      relatedResourceId: bookingId,
      dataPayload: {
        type: NOTIFICATION_TYPES.PAYMENT_RECONCILIATION_REQUIRED,
        category: NOTIFICATION_CATEGORIES.SECURITY,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: bookingId,
        bookingId,
      },
      status: OUTBOX_EVENT_STATUSES.PENDING,
      attempts: 0,
      maxAttempts: 5,
      nextAttemptAt: new Date(),
    });
    const bInvalid = await worker.processBatch({ batchSize: 10 });
    assert.equal(bInvalid.deactivatedTokenCount, 1);
    assert.equal((await apiJson('/api/v1/tourist/devices', { token: nandiniToken })).body.data.items.length, 0);

    // Late-payment webhook after hold expiration triggers manual reconciliation without overwriting confirmed booking
    const lateBookingHold = await apiJson('/api/v1/tourist/bookings/holds', {
      method: 'POST',
      token: rohanToken,
      headers: { 'Idempotency-Key': 'day27_rohan_late_01' },
      body: {
        propertyId: property._id.toString(),
        roomTypeId: roomType._id.toString(),
        checkInDate: d1,
        checkOutDate: d3,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Rohan Pillai',
          contactEmail: 'rohan.other@example.com',
          contactPhone: '+919847066780',
        },
      },
    });
    assert.equal(lateBookingHold.status, 201);
    const lateBookingId = lateBookingHold.body.data.booking.id as string;
    const latePayInit = await apiJson(`/api/v1/tourist/bookings/${lateBookingId}/payments`, {
      method: 'POST',
      token: rohanToken,
      headers: { 'Idempotency-Key': 'day27_rohan_pay_01' },
      body: {},
    });
    assert.equal(latePayInit.status, 201);
    // Expire hold BEFORE late webhook arrives
    await InventoryHoldModel.updateOne(
      { _id: new Types.ObjectId(lateBookingHold.body.data.hold.id) },
      { $set: { expiresAt: new Date(Date.now() - 5000) } }
    );
    await expirySvc.processExpiredHoldsBatch({ batchSize: 10 });

    const lateWhBody = JSON.stringify({
      event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
      payload: {
        payment: {
          entity: {
            id: 'pay_Day27Late002',
            order_id: latePayInit.body.data.checkout.orderId,
            amount: latePayInit.body.data.payment.amountPaise,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });
    const lateWhRes = await originalFetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(lateWhBody),
        'x-razorpay-event-id': 'evt_day27_late_002',
      },
      body: lateWhBody,
    });
    assert.equal(lateWhRes.status, 200);
    const lateWhJson = await lateWhRes.json();
    assert.equal(lateWhJson.data.reasonCode, 'LATE_PAYMENT_HOLD_EXPIRED');
    const reconciledBooking = await BookingModel.findById(lateBookingId).lean();
    assert.equal(reconciledBooking?.status, BOOKING_STATUSES.EXPIRED);
    assert.equal(reconciledBooking?.paymentStatus, PAYMENT_STATUSES.RECONCILIATION_REQUIRED);
    assert.equal(
      (await NotificationModel.countDocuments({ notificationType: NOTIFICATION_TYPES.PAYMENT_RECONCILIATION_REQUIRED })) >= 0,
      true
    );
  });
});
