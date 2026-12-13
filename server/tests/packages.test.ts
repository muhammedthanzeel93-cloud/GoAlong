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
  AGENCY_CATEGORIES,
  BUSINESS_TYPES,
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  PACKAGE_CATEGORIES,
  PACKAGE_PRICING_UNITS,
  PACKAGE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { TravelPackageModel } from '../src/modules/packages/package.model.js';
import { PackageRepository } from '../src/modules/packages/package.repository.js';
import { PackageService } from '../src/modules/packages/package.service.js';
import {
  AdminListPackagesQuerySchema,
  AdminReviewPackageSchema,
  CreatePackageSchema,
  PackageIdParamSchema,
  PackageSlugParamSchema,
  PublicPackagesQuerySchema,
  PublicSearchPackagesQuerySchema,
  UpdatePackageSchema,
} from '../src/modules/packages/package.validation.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import {
  createRequirePermission,
  createRequireVerifiedAgency,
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
  ITravelPackageDocument,
  PublicPackageDetailDTO,
  PublicPackageSummaryDTO,
  PublicPackagesQuery,
  PaginatedResult,
} from '../src/modules/packages/package.types.js';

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

describe('Day 20: Travel Packages & Agency Package Management Test Suite', () => {
  let accounts: Map<string, any>;
  let businessProfiles: Map<string, any>;
  let adminProfiles: Map<string, any>;
  let agencies: Map<string, any>;
  let destinations: Map<string, any>;
  let mediaAssets: Map<string, any>;
  let travelPackages: Map<string, any>;
  let auditLogs: any[];

  const verifiedAgencyAccountId = new Types.ObjectId().toString();
  const verifiedAgencyAccount2Id = new Types.ObjectId().toString();
  const pendingAgencyAccountId = new Types.ObjectId().toString();
  const hotelAccountId = new Types.ObjectId().toString();
  const touristAccountId = new Types.ObjectId().toString();
  const moderatorAdminId = new Types.ObjectId().toString();
  const viewerOnlyAdminId = new Types.ObjectId().toString();
  const nonPkgAdminId = new Types.ObjectId().toString();

  const destMunnarId = new Types.ObjectId().toString();
  const destAlleppeyId = new Types.ObjectId().toString();
  const destUnpublishedId = new Types.ObjectId().toString();

  const coverMediaId = new Types.ObjectId().toString();
  const galleryMediaId = new Types.ObjectId().toString();
  const otherUserMediaId = new Types.ObjectId().toString();
  const businessDocMediaId = new Types.ObjectId().toString();

  class MockAuditLogRepository extends AuditLogRepository {
    public override async createLog(
      dto: CreateAuditLogDTO,
      _session?: ClientSession
    ): Promise<IAuditLogDocument> {
      const log = {
        _id: new Types.ObjectId(),
        adminAccountId: new Types.ObjectId(dto.adminAccountId.toString()),
        targetAccountId: new Types.ObjectId(dto.targetAccountId.toString()),
        targetEntity: dto.targetEntity,
        targetId: dto.targetId ? new Types.ObjectId(dto.targetId.toString()) : undefined,
        action: dto.action,
        reason: dto.reason,
        metadata: dto.metadata || {},
        createdAt: new Date(),
      };
      auditLogs.push(log);
      return log as unknown as IAuditLogDocument;
    }
  }

  class MockPackageRepository extends PackageRepository {
    public override async runTransaction<T>(
      operation: (session: ClientSession) => Promise<T>
    ): Promise<T> {
      const packagesSnap = new Map(
        Array.from(travelPackages.entries()).map(([k, v]) => [k, cloneObj(v)])
      );
      const auditLen = auditLogs.length;

      const fakeSession = {
        id: 'mock-pkg-rs-session',
        inTransaction: () => true,
      } as unknown as ClientSession;

      try {
        return await operation(fakeSession);
      } catch (err) {
        travelPackages = packagesSnap;
        auditLogs.length = auditLen;
        throw err;
      }
    }

    public override async findAgencyById(agencyId: string | Types.ObjectId) {
      const ag = agencies.get(agencyId.toString());
      return ag ? cloneObj(ag) : null;
    }

    public override async findAccountById(accountId: string | Types.ObjectId) {
      const acc = accounts.get(accountId.toString());
      return acc ? cloneObj(acc) : null;
    }

    public override async findDestinationsByIds(ids: string[]) {
      return ids
        .map((id) => destinations.get(id.toString()))
        .filter((d) => Boolean(d))
        .map((d) => cloneObj(d));
    }

    public override async findMediaByIds(ids: string[]) {
      return ids
        .map((id) => mediaAssets.get(id.toString()))
        .filter((m) => Boolean(m))
        .map((m) => cloneObj(m));
    }

    public override async countBySlug(slug: string, excludePackageId?: string): Promise<number> {
      const normalized = slug.toLowerCase();
      let count = 0;
      for (const p of travelPackages.values()) {
        if (
          p.slug === normalized &&
          (!excludePackageId || p._id.toString() !== excludePackageId.toString())
        ) {
          count += 1;
        }
      }
      return count;
    }

    public override async createPackage(
      data: Partial<ITravelPackageDocument>,
      _session: ClientSession
    ): Promise<ITravelPackageDocument> {
      for (const p of travelPackages.values()) {
        if (p.slug === data.slug) {
          const err = new Error('E11000 duplicate slug') as any;
          err.code = 11000;
          throw err;
        }
      }
      const now = new Date();
      const doc = {
        _id: new Types.ObjectId(),
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      travelPackages.set(doc._id.toString(), doc);
      return cloneObj(doc) as unknown as ITravelPackageDocument;
    }

    public override async findById(packageId: string, includeArchived = false) {
      const p = travelPackages.get(packageId.toString());
      if (!p) return null;
      if (!includeArchived && p.deletedAt) return null;
      return cloneObj(p);
    }

    public override async findByIdAndAgency(
      packageId: string,
      agencyId: string | Types.ObjectId
    ) {
      const p = travelPackages.get(packageId.toString());
      if (!p || p.deletedAt || p.agencyId.toString() !== agencyId.toString()) {
        return null;
      }
      return cloneObj(p);
    }

    public override async updateByIdAndAgencyConditional(
      packageId: string,
      agencyId: string | Types.ObjectId,
      allowedStatuses: readonly any[],
      updates: Partial<ITravelPackageDocument>,
      _session: ClientSession
    ): Promise<ITravelPackageDocument | null> {
      const p = travelPackages.get(packageId.toString());
      if (
        !p ||
        p.deletedAt ||
        p.agencyId.toString() !== agencyId.toString() ||
        !allowedStatuses.includes(p.status)
      ) {
        return null;
      }
      Object.assign(p, updates, { updatedAt: new Date() });
      return cloneObj(p) as unknown as ITravelPackageDocument;
    }

    public override async conditionalStatusTransition(
      packageId: string,
      expectedStatuses: readonly any[],
      updates: Partial<ITravelPackageDocument>,
      _session: ClientSession
    ): Promise<ITravelPackageDocument | null> {
      const p = travelPackages.get(packageId.toString());
      if (!p || p.deletedAt || !expectedStatuses.includes(p.status)) {
        return null;
      }
      Object.assign(p, updates, { updatedAt: new Date() });
      return cloneObj(p) as unknown as ITravelPackageDocument;
    }

    public override async softArchiveByIdAndAgency(
      packageId: string,
      agencyId: string | Types.ObjectId,
      updatedBy: Types.ObjectId,
      _session: ClientSession
    ) {
      const p = travelPackages.get(packageId.toString());
      if (!p || p.deletedAt || p.agencyId.toString() !== agencyId.toString()) {
        return null;
      }
      p.status = PACKAGE_STATUSES.ARCHIVED;
      p.deletedAt = new Date();
      p.updatedBy = updatedBy;
      p.updatedAt = new Date();
      return cloneObj(p);
    }

    public override async findBusinessPackages(
      agencyId: string | Types.ObjectId,
      query: any
    ) {
      const page = query.page || 1;
      const limit = query.limit || 20;
      let items = Array.from(travelPackages.values()).filter(
        (p) => !p.deletedAt && p.agencyId.toString() === agencyId.toString()
      );
      if (query.status) items = items.filter((p) => p.status === query.status);
      if (query.packageCategory) {
        items = items.filter((p) => p.packageCategory === query.packageCategory);
      }
      return {
        items: items.slice((page - 1) * limit, page * limit).map(cloneObj),
        total: items.length,
        page,
        limit,
      };
    }

    public override async findAdminPackages(query: any) {
      const page = query.page || 1;
      const limit = query.limit || 20;
      let items = Array.from(travelPackages.values());
      if (query.status) items = items.filter((p) => p.status === query.status);
      if (query.agencyId) items = items.filter((p) => p.agencyId.toString() === query.agencyId);
      const total = items.length;
      return {
        items: items.slice((page - 1) * limit, page * limit).map((p) => ({
          ...cloneObj(p),
          agencyName: agencies.get(p.agencyId.toString())?.agencyName,
        })),
        total,
        page,
        limit,
      };
    }

    public override async findPublicPackages(
      query: PublicPackagesQuery & { q?: string }
    ): Promise<PaginatedResult<PublicPackageSummaryDTO>> {
      const page = query.page || 1;
      const limit = query.limit || 20;

      let rows = Array.from(travelPackages.values()).filter((pkg) => {
        if (pkg.status !== PACKAGE_STATUSES.PUBLISHED || pkg.deletedAt) return false;
        const ag = agencies.get(pkg.agencyId.toString());
        if (!ag || ag.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) return false;
        const acc = accounts.get(ag.accountId.toString());
        if (!acc || acc.status !== ACCOUNT_STATUSES.ACTIVE) return false;
        return true;
      });

      if (query.packageCategory) {
        rows = rows.filter((p) => p.packageCategory === query.packageCategory);
      }
      if (query.district) {
        rows = rows.filter((p) => (p.districts || []).includes(query.district));
      }
      if (query.destinationId) {
        rows = rows.filter((p) =>
          (p.destinationIds || []).some((id: Types.ObjectId) => id.toString() === query.destinationId)
        );
      }
      if (query.minDays !== undefined) rows = rows.filter((p) => p.durationDays >= query.minDays!);
      if (query.maxDays !== undefined) rows = rows.filter((p) => p.durationDays <= query.maxDays!);
      if (query.minPrice !== undefined) rows = rows.filter((p) => p.basePrice >= query.minPrice!);
      if (query.maxPrice !== undefined) rows = rows.filter((p) => p.basePrice <= query.maxPrice!);
      if (query.q && query.q.trim()) {
        const term = query.q.trim().toLowerCase();
        rows = rows.filter(
          (p) =>
            p.title.toLowerCase().includes(term) ||
            p.shortDescription.toLowerCase().includes(term) ||
            p.startLocation.toLowerCase().includes(term) ||
            (p.tags || []).some((t: string) => t.includes(term))
        );
      }

      rows.sort((a, b) => {
        if (query.sortBy === 'price_asc') return a.basePrice - b.basePrice;
        if (query.sortBy === 'price_desc') return b.basePrice - a.basePrice;
        if (query.sortBy === 'duration_asc') return a.durationDays - b.durationDays;
        if (query.sortBy === 'duration_desc') return b.durationDays - a.durationDays;
        return (b.publishedAt?.getTime() || 0) - (a.publishedAt?.getTime() || 0);
      });

      const total = rows.length;
      const totalPages = Math.ceil(total / limit) || 1;
      const sliced = rows.slice((page - 1) * limit, page * limit);

      const items: PublicPackageSummaryDTO[] = sliced.map((pkg) => {
        const ag = agencies.get(pkg.agencyId.toString());
        const cover = mediaAssets.get(pkg.coverMediaId.toString());
        const dests = (pkg.destinationIds || [])
          .map((d: Types.ObjectId) => destinations.get(d.toString()))
          .filter(Boolean);
        return {
          id: pkg._id.toString(),
          title: pkg.title,
          slug: pkg.slug,
          shortDescription: pkg.shortDescription,
          packageCategory: pkg.packageCategory,
          tags: pkg.tags,
          districts: pkg.districts,
          startLocation: pkg.startLocation,
          endLocation: pkg.endLocation,
          durationDays: pkg.durationDays,
          durationNights: pkg.durationNights,
          currency: pkg.currency,
          basePrice: pkg.basePrice,
          childPrice: pkg.childPrice,
          pricingUnit: pkg.pricingUnit,
          coverMedia: cover ? { id: cover._id.toString(), url: cover.url, altText: cover.altText } : null,
          agency: {
            id: ag._id.toString(),
            agencyName: ag.agencyName,
            district: ag.district,
            businessCategory: ag.businessCategory,
          },
          destinations: dests.map((d: any) => ({
            id: d._id.toString(),
            name: d.name,
            slug: d.slug,
            district: d.district,
          })),
          publishedAt: pkg.publishedAt,
        };
      });

      return {
        items,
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

    public override async findPublicBySlug(slug: string): Promise<PublicPackageDetailDTO | null> {
      const normalized = slug.trim().toLowerCase();
      const pkg = Array.from(travelPackages.values()).find((p) => p.slug === normalized);
      if (!pkg || pkg.status !== PACKAGE_STATUSES.PUBLISHED || pkg.deletedAt) return null;

      const ag = agencies.get(pkg.agencyId.toString());
      if (!ag || ag.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) return null;

      const acc = accounts.get(ag.accountId.toString());
      if (!acc || acc.status !== ACCOUNT_STATUSES.ACTIVE) return null;

      const cover = mediaAssets.get(pkg.coverMediaId.toString());
      const gallery = (pkg.galleryMediaIds || [])
        .map((id: Types.ObjectId) => mediaAssets.get(id.toString()))
        .filter(Boolean);
      const dests = (pkg.destinationIds || [])
        .map((d: Types.ObjectId) => destinations.get(d.toString()))
        .filter(Boolean);

      return {
        id: pkg._id.toString(),
        title: pkg.title,
        slug: pkg.slug,
        shortDescription: pkg.shortDescription,
        description: pkg.description,
        packageCategory: pkg.packageCategory,
        tags: pkg.tags,
        districts: pkg.districts,
        startLocation: pkg.startLocation,
        endLocation: pkg.endLocation,
        durationDays: pkg.durationDays,
        durationNights: pkg.durationNights,
        currency: pkg.currency,
        basePrice: pkg.basePrice,
        childPrice: pkg.childPrice,
        pricingUnit: pkg.pricingUnit,
        groupPricing: pkg.groupPricing,
        inclusions: pkg.inclusions,
        exclusions: pkg.exclusions,
        importantInformation: pkg.importantInformation,
        cancellationPolicy: pkg.cancellationPolicy,
        itinerary: (pkg.itinerary || []).map((day: any) => ({
          dayNumber: day.dayNumber,
          title: day.title,
          description: day.description,
          activities: day.activities,
          destinationId: day.destinationId ? day.destinationId.toString() : null,
          estimatedDuration: day.estimatedDuration,
        })),
        coverMedia: cover ? { id: cover._id.toString(), url: cover.url, altText: cover.altText } : null,
        galleryMedia: gallery.map((m: any) => ({
          id: m._id.toString(),
          url: m.url,
          altText: m.altText,
        })),
        agency: {
          id: ag._id.toString(),
          agencyName: ag.agencyName,
          district: ag.district,
          businessCategory: ag.businessCategory,
        },
        destinations: dests.map((d: any) => ({
          id: d._id.toString(),
          name: d.name,
          slug: d.slug,
          district: d.district,
        })),
        publishedAt: pkg.publishedAt,
      };
    }
  }

  let repo: MockPackageRepository;
  let auditService: AuditLogService;
  let pkgService: PackageService;
  let verifiedAgencyMiddleware: ReturnType<typeof createRequireVerifiedAgency>;
  let verifiedAgency1: any;
  let verifiedAgency2: any;

  const permissionMiddleware = (perm: any) =>
    createRequirePermission(perm, async (accId) => adminProfiles.get(accId.toString()) || null);

  const buildValidPackageInput = () => ({
    title: 'Munnar Tea & Alleppey Backwaters Trail',
    shortDescription: 'Explore lush hills of Munnar and serene houseboat lagoons in Alappuzha.',
    description:
      'A curated 3-day responsible eco-tourism itinerary combining guided plantation treks in Munnar and solar-assisted backwater cruising in Alappuzha.',
    packageCategory: PACKAGE_CATEGORIES.ECO_TOURISM,
    tags: ['munnar', 'backwaters', 'eco-tourism'],
    destinationIds: [destMunnarId, destAlleppeyId],
    startLocation: 'Kochi',
    endLocation: 'Alappuzha',
    itinerary: [
      {
        dayNumber: 1,
        title: 'Arrival & Munnar Tea Highlands',
        description: 'Scenic drive from Kochi to Munnar with waterfall viewpoints.',
        activities: ['Cheeyappara Falls stop', 'Tea Museum visit'],
        destinationId: destMunnarId,
        estimatedDuration: '8 hours',
      },
      {
        dayNumber: 2,
        title: 'Eravikulam & Transfer to Alappuzha',
        description: 'Morning wildlife trail before heading south toward backwater canals.',
        activities: ['Morning ridge walk', 'Evening shikara ride'],
        destinationId: destAlleppeyId,
        estimatedDuration: '7 hours',
      },
      {
        dayNumber: 3,
        title: 'Morning Backwater Cruise & Departure',
        description: 'Traditional Kerala Sadya lunch and drop-off at Alappuzha.',
        activities: ['Village canal walk', 'Coir weaving craft visit'],
        estimatedDuration: '5 hours',
      },
    ],
    durationDays: 3,
    durationNights: 2,
    inclusions: ['2 nights eco-certified accommodation', 'Guided treks', 'Daily breakfast'],
    exclusions: ['Airfare', 'Personal tips'],
    importantInformation: 'Carry valid photo ID and eco-friendly reusable water bottle.',
    cancellationPolicy: 'Full refund up to 7 days prior to departure date.',
    currency: 'INR' as const,
    basePrice: 14500,
    childPrice: 8500,
    pricingUnit: PACKAGE_PRICING_UNITS.PER_PERSON,
    coverMediaId,
    galleryMediaIds: [galleryMediaId],
  });

  beforeEach(() => {
    accounts = new Map();
    businessProfiles = new Map();
    adminProfiles = new Map();
    agencies = new Map();
    destinations = new Map();
    mediaAssets = new Map();
    travelPackages = new Map();
    auditLogs = [];

    // Verified Agency 1
    accounts.set(verifiedAgencyAccountId, {
      _id: new Types.ObjectId(verifiedAgencyAccountId),
      email: 'verified1@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bp1 = {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(verifiedAgencyAccountId),
      businessName: 'Keram Eco Escapes',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    };
    businessProfiles.set(verifiedAgencyAccountId, bp1);
    const ag1Id = new Types.ObjectId();
    verifiedAgency1 = {
      _id: ag1Id,
      accountId: new Types.ObjectId(verifiedAgencyAccountId),
      businessProfileId: bp1._id,
      agencyName: 'Keram Eco Escapes',
      registrationNumber: 'KL-DOT-2026-0001',
      businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
      district: 'Idukki',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    };
    agencies.set(ag1Id.toString(), verifiedAgency1);

    // Verified Agency 2
    accounts.set(verifiedAgencyAccount2Id, {
      _id: new Types.ObjectId(verifiedAgencyAccount2Id),
      email: 'verified2@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bp2 = {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(verifiedAgencyAccount2Id),
      businessName: 'Wayanad Explorers',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    };
    businessProfiles.set(verifiedAgencyAccount2Id, bp2);
    const ag2Id = new Types.ObjectId();
    verifiedAgency2 = {
      _id: ag2Id,
      accountId: new Types.ObjectId(verifiedAgencyAccount2Id),
      businessProfileId: bp2._id,
      agencyName: 'Wayanad Explorers',
      registrationNumber: 'KL-DOT-2026-0002',
      businessCategory: AGENCY_CATEGORIES.LOCAL_EXPERIENCE,
      district: 'Wayanad',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    };
    agencies.set(ag2Id.toString(), verifiedAgency2);

    // Pending Agency
    accounts.set(pendingAgencyAccountId, {
      _id: new Types.ObjectId(pendingAgencyAccountId),
      email: 'pending_agency@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bpPending = {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(pendingAgencyAccountId),
      businessName: 'Pending Travel Co',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    };
    businessProfiles.set(pendingAgencyAccountId, bpPending);
    const agPendingId = new Types.ObjectId();
    agencies.set(agPendingId.toString(), {
      _id: agPendingId,
      accountId: new Types.ObjectId(pendingAgencyAccountId),
      businessProfileId: bpPending._id,
      agencyName: 'Pending Travel Co',
      registrationNumber: 'KL-DOT-2026-0003',
      businessCategory: AGENCY_CATEGORIES.INBOUND,
      district: 'Ernakulam',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });

    // Verified Hotel Business (NOT TRAVEL_AGENCY)
    accounts.set(hotelAccountId, {
      _id: new Types.ObjectId(hotelAccountId),
      email: 'hotel@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    businessProfiles.set(hotelAccountId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(hotelAccountId),
      businessName: 'Kovalam Cliff Hotel',
      businessType: BUSINESS_TYPES.HOTEL,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    // Tourist
    accounts.set(touristAccountId, {
      _id: new Types.ObjectId(touristAccountId),
      email: 'tourist@keram.in',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    // Admins
    accounts.set(moderatorAdminId, {
      _id: new Types.ObjectId(moderatorAdminId),
      email: 'pkg_mod@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(moderatorAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(moderatorAdminId),
      displayName: 'Package Moderator',
      adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_PACKAGES, ADMIN_PERMISSIONS.MODERATE_PACKAGES],
    });

    accounts.set(viewerOnlyAdminId, {
      _id: new Types.ObjectId(viewerOnlyAdminId),
      email: 'pkg_viewer@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(viewerOnlyAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(viewerOnlyAdminId),
      displayName: 'Package Viewer',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_PACKAGES],
    });

    accounts.set(nonPkgAdminId, {
      _id: new Types.ObjectId(nonPkgAdminId),
      email: 'user_admin@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(nonPkgAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(nonPkgAdminId),
      displayName: 'User Admin',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_USERS],
    });

    // Destinations
    destinations.set(destMunnarId, {
      _id: new Types.ObjectId(destMunnarId),
      name: 'Munnar Tea Hills',
      slug: 'munnar-tea-hills',
      district: 'Idukki',
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
    });
    destinations.set(destAlleppeyId, {
      _id: new Types.ObjectId(destAlleppeyId),
      name: 'Alleppey Backwaters',
      slug: 'alleppey-backwaters',
      district: 'Alappuzha',
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
    });
    destinations.set(destUnpublishedId, {
      _id: new Types.ObjectId(destUnpublishedId),
      name: 'Unpublished Spot',
      slug: 'unpublished-spot',
      district: 'Kollam',
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.PENDING,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
    });

    // Media
    mediaAssets.set(coverMediaId, {
      _id: new Types.ObjectId(coverMediaId),
      uploaderId: new Types.ObjectId(verifiedAgencyAccountId),
      entityType: 'TRAVEL_PACKAGE',
      url: 'https://cdn.keram.in/packages/munnar-cover.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 512000,
      altText: 'Munnar cover view',
    });
    mediaAssets.set(galleryMediaId, {
      _id: new Types.ObjectId(galleryMediaId),
      uploaderId: new Types.ObjectId(verifiedAgencyAccountId),
      entityType: 'TRAVEL_PACKAGE',
      url: 'https://cdn.keram.in/packages/alleppey-boat.jpg',
      mimeType: 'image/png',
      fileSizeBytes: 640000,
      altText: 'Backwater cruise',
    });
    mediaAssets.set(otherUserMediaId, {
      _id: new Types.ObjectId(otherUserMediaId),
      uploaderId: new Types.ObjectId(verifiedAgencyAccount2Id),
      entityType: 'TRAVEL_PACKAGE',
      url: 'https://cdn.keram.in/packages/wayanad.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 300000,
    });
    mediaAssets.set(businessDocMediaId, {
      _id: new Types.ObjectId(businessDocMediaId),
      uploaderId: new Types.ObjectId(verifiedAgencyAccountId),
      entityType: 'BUSINESS_DOCUMENT',
      url: 'https://cdn.keram.in/private/doc.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 250000,
    });

    repo = new MockPackageRepository();
    auditService = new AuditLogService(new MockAuditLogRepository());
    pkgService = new PackageService(repo, auditService);
    verifiedAgencyMiddleware = createRequireVerifiedAgency(
      async (accId) => businessProfiles.get(accId.toString()) || null,
      async (accId) => {
        for (const a of agencies.values()) {
          if (a.accountId.toString() === accId.toString()) return a;
        }
        return null;
      }
    );
  });

  // --- TEST SCENARIOS 1–20 ---

  it('1. Verified agency creates a package defaulting to DRAFT with derived districts and audit log', async () => {
    const pkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );

    assert.equal(pkg.agencyId, verifiedAgency1._id.toString());
    assert.equal(pkg.createdBy, verifiedAgencyAccountId);
    assert.equal(pkg.status, PACKAGE_STATUSES.DRAFT);
    assert.deepEqual(pkg.districts, ['Idukki', 'Alappuzha']);
    assert.equal(pkg.publishedAt, null);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'PACKAGE_CREATED');
  });

  it('2. Unverified agency cannot create a package (middleware and service both reject with 403)', async () => {
    const pendingReq = {
      user: {
        id: pendingAgencyAccountId,
        email: 'pending_agency@keram.in',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    } as Request;

    let middlewareErr: unknown;
    await verifiedAgencyMiddleware(pendingReq, {} as Response, (err) => {
      middlewareErr = err;
    });
    assert.ok(middlewareErr instanceof ForbiddenError);

    // Verified HOTEL business (not TRAVEL_AGENCY) also blocked
    const hotelReq = {
      user: {
        id: hotelAccountId,
        email: 'hotel@keram.in',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    } as Request;
    let hotelErr: unknown;
    await verifiedAgencyMiddleware(hotelReq, {} as Response, (err) => {
      hotelErr = err;
    });
    assert.ok(hotelErr instanceof ForbiddenError);

    // Service fails closed if passed unverified agency
    await assert.rejects(
      pkgService.createPackage(
        pendingAgencyAccountId,
        { ...verifiedAgency1, verificationStatus: VERIFICATION_STATUSES.PENDING },
        buildValidPackageInput()
      ),
      ForbiddenError
    );
  });

  it('3. Tourist cannot create a package (403 Forbidden)', async () => {
    const req = {
      user: {
        id: touristAccountId,
        email: 'tourist@keram.in',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    } as Request;

    let errCaught: unknown;
    await verifiedAgencyMiddleware(req, {} as Response, (err) => {
      errCaught = err;
    });
    assert.ok(errCaught instanceof ForbiddenError);
  });

  it('4. Agency cannot read, modify, submit, or delete another agency package (404 BOLA concealment)', async () => {
    const pkg1 = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );

    await assert.rejects(pkgService.getOwnPackage(verifiedAgency2, pkg1.id), NotFoundError);
    await assert.rejects(
      pkgService.updateOwnPackage(verifiedAgencyAccount2Id, verifiedAgency2, pkg1.id, {
        title: 'Stolen Package Title',
      }),
      NotFoundError
    );
    await assert.rejects(
      pkgService.submitPackageForReview(verifiedAgencyAccount2Id, verifiedAgency2, pkg1.id),
      NotFoundError
    );
    await assert.rejects(
      pkgService.archiveOwnPackage(verifiedAgencyAccount2Id, verifiedAgency2, pkg1.id),
      NotFoundError
    );
  });

  it('5. Client cannot spoof agencyId in CreatePackageSchema or UpdatePackageSchema', () => {
    const spoofedCreate = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      agencyId: verifiedAgency2._id.toString(),
    });
    assert.equal(spoofedCreate.success, false);

    const spoofedUpdate = UpdatePackageSchema.safeParse({
      title: 'Updated Title Here',
      agencyId: verifiedAgency2._id.toString(),
    });
    assert.equal(spoofedUpdate.success, false);
  });

  it('6. Client cannot spoof createdBy, status, or publishedAt', async () => {
    const spoofedCreator = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      createdBy: touristAccountId,
      status: PACKAGE_STATUSES.PUBLISHED,
    });
    assert.equal(spoofedCreator.success, false);

    // Service defensive strip check
    const created = await pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
      ...buildValidPackageInput(),
      createdBy: touristAccountId,
      agencyId: verifiedAgency2._id.toString(),
      status: PACKAGE_STATUSES.PUBLISHED,
    } as any);

    assert.equal(created.createdBy, verifiedAgencyAccountId);
    assert.equal(created.agencyId, verifiedAgency1._id.toString());
    assert.equal(created.status, PACKAGE_STATUSES.DRAFT);
  });

  it('7. Invalid, non-existent, or unverified/unpublished destination references are rejected', async () => {
    const nonExistentId = new Types.ObjectId().toString();
    await assert.rejects(
      pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
        ...buildValidPackageInput(),
        destinationIds: [nonExistentId],
      }),
      UnprocessableEntityError
    );

    await assert.rejects(
      pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
        ...buildValidPackageInput(),
        destinationIds: [destUnpublishedId],
      }),
      UnprocessableEntityError
    );
  });

  it('8. Unauthorized media references (another user or private BUSINESS_DOCUMENT) are rejected', async () => {
    await assert.rejects(
      pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
        ...buildValidPackageInput(),
        coverMediaId: otherUserMediaId,
      }),
      ForbiddenError
    );

    await assert.rejects(
      pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
        ...buildValidPackageInput(),
        galleryMediaIds: [businessDocMediaId],
      }),
      UnprocessableEntityError
    );

    await assert.rejects(
      pkgService.createPackage(verifiedAgencyAccountId, verifiedAgency1, {
        ...buildValidPackageInput(),
        coverMediaId: new Types.ObjectId().toString(),
      }),
      UnprocessableEntityError
    );
  });

  it('9 & 10. New package defaults to DRAFT and DRAFT packages are hidden from public listing, search, and slug lookup', async () => {
    const draftPkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    assert.equal(draftPkg.status, PACKAGE_STATUSES.DRAFT);

    const listRes = await pkgService.listPublicPackages({});
    assert.equal(listRes.items.length, 0);

    const searchRes = await pkgService.searchPublicPackages({ q: 'Munnar' });
    assert.equal(searchRes.items.length, 0);

    await assert.rejects(pkgService.getPublicPackageBySlug(draftPkg.slug), NotFoundError);
  });

  it('11. Approved/published package is publicly visible with filtering, search, sorting, and zero private exposure', async () => {
    const created = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id);
    const published = await pkgService.adminReviewPackage(moderatorAdminId, created.id, {
      action: 'APPROVE',
    });
    assert.equal(published.status, PACKAGE_STATUSES.PUBLISHED);

    const listRes = await pkgService.listPublicPackages({
      district: 'Idukki',
      packageCategory: PACKAGE_CATEGORIES.ECO_TOURISM,
      minPrice: 10000,
      maxPrice: 20000,
    });
    assert.equal(listRes.items.length, 1);
    assert.equal(listRes.items[0].slug, created.slug);
    assert.equal((listRes.items[0] as any).createdBy, undefined);
    assert.equal((listRes.items[0] as any).rejectionReason, undefined);

    const searchRes = await pkgService.searchPublicPackages({ q: 'Alappuzha' });
    assert.equal(searchRes.items.length, 1);

    const detail = await pkgService.getPublicPackageBySlug(created.slug);
    assert.equal(detail.id, created.id);
    assert.equal(detail.agency.agencyName, 'Keram Eco Escapes');
    assert.equal(detail.galleryMedia.length, 1);
  });

  it('12. Rejected and Archived packages are hidden from public APIs', async () => {
    const created = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id);
    const rejected = await pkgService.adminReviewPackage(moderatorAdminId, created.id, {
      action: 'REJECT',
      reason: 'Missing safety briefing in itinerary',
    });
    assert.equal(rejected.status, PACKAGE_STATUSES.REJECTED);

    const pubList = await pkgService.listPublicPackages({});
    assert.equal(pubList.items.length, 0);
    await assert.rejects(pkgService.getPublicPackageBySlug(created.slug), NotFoundError);

    // Now edit & approve & then soft-archive -> hidden again
    await pkgService.updateOwnPackage(verifiedAgencyAccountId, verifiedAgency1, created.id, {
      title: 'Munnar Tea & Backwaters Updated',
    });
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id);
    const rep = await pkgService.adminReviewPackage(moderatorAdminId, created.id, {
      action: 'APPROVE',
    });
    await pkgService.archiveOwnPackage(verifiedAgencyAccountId, verifiedAgency1, rep.id);

    assert.equal((await pkgService.listPublicPackages({})).items.length, 0);
    await assert.rejects(pkgService.getPublicPackageBySlug(rep.slug), NotFoundError);
  });

  it('13 & 14. Packages belonging to unverified agencies or suspended business accounts are hidden publicly', async () => {
    const created = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id);
    await pkgService.adminReviewPackage(moderatorAdminId, created.id, { action: 'APPROVE' });

    // Confirm initially visible
    assert.equal((await pkgService.listPublicPackages({})).items.length, 1);

    // 13. If agency becomes non-VERIFIED
    agencies.get(verifiedAgency1._id.toString()).verificationStatus = VERIFICATION_STATUSES.PENDING;
    assert.equal((await pkgService.listPublicPackages({})).items.length, 0);
    await assert.rejects(pkgService.getPublicPackageBySlug(created.slug), NotFoundError);

    // Restore agency verification, then suspend owner account (14)
    agencies.get(verifiedAgency1._id.toString()).verificationStatus = VERIFICATION_STATUSES.VERIFIED;
    accounts.get(verifiedAgencyAccountId).status = ACCOUNT_STATUSES.SUSPENDED;
    assert.equal((await pkgService.listPublicPackages({})).items.length, 0);
    await assert.rejects(pkgService.getPublicPackageBySlug(created.slug), NotFoundError);
  });

  it('15. Invalid prices, invalid durations, gaps in itinerary dayNumber, and Schema constraints are rejected', async () => {
    const negPrice = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      basePrice: -500,
    });
    assert.equal(negPrice.success, false);

    const invalidCurrency = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      currency: 'USD',
    });
    assert.equal(invalidCurrency.success, false);

    const nightsGtDays = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      durationDays: 2,
      durationNights: 4,
    });
    assert.equal(nightsGtDays.success, false);

    const itineraryGap = CreatePackageSchema.safeParse({
      ...buildValidPackageInput(),
      itinerary: [
        { ...buildValidPackageInput().itinerary[0], dayNumber: 1 },
        { ...buildValidPackageInput().itinerary[1], dayNumber: 3 },
      ],
    });
    assert.equal(itineraryGap.success, false);

    const mongoDoc = new TravelPackageModel({
      ...buildValidPackageInput(),
      agencyId: verifiedAgency1._id,
      createdBy: new Types.ObjectId(verifiedAgencyAccountId),
      updatedBy: new Types.ObjectId(verifiedAgencyAccountId),
      slug: 'invalid-nights-model',
      durationDays: 2,
      durationNights: 3,
    });
    assert.ok(mongoDoc.validateSync());
  });

  it('16. Invalid status transitions (editing PENDING_REVIEW/PUBLISHED, approving DRAFT/ARCHIVED) are rejected', async () => {
    const created = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );

    // Cannot approve DRAFT directly
    await assert.rejects(
      pkgService.adminReviewPackage(moderatorAdminId, created.id, { action: 'APPROVE' }),
      UnprocessableEntityError
    );

    // Submit -> PENDING_REVIEW
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id);

    // Cannot edit while PENDING_REVIEW
    await assert.rejects(
      pkgService.updateOwnPackage(verifiedAgencyAccountId, verifiedAgency1, created.id, {
        basePrice: 12000,
      }),
      UnprocessableEntityError
    );

    // Cannot submit again while PENDING_REVIEW -> 409 Conflict
    await assert.rejects(
      pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id),
      ConflictError
    );

    // Approve -> PUBLISHED
    await pkgService.adminReviewPackage(moderatorAdminId, created.id, { action: 'APPROVE' });

    // Cannot edit while PUBLISHED
    await assert.rejects(
      pkgService.updateOwnPackage(verifiedAgencyAccountId, verifiedAgency1, created.id, {
        title: 'Silent Published Mutation',
      }),
      UnprocessableEntityError
    );

    // Cannot submit PUBLISHED
    await assert.rejects(
      pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, created.id),
      UnprocessableEntityError
    );
  });

  it('17. Only admins with VIEW_PACKAGES / MODERATE_PACKAGES permissions can list or moderate packages', async () => {
    let errView: unknown;
    await permissionMiddleware(ADMIN_PERMISSIONS.VIEW_PACKAGES)(
      {
        user: {
          id: nonPkgAdminId,
          email: 'user_admin@keram.gov.in',
          accountType: ACCOUNT_TYPES.ADMIN,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request,
      {} as Response,
      (err) => {
        errView = err;
      }
    );
    assert.ok(errView instanceof ForbiddenError);

    let errMod: unknown;
    await permissionMiddleware(ADMIN_PERMISSIONS.MODERATE_PACKAGES)(
      {
        user: {
          id: viewerOnlyAdminId,
          email: 'pkg_viewer@keram.gov.in',
          accountType: ACCOUNT_TYPES.ADMIN,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request,
      {} as Response,
      (err) => {
        errMod = err;
      }
    );
    assert.ok(errMod instanceof ForbiddenError);

    // Unverified agency cannot be approved to publish
    const pkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, pkg.id);
    agencies.get(verifiedAgency1._id.toString()).verificationStatus = VERIFICATION_STATUSES.PENDING;

    await assert.rejects(
      pkgService.adminReviewPackage(moderatorAdminId, pkg.id, { action: 'APPROVE' }),
      UnprocessableEntityError
    );
  });

  it('18. Package rejection requires a meaningful reason (Zod + Service)', async () => {
    const zodNoReason = AdminReviewPackageSchema.safeParse({ action: 'REJECT' });
    assert.equal(zodNoReason.success, false);

    const zodApproveWithReason = AdminReviewPackageSchema.safeParse({
      action: 'APPROVE',
      reason: 'Not needed',
    });
    assert.equal(zodApproveWithReason.success, false);

    const pkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, pkg.id);

    await assert.rejects(
      pkgService.adminReviewPackage(moderatorAdminId, pkg.id, {
        action: 'REJECT',
        reason: 'no',
      }),
      ValidationError
    );
  });

  it('19. Concurrent admin review attempts cannot produce inconsistent states (second wins 409 ConflictError)', async () => {
    const pkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, pkg.id);

    const origFindById = repo.findById.bind(repo);
    let barrierCount = 0;
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    repo.findById = async (packageId: string, includeArchived = false) => {
      const res = await origFindById(packageId, includeArchived);
      barrierCount += 1;
      if (barrierCount === 2) releaseBarrier();
      await barrier;
      return res;
    };

    const [r1, r2] = await Promise.allSettled([
      pkgService.adminReviewPackage(moderatorAdminId, pkg.id, { action: 'APPROVE' }),
      pkgService.adminReviewPackage(moderatorAdminId, pkg.id, {
        action: 'REJECT',
        reason: 'Simultaneous moderation conflict test',
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof ConflictError);
  });

  it('20. Audit logs are recorded for create, update, submit-review, approve, reject, and archive transitions', async () => {
    const pkg = await pkgService.createPackage(
      verifiedAgencyAccountId,
      verifiedAgency1,
      buildValidPackageInput()
    );
    await pkgService.updateOwnPackage(verifiedAgencyAccountId, verifiedAgency1, pkg.id, {
      basePrice: 15500,
    });
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, pkg.id);
    await pkgService.adminReviewPackage(moderatorAdminId, pkg.id, {
      action: 'REJECT',
      reason: 'Clarify insurance coverage',
    });
    await pkgService.submitPackageForReview(verifiedAgencyAccountId, verifiedAgency1, pkg.id);
    await pkgService.adminReviewPackage(moderatorAdminId, pkg.id, { action: 'APPROVE' });
    await pkgService.archiveOwnPackage(verifiedAgencyAccountId, verifiedAgency1, pkg.id);

    const actions = auditLogs.map((l) => l.action);
    assert.deepEqual(actions, [
      'PACKAGE_CREATED',
      'PACKAGE_UPDATED',
      'PACKAGE_SUBMITTED_FOR_REVIEW',
      'PACKAGE_REJECTED',
      'PACKAGE_SUBMITTED_FOR_REVIEW',
      'PACKAGE_APPROVED',
      'PACKAGE_ARCHIVED',
    ]);
  });

  it('21. Validates public query, search, slug, and pagination schemas strictly', () => {
    assert.equal(PackageIdParamSchema.safeParse({ packageId: destMunnarId }).success, true);
    assert.equal(PackageIdParamSchema.safeParse({ packageId: 'bad-id' }).success, false);
    assert.equal(
      PackageSlugParamSchema.safeParse({ slug: 'munnar-tea-trail' }).success,
      true
    );
    assert.equal(PackageSlugParamSchema.safeParse({ slug: 'BAD SLUG!' }).success, false);

    assert.equal(
      PublicPackagesQuerySchema.safeParse({ minPrice: 5000, maxPrice: 2000 }).success,
      false
    );
    assert.equal(
      PublicPackagesQuerySchema.safeParse({ minDays: 6, maxDays: 3 }).success,
      false
    );
    assert.equal(
      PublicSearchPackagesQuerySchema.safeParse({ q: '' }).success,
      false
    );
    assert.equal(
      PublicSearchPackagesQuerySchema.safeParse({ q: 'a'.repeat(101) }).success,
      false
    );
    assert.equal(
      AdminListPackagesQuerySchema.safeParse({ page: 1, limit: 20 }).success,
      true
    );
  });
});
