export interface DestinationImage {
  url: string;
  caption?: string;
  isCover?: boolean;
}

export interface Destination {
  _id?: string;
  id?: string;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string;
  district: string;
  locality?: string;
  address: string;
  images?: DestinationImage[];
  facilities?: string[];
  bestTimeToVisit?: string;
  entryFee?: { amount?: number; currency?: string; isFree?: boolean };
  location?: { type?: string; coordinates?: [number, number] };
}

export interface DestinationCategory {
  _id: string;
  name: string;
  slug?: string;
}

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
  message?: string;
}

const API_BASE_URL = (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');

async function apiGet<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1${path}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as ApiEnvelope<T>;
    return payload.success && payload.data !== undefined ? payload.data : null;
  } catch {
    return null;
  }
}

export async function getDestinations(filters: {
  q?: string;
  district?: string;
  categoryId?: string;
  limit?: number;
} = {}): Promise<Destination[]> {
  const params = new URLSearchParams();
  params.set('page', '1');
  params.set('limit', String(filters.limit ?? 12));
  if (filters.district) params.set('district', filters.district);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);

  const query = filters.q?.trim();
  if (query && query.length >= 2) {
    params.set('q', query);
    return (await apiGet<Destination[]>(`/destinations/search?${params.toString()}`)) ?? [];
  }
  if (query) params.set('search', query);
  return (await apiGet<Destination[]>(`/destinations?${params.toString()}`)) ?? [];
}

export async function getDestinationBySlug(slug: string): Promise<Destination | null> {
  return apiGet<Destination>(`/destinations/${encodeURIComponent(slug)}`);
}

export async function getDestinationCategories(): Promise<DestinationCategory[]> {
  return (await apiGet<DestinationCategory[]>('/destination-categories')) ?? [];
}
