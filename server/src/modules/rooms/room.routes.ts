import { Router } from 'express';
import {
  authenticate,
  requireVerifiedBusiness,
  requireVerifiedAccommodationBusiness,
  validateBody,
  validateParams,
  validateQuery,
  roomMutationRateLimiter,
  inventoryMutationRateLimiter,
} from '../../middlewares/index.js';
import { roomController } from './room.controller.js';
import {
  BlockDatesSchema,
  BulkUpsertInventorySchema,
  BusinessListRoomsQuerySchema,
  CreateRoomTypeSchema,
  GetBusinessInventoryQuerySchema,
  InventoryIdParamSchema,
  PatchInventorySchema,
  PublicAvailabilityQuerySchema,
  PublicListPropertyRoomsQuerySchema,
  RoomPropertyIdParamSchema,
  RoomTypeIdParamSchema,
  UnblockDatesSchema,
  UpdateRoomTypeSchema,
} from './room.validation.js';

// --- 1. Business Property-Nested Rooms Router (/api/v1/business/properties/:propertyId/rooms) ---
const businessPropertyRoomsRouter = Router({ mergeParams: true });

businessPropertyRoomsRouter.use(
  authenticate,
  requireVerifiedBusiness,
  requireVerifiedAccommodationBusiness
);

businessPropertyRoomsRouter.post(
  '/',
  roomMutationRateLimiter,
  validateParams(RoomPropertyIdParamSchema),
  validateBody(CreateRoomTypeSchema),
  roomController.createRoomType
);

businessPropertyRoomsRouter.get(
  '/',
  validateParams(RoomPropertyIdParamSchema),
  validateQuery(BusinessListRoomsQuerySchema),
  roomController.listPropertyRoomTypes
);

export const businessPropertyRoomRoutes = businessPropertyRoomsRouter;

// --- 2. Business Room & Inventory Router (/api/v1/business/rooms) ---
const businessRoomsRouter = Router();

businessRoomsRouter.use(
  authenticate,
  requireVerifiedBusiness,
  requireVerifiedAccommodationBusiness
);

businessRoomsRouter.get(
  '/:roomTypeId',
  validateParams(RoomTypeIdParamSchema),
  roomController.getOwnRoomType
);

businessRoomsRouter.patch(
  '/:roomTypeId',
  roomMutationRateLimiter,
  validateParams(RoomTypeIdParamSchema),
  validateBody(UpdateRoomTypeSchema),
  roomController.updateOwnRoomType
);

businessRoomsRouter.delete(
  '/:roomTypeId',
  roomMutationRateLimiter,
  validateParams(RoomTypeIdParamSchema),
  roomController.archiveOwnRoomType
);

businessRoomsRouter.get(
  '/:roomTypeId/inventory',
  validateParams(RoomTypeIdParamSchema),
  validateQuery(GetBusinessInventoryQuerySchema),
  roomController.getBusinessInventory
);

businessRoomsRouter.put(
  '/:roomTypeId/inventory',
  inventoryMutationRateLimiter,
  validateParams(RoomTypeIdParamSchema),
  validateBody(BulkUpsertInventorySchema),
  roomController.putBusinessInventory
);

businessRoomsRouter.patch(
  '/:roomTypeId/inventory/:inventoryId',
  inventoryMutationRateLimiter,
  validateParams(InventoryIdParamSchema),
  validateBody(PatchInventorySchema),
  roomController.patchSingleInventory
);

businessRoomsRouter.post(
  '/:roomTypeId/block-dates',
  inventoryMutationRateLimiter,
  validateParams(RoomTypeIdParamSchema),
  validateBody(BlockDatesSchema),
  roomController.blockDates
);

businessRoomsRouter.post(
  '/:roomTypeId/unblock-dates',
  inventoryMutationRateLimiter,
  validateParams(RoomTypeIdParamSchema),
  validateBody(UnblockDatesSchema),
  roomController.unblockDates
);

export const businessRoomRoutes = businessRoomsRouter;

// --- 3. Public Property Rooms & Availability Router (/api/v1/properties/:propertyId/rooms | /availability) ---
const publicPropertySubRouter = Router({ mergeParams: true });

publicPropertySubRouter.get(
  '/rooms',
  validateParams(RoomPropertyIdParamSchema),
  validateQuery(PublicListPropertyRoomsQuerySchema),
  roomController.listPublicPropertyRooms
);

publicPropertySubRouter.get(
  '/availability',
  validateParams(RoomPropertyIdParamSchema),
  validateQuery(PublicAvailabilityQuerySchema),
  roomController.getPublicPropertyAvailability
);

export const publicPropertyRoomRoutes = publicPropertySubRouter;

// --- 4. Public Standalone Room Router (/api/v1/rooms/:roomTypeId) ---
const publicRoomsRouter = Router();

publicRoomsRouter.get(
  '/:roomTypeId',
  validateParams(RoomTypeIdParamSchema),
  roomController.getPublicRoomById
);

export const publicRoomRoutes = publicRoomsRouter;
