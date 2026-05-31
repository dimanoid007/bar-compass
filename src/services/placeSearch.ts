import type { Coordinates, DrinkPlace, NearbySearchOptions } from '../types';
import { haversineDistance, sortByDistance } from '../utils/geo';

declare const process: {
  env?: Record<string, string | undefined>;
};

type DgisItem = {
  id?: string;
  name?: string;
  address_name?: string;
  full_address_name?: string;
  point?: string | { lat?: number; lon?: number; latitude?: number; longitude?: number };
  reviews?: {
    general_rating?: string;
    org_rating?: string;
  };
  schedule?: {
    is_24x7?: boolean;
    description?: string;
  };
};

type DgisResponse = {
  result?: {
    items?: DgisItem[];
  };
};

type ProxyResponse = {
  places?: Array<{
    id: string;
    name: string;
    address?: string;
    latitude: number;
    longitude: number;
    isOpen?: boolean;
    rating?: number;
  }>;
};

const env = process.env ?? {};
const DGIS_API_KEY = env.EXPO_PUBLIC_2GIS_API_KEY;
const PROXY_URL = env.EXPO_PUBLIC_PLACES_PROXY_URL;

const SEARCH_QUERY = 'бар паб';

export async function findNearbyDrinkPlaces(options: NearbySearchOptions): Promise<DrinkPlace[]> {
  if (PROXY_URL) {
    try {
      const proxyPlaces = await searchViaProxy(options);
      if (proxyPlaces.length > 0) {
        return proxyPlaces;
      }
    } catch (error) {
      console.warn(error);
    }
  }

  if (DGIS_API_KEY) {
    try {
      const dgisPlaces = await searchVia2Gis(options);
      if (dgisPlaces.length > 0) {
        return dgisPlaces;
      }
    } catch (error) {
      console.warn(error);
    }
  }

  return getDemoPlaces(options.origin);
}

async function searchViaProxy({ origin, openNow, radiusMeters }: NearbySearchOptions) {
  const url = new URL(PROXY_URL as string);
  url.searchParams.set('lat', String(origin.latitude));
  url.searchParams.set('lon', String(origin.longitude));
  url.searchParams.set('openNow', String(openNow));
  url.searchParams.set('radius', String(radiusMeters));

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`Proxy search failed: ${response.status}`);
  }

  const data = (await response.json()) as ProxyResponse;
  return sortByDistance(
    (data.places ?? []).map((place) => ({
      ...place,
      source: 'proxy' as const
    })),
    origin
  );
}

async function searchVia2Gis({ origin, openNow, radiusMeters }: NearbySearchOptions) {
  const fields = [
    'items.point',
    'items.address_name',
    'items.full_address_name',
    'items.schedule',
    'items.reviews'
  ];

  const url = new URL('https://catalog.api.2gis.com/3.0/items');
  url.searchParams.set('key', DGIS_API_KEY as string);
  url.searchParams.set('q', SEARCH_QUERY);
  url.searchParams.set('type', 'branch');
  url.searchParams.set('locale', 'ru_RU');
  url.searchParams.set('fields', fields.join(','));
  url.searchParams.set('location', `${origin.longitude},${origin.latitude}`);
  url.searchParams.set('point', `${origin.longitude},${origin.latitude}`);
  url.searchParams.set('radius', String(radiusMeters));
  url.searchParams.set('sort', 'distance');
  url.searchParams.set('search_nearby', 'true');
  url.searchParams.set('page_size', '12');

  if (openNow) {
    url.searchParams.set('work_time', 'now');
  }

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`2GIS search failed: ${response.status}`);
  }

  const data = (await response.json()) as DgisResponse;
  const places = (data.result?.items ?? [])
    .map((item) => normalizeDgisItem(item, origin, openNow))
    .filter((place): place is DrinkPlace => place != null);

  return sortByDistance(places, origin);
}

function normalizeDgisItem(item: DgisItem, origin: Coordinates, openNow: boolean): DrinkPlace | null {
  const point = parseDgisPoint(item.point, origin);
  if (!point || !item.name) {
    return null;
  }

  return {
    id: item.id ?? `${item.name}-${point.latitude}-${point.longitude}`,
    name: item.name,
    address: item.address_name ?? item.full_address_name,
    latitude: point.latitude,
    longitude: point.longitude,
    isOpen: openNow ? true : item.schedule?.is_24x7 ?? undefined,
    rating: parseRating(item.reviews?.general_rating ?? item.reviews?.org_rating),
    source: '2gis'
  };
}

function parseDgisPoint(raw: DgisItem['point'], origin: Coordinates): Coordinates | null {
  if (!raw) {
    return null;
  }

  if (typeof raw === 'object') {
    const latitude = raw.latitude ?? raw.lat;
    const longitude = raw.longitude ?? raw.lon;
    return makeCoordinate(latitude, longitude);
  }

  const [first, second] = raw.split(',').map((part) => Number(part.trim()));
  const candidates = [
    makeCoordinate(first, second),
    makeCoordinate(second, first)
  ].filter((candidate): candidate is Coordinates => candidate != null);

  if (candidates.length === 0) {
    return null;
  }

  return candidates.sort(
    (a, b) => haversineDistance(origin, a) - haversineDistance(origin, b)
  )[0] ?? null;
}

function makeCoordinate(latitude?: number, longitude?: number): Coordinates | null {
  const isValid =
    latitude != null &&
    longitude != null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;

  return isValid ? { latitude, longitude } : null;
}

function parseRating(value?: string) {
  if (!value) {
    return undefined;
  }

  const rating = Number(value.replace(',', '.'));
  return Number.isFinite(rating) ? rating : undefined;
}

function getDemoPlaces(origin: Coordinates): DrinkPlace[] {
  const demoPlaces: DrinkPlace[] = [
    {
      id: 'demo-north-east',
      name: 'Северный паб',
      address: 'демо-точка, 7 минут пешком',
      latitude: origin.latitude + 0.0042,
      longitude: origin.longitude + 0.0031,
      isOpen: true,
      rating: 4.7,
      source: 'demo'
    },
    {
      id: 'demo-south',
      name: 'Бар у переулка',
      address: 'демо-точка, тихий вход со двора',
      latitude: origin.latitude - 0.0028,
      longitude: origin.longitude + 0.0009,
      isOpen: true,
      rating: 4.5,
      source: 'demo'
    },
    {
      id: 'demo-west',
      name: 'Винный угол',
      address: 'демо-точка, рядом с набережной',
      latitude: origin.latitude + 0.0012,
      longitude: origin.longitude - 0.0052,
      isOpen: false,
      rating: 4.8,
      source: 'demo'
    }
  ];

  return sortByDistance(demoPlaces, origin);
}
