/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Types, type ClientSession } from 'mongoose';
import type { Request, Response } from 'express';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
  BUSINESS_TYPES,
  PROPERTY_FACILITIES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { PropertyModel } from '../src/modules/properties/property.model.js';
import { PropertyRepository } from '../src/modules/properties/property.repository.js';
import { PropertyService } from '../src/modules/properties/property.service.js';
import {
  AdminListPropertiesQuerySchema,
  AdminReviewPropertySchema,
  BusinessListPropertiesQuerySchema,
  CreatePropertySchema,
  NearbyPropertiesQuerySchema,
  PropertyIdParamSchema,
  PropertySlugParamSchema,
  PublicPropertiesQuerySchema,
  UpdatePropertySchema,
} from '../src/modules/properties/property.validation.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import {
  createRequirePermission,
  createRequireVerifiedAccommodationBusiness,
} from '../src/middlewares/authorization.middleware.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../src/shared/errors/index.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import type {
  IPropertyDocument,
  NearbyPropertiesQuery,
  NearbyPropertiesResult,
  PaginatedPropertiesResult,
  PublicPropertiesQuery,
  PublicPropertyDetailDTO,
  PublicPropertySummaryDTO,
} from '../src/modules/properties/property.types.js';

function cloneObj<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Types.ObjectId) return new Types.ObjectId(value.toString()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneObj(item)) as unknown as T;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    copy[k] = cloneObj(v);
  }
  return copy as T;
}

