export type MapProviderType = 'OPEN_STREET_MAP' | 'GOOGLE_MAPS' | 'MAPBOX';

export interface DestinationMapMarker {
  id: string;
  name: string;
  slug: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  district: string;
  categoryNames?: string[];
  thumbnailUrl?: string;
  distanceKm?: number;
}

export interface MapPublicConfig {
  provider: MapProviderType;
  tileLayerUrl?: string;
  attribution: string;
  defaultCenter: {
    latitude: number;
    longitude: number;
  };
  defaultZoom: number;
}
