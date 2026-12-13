import type {
  MapProviderType,
  MapPublicConfig,
  DestinationMapMarker,
} from './map.types.js';
import type { IMapProviderAdapter } from './map-provider.interface.js';

export class OpenStreetMapAdapter implements IMapProviderAdapter {
  public getProviderName(): MapProviderType {
    return 'OPEN_STREET_MAP';
  }

  public getPublicConfig(): MapPublicConfig {
    return {
      provider: 'OPEN_STREET_MAP',
      tileLayerUrl: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
      defaultCenter: {
        latitude: 10.8505, // Geographic center of Kerala
        longitude: 76.2711,
      },
      defaultZoom: 8,
    };
  }

  public formatMarker(destination: {
    _id: unknown;
    name: string;
    slug: string;
    location: { coordinates: [number, number] };
    district: string;
    categoryIds?: Array<{ name?: string }>;
    images?: Array<{ url: string; isCover?: boolean }>;
    distanceKm?: number;
  }): DestinationMapMarker {
    // GeoJSON coordinates are [longitude, latitude]
    const [longitude, latitude] = destination.location.coordinates;
    const coverImage = destination.images?.find((img) => img.isCover) || destination.images?.[0];
    const categoryNames = destination.categoryIds
      ? destination.categoryIds.map((c) => c.name || '').filter(Boolean)
      : [];

    return {
      id: String(destination._id),
      name: destination.name,
      slug: destination.slug,
      coordinates: {
        latitude,
        longitude,
      },
      district: destination.district,
      categoryNames,
      thumbnailUrl: coverImage?.url,
      distanceKm: destination.distanceKm,
    };
  }
}

export class MapService {
  constructor(private readonly adapter: IMapProviderAdapter = new OpenStreetMapAdapter()) {}

  public getPublicConfig(): MapPublicConfig {
    return this.adapter.getPublicConfig();
  }

  public formatMarker(destination: Parameters<IMapProviderAdapter['formatMarker']>[0]): DestinationMapMarker {
    return this.adapter.formatMarker(destination);
  }

  public formatMarkers(destinations: Parameters<IMapProviderAdapter['formatMarker']>[0][]): DestinationMapMarker[] {
    return destinations.map((d) => this.adapter.formatMarker(d));
  }
}

export const mapService = new MapService();