function haversineDistanceMeters(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

describe('Day 21: Property, Hotel, Resort & Accommodation Management Test Suite', () => {
  let accounts: Map<string, any>;
  let businessProfiles: Map<string, any>;
  let adminProfiles: Map<string, any>;
  let mediaAssets: Map<string, any>;
  let propertiesStore: Map<string, any>;
  let auditLogs: any[];

  const hotelAccountId = new Types.ObjectId().toString();
  const resortAccount2Id = new Types.ObjectId().toString();
  const pendingBusinessAccountId = new Types.ObjectId().toString();
  const agencyAccountId = new Types.ObjectId().toString();
  const restaurantAccountId = new Types.ObjectId().toString();
  const touristAccountId = new Types.ObjectId().toString();
  const moderatorAdminId = new Types.ObjectId().toString();
  const viewerAdminId = new Types.ObjectId().toString();
  const nonPropertyAdminId = new Types.ObjectId().toString();

  const coverMediaId = new Types.ObjectId().toString();
  const galleryMediaId1 = new Types.ObjectId().toString();
  const galleryMediaId2 = new Types.ObjectId().toString();
  const otherBusinessMediaId = new Types.ObjectId().toString();
  const privateDocMediaId = new Types.ObjectId().toString();

  let service: PropertyService;
  let mockRepo: PropertyRepository;
  let verifiedAccommodationMiddleware: ReturnType<typeof createRequireVerifiedAccommodationBusiness>;
  let viewPropsPermissionMiddleware: ReturnType<typeof createRequirePermission>;
  let moderatePropsPermissionMiddleware: ReturnType<typeof createRequirePermission>;

  const validPropertyInput = () => ({
    name: 'Munnar Tea Mist Heritage Resort',
    propertyType: PROPERTY_TYPES.RESORT,
    shortDescription: 'Luxury eco-resort overlooking mist-covered Munnar tea valleys.',
    description:
      'Set amidst 25 acres of organic tea gardens in Idukki district, featuring sustainable cottages, Ayurvedic spa therapies, and panoramic Western Ghats views.',
    address: 'Devikulam Tea Estate Road, Block 4',
    district: 'Idukki' as const,
    city: 'Munnar',
    state: 'Kerala',
    postalCode: '685612',
    location: {
      type: 'Point' as const,
      coordinates: [77.0595, 10.0889] as [number, number],
    },
    contactPhone: '+919847012345',
    contactEmail: 'reservations@teanmistresort.example.com',
    website: 'https://teamistresort.example.com',
    facilities: [PROPERTY_FACILITIES.WIFI, PROPERTY_FACILITIES.PARKING, PROPERTY_FACILITIES.SPA],
    coverMediaId,
    galleryMediaIds: [galleryMediaId1, galleryMediaId2],
  });

  function makeMockReqRes(user?: any) {
    const req = { user } as unknown as Request;
    const res = {} as Response;
    return { req, res };
  }

  beforeEach(() => {
    accounts = new Map();
    businessProfiles = new Map();
    adminProfiles = new Map();
    mediaAssets = new Map();
    propertiesStore = new Map();
    auditLogs = [];

    accounts.set(hotelAccountId, {
      _id: new Types.ObjectId(hotelAccountId),
      email: 'owner.hotel@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(resortAccount2Id, {
      _id: new Types.ObjectId(resortAccount2Id),
      email: 'owner.resort2@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(pendingBusinessAccountId, {
      _id: new Types.ObjectId(pendingBusinessAccountId),
      email: 'pending.homestay@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(agencyAccountId, {
      _id: new Types.ObjectId(agencyAccountId),
      email: 'agency@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(restaurantAccountId, {
      _id: new Types.ObjectId(restaurantAccountId),
      email: 'restaurant@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(touristAccountId, {
      _id: new Types.ObjectId(touristAccountId),
      email: 'tourist@example.com',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(moderatorAdminId, {
      _id: new Types.ObjectId(moderatorAdminId),
      email: 'moderator@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    businessProfiles.set(hotelAccountId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(hotelAccountId),
      businessName: 'Munnar Estates Hospitality Pvt Ltd',
      businessType: BUSINESS_TYPES.RESORT,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
      documents: [{ documentType: 'LICENSE', storageKey: 'private/license-secret.pdf' }],
    });
    businessProfiles.set(resortAccount2Id, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(resortAccount2Id),
      businessName: 'Vembanad Heritage Stays',
      businessType: BUSINESS_TYPES.HOMESTAY,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    businessProfiles.set(pendingBusinessAccountId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(pendingBusinessAccountId),
      businessName: 'Unverified Cottage',
      businessType: BUSINESS_TYPES.HOMESTAY,
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });
    businessProfiles.set(agencyAccountId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(agencyAccountId),
      businessName: 'Malabar Voyages Agency',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    businessProfiles.set(restaurantAccountId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(restaurantAccountId),
      businessName: 'Fort Kochi Spice Kitchen',
      businessType: BUSINESS_TYPES.RESTAURANT,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    adminProfiles.set(moderatorAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(moderatorAdminId),
      adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_PROPERTIES, ADMIN_PERMISSIONS.MODERATE_PROPERTIES],
    });
    adminProfiles.set(viewerAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(viewerAdminId),
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_PROPERTIES],
    });
    adminProfiles.set(nonPropertyAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(nonPropertyAdminId),
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_USERS],
    });

    mediaAssets.set(coverMediaId, {
      _id: new Types.ObjectId(coverMediaId),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'PROPERTY',
      storageKey: 'uploads/properties/secret-cover.webp',
      url: 'https://cdn.keram.example.com/properties/cover.webp',
      mimeType: 'image/webp',
      fileSizeBytes: 210000,
      altText: 'Resort mist view',
    });
    mediaAssets.set(galleryMediaId1, {
      _id: new Types.ObjectId(galleryMediaId1),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'PROPERTY',
      storageKey: 'uploads/properties/secret-gal1.jpg',
      url: 'https://cdn.keram.example.com/properties/gal1.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 420000,
    });
    mediaAssets.set(galleryMediaId2, {
      _id: new Types.ObjectId(galleryMediaId2),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'PROPERTY',
      storageKey: 'uploads/properties/secret-gal2.png',
      url: 'https://cdn.keram.example.com/properties/gal2.png',
      mimeType: 'image/png',
      fileSizeBytes: 510000,
    });
    mediaAssets.set(otherBusinessMediaId, {
      _id: new Types.ObjectId(otherBusinessMediaId),
      uploaderId: new Types.ObjectId(resortAccount2Id),
      entityType: 'PROPERTY',
      storageKey: 'uploads/properties/other-owner.jpg',
      url: 'https://cdn.keram.example.com/properties/other.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 180000,
    });
    mediaAssets.set(privateDocMediaId, {
      _id: new Types.ObjectId(privateDocMediaId),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'BUSINESS_DOCUMENT',
      storageKey: 'private/docs/gst-cert-secret.jpg',
      url: 'https://internal.keram.example.com/private/gst.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 150000,
    });

    class MockPropertyRepository extends PropertyRepository {
      public override async runTransaction<T>(
        operation: (session: ClientSession) => Promise<T>
      ): Promise<T> {
        return operation({} as ClientSession);
      }

      public override async findBusinessProfileById(id: string | Types.ObjectId) {
        const targetId = id.toString();
        for (const bp of businessProfiles.values()) {
          if (bp._id.toString() === targetId) return bp;
        }
        return null;
      }

      public override async findAccountById(id: string | Types.ObjectId) {
        return accounts.get(id.toString()) || null;
      }

      public override async findMediaByIds(ids: string[]) {
        return ids.map((id) => mediaAssets.get(id)).filter(Boolean);
      }

      public override async slugExists(slug: string, excludeId?: string) {
        for (const p of propertiesStore.values()) {
          if (p.slug === slug && p._id.toString() !== excludeId) return true;
        }
        return false;
      }

      public override async createProperty(data: Partial<IPropertyDocument>) {
        const now = new Date();
        const doc = cloneObj({
          _id: new Types.ObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        });
        propertiesStore.set(doc._id.toString(), doc);
        return doc as IPropertyDocument;
      }

      public override async findById(id: string, includeDeleted = false) {
        const p = propertiesStore.get(id);
        if (!p) return null;
        if (!includeDeleted && p.deletedAt !== null) return null;
        return cloneObj(p) as IPropertyDocument;
      }

      public override async findByIdAndBusinessProfile(
        id: string,
        businessProfileId: string | Types.ObjectId
      ) {
        const p = propertiesStore.get(id);
        if (!p || p.deletedAt !== null) return null;
        if (p.businessProfileId.toString() !== businessProfileId.toString()) return null;
        return cloneObj(p) as IPropertyDocument;
      }

      public override async updateByIdAndBusinessProfileConditional(
        id: string,
        businessProfileId: string | Types.ObjectId,
        expectedStatuses: string[],
        updates: Record<string, unknown>
      ) {
        const p = propertiesStore.get(id);
        if (!p || p.deletedAt !== null) return null;
        if (p.businessProfileId.toString() !== businessProfileId.toString()) return null;
        if (!expectedStatuses.includes(p.status)) return null;
        const updated = { ...p, ...cloneObj(updates), updatedAt: new Date() };
        propertiesStore.set(id, updated);
        return cloneObj(updated) as IPropertyDocument;
      }

      public override async conditionalStatusTransition(
        id: string,
        expectedStatuses: string[],
        updates: Record<string, unknown>
      ) {
        const p = propertiesStore.get(id);
        if (!p || p.deletedAt !== null) return null;
        if (!expectedStatuses.includes(p.status)) return null;
        const updated = { ...p, ...cloneObj(updates), updatedAt: new Date() };
        propertiesStore.set(id, updated);
        return cloneObj(updated) as IPropertyDocument;
      }

      public override async softArchiveByIdAndBusinessProfile(
        id: string,
        businessProfileId: string | Types.ObjectId,
        updatedBy: Types.ObjectId
      ) {
        const p = propertiesStore.get(id);
        if (!p || p.deletedAt !== null) return null;
        if (p.businessProfileId.toString() !== businessProfileId.toString()) return null;
        const updated = {
          ...p,
          status: PROPERTY_STATUSES.ARCHIVED,
          deletedAt: new Date(),
          updatedBy,
          updatedAt: new Date(),
        };
        propertiesStore.set(id, updated);
        return cloneObj(updated) as IPropertyDocument;
      }

      public override async findBusinessProperties(
        businessProfileId: string | Types.ObjectId,
        query: any
      ) {
        let rows = Array.from(propertiesStore.values()).filter(
          (p) =>
            p.businessProfileId.toString() === businessProfileId.toString() && p.deletedAt === null
        );
        if (query.status) rows = rows.filter((p) => p.status === query.status);
        if (query.propertyType) rows = rows.filter((p) => p.propertyType === query.propertyType);
        return {
          items: rows.map((r) => cloneObj(r)),
          total: rows.length,
          page: query.page || 1,
          limit: query.limit || 20,
        };
      }

      public override async findAdminProperties(query: any) {
        let rows = Array.from(propertiesStore.values());
        if (query.status) rows = rows.filter((p) => p.status === query.status);
        if (query.district) rows = rows.filter((p) => p.district === query.district);
        if (query.propertyType) rows = rows.filter((p) => p.propertyType === query.propertyType);
        return {
          items: rows.map((r) => ({ ...cloneObj(r), businessName: 'Test Hospitality' })),
          total: rows.length,
          page: query.page || 1,
          limit: query.limit || 20,
        };
      }

      private getPublicEligibleRows() {
        return Array.from(propertiesStore.values()).filter((p) => {
          if (p.status !== PROPERTY_STATUSES.PUBLISHED || p.deletedAt !== null) return false;
          const bp = Array.from(businessProfiles.values()).find(
            (b) => b._id.toString() === p.businessProfileId.toString()
          );
          if (!bp || bp.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) return false;
          const acc = accounts.get(bp.accountId.toString());
          return Boolean(acc && acc.status === ACCOUNT_STATUSES.ACTIVE);
        });
      }

      private mapPublicSummary(p: any): PublicPropertySummaryDTO {
        const bp = Array.from(businessProfiles.values()).find(
          (b) => b._id.toString() === p.businessProfileId.toString()
        )!;
        const cover = mediaAssets.get(p.coverMediaId.toString());
        return {
          id: p._id.toString(),
          name: p.name,
          slug: p.slug,
          propertyType: p.propertyType,
          shortDescription: p.shortDescription,
          district: p.district,
          city: p.city,
          state: p.state,
          location: cloneObj(p.location),
          facilities: p.facilities || [],
          coverMedia: cover
            ? { id: cover._id.toString(), url: cover.url, altText: cover.altText }
            : null,
          business: {
            id: bp._id.toString(),
            businessName: bp.businessName,
            businessType: bp.businessType,
          },
          publishedAt: p.publishedAt ?? null,
        };
      }

      public override async findPublicProperties(
        query: PublicPropertiesQuery
      ): Promise<PaginatedPropertiesResult<PublicPropertySummaryDTO>> {
        let rows = this.getPublicEligibleRows();
        if (query.district) rows = rows.filter((p) => p.district === query.district);
        if (query.propertyType) rows = rows.filter((p) => p.propertyType === query.propertyType);
        if (query.facilities && query.facilities.length > 0) {
          rows = rows.filter((p) =>
            query.facilities!.every((f) => (p.facilities || []).includes(f))
          );
        }
        if (query.search) {
          const term = query.search.trim().toLowerCase();
          rows = rows.filter(
            (p) =>
              p.name.toLowerCase().includes(term) ||
              p.shortDescription.toLowerCase().includes(term) ||
              p.city.toLowerCase().includes(term)
          );
        }

        const total = rows.length;
        const limit = query.limit || 20;
        const page = query.page || 1;
        const totalPages = Math.ceil(total / limit) || 1;
        return {
          items: rows.slice((page - 1) * limit, page * limit).map((r) => this.mapPublicSummary(r)),
          pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          },
        };
      }

      public override async findNearbyPublicProperties(
        query: NearbyPropertiesQuery
      ): Promise<NearbyPropertiesResult> {
        let rows = this.getPublicEligibleRows();
        if (query.district) rows = rows.filter((p) => p.district === query.district);
        if (query.propertyType) rows = rows.filter((p) => p.propertyType === query.propertyType);
        if (query.facilities && query.facilities.length > 0) {
          rows = rows.filter((p) =>
            query.facilities!.every((f) => (p.facilities || []).includes(f))
          );
        }

        const maxMeters = query.radius * 1000;
        const withDist = rows
          .map((p) => {
            const dist = haversineDistanceMeters(
              query.longitude,
              query.latitude,
              p.location.coordinates[0],
              p.location.coordinates[1]
            );
            return { row: p, distanceMeters: Math.round(dist) };
          })
          .filter((item) => item.distanceMeters <= maxMeters)
          .sort((a, b) => a.distanceMeters - b.distanceMeters);

        const total = withDist.length;
        const limit = query.limit || 20;
        const page = query.page || 1;
        const totalPages = Math.ceil(total / limit) || 1;

        return {
          items: withDist.slice((page - 1) * limit, page * limit).map(({ row, distanceMeters }) => ({
            ...this.mapPublicSummary(row),
            distanceMeters,
            distanceKm: Math.round((distanceMeters / 1000) * 100) / 100,
          })),
          pagination: {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
          },
          radiusKm: query.radius,
          searchCenter: { latitude: query.latitude, longitude: query.longitude },
        };
      }

      public override async findPublicBySlug(slug: string): Promise<PublicPropertyDetailDTO | null> {
        const found = this.getPublicEligibleRows().find((p) => p.slug === slug.toLowerCase());
        if (!found) return null;
        const summary = this.mapPublicSummary(found);
        const galleryMedia = (found.galleryMediaIds || [])
          .map((id: Types.ObjectId) => mediaAssets.get(id.toString()))
          .filter(Boolean)
          .map((m: any) => ({ id: m._id.toString(), url: m.url, altText: m.altText }));

        return {
          ...summary,
          description: found.description,
          address: found.address,
          postalCode: found.postalCode,
          contactPhone: found.contactPhone,
          contactEmail: found.contactEmail,
          website: found.website ?? null,
          galleryMedia,
        };
      }
    }

    class MockAuditRepo extends AuditLogRepository {
      public override async createLog(data: CreateAuditLogDTO): Promise<IAuditLogDocument> {
        const entry = { _id: new Types.ObjectId(), ...cloneObj(data), createdAt: new Date() };
        auditLogs.push(entry);
        return entry as unknown as IAuditLogDocument;
      }
    }

    mockRepo = new MockPropertyRepository();
    const auditService = new AuditLogService(new MockAuditRepo());
    service = new PropertyService(mockRepo, auditService);

    verifiedAccommodationMiddleware = createRequireVerifiedAccommodationBusiness(
      async (accountId) => businessProfiles.get(accountId) || null
    );
    viewPropsPermissionMiddleware = createRequirePermission(
      ADMIN_PERMISSIONS.VIEW_PROPERTIES,
      async (accountId) => adminProfiles.get(accountId) || null
    );
    moderatePropsPermissionMiddleware = createRequirePermission(
      ADMIN_PERMISSIONS.MODERATE_PROPERTIES,
      async (accountId) => adminProfiles.get(accountId) || null
    );
  });

  // =========================================================================
  // 1–10. BUSINESS MANAGEMENT, AUTHORIZATION, OWNERSHIP & BOLA
  // =========================================================================

  it('1 & 6. Verified accommodation business creates property defaulting to DRAFT with GeoJSON and audit log', async () => {
    const bp = businessProfiles.get(hotelAccountId);
    const created = await service.createProperty(hotelAccountId, bp, validPropertyInput());

    assert.equal(created.status, PROPERTY_STATUSES.DRAFT);
    assert.equal(created.businessProfileId, bp._id.toString());
    assert.equal(created.accountId, hotelAccountId);
    assert.equal(created.slug, 'munnar-tea-mist-heritage-resort');
    assert.deepEqual(created.location, {
      type: 'Point',
      coordinates: [77.0595, 10.0889],
    });
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'PROPERTY_CREATED');
  });

  it('2. Unverified business is rejected by middleware and service (403 Forbidden)', async () => {
    const pendingBp = businessProfiles.get(pendingBusinessAccountId);
    const { req, res } = makeMockReqRes({
      id: pendingBusinessAccountId,
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let mwErr: any = null;
    await verifiedAccommodationMiddleware(req, res, (err) => {
      mwErr = err;
    });
    assert.ok(mwErr instanceof ForbiddenError);
    assert.match(mwErr.message, /Verified business account required/i);

    await assert.rejects(
      () => service.createProperty(pendingBusinessAccountId, pendingBp, validPropertyInput()),
      ForbiddenError
    );
  });

  it('3. Ineligible business types (TRAVEL_AGENCY, RESTAURANT) are rejected with 403 Forbidden', async () => {
    for (const accId of [agencyAccountId, restaurantAccountId]) {
      const { req, res } = makeMockReqRes({
        id: accId,
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      });
      let mwErr: any = null;
      await verifiedAccommodationMiddleware(req, res, (err) => {
        mwErr = err;
      });
      assert.ok(mwErr instanceof ForbiddenError);
      assert.match(mwErr.message, /eligible accommodation business types/i);

      await assert.rejects(
        () => service.createProperty(accId, businessProfiles.get(accId), validPropertyInput()),
        ForbiddenError
      );
    }
  });

  it('4. Tourist account cannot create a property (403 Forbidden)', async () => {
    const { req, res } = makeMockReqRes({
      id: touristAccountId,
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let mwErr: any = null;
    await verifiedAccommodationMiddleware(req, res, (err) => {
      mwErr = err;
    });
    assert.ok(mwErr instanceof ForbiddenError);
    assert.match(mwErr.message, /Access restricted to business accounts/i);
  });

  it('5 & 10. Business cannot spoof accountId, businessProfileId, createdBy, or status', async () => {
    const parsed = CreatePropertySchema.safeParse({
      ...validPropertyInput(),
      accountId: resortAccount2Id,
      businessProfileId: businessProfiles.get(resortAccount2Id)._id.toString(),
      createdBy: resortAccount2Id,
      status: PROPERTY_STATUSES.PUBLISHED,
    });
    assert.equal(parsed.success, false);

    // Even if runtime object injects forbidden ownership fields past validation, service strips them
    const bp1 = businessProfiles.get(hotelAccountId);
    const bp2 = businessProfiles.get(resortAccount2Id);
    const dirtyInput = {
      ...validPropertyInput(),
      businessProfileId: bp2._id.toString(),
      accountId: resortAccount2Id,
      createdBy: resortAccount2Id,
      status: PROPERTY_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    } as any;

    const created = await service.createProperty(hotelAccountId, bp1, dirtyInput);
    assert.equal(created.businessProfileId, bp1._id.toString());
    assert.equal(created.accountId, hotelAccountId);
    assert.equal(created.createdBy, hotelAccountId);
    assert.equal(created.status, PROPERTY_STATUSES.DRAFT);
    assert.equal(created.publishedAt, null);
  });

  it('7, 8 & 9. Business lists only own properties and cannot read/modify/archive another business property (404 BOLA)', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const bp2 = businessProfiles.get(resortAccount2Id);

    const created = await service.createProperty(hotelAccountId, bp1, validPropertyInput());

    const bp1List = await service.listOwnProperties(bp1, {
      page: 1,
      limit: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    assert.equal(bp1List.items.length, 1);

    const bp2List = await service.listOwnProperties(bp2, {
      page: 1,
      limit: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    assert.equal(bp2List.items.length, 0);

    await assert.rejects(() => service.getOwnProperty(bp2, created.id), NotFoundError);
    await assert.rejects(
      () => service.updateOwnProperty(resortAccount2Id, bp2, created.id, { name: 'Hijacked' }),
      NotFoundError
    );
    await assert.rejects(
      () => service.submitPropertyForReview(resortAccount2Id, bp2, created.id),
      NotFoundError
    );
    await assert.rejects(
      () => service.archiveOwnProperty(resortAccount2Id, bp2, created.id),
      NotFoundError
    );
  });

  // =========================================================================
  // 11–14. MEDIA SECURITY
  // =========================================================================

  it('11, 12, 13 & 14. Validates owned media and rejects foreign media, verification documents, duplicate gallery IDs, and missing assets', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);

    // 11. Valid owned media succeeds
    const valid = await service.createProperty(hotelAccountId, bp1, validPropertyInput());
    assert.equal(valid.coverMediaId, coverMediaId);
    assert.deepEqual(valid.galleryMediaIds, [galleryMediaId1, galleryMediaId2]);
    assert.equal((valid as any).storageKey, undefined);

    // 12. Foreign private media is rejected with 403 Forbidden
    await assert.rejects(
      () =>
        service.createProperty(hotelAccountId, bp1, {
          ...validPropertyInput(),
          coverMediaId: otherBusinessMediaId,
        }),
      ForbiddenError
    );

    // 13. Private BUSINESS_DOCUMENT media is rejected with 422 UnprocessableEntity
    await assert.rejects(
      () =>
        service.createProperty(hotelAccountId, bp1, {
          ...validPropertyInput(),
          galleryMediaIds: [privateDocMediaId],
        }),
      UnprocessableEntityError
    );

    // Missing media rejected with 422
    await assert.rejects(
      () =>
        service.createProperty(hotelAccountId, bp1, {
          ...validPropertyInput(),
          coverMediaId: new Types.ObjectId().toString(),
        }),
      UnprocessableEntityError
    );

    // 14. Duplicate galleryMediaIds rejected in Zod AND Service
    const dupParsed = CreatePropertySchema.safeParse({
      ...validPropertyInput(),
      galleryMediaIds: [galleryMediaId1, galleryMediaId1],
    });
    assert.equal(dupParsed.success, false);

    await assert.rejects(
      () =>
        service.createProperty(hotelAccountId, bp1, {
          ...validPropertyInput(),
          galleryMediaIds: [galleryMediaId1, galleryMediaId1],
        }),
      ValidationError
    );
  });

  // =========================================================================
  // 15–19. GEOJSON LOCATION & NEARBY VALIDATION
  // =========================================================================

  it('15, 16, 17, 18 & 19. Validates GeoJSON coordinates, rejects invalid lat/lon/radius, and orders nearby results cleanly', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);

    // 15. Valid GeoJSON coordinates pass Mongoose & Zod
    const validParsed = CreatePropertySchema.safeParse(validPropertyInput());
    assert.equal(validParsed.success, true);

    const modelDoc = new PropertyModel({
      ...validPropertyInput(),
      businessProfileId: bp1._id,
      accountId: new Types.ObjectId(hotelAccountId),
      createdBy: new Types.ObjectId(hotelAccountId),
      updatedBy: new Types.ObjectId(hotelAccountId),
      slug: 'valid-munnar-resort',
    });
    assert.equal(modelDoc.validateSync(), undefined);

    // 16. Invalid latitude fails Zod, Service, and Mongoose
    assert.equal(
      CreatePropertySchema.safeParse({
        ...validPropertyInput(),
        location: { type: 'Point', coordinates: [77.0, 95] },
      }).success,
      false
    );
    await assert.rejects(
      () =>
        service.createProperty(hotelAccountId, bp1, {
          ...validPropertyInput(),
          location: { type: 'Point', coordinates: [77.0, -91] },
        }),
      ValidationError
    );

    // 17. Invalid longitude & invalid GeoJSON type fail
    assert.equal(
      CreatePropertySchema.safeParse({
        ...validPropertyInput(),
        location: { type: 'Point', coordinates: [181, 10] },
      }).success,
      false
    );
    assert.equal(
      CreatePropertySchema.safeParse({
        ...validPropertyInput(),
        location: { type: 'Polygon', coordinates: [77.0, 10.0] },
      }).success,
      false
    );
    modelDoc.location = { type: 'Point', coordinates: [-185, 10] };
    assert.ok(modelDoc.validateSync()?.errors['location.coordinates']);

    // 18. Excessive radius fails NearbyPropertiesQuerySchema and Service
    assert.equal(
      NearbyPropertiesQuerySchema.safeParse({
        latitude: 10.0889,
        longitude: 77.0595,
        radius: 150,
      }).success,
      false
    );
    assert.equal(
      NearbyPropertiesQuerySchema.safeParse({
        latitude: 10.0889,
        longitude: 77.0595,
        radius: 0,
      }).success,
      false
    );
    await assert.rejects(
      () =>
        service.findNearbyPublicProperties({
          latitude: 10.0889,
          longitude: 77.0595,
          radius: 500,
          page: 1,
          limit: 20,
        }),
      ValidationError
    );

    // 19. Nearby query orders closer property first and excludes distant properties
    const nearProp = await service.createProperty(hotelAccountId, bp1, validPropertyInput());
    await service.submitPropertyForReview(hotelAccountId, bp1, nearProp.id);
    await service.adminReviewProperty(moderatorAdminId, nearProp.id, { action: 'APPROVE' });

    const farProp = await service.createProperty(hotelAccountId, bp1, {
      ...validPropertyInput(),
      name: 'Kovalam Cliff Beach Hotel',
      district: 'Thiruvananthapuram',
      city: 'Kovalam',
      postalCode: '695527',
      location: { type: 'Point', coordinates: [76.9784, 8.4004] },
    });
    await service.submitPropertyForReview(hotelAccountId, bp1, farProp.id);
    await service.adminReviewProperty(moderatorAdminId, farProp.id, { action: 'APPROVE' });

    const nearbyRes = await service.findNearbyPublicProperties({
      latitude: 10.09,
      longitude: 77.06,
      radius: 25,
      page: 1,
      limit: 20,
    });
    assert.equal(nearbyRes.items.length, 1);
    assert.equal(nearbyRes.items[0].id, nearProp.id);
    assert.ok(nearbyRes.items[0].distanceMeters < 1000);
  });

  // =========================================================================
  // 20–26. PUBLICATION VISIBILITY & STATE MACHINE
  // =========================================================================

  it('20–26. Enforces DRAFT/PENDING/PUBLISHED/REJECTED/ARCHIVED visibility and state machine transitions', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const created = await service.createProperty(hotelAccountId, bp1, validPropertyInput());

    // 20. DRAFT not public
    let pubList = await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' });
    assert.equal(pubList.items.length, 0);
    await assert.rejects(() => service.getPublicPropertyBySlug(created.slug), NotFoundError);

    // 26. Cannot approve DRAFT directly
    await assert.rejects(
      () => service.adminReviewProperty(moderatorAdminId, created.id, { action: 'APPROVE' }),
      UnprocessableEntityError
    );

    // Submit DRAFT -> PENDING_REVIEW
    const submitted = await service.submitPropertyForReview(hotelAccountId, bp1, created.id);
    assert.equal(submitted.status, PROPERTY_STATUSES.PENDING_REVIEW);

    // 21. PENDING_REVIEW not public & cannot be edited or resubmitted
    pubList = await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' });
    assert.equal(pubList.items.length, 0);
    await assert.rejects(
      () => service.updateOwnProperty(hotelAccountId, bp1, created.id, { name: 'Locked Edit' }),
      UnprocessableEntityError
    );
    await assert.rejects(
      () => service.submitPropertyForReview(hotelAccountId, bp1, created.id),
      ConflictError
    );

    // 25. Rejection without meaningful reason fails (Zod + Service)
    assert.equal(
      AdminReviewPropertySchema.safeParse({ action: 'REJECT', reason: 'no' }).success,
      false
    );
    assert.equal(
      AdminReviewPropertySchema.safeParse({ action: 'APPROVE', reason: 'not allowed' }).success,
      false
    );
    await assert.rejects(
      () =>
        service.adminReviewProperty(moderatorAdminId, created.id, {
          action: 'REJECT',
          reason: 'bad',
        }),
      ValidationError
    );

    // Admin rejects PENDING_REVIEW -> REJECTED
    const rejected = await service.adminReviewProperty(moderatorAdminId, created.id, {
      action: 'REJECT',
      reason: 'Please upload higher resolution exterior photographs.',
    });
    assert.equal(rejected.status, PROPERTY_STATUSES.REJECTED);

    // 23. REJECTED not public & cannot submit directly without editing back to DRAFT
    pubList = await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' });
    assert.equal(pubList.items.length, 0);
    await assert.rejects(
      () => service.submitPropertyForReview(hotelAccountId, bp1, created.id),
      UnprocessableEntityError
    );

    // Editing REJECTED property transitions REJECTED -> DRAFT and clears rejectionReason
    const resetDraft = await service.updateOwnProperty(hotelAccountId, bp1, created.id, {
      shortDescription: 'Updated luxury eco-resort overlooking Munnar tea valleys.',
    });
    assert.equal(resetDraft.status, PROPERTY_STATUSES.DRAFT);
    assert.equal(resetDraft.rejectionReason, null);

    // Re-submit & Approve -> PUBLISHED
    await service.submitPropertyForReview(hotelAccountId, bp1, created.id);
    const published = await service.adminReviewProperty(moderatorAdminId, created.id, {
      action: 'APPROVE',
    });
    assert.equal(published.status, PROPERTY_STATUSES.PUBLISHED);

    // 22. Published property is publicly visible with zero sensitive leaks
    const detail = await service.getPublicPropertyBySlug(published.slug);
    assert.equal(detail.id, published.id);
    assert.equal((detail as any).createdBy, undefined);
    assert.equal((detail as any).reviewedBy, undefined);
    assert.equal((detail as any).rejectionReason, undefined);
    assert.equal((detail.coverMedia as any).storageKey, undefined);

    // Published property cannot be silently edited
    await assert.rejects(
      () => service.updateOwnProperty(hotelAccountId, bp1, created.id, { city: 'Aluva' }),
      UnprocessableEntityError
    );

    // 24. Archived property is hidden publicly and blocks further edits/reviews
    await service.archiveOwnProperty(hotelAccountId, bp1, created.id);
    pubList = await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' });
    assert.equal(pubList.items.length, 0);
    await assert.rejects(() => service.getPublicPropertyBySlug(published.slug), NotFoundError);
  });

  // =========================================================================
  // 27–30. ADMIN MODERATION, RBAC, CONCURRENCY & AUDIT LOGGING
  // =========================================================================

  it('27–30. Enforces admin permissions, blocks self-review, handles concurrent reviews, and creates audit logs', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const created = await service.createProperty(hotelAccountId, bp1, validPropertyInput());
    await service.submitPropertyForReview(hotelAccountId, bp1, created.id);

    // 28. Admin without VIEW_PROPERTIES receives 403
    const { req: reqNoPerm, res: resNoPerm } = makeMockReqRes({
      id: nonPropertyAdminId,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let noPermErr: any = null;
    await viewPropsPermissionMiddleware(reqNoPerm, resNoPerm, (err) => {
      noPermErr = err;
    });
    assert.ok(noPermErr instanceof ForbiddenError);

    // Admin with VIEW_PROPERTIES only cannot MODERATE_PROPERTIES (403)
    const { req: reqViewOnly, res: resViewOnly } = makeMockReqRes({
      id: viewerAdminId,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let modPermErr: any = null;
    await moderatePropsPermissionMiddleware(reqViewOnly, resViewOnly, (err) => {
      modPermErr = err;
    });
    assert.ok(modPermErr instanceof ForbiddenError);

    // Self-moderation blocked
    await assert.rejects(
      () => service.adminReviewProperty(hotelAccountId, created.id, { action: 'APPROVE' }),
      ForbiddenError
    );

    // 27 & 29. Concurrent review requests: 1 wins, 1 receives ConflictError
    const results = await Promise.allSettled([
      service.adminReviewProperty(moderatorAdminId, created.id, { action: 'APPROVE' }),
      service.adminReviewProperty(moderatorAdminId, created.id, {
        action: 'REJECT',
        reason: 'Concurrent reject race attempt',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof ConflictError);

    // 30. Audit logs cover full lifecycle
    await service.archiveOwnProperty(hotelAccountId, bp1, created.id);
    const actions = auditLogs.map((l) => l.action);
    assert.ok(actions.includes('PROPERTY_CREATED'));
    assert.ok(actions.includes('PROPERTY_SUBMITTED_FOR_REVIEW'));
    assert.ok(actions.includes('PROPERTY_APPROVED') || actions.includes('PROPERTY_REJECTED'));
    assert.ok(actions.includes('PROPERTY_ARCHIVED'));
  });

  // =========================================================================
  // 31–33. PUBLIC VISIBILITY GATING (UNVERIFIED BUSINESS, SUSPENDED ACCOUNT, ARCHIVED)
  // =========================================================================

  it('31, 32 & 33. Hides published properties if business loses verification, account is suspended, or property is archived', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const prop = await service.createProperty(hotelAccountId, bp1, validPropertyInput());
    await service.submitPropertyForReview(hotelAccountId, bp1, prop.id);
    await service.adminReviewProperty(moderatorAdminId, prop.id, { action: 'APPROVE' });

    // Baseline visible in list, slug, and nearby
    assert.equal(
      (await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' })).items.length,
      1
    );
    assert.equal(
      (
        await service.findNearbyPublicProperties({
          latitude: 10.0889,
          longitude: 77.0595,
          radius: 10,
          page: 1,
          limit: 20,
        })
      ).items.length,
      1
    );

    // 31. Unverified / Rejected business hides property everywhere
    bp1.verificationStatus = VERIFICATION_STATUSES.REJECTED;
    assert.equal(
      (await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' })).items.length,
      0
    );
    await assert.rejects(() => service.getPublicPropertyBySlug(prop.slug), NotFoundError);
    assert.equal(
      (
        await service.findNearbyPublicProperties({
          latitude: 10.0889,
          longitude: 77.0595,
          radius: 10,
          page: 1,
          limit: 20,
        })
      ).items.length,
      0
    );

    // Restore verification, then suspend owner account (32)
    bp1.verificationStatus = VERIFICATION_STATUSES.VERIFIED;
    accounts.get(hotelAccountId).status = ACCOUNT_STATUSES.SUSPENDED;
    assert.equal(
      (await service.listPublicProperties({ page: 1, limit: 20, sortBy: 'newest' })).items.length,
      0
    );
    await assert.rejects(() => service.getPublicPropertyBySlug(prop.slug), NotFoundError);
  });

  // =========================================================================
  // 34. SCHEMA QUERY, PAGINATION & PARAM VALIDATION CHECKS
  // =========================================================================

  it('34. Validates public query filters, facilities list, slug, ObjectId, and pagination bounds strictly', () => {
    const validPub = PublicPropertiesQuerySchema.safeParse({
      page: '1',
      limit: '25',
      district: 'Idukki',
      propertyType: PROPERTY_TYPES.RESORT,
      facilities: 'WIFI,SPA',
      sortBy: 'name_asc',
    });
    assert.equal(validPub.success, true);
    if (validPub.success) {
      assert.deepEqual(validPub.data.facilities, [
        PROPERTY_FACILITIES.WIFI,
        PROPERTY_FACILITIES.SPA,
      ]);
    }

    assert.equal(
      PublicPropertiesQuerySchema.safeParse({ facilities: 'INVALID_FACILITY' }).success,
      false
    );
    assert.equal(PublicPropertiesQuerySchema.safeParse({ limit: 500 }).success, false);
    assert.equal(BusinessListPropertiesQuerySchema.safeParse({ limit: 51 }).success, false);
    assert.equal(AdminListPropertiesQuerySchema.safeParse({ limit: 101 }).success, false);
    assert.equal(PropertyIdParamSchema.safeParse({ propertyId: 'not-an-objectid' }).success, false);
    assert.equal(PropertySlugParamSchema.safeParse({ slug: 'Invalid Slug!' }).success, false);
    assert.equal(UpdatePropertySchema.safeParse({}).success, false);
  });
});
