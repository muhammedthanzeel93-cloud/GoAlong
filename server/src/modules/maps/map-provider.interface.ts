import type { MapProviderType, MapPublicConfig, DestinationMapMarker } from './map.types.js';

export interface IMapProviderAdapter {
  getProviderName(): MapProviderType;
  getPublicConfig(): MapPublicConfig;
  formatMarker(destination: {
    _id: unknown;
    name: string;
    slug: string;
    location: { coordinates: [number, number] };
    district: string;
    categoryIds?: Array<{ name?: string }>;
    images?: Array<{ url: string; isCover?: boolean }>;
    distanceKm?: number;
  }): DestinationMapMarker;
}
