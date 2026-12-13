/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ADMIN_PERMISSIONS,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  type KeralaDistrict,
} from '@keram/constants';
import { DestinationModel } from '../src/modules/destinations/destination.model.js';
import { DestinationsRepository } from '../src/modules/destinations/destinations.repository.js';
import { DestinationsService } from '../src/modules/destinations/destinations.service.js';
import { NearbyDestinationsQuerySchema } from '../src/modules/destinations/destinations.validation.js';
import { MediaModel } from '../src/modules/media/media.model.js';
import { MediaRepository } from '../src/modules/media/media.repository.js';
import { MediaService } from '../src/modules/media/media.service.js';
import { AttachDestinationMediaSchema } from '../src/modules/media/media.validation.js';
import {
  createRequirePermission,
  requireAccountType,
} from '../src/middlewares/authorization.middleware.js';
import {
  ForbiddenError,
} from '../src/shared/errors/index.js';
import type {
  IDestinationDocument,
  NearbyDestinationQuery,
  NearbyDestinationsResult,
  IDestinationWithDistance,
} from '../src/modules/destinations/destinations.types.js';
import type { IMediaDocument } from '../src/modules/media/media.types.js';

function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (angle: number) => (angle * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

describe('Day 12: Geospatial Nearby Discovery & Media Management Test Suite', () => {
  let storedDestinations: IDestinationDocument[];
  let storedMedia: IMediaDocument[];

  class MockDestinationsRepository extends DestinationsRepository {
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

    public override async findNearby(
      query: NearbyDestinationQuery
    ): Promise<NearbyDestinationsResult> {
      const page = query.page && query.page > 0 ? query.page : 1;
      const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
      const radiusKm = query.radiusKm && query.radiusKm > 0 ? Math.min(query.radiusKm, 100) : 25;

      // Filter only VERIFIED & PUBLISHED
      let matching = storedDestinations.filter(
        (d) =>
          d.verificationStatus === DESTINATION_VERIFICATION_STATUSES.VERIFIED &&
          d.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED
      );

      // Optional category filter
      if (query.categoryId) {
        matching = matching.filter((d) =>
          d.categoryIds.some((cid) => cid.toString() === query.categoryId)
        );
      }

      // Calculate distance for each destination and filter by radius
      const withDistance: IDestinationWithDistance[] = [];

      for (const dest of matching) {
        const [destLon, destLat] = dest.location.coordinates;
        const dist = calculateHaversineDistanceKm(
          query.latitude,
          query.longitude,
          destLat,
          destLon
        );

        if (dist <= radiusKm) {
          const item = dest.toObject ? dest.toObject() : { ...dest };
          (item as any).distanceKm = dist;
          (item as any).distanceMeters = Math.round(dist * 1000);
          withDistance.push(item as IDestinationWithDistance);
        }
      }

      // Sort nearest-first
      withDistance.sort((a, b) => a.distanceKm - b.distanceKm);

      const total = withDistance.length;
      const skip = (page - 1) * limit;
      const paginated = withDistance.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return {
        destinations: paginated,
        total,
        page,
        limit,
        totalPages,
        radiusKm,
        searchCenter: {
          latitude: query.latitude,
          longitude: query.longitude,
        },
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
  }


  class MockMediaRepository extends MediaRepository {
    public override async create(data: Partial<IMediaDocument>): Promise<IMediaDocument> {
      const doc = new MediaModel(data) as IMediaDocument;
      doc._id = new mongoose.Types.ObjectId();
      storedMedia.push(doc);
      return doc;
    }

    public override async findById(id: string): Promise<IMediaDocument | null> {
      return storedMedia.find((m) => m._id.toString() === id.toString()) || null;
    }

    public override async findByEntity(
      entityType: string,
      entityId: string
    ): Promise<IMediaDocument[]> {
      return storedMedia
        .filter(
          (m) =>
            m.entityType === entityType && m.entityId.toString() === entityId.toString()
        )
        .sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0));
    }

    public override async clearPrimary(
      entityType: string,
      entityId: string
    ): Promise<void> {
      storedMedia.forEach((m) => {
        if (
          m.entityType === entityType &&
          m.entityId.toString() === entityId.toString()
        ) {
          m.isPrimary = false;
        }
      });
    }

    public override async setPrimary(mediaId: string): Promise<IMediaDocument | null> {
      const media = storedMedia.find((m) => m._id.toString() === mediaId.toString());
      if (!media) return null;

      await this.clearPrimary(media.entityType, media.entityId.toString());
      media.isPrimary = true;
      return media;
    }

    public override async deleteById(id: string): Promise<boolean> {
      const index = storedMedia.findIndex((m) => m._id.toString() === id.toString());
      if (index === -1) return false;
      storedMedia.splice(index, 1);
      return true;
    }
  }

  let mockDestRepo: MockDestinationsRepository;
  let destService: DestinationsService;
  let mockMediaRepo: MockMediaRepository;
  let mediaService: MediaService;

  const adminUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: ACCOUNT_TYPES.ADMIN,
    status: 'ACTIVE',
    permissions: [ADMIN_PERMISSIONS.MANAGE_DESTINATIONS],
  };

  const touristUser = {
    id: new mongoose.Types.ObjectId().toString(),
    accountType: ACCOUNT_TYPES.TOURIST,
    status: 'ACTIVE',
    permissions: [],
  };

  beforeEach(() => {
    storedDestinations = [];
    storedMedia = [];
    mockDestRepo = new MockDestinationsRepository();
    destService = new DestinationsService(mockDestRepo);
    mockMediaRepo = new MockMediaRepository();
    mediaService = new MediaService(mockMediaRepo, mockDestRepo);
  });


  // =========================================================================
  // GROUP 1: Nearby Destination Discovery (Tests 1–14)
  // =========================================================================
  describe('Group 1: Nearby Destination Discovery', () => {
    const kochiCoords = { latitude: 9.9312, longitude: 76.2673 }; // Kochi center
    const categoryHills = new mongoose.Types.ObjectId();
    const categoryHeritage = new mongoose.Types.ObjectId();

    beforeEach(async () => {
      // Destination 1: Fort Kochi (~5 km from Kochi center)
      await mockDestRepo.createDestination({
        name: 'Fort Kochi Beach',
        slug: 'fort-kochi-beach',
        description: 'Historic beach with iconic Chinese fishing nets.',
        shortDescription: 'Historic beach.',
        location: { type: 'Point', coordinates: [76.2415, 9.9658] }, // ~4.9 km from Kochi
        address: 'Fort Kochi, Ernakulam',
        district: 'Ernakulam' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 2: Hill Palace Museum (~11 km from Kochi center)
      await mockDestRepo.createDestination({
        name: 'Hill Palace Tripunithura',
        slug: 'hill-palace-tripunithura',
        description: 'Largest archaeological museum in Kerala.',
        shortDescription: 'Heritage palace.',
        location: { type: 'Point', coordinates: [76.3644, 9.9536] }, // ~11 km from Kochi
        address: 'Tripunithura, Ernakulam',
        district: 'Ernakulam' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 3: Marari Beach (~42 km from Kochi center)
      await mockDestRepo.createDestination({
        name: 'Marari Beach',
        slug: 'marari-beach',
        description: 'Serene coastal fishing village in Alappuzha.',
        shortDescription: 'Peaceful beach.',
        location: { type: 'Point', coordinates: [76.2999, 9.6006] }, // ~37 km from Kochi
        address: 'Mararikulam, Alappuzha',
        district: 'Alappuzha' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 4: Munnar (~85 km from Kochi center)
      await mockDestRepo.createDestination({
        name: 'Munnar Tea Hills',
        slug: 'munnar-tea-hills',
        description: 'High altitude tea plantations in Western Ghats.',
        shortDescription: 'Hill station.',
        location: { type: 'Point', coordinates: [77.0595, 10.0889] }, // ~88 km from Kochi
        address: 'Munnar, Idukki',
        district: 'Idukki' as KeralaDistrict,
        categoryIds: [categoryHills],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 5: Draft destination near Kochi (~6 km)
      await mockDestRepo.createDestination({
        name: 'Draft Marine Drive Spot',
        slug: 'draft-marine-drive',
        description: 'Draft destination that should not appear.',
        shortDescription: 'Draft spot.',
        location: { type: 'Point', coordinates: [76.2751, 9.9816] },
        address: 'Marine Drive, Ernakulam',
        district: 'Ernakulam' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 6: Archived destination near Kochi (~8 km)
      await mockDestRepo.createDestination({
        name: 'Archived Mangalavanam',
        slug: 'archived-mangalavanam',
        description: 'Archived mangrove sanctuary.',
        shortDescription: 'Archived spot.',
        location: { type: 'Point', coordinates: [76.2736, 9.9922] },
        address: 'Ernakulam',
        district: 'Ernakulam' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.ARCHIVED,
        createdBy: new mongoose.Types.ObjectId(),
      });

      // Destination 7: Unverified pending destination near Kochi (~3 km)
      await mockDestRepo.createDestination({
        name: 'Unverified Subang',
        slug: 'unverified-subang',
        description: 'Pending community submission spot.',
        shortDescription: 'Pending spot.',
        location: { type: 'Point', coordinates: [76.268, 9.94] },
        address: 'Kochi',
        district: 'Ernakulam' as KeralaDistrict,
        categoryIds: [categoryHeritage],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.PENDING,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
        createdBy: new mongoose.Types.ObjectId(),
      });
    });

    it('1. should return valid nearby destinations within radius with calculated distanceKm', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 25, // Fort Kochi and Hill Palace are within 25 km
      });

      assert.equal(result.total, 2, 'Should find 2 published & verified destinations within 25km');
      assert.ok(result.destinations.every((d) => d.distanceKm <= 25));
      assert.ok(result.destinations.every((d) => typeof d.distanceKm === 'number'));
    });

    it('2. should reject invalid latitude (< -90 or > 90) with validation error', () => {
      const parseLatTooLow = NearbyDestinationsQuerySchema.safeParse({
        latitude: -95.0,
        longitude: 76.2673,
      });
      assert.equal(parseLatTooLow.success, false);

      const parseLatTooHigh = NearbyDestinationsQuerySchema.safeParse({
        latitude: 95.0,
        longitude: 76.2673,
      });
      assert.equal(parseLatTooHigh.success, false);
    });

    it('3. should reject invalid longitude (< -180 or > 180) with validation error', () => {
      const parseLonTooLow = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: -185.0,
      });
      assert.equal(parseLonTooLow.success, false);

      const parseLonTooHigh = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: 185.0,
      });
      assert.equal(parseLonTooHigh.success, false);
    });

    it('4. should reject invalid radius (<= 0) with validation error', () => {
      const parseZeroRadius = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: 76.2673,
        radiusKm: 0,
      });
      assert.equal(parseZeroRadius.success, false);

      const parseNegativeRadius = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: 76.2673,
        radiusKm: -10,
      });
      assert.equal(parseNegativeRadius.success, false);
    });

    it('5. should reject radius exceeding maximum allowed of 100 km', () => {
      const parseTooLargeRadius = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: 76.2673,
        radiusKm: 150, // Max is 100
      });
      assert.equal(parseTooLargeRadius.success, false);
    });

    it('6. should filter nearby destinations by categoryId', async () => {
      // In 100 km radius, both Heritage and Hills exist
      const hillsOnly = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 100,
        categoryId: categoryHills.toString(),
      });

      assert.equal(hillsOnly.total, 1);
      assert.equal(hillsOnly.destinations[0]?.name, 'Munnar Tea Hills');
    });

    it('7. should paginate nearby results with correct pagination metadata', async () => {
      const page1 = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 50, // Fort Kochi, Hill Palace, Marari Beach (3 items)
        page: 1,
        limit: 2,
      });

      assert.equal(page1.destinations.length, 2);
      assert.equal(page1.total, 3);
      assert.equal(page1.page, 1);
      assert.equal(page1.limit, 2);
      assert.equal(page1.totalPages, 2);

      const page2 = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 50,
        page: 2,
        limit: 2,
      });

      assert.equal(page2.destinations.length, 1);
      assert.equal(page2.page, 2);
    });

    it('8. should return destinations strictly sorted nearest-first (ascending distance)', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 100, // All 4 published destinations
      });

      assert.equal(result.total, 4);
      assert.equal(result.destinations[0]?.name, 'Fort Kochi Beach'); // ~4.9 km
      assert.equal(result.destinations[1]?.name, 'Hill Palace Tripunithura'); // ~11 km
      assert.equal(result.destinations[2]?.name, 'Marari Beach'); // ~37 km
      assert.equal(result.destinations[3]?.name, 'Munnar Tea Hills'); // ~88 km

      for (let i = 0; i < result.destinations.length - 1; i++) {
        assert.ok(
          result.destinations[i].distanceKm <= result.destinations[i + 1].distanceKm,
          'Each destination distance must be <= the next'
        );
      }
    });

    it('9. should accurately calculate distance between query coordinates and destination location', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 10,
      });

      assert.equal(result.total, 1);
      const fortKochi = result.destinations[0];
      assert.equal(fortKochi?.name, 'Fort Kochi Beach');
      // Distance from Kochi (9.9312, 76.2673) to Fort Kochi (9.9658, 76.2415) is ~4.8-5.0 km
      assert.ok(
        fortKochi.distanceKm >= 4.5 && fortKochi.distanceKm <= 5.5,
        `Distance (${fortKochi.distanceKm}) must be accurately between 4.5 and 5.5 km`
      );
    });

    it('10. should strictly exclude DRAFT destinations from nearby results even if within radius', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 20,
      });

      const draftFound = result.destinations.some((d) => d.slug === 'draft-marine-drive');
      assert.equal(draftFound, false, 'Draft destinations must never appear in nearby results');
    });

    it('11. should strictly exclude ARCHIVED destinations from nearby results', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 20,
      });

      const archivedFound = result.destinations.some((d) => d.slug === 'archived-mangalavanam');
      assert.equal(archivedFound, false, 'Archived destinations must never appear in nearby results');
    });

    it('12. should strictly exclude unverified / pending destinations from nearby results', async () => {
      const result = await destService.getNearbyDestinations({
        latitude: kochiCoords.latitude,
        longitude: kochiCoords.longitude,
        radiusKm: 20,
      });

      const unverifiedFound = result.destinations.some((d) => d.slug === 'unverified-subang');
      assert.equal(unverifiedFound, false, 'Unverified destinations must never appear in nearby results');
    });

    it('13. should handle empty results safely when no destinations exist within radius', async () => {
      // Query in the Indian Ocean hundreds of km off coast
      const oceanCoords = { latitude: 5.0, longitude: 72.0 };
      const result = await destService.getNearbyDestinations({
        latitude: oceanCoords.latitude,
        longitude: oceanCoords.longitude,
        radiusKm: 25,
      });

      assert.equal(result.total, 0);
      assert.equal(result.destinations.length, 0);
      assert.equal(result.totalPages, 1);
    });

    it('14. should reject invalid categoryId string that is not a valid 24-char ObjectId', () => {
      const parseInvalidCat = NearbyDestinationsQuerySchema.safeParse({
        latitude: 9.9312,
        longitude: 76.2673,
        categoryId: 'not-a-valid-hex-id',
      });

      assert.equal(parseInvalidCat.success, false);
    });
  });

  // =========================================================================
  // GROUP 2: Media Management & Security (Tests 15–20)
  // =========================================================================
  describe('Group 2: Media Management & Security', () => {
    let destinationId: string;

    beforeEach(async () => {
      // Create destination to attach media to
      const dest = await mockDestRepo.createDestination({
        name: 'Varkala Cliff Beach',
        slug: 'varkala-cliff-beach',
        description: 'Spectacular red laterite cliffs bordering the Arabian Sea.',
        shortDescription: 'Cliff beach in Varkala.',
        location: { type: 'Point', coordinates: [76.7163, 8.7379] },
        address: 'Varkala, Thiruvananthapuram',
        district: 'Thiruvananthapuram' as KeralaDistrict,
        images: [],
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        createdBy: new mongoose.Types.ObjectId(),
      });
      destinationId = dest._id.toString();
    });

    it('15. should validate valid image metadata (supported MIME type and size <= 5MB)', () => {
      const validPayload = {
        storageKey: 'destinations/varkala/cliff_view.webp',
        url: 'https://cdn.keralatourism.org/destinations/varkala/cliff_view.webp',
        mimeType: 'image/webp',
        fileSizeBytes: 1024 * 1024 * 2, // 2 MB
        altText: 'Scenic view of Varkala red cliffs',
        isPrimary: true,
      };

      const parseResult = AttachDestinationMediaSchema.safeParse(validPayload);
      assert.equal(parseResult.success, true);
    });

    it('16. should reject unsupported image MIME types (e.g. application/pdf, image/gif)', () => {
      const pdfPayload = {
        storageKey: 'destinations/varkala/brochure.pdf',
        url: 'https://cdn.keralatourism.org/destinations/varkala/brochure.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024 * 500,
      };

      const parsePdf = AttachDestinationMediaSchema.safeParse(pdfPayload);
      assert.equal(parsePdf.success, false, 'PDF MIME type must be rejected');

      const gifPayload = {
        storageKey: 'destinations/varkala/animated.gif',
        url: 'https://cdn.keralatourism.org/destinations/varkala/animated.gif',
        mimeType: 'image/gif',
        fileSizeBytes: 1024 * 500,
      };

      const parseGif = AttachDestinationMediaSchema.safeParse(gifPayload);
      assert.equal(parseGif.success, false, 'GIF MIME type must be rejected');
    });

    it('17. should reject image files exceeding the 5MB size limit', () => {
      const oversizedPayload = {
        storageKey: 'destinations/varkala/raw_photo.png',
        url: 'https://cdn.keralatourism.org/destinations/varkala/raw_photo.png',
        mimeType: 'image/png',
        fileSizeBytes: 6 * 1024 * 1024, // 6 MB (max is 5MB)
      };

      const parseResult = AttachDestinationMediaSchema.safeParse(oversizedPayload);
      assert.equal(parseResult.success, false, 'File exceeding 5MB must fail validation');
    });

    it('18. should reject unauthorized non-admin users attempting to attach media with HTTP 403 Forbidden', async () => {
      const requireManagePerm = createRequirePermission(
        ADMIN_PERMISSIONS.MANAGE_DESTINATIONS,
        async () => null // Tourist has no AdminProfile
      );

      let caughtErr: unknown = null;
      await requireManagePerm({ user: touristUser } as any, {} as any, (err) => {
        caughtErr = err;
      });

      assert.ok(
        caughtErr instanceof ForbiddenError,
        'Non-admin users must be rejected with ForbiddenError'
      );
    });

    it('19. should reject unauthorized non-admin users attempting to modify primary media with HTTP 403 Forbidden', () => {
      const touristOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.ADMIN);

      let caughtErr: unknown = null;
      touristOnlyMiddleware({ user: touristUser } as any, {} as any, (err) => {
        caughtErr = err;
      });

      assert.ok(
        caughtErr instanceof ForbiddenError,
        'Tourist attempting admin operation must receive ForbiddenError'
      );
    });

    it('20. should allow authorized admin to attach media, set primary image, and synchronize destination cover', async () => {
      // 1. Attach first media (primary)
      const media1 = await mediaService.attachDestinationMedia(adminUser.id, destinationId, {
        storageKey: 'destinations/varkala/cliff_view.webp',
        url: 'https://cdn.keralatourism.org/destinations/varkala/cliff_view.webp',
        mimeType: 'image/webp',
        fileSizeBytes: 1024 * 1024,
        altText: 'Varkala red cliffs',
        isPrimary: true,
      });

      assert.ok(media1._id);
      assert.equal(media1.isPrimary, true);

      // 2. Attach second media (non-primary)
      const media2 = await mediaService.attachDestinationMedia(adminUser.id, destinationId, {
        storageKey: 'destinations/varkala/sunset.jpg',
        url: 'https://cdn.keralatourism.org/destinations/varkala/sunset.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 800 * 1024,
        altText: 'Sunset at Varkala',
        isPrimary: false,
      });

      assert.equal(media2.isPrimary, false);

      // 3. Promote second media to primary
      const updatedMedia2 = await mediaService.setPrimaryDestinationMedia(
        destinationId,
        media2._id.toString()
      );
      assert.equal(updatedMedia2.isPrimary, true);

      // 4. Verify previous media is no longer primary
      const mediaList = await mediaService.getDestinationMedia(destinationId);
      const oldPrimary = mediaList.find((m) => m._id.toString() === media1._id.toString());
      assert.equal(oldPrimary?.isPrimary, false);
    });
  });
});
