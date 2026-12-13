import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { roomService, RoomService } from './room.service.js';
import { inventoryService, InventoryService } from './inventory.service.js';
import type {
  BusinessListRoomsQuery,
  CreateRoomTypeDTO,
  PublicListPropertyRoomsQuery,
  RoomRequestMeta,
  UpdateRoomTypeDTO,
} from './room.types.js';
import type {
  BlockDatesDTO,
  BulkUpsertInventoryDTO,
  GetBusinessInventoryQuery,
  PatchInventoryDTO,
  PublicAvailabilityQuery,
  UnblockDatesDTO,
} from './inventory.types.js';

function extractMeta(req: Request): RoomRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class RoomController {
  constructor(
    private readonly rooms: RoomService = roomService,
    private readonly inventory: InventoryService = inventoryService
  ) {}

  // --- Business Room Type Management ---

  public createRoomType = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;
      const body = req.body as CreateRoomTypeDTO;

      const created = await this.rooms.createRoomType(
        accountId,
        businessProfile,
        propertyId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Room type created successfully',
        data: created,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public listPropertyRoomTypes = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;
      const query = req.query as unknown as BusinessListRoomsQuery;

      const result = await this.rooms.listBusinessPropertyRooms(
        businessProfile,
        propertyId,
        query
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property room types retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnRoomType = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const room = await this.rooms.getOwnRoomType(businessProfile, roomTypeId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room type retrieved successfully',
        data: room,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public updateOwnRoomType = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const body = req.body as UpdateRoomTypeDTO;

      const updated = await this.rooms.updateOwnRoomType(
        accountId,
        businessProfile,
        roomTypeId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room type updated successfully',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public archiveOwnRoomType = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;

      const result = await this.rooms.archiveOwnRoomType(
        accountId,
        businessProfile,
        roomTypeId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room type archived successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Business Inventory Management ---

  public getBusinessInventory = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const query = req.query as unknown as GetBusinessInventoryQuery;

      const result = await this.inventory.getBusinessRoomInventory(
        businessProfile,
        roomTypeId,
        query
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room inventory calendar retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public putBusinessInventory = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const body = req.body as BulkUpsertInventoryDTO;

      const result = await this.inventory.upsertDateRangeInventory(
        accountId,
        businessProfile,
        roomTypeId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room inventory date range configured successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public patchSingleInventory = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId, inventoryId } = req.params;
      const body = req.body as PatchInventoryDTO;

      const updated = await this.inventory.patchSingleDayInventory(
        accountId,
        businessProfile,
        roomTypeId,
        inventoryId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room inventory updated successfully',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public blockDates = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const body = req.body as BlockDatesDTO;

      const result = await this.inventory.blockDates(
        accountId,
        businessProfile,
        roomTypeId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room dates blocked successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public unblockDates = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { roomTypeId } = req.params;
      const body = req.body as UnblockDatesDTO;

      const result = await this.inventory.unblockDates(
        accountId,
        businessProfile,
        roomTypeId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Room dates unblocked successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Public Discovery & Availability ---

  public listPublicPropertyRooms = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { propertyId } = req.params;
      const query = req.query as unknown as PublicListPropertyRoomsQuery;
      const result = await this.rooms.listPublicPropertyRooms(propertyId, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Public property rooms retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getPublicRoomById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { roomTypeId } = req.params;
      const result = await this.rooms.getPublicRoomById(roomTypeId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Public room details retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getPublicPropertyAvailability = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { propertyId } = req.params;
      const query = req.query as unknown as PublicAvailabilityQuery;
      const result = await this.inventory.getPublicPropertyAvailability(propertyId, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property availability retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const roomController = new RoomController();
