/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ADMIN_PERMISSIONS,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_SUBMISSION_STATUSES,
  type KeralaDistrict,
} from '@keram/constants';
import { DestinationModel } from '../src/modules/destinations/destination.model.js';
import { DestinationCategoryModel } from '../src/modules/destinations/destination-category.model.js';
import { DestinationSubmissionModel } from '../src/modules/destinations/destination-submission.model.js';
import { DestinationsRepository } from '../src/modules/destinations/destinations.repository.js';
import { DestinationsService } from '../src/modules/destinations/destinations.service.js';
import { CreateDestinationSubmissionSchema } from '../src/modules/destinations/destinations.validation.js';
import {
  requireAccountType,
  createRequirePermission,
} from '../src/middlewares/authorization.middleware.js';
import {
  UnauthorizedError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  UnprocessableEntityError,
} from '../src/shared/errors/index.js';
import type {
  IDestinationDocument,
  IDestinationCategoryDocument,
  IDestinationSubmissionDocument,
  DestinationFilterQuery,
  DestinationSearchResult,
} from '../src/modules/destinations/destinations.types.js';

describe('Day 11: Destination Management System Test Suite', () => {
  // In-memory storage for repository mock
  let storedCategories: IDestinationCategoryDocument[];
  let storedDestinations: IDestinationDocument[];
  let storedSubmissions: IDestinationSubmissionDocument[];

  class MockDestinationsRepository extends DestinationsRepository {
    public override async createCategory(
      data: Partial<IDestinationCategoryDocument>
    ): Promise<IDestinationCategoryDocument> {
      const doc = new DestinationCategoryModel(data) as IDestinationCategoryDocument;
      doc._id = new mongoose.Types.ObjectId();
      storedCategories.push(doc);
      return doc;
    }

    public override async findCategoryById(
      id: string
    ): Promise<IDestinationCategoryDocument | null> {
      return storedCategories.find((c) => c._id.toString() === id.toString()) || null;
    }

    public override async findCategoryBySlug(
      slug: string
    ): Promise<IDestinationCategoryDocument | null> {
      return storedCategories.find((c) => c.slug === slug.toLowerCase()) || null;
    }

    public override async findActiveCategories(): Promise<IDestinationCategoryDocument[]> {
      return storedCategories.filter((c) => c.isActive);
    }

    public override async createDestination(
      data: Partial<IDestinationDocument>
    ): Promise<IDestinationDocument> {
      const doc = new DestinationModel(data) as IDestinationDocument;
      doc._id = new mongoose.Types.ObjectId();
      storedDestinations.push(doc);
      return doc;
    }

    public override async findById(id: string): Promise<IDestinationDocument | null> {
      return storedDestinations.find((d) => d._id.toString() === id.toString()) || null;
    }

    public override async findBySlug(slug: string): Promise<IDestinationDocument | null> {
      return storedDestinations.find((d) => d.slug === slug.toLowerCase()) || null;
    }

    public override async findPublicBySlug(slug: string): Promise<IDestinationDocument | null> {
      return (
        storedDestinations.find(
          (d) =>
            d.slug === slug.toLowerCase() &&
            d.verificationStatus === DESTINATION_VERIFICATION_STATUSES.VERIFIED &&
            d.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED
        ) || null
      );
    }

    public override async countBySlug(slug: string): Promise<number> {
      return storedDestinations.filter((d) => d.slug === slug.toLowerCase()).length;
    }

    public override async findPublic(
      filters: DestinationFilterQuery
    ): Promise<DestinationSearchResult> {
      let filtered = storedDestinations.filter(
        (d) =>
          d.verificationStatus === DESTINATION_VERIFICATION_STATUSES.VERIFIED &&
          d.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED
      );

      if (filters.district) {
        filtered = filtered.filter((d) => d.district === filters.district);
      }

      if (filters.categoryId) {
        filtered = filtered.filter((d) =>
          d.categoryIds.some((cid) => cid.toString() === filters.categoryId)
        );
      }

      if (filters.search) {
        const regex = new RegExp(filters.search, 'i');
        filtered = filtered.filter((d) => regex.test(d.name));
      }

      const total = filtered.length;
      const page = filters.page || 1;
      const limit = filters.limit || 20;
      const skip = (page - 1) * limit;
      const paginated = filtered.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return {
        destinations: paginated,
        total,
        page,
        limit,
        totalPages,
      };
    }

    public override async searchPublic(
      searchTerm: string,
      district?: string,
      categoryId?: string,
      page = 1,
      limit = 20
    ): Promise<DestinationSearchResult> {
      const regex = new RegExp(searchTerm, 'i');
      let filtered = storedDestinations.filter(
        (d) =>
          d.verificationStatus === DESTINATION_VERIFICATION_STATUSES.VERIFIED &&
          d.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED &&
          (regex.test(d.name) || regex.test(d.description) || regex.test(d.shortDescription))
      );

      if (district) {
        filtered = filtered.filter((d) => d.district === district);
      }

      if (categoryId) {
        filtered = filtered.filter((d) =>
          d.categoryIds.some((cid) => cid.toString() === categoryId)
        );
      }

      const total = filtered.length;
      const skip = (page - 1) * limit;
      const paginated = filtered.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return {
        destinations: paginated,
        total,
        page,
        limit,
        totalPages,
      };
    }

    public override async updateDestination(
      id: string,
      data: Partial<IDestinationDocument>
    ): Promise<IDestinationDocument | null> {
      const index = storedDestinations.findIndex((d) => d._id.toString() === id.toString());
      if (index === -1) return null;

      const target = storedDestinations[index];
      Object.assign(target, data);
      return target;
    }

    public override async createSubmission(
      data: Partial<IDestinationSubmissionDocument>
    ): Promise<IDestinationSubmissionDocument> {
      const doc = new DestinationSubmissionModel(data) as IDestinationSubmissionDocument;
      doc._id = new mongoose.Types.ObjectId();
      storedSubmissions.push(doc);
      return doc;
    }

    public override async findSubmissionById(
      id: string
    ): Promise<IDestinationSubmissionDocument | null> {
      return storedSubmissions.find((s) => s._id.toString() === id.toString()) || null;
    }

    public override async findSubmissionsByTourist(
      touristAccountId: string,
      page = 1,
      limit = 20
    ): Promise<{
      submissions: IDestinationSubmissionDocument[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }> {
      const filtered = storedSubmissions.filter(
        (s) => s.submittedBy.toString() === touristAccountId.toString()
      );
      const total = filtered.length;
      const skip = (page - 1) * limit;
      const paginated = filtered.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return { submissions: paginated, total, page, limit, totalPages };
    }

    public override async findAllSubmissions(
      status?: string,
      page = 1,
      limit = 20
    ): Promise<{
      submissions: IDestinationSubmissionDocument[];
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }> {
      let filtered = storedSubmissions;
      if (status) {
        filtered = filtered.filter((s) => s.submissionStatus === status);
      }
      const total = filtered.length;
      const skip = (page - 1) * limit;
      const paginated = filtered.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return { submissions: paginated, total, page, limit, totalPages };
    }

    public override async updateSubmission(
      id: string,
      data: Partial<IDestinationSubmissionDocument>
    ): Promise<IDestinationSubmissionDocument | null> {
      const index = storedSubmissions.findIndex((s) => s._id.toString() === id.toString());
      if (index === -1) return null;

      const target = storedSubmissions[index];
      Object.assign(target, data);
      return target;
    }
  }

  let mockRepo: MockDestinationsRepository;
  let service: DestinationsService;

  const touristUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: ACCOUNT_TYPES.TOURIST,
    status: 'ACTIVE',
    permissions: [],
  };

  const businessUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: ACCOUNT_TYPES.BUSINESS,
    status: 'ACTIVE',
    permissions: [],
  };

  const adminUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: ACCOUNT_TYPES.ADMIN,
    status: 'ACTIVE',
    permissions: [ADMIN_PERMISSIONS.MANAGE_DESTINATIONS, ADMIN_PERMISSIONS.VERIFY_DESTINATIONS],
  };

  beforeEach(() => {
    storedCategories = [];
    storedDestinations = [];
    storedSubmissions = [];
    mockRepo = new MockDestinationsRepository();
    service = new DestinationsService(mockRepo);
  });

  // =========================================================================
  // GROUP 1: Category Model & API (Tests 1–4)
  // =========================================================================
  describe('Group 1: Category Model & API', () => {
    it('1. should create a valid DestinationCategory document with unique slug', async () => {
      const category = new DestinationCategoryModel({
        name: 'Hill Stations',
        slug: 'hill-stations',
        description: 'Misty hills and rolling tea plantations of Western Ghats',
        icon: 'mountain',
        isActive: true,
      });

      const err = category.validateSync();
      assert.equal(err, undefined, 'Valid category should pass schema validation');
      assert.equal(category.slug, 'hill-stations');
      assert.equal(category.isActive, true);
    });

    it('2. should enforce unique slug index definition on DestinationCategory', () => {
      const indexes = DestinationCategoryModel.schema.indexes();
      const slugIndex = indexes.find(([fields]) => fields.slug === 1);
      assert.ok(slugIndex, 'Category slug index must exist');
      assert.equal(slugIndex[1]?.unique, true, 'Category slug index must be unique');
    });

    it('3. should return only active categories from service', async () => {
      await service.createCategory({ name: 'Active Category 1' });
      await service.createCategory({ name: 'Active Category 2' });

      // Directly insert an inactive category in repo
      const inactiveDoc = new DestinationCategoryModel({
        name: 'Inactive Category',
        slug: 'inactive-category',
        isActive: false,
      }) as IDestinationCategoryDocument;
      inactiveDoc._id = new mongoose.Types.ObjectId();
      storedCategories.push(inactiveDoc);

      const active = await service.getActiveCategories();
      assert.equal(active.length, 2, 'Should only return active categories');
      assert.ok(active.every((c) => c.isActive === true));
    });

    it('4. should prevent duplicate category creation with same slug', async () => {
      await service.createCategory({ name: 'Backwaters' });
      await assert.rejects(
        () => service.createCategory({ name: 'Backwaters' }),
        ConflictError,
        'Should throw ConflictError on duplicate category slug'
      );
    });
  });

  // =========================================================================
  // GROUP 2: Destination Model & Schema Validation (Tests 5–10)
  // =========================================================================
  describe('Group 2: Destination Model & Schema Validation', () => {
    it('5. should create and validate a valid Destination document with GeoJSON coordinates', () => {
      const dest = new DestinationModel({
        name: 'Munnar Tea Gardens',
        slug: 'munnar-tea-gardens',
        description: 'World-famous sprawling emerald tea gardens in Idukki.',
        shortDescription: 'Sprawling high-altitude tea plantations.',
        location: {
          type: 'Point',
          coordinates: [77.0595, 10.0889], // [longitude, latitude]
        },
        address: 'Munnar Hills, Idukki District',
        district: 'Idukki',
        createdBy: new mongoose.Types.ObjectId(),
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      });

      const err = dest.validateSync();
      assert.equal(err, undefined, 'Valid destination document should pass validation');
      assert.equal(dest.location.type, 'Point');
      assert.equal(dest.location.coordinates[0], 77.0595);
      assert.equal(dest.location.coordinates[1], 10.0889);
    });

    it('6. should define 2dsphere index on location and unique index on slug', () => {
      const indexes = DestinationModel.schema.indexes();
      const geoIndex = indexes.find(([fields]) => fields.location === '2dsphere');
      assert.ok(geoIndex, '2dsphere index on location must exist');

      const slugIndex = indexes.find(([fields]) => fields.slug === 1);
      assert.ok(slugIndex, 'Slug index must exist');
      assert.equal(slugIndex[1]?.unique, true, 'Slug index must be unique');
    });

    it('7. should reject coordinates outside valid [-180..180, -90..90] ranges', () => {
      const invalidLon = new DestinationModel({
        name: 'Invalid Longitude Spot',
        slug: 'invalid-lon',
        description: 'Testing longitude out of bounds.',
        shortDescription: 'Testing invalid longitude.',
        location: {
          type: 'Point',
          coordinates: [195.0, 10.0], // > 180
        },
        address: 'Test Address',
        district: 'Idukki',
        createdBy: new mongoose.Types.ObjectId(),
      });

      const errLon = invalidLon.validateSync();
      assert.ok(errLon, 'Should fail validation when longitude is out of range');

      const invalidLat = new DestinationModel({
        name: 'Invalid Latitude Spot',
        slug: 'invalid-lat',
        description: 'Testing latitude out of bounds.',
        shortDescription: 'Testing invalid latitude.',
        location: {
          type: 'Point',
          coordinates: [76.0, 95.0], // > 90
        },
        address: 'Test Address',
        district: 'Idukki',
        createdBy: new mongoose.Types.ObjectId(),
      });

      const errLat = invalidLat.validateSync();
      assert.ok(errLat, 'Should fail validation when latitude is out of range');
    });

    it('8. should reject invalid Kerala district string not in KERALA_DISTRICTS enum', () => {
      const invalidDistrict = new DestinationModel({
        name: 'Unknown Place',
        slug: 'unknown-place',
        description: 'Place with invalid district.',
        shortDescription: 'Invalid district.',
        location: { type: 'Point', coordinates: [76.2673, 9.9312] },
        address: 'Somewhere',
        district: 'Bengaluru' as unknown as KeralaDistrict, // Not in Kerala
        createdBy: new mongoose.Types.ObjectId(),
      });

      const err = invalidDistrict.validateSync();
      assert.ok(err, 'Should fail validation for district outside Kerala');
      assert.ok(err.errors['district'], 'District field error should be present');
    });

    it('9. should auto-generate URL-friendly slug from name and resolve collisions', async () => {
      const slug1 = await service.generateUniqueSlug('Athirappilly Waterfalls');
      assert.equal(slug1, 'athirappilly-waterfalls');

      // Add a destination with this slug
      storedDestinations.push(
        new DestinationModel({
          name: 'Athirappilly Waterfalls',
          slug: slug1,
          description: 'Niagara of India',
          shortDescription: 'Famous waterfall in Thrissur',
          location: { type: 'Point', coordinates: [76.5682, 10.2851] },
          address: 'Chalakudy, Thrissur',
          district: 'Thrissur',
          createdBy: new mongoose.Types.ObjectId(),
        }) as IDestinationDocument
      );

      const slug2 = await service.generateUniqueSlug('Athirappilly Waterfalls');
      assert.equal(slug2, 'athirappilly-waterfalls-2', 'Should append suffix on collision');
    });

    it('10. should enforce required fields: name, description, shortDescription, address, district', () => {
      const emptyDoc = new DestinationModel({});
      const err = emptyDoc.validateSync();
      assert.ok(err, 'Empty document should fail validation');
      assert.ok(err.errors['name'], 'Name is required');
      assert.ok(err.errors['description'], 'Description is required');
      assert.ok(err.errors['shortDescription'], 'Short description is required');
      assert.ok(err.errors['address'], 'Address is required');
      assert.ok(err.errors['district'], 'District is required');
      assert.ok(err.errors['location'], 'Location is required');
    });
  });

  // =========================================================================
  // GROUP 3: Status Architecture & Visibility (Tests 11–16)
  // =========================================================================
  describe('Group 3: Status Architecture & Visibility', () => {
    let publishedVerifiedId: mongoose.Types.ObjectId;
    let draftVerifiedId: mongoose.Types.ObjectId;
    let archivedVerifiedId: mongoose.Types.ObjectId;
    let unverifiedId: mongoose.Types.ObjectId;

    beforeEach(async () => {
      // 1. Published & Verified
      const doc1 = await mockRepo.createDestination({
        name: 'Varkala Beach',
        slug: 'varkala-beach',
        description: 'Stunning red cliff beach overlooking Arabian Sea.',
        shortDescription: 'Cliff beach in Varkala.',
        location: { type: 'Point', coordinates: [76.7163, 8.7379] },
        address: 'Varkala, Thiruvananthapuram',
        district: 'Thiruvananthapuram',
        categoryIds: [],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });
      publishedVerifiedId = doc1._id;

      // 2. Draft & Verified
      const doc2 = await mockRepo.createDestination({
        name: 'Bekal Fort',
        slug: 'bekal-fort',
        description: 'Keyhole shaped fort right on Arabian coastline.',
        shortDescription: 'Historic coastal fort.',
        location: { type: 'Point', coordinates: [75.0319, 12.3929] },
        address: 'Bekal, Kasaragod',
        district: 'Kasaragod',
        categoryIds: [],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        createdBy: new mongoose.Types.ObjectId(),
      });
      draftVerifiedId = doc2._id;

      // 3. Archived & Verified
      const doc3 = await mockRepo.createDestination({
        name: 'Old Silent Valley',
        slug: 'old-silent-valley',
        description: 'Ancient rain forest reserve.',
        shortDescription: 'Rain forest reserve.',
        location: { type: 'Point', coordinates: [76.4299, 11.0827] },
        address: 'Palakkad',
        district: 'Palakkad',
        categoryIds: [],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.ARCHIVED,
        createdBy: new mongoose.Types.ObjectId(),
      });
      archivedVerifiedId = doc3._id;

      // 4. Draft & Pending (Unverified)
      const doc4 = await mockRepo.createDestination({
        name: 'Secret Cave',
        slug: 'secret-cave',
        description: 'Unverified cave discovered recently.',
        shortDescription: 'Unverified cave.',
        location: { type: 'Point', coordinates: [76.1, 10.1] },
        address: 'Wayanad',
        district: 'Wayanad',
        categoryIds: [],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.PENDING,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        createdBy: new mongoose.Types.ObjectId(),
      });
      unverifiedId = doc4._id;
    });

    it('11. should return ONLY destinations with verificationStatus === VERIFIED AND publicationStatus === PUBLISHED', async () => {
      const result = await service.getPublicDestinations({});
      assert.equal(result.total, 1, 'Only one destination is both VERIFIED and PUBLISHED');
      assert.equal(result.destinations[0]?.name, 'Varkala Beach');
      assert.equal(result.destinations[0]?._id.toString(), publishedVerifiedId.toString());
    });

    it('12. should exclude DRAFT destinations from public listing even if verified', async () => {
      const result = await service.getPublicDestinations({});
      const draftFound = result.destinations.some((d) => d._id.toString() === draftVerifiedId.toString());
      assert.equal(draftFound, false, 'Draft destination must not appear in public listing');
    });

    it('13. should exclude ARCHIVED destinations from public listing', async () => {
      const result = await service.getPublicDestinations({});
      const archivedFound = result.destinations.some(
        (d) => d._id.toString() === archivedVerifiedId.toString()
      );
      assert.equal(archivedFound, false, 'Archived destination must not appear in public listing');
    });

    it('14. should exclude unverified destinations from public listing', async () => {
      const result = await service.getPublicDestinations({});
      const unverifiedFound = result.destinations.some(
        (d) => d._id.toString() === unverifiedId.toString()
      );
      assert.equal(unverifiedFound, false, 'Unverified destination must not appear in public listing');
    });

    it('15. should successfully return destination by slug for public destination (HTTP 200)', async () => {
      const destination = await service.getPublicDestinationBySlug('varkala-beach');
      assert.ok(destination);
      assert.equal(destination.name, 'Varkala Beach');
    });

    it('16. should throw NotFoundError for draft, archived, or unverified destination when queried by slug', async () => {
      await assert.rejects(
        () => service.getPublicDestinationBySlug('bekal-fort'), // Draft
        NotFoundError,
        'Draft destination slug lookup must throw NotFoundError'
      );

      await assert.rejects(
        () => service.getPublicDestinationBySlug('old-silent-valley'), // Archived
        NotFoundError,
        'Archived destination slug lookup must throw NotFoundError'
      );

      await assert.rejects(
        () => service.getPublicDestinationBySlug('secret-cave'), // Unverified
        NotFoundError,
        'Unverified destination slug lookup must throw NotFoundError'
      );
    });
  });

  // =========================================================================
  // GROUP 4: Public Query, Filters & Search (Tests 17–20)
  // =========================================================================
  describe('Group 4: Public Query, Filters & Search', () => {
    let catHills: IDestinationCategoryDocument;
    let catBeaches: IDestinationCategoryDocument;

    beforeEach(async () => {
      catHills = await service.createCategory({ name: 'Hills' });
      catBeaches = await service.createCategory({ name: 'Beaches' });

      // Destination 1: Idukki, Hills
      await mockRepo.createDestination({
        name: 'Munnar Top Station',
        slug: 'munnar-top-station',
        description: 'Highest point in Munnar tea region.',
        shortDescription: 'High altitude point.',
        location: { type: 'Point', coordinates: [77.2435, 10.1246] },
        address: 'Top Station, Idukki',
        district: 'Idukki',
        categoryIds: [catHills._id],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 2: Alappuzha, Beaches
      await mockRepo.createDestination({
        name: 'Marari Beach',
        slug: 'marari-beach',
        description: 'Quiet tranquil fishing village beach in Alappuzha.',
        shortDescription: 'Quiet sandy beach.',
        location: { type: 'Point', coordinates: [76.2999, 9.6006] },
        address: 'Mararikulam, Alappuzha',
        district: 'Alappuzha',
        categoryIds: [catBeaches._id],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 3: Idukki, Hills
      await mockRepo.createDestination({
        name: 'Vagamon Pine Forest',
        slug: 'vagamon-pine-forest',
        description: 'Vast scenic pine forest in Idukki hill country.',
        shortDescription: 'Pine forest reserve.',
        location: { type: 'Point', coordinates: [76.9056, 9.6872] },
        address: 'Vagamon, Idukki',
        district: 'Idukki',
        categoryIds: [catHills._id],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });
    });

    it('17. should filter destinations by district (e.g. Idukki)', async () => {
      const idukkiResults = await service.getPublicDestinations({ district: 'Idukki' });
      assert.equal(idukkiResults.total, 2, 'Should find exactly 2 destinations in Idukki');
      assert.ok(idukkiResults.destinations.every((d) => d.district === 'Idukki'));
    });

    it('18. should filter destinations by categoryId', async () => {
      const beachResults = await service.getPublicDestinations({
        categoryId: catBeaches._id.toString(),
      });
      assert.equal(beachResults.total, 1);
      assert.equal(beachResults.destinations[0]?.name, 'Marari Beach');
    });

    it('19. should search destinations by keyword query in name/description', async () => {
      const searchResults = await service.searchPublicDestinations('Munnar');
      assert.equal(searchResults.total, 1);
      assert.equal(searchResults.destinations[0]?.name, 'Munnar Top Station');
    });

    it('20. should paginate destination results with correct metadata', async () => {
      const page1 = await service.getPublicDestinations({ page: 1, limit: 2 });
      assert.equal(page1.destinations.length, 2);
      assert.equal(page1.total, 3);
      assert.equal(page1.page, 1);
      assert.equal(page1.limit, 2);
      assert.equal(page1.totalPages, 2);

      const page2 = await service.getPublicDestinations({ page: 2, limit: 2 });
      assert.equal(page2.destinations.length, 1);
      assert.equal(page2.page, 2);
    });
  });

  // =========================================================================
  // GROUP 5: Tourist Submissions & Ownership (Tests 21–26)
  // =========================================================================
  describe('Group 5: Tourist Submissions & Ownership', () => {
    it('21. should allow tourist to submit destination suggestion and default status to PENDING', async () => {
      const input = {
        name: 'Hidden Stream Chembra',
        description: 'A serene pristine stream near Chembra peak with clear fresh water.',
        coordinates: [76.0872, 11.5135] as [number, number],
        address: 'Meppadi, Wayanad District',
        district: 'Wayanad' as KeralaDistrict,
        categoryIds: [],
        imageMediaIds: ['media_123'],
      };

      const submission = await service.createTouristSubmission(touristUser.id, input);
      assert.ok(submission._id);
      assert.equal(submission.name, 'Hidden Stream Chembra');
      assert.equal(submission.submissionStatus, DESTINATION_SUBMISSION_STATUSES.PENDING);
      assert.equal(submission.submittedBy.toString(), touristUser.id);
      assert.equal(submission.submittedLocation.coordinates[0], 76.0872);
      assert.equal(submission.submittedLocation.coordinates[1], 11.5135);
    });

    it('22. should strictly derive submittedBy from req.user.id and ignore client input', async () => {
      const otherAccountId = new mongoose.Types.ObjectId().toString();
      const input = {
        name: 'Anayirankal Dam',
        description: 'Picturesque reservoir surrounded by tea plantations and elephant corridors.',
        coordinates: [77.1952, 10.0125] as [number, number],
        address: 'Chinnakanal, Idukki',
        district: 'Idukki' as KeralaDistrict,
      };

      const submission = await service.createTouristSubmission(touristUser.id, input);
      assert.equal(
        submission.submittedBy.toString(),
        touristUser.id,
        'submittedBy must equal authenticated tourist ID'
      );
      assert.notEqual(submission.submittedBy.toString(), otherAccountId);
    });

    it('23. should reject client attempts to forge submissionStatus or reviewedBy via Zod validation', () => {
      const forgedPayload = {
        name: 'Forged Spot',
        description: 'Attempting to inject admin approval.',
        coordinates: [76.5, 10.5],
        address: 'Address',
        district: 'Ernakulam',
        submissionStatus: 'APPROVED', // Forged field
        reviewedBy: 'some_admin_id', // Forged field
      };

      const parseResult = CreateDestinationSubmissionSchema.safeParse(forgedPayload);
      assert.equal(parseResult.success, false, 'Schema must reject unrecognized or forbidden fields');
    });

    it('24. should reject non-tourist accounts or unauthenticated requests via requireAccountType middleware', () => {
      const touristOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.TOURIST);

      // 1. Business user should receive ForbiddenError (HTTP 403)
      let businessErr: unknown = null;
      touristOnlyMiddleware({ user: businessUser } as any, {} as any, (err) => {
        businessErr = err;
      });
      assert.ok(businessErr instanceof ForbiddenError, 'Business account must be rejected with ForbiddenError');

      // 2. Unauthenticated request should receive UnauthorizedError (HTTP 401)
      let unauthErr: unknown = null;
      touristOnlyMiddleware({ user: undefined } as any, {} as any, (err) => {
        unauthErr = err;
      });
      assert.ok(unauthErr instanceof UnauthorizedError, 'Unauthenticated request must be rejected with UnauthorizedError');
    });

    it('25. should return only submissions belonging to the authenticated tourist', async () => {
      const tourist2Id = new mongoose.Types.ObjectId().toString();

      await service.createTouristSubmission(touristUser.id, {
        name: 'Tourist 1 Submission',
        description: 'Description 1 for tourist 1 test.',
        coordinates: [76.5, 10.0],
        address: 'Address 1',
        district: 'Ernakulam',
      });

      await service.createTouristSubmission(tourist2Id, {
        name: 'Tourist 2 Submission',
        description: 'Description 2 for tourist 2 test.',
        coordinates: [76.6, 10.1],
        address: 'Address 2',
        district: 'Thrissur',
      });

      const user1Submissions = await service.getTouristSubmissions(touristUser.id);
      assert.equal(user1Submissions.total, 1);
      assert.equal(user1Submissions.submissions[0]?.name, 'Tourist 1 Submission');
    });

    it('26. should throw ForbiddenError when a tourist attempts to view another tourist submission', async () => {
      const otherTouristId = new mongoose.Types.ObjectId().toString();
      const submission = await service.createTouristSubmission(otherTouristId, {
        name: 'Other Tourist Secret',
        description: 'This belongs to another traveler entirely.',
        coordinates: [76.2, 9.9],
        address: 'Address',
        district: 'Kottayam',
      });

      await assert.rejects(
        () => service.getTouristSubmissionById(touristUser.id, submission._id.toString()),
        ForbiddenError,
        'Should throw ForbiddenError when attempting to access another user submission'
      );
    });
  });

  // =========================================================================
  // GROUP 6: Admin Management & Review Lifecycle (Tests 27–34)
  // =========================================================================
  describe('Group 6: Admin Management & Review Lifecycle', () => {
    it('27. should allow admin with MANAGE_DESTINATIONS to create and update a destination', async () => {
      const input = {
        name: 'Ponmudi Hill Station',
        description: 'Golden peak with winding hairpin bends and mist-covered meadows.',
        shortDescription: 'Golden peak near Trivandrum.',
        coordinates: [77.1147, 8.7601] as [number, number],
        address: 'Ponmudi, Thiruvananthapuram',
        district: 'Thiruvananthapuram' as KeralaDistrict,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      };

      const dest = await service.createDestination(adminUser.id, input);
      assert.ok(dest._id);
      assert.equal(dest.name, 'Ponmudi Hill Station');
      assert.equal(dest.slug, 'ponmudi-hill-station');
      assert.equal(dest.publicationStatus, 'DRAFT');

      const updated = await service.updateDestination(dest._id.toString(), {
        shortDescription: 'Updated short description for Ponmudi.',
      });
      assert.equal(updated.shortDescription, 'Updated short description for Ponmudi.');
    });

    it('28. should reject admin lacking MANAGE_DESTINATIONS permission with HTTP 403 Forbidden', async () => {
      const unauthorizedAdmin = {
        id: new mongoose.Types.ObjectId().toString(),
        accountType: ACCOUNT_TYPES.ADMIN,
        status: 'ACTIVE',
        permissions: [ADMIN_PERMISSIONS.VIEW_ANALYTICS], // Lacks MANAGE_DESTINATIONS
      };

      const permMiddleware = createRequirePermission(
        ADMIN_PERMISSIONS.MANAGE_DESTINATIONS,
        async () =>
          ({
            permissions: [ADMIN_PERMISSIONS.VIEW_ANALYTICS],
            adminLevel: 'DISTRICT_ADMIN',
          } as any)
      );
      let caughtErr: unknown = null;
      await permMiddleware({ user: unauthorizedAdmin } as any, {} as any, (err) => {
        caughtErr = err;
      });
      assert.ok(caughtErr instanceof ForbiddenError, 'Lacking permission must throw ForbiddenError');
    });

    it('29. should reject publishing a destination if verificationStatus !== VERIFIED (HTTP 422)', async () => {
      // Create an unverified destination (e.g. PENDING)
      const unverifiedDoc = await mockRepo.createDestination({
        name: 'Unverified Spot',
        slug: 'unverified-spot',
        description: 'Cannot be published yet.',
        shortDescription: 'Not verified.',
        location: { type: 'Point', coordinates: [76.5, 10.0] },
        address: 'Kerala',
        district: 'Palakkad',
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.PENDING,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Attempt to publish
      await assert.rejects(
        () => service.publishDestination(unverifiedDoc._id.toString()),
        UnprocessableEntityError,
        'Publishing unverified destination must throw UnprocessableEntityError'
      );
    });

    it('30. should allow admin to archive a destination, removing it from public discovery', async () => {
      const doc = await mockRepo.createDestination({
        name: 'Kovalam Lighthouse Beach',
        slug: 'kovalam-lighthouse-beach',
        description: 'Iconic beach with red and white striped lighthouse.',
        shortDescription: 'Iconic beach.',
        location: { type: 'Point', coordinates: [76.9787, 8.3988] },
        address: 'Kovalam',
        district: 'Thiruvananthapuram',
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Confirm visible
      const before = await service.getPublicDestinations({});
      assert.equal(before.total, 1);

      // Archive
      const archived = await service.archiveDestination(doc._id.toString());
      assert.equal(archived.publicationStatus, DESTINATION_PUBLICATION_STATUSES.ARCHIVED);

      // Confirm hidden
      const after = await service.getPublicDestinations({});
      assert.equal(after.total, 0, 'Archived destination must be removed from public discovery');
    });

    it('31. should allow admin with VERIFY_DESTINATIONS to list pending submissions', async () => {
      await service.createTouristSubmission(touristUser.id, {
        name: 'Submission For Review 1',
        description: 'Description for review.',
        coordinates: [76.1, 10.1],
        address: 'Address 1',
        district: 'Kozhikode',
      });

      const list = await service.getAdminSubmissions(DESTINATION_SUBMISSION_STATUSES.PENDING);
      assert.equal(list.total, 1);
      assert.equal(list.submissions[0]?.name, 'Submission For Review 1');
    });

    it('32. should approve submission, mark it APPROVED, and atomically create official Destination', async () => {
      const submission = await service.createTouristSubmission(touristUser.id, {
        name: 'Gavi Eco Tourism',
        description: 'Pristine untouched wilderness deep in Pathanamthitta forests.',
        coordinates: [77.1663, 9.4372],
        address: 'Gavi, Pathanamthitta',
        district: 'Pathanamthitta',
      });

      const result = await service.reviewSubmission(adminUser.id, submission._id.toString(), {
        action: 'APPROVE',
        notes: 'Verified location and ecological safety standards.',
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      });

      assert.equal(result.submission.submissionStatus, DESTINATION_SUBMISSION_STATUSES.APPROVED);
      assert.equal(result.submission.reviewedBy?.toString(), adminUser.id);
      assert.ok(result.submission.reviewedAt);

      assert.ok(result.destination, 'Official destination must be generated on approval');
      assert.equal(result.destination?.name, 'Gavi Eco Tourism');
      assert.equal(result.destination?.slug, 'gavi-eco-tourism');
      assert.equal(result.destination?.verificationStatus, DESTINATION_VERIFICATION_STATUSES.VERIFIED);
      assert.equal(result.destination?.publicationStatus, DESTINATION_PUBLICATION_STATUSES.PUBLISHED);
      assert.equal(result.destination?.createdBy.toString(), touristUser.id);
      assert.equal(result.destination?.verifiedBy?.toString(), adminUser.id);

      // Should now be searchable publicly
      const publicDest = await service.getPublicDestinationBySlug('gavi-eco-tourism');
      assert.equal(publicDest.name, 'Gavi Eco Tourism');
    });

    it('33. should reject submission, mark it REJECTED, and record reviewer and notes', async () => {
      const submission = await service.createTouristSubmission(touristUser.id, {
        name: 'Inaccessible Cliff',
        description: 'Extremely dangerous cliff with no access road or safety rails.',
        coordinates: [76.8, 9.5],
        address: 'Unknown',
        district: 'Idukki',
      });

      const result = await service.reviewSubmission(adminUser.id, submission._id.toString(), {
        action: 'REJECT',
        notes: 'Rejected due to hazardous terrain and lack of emergency access.',
      });

      assert.equal(result.submission.submissionStatus, DESTINATION_SUBMISSION_STATUSES.REJECTED);
      assert.equal(result.submission.reviewNotes, 'Rejected due to hazardous terrain and lack of emergency access.');
      assert.equal(result.submission.reviewedBy?.toString(), adminUser.id);
      assert.equal(result.destination, null, 'No official destination should be created on rejection');
    });

    it('34. should enforce review idempotency: reject repeated review on already reviewed submission with HTTP 409 Conflict', async () => {
      const submission = await service.createTouristSubmission(touristUser.id, {
        name: 'Already Reviewed Spot',
        description: 'Submission to test idempotency.',
        coordinates: [76.5, 10.0],
        address: 'Address',
        district: 'Thrissur',
      });

      // First review: APPROVE
      await service.reviewSubmission(adminUser.id, submission._id.toString(), {
        action: 'APPROVE',
        notes: 'First review approval.',
      });

      // Second review attempt on same submission: MUST throw ConflictError
      await assert.rejects(
        () =>
          service.reviewSubmission(adminUser.id, submission._id.toString(), {
            action: 'REJECT',
            notes: 'Attempting to change decision.',
          }),
        ConflictError,
        'Repeated review must be rejected with ConflictError'
      );
    });
  });
});
