export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type PlaceSource = 'demo' | '2gis' | 'proxy';

export type DrinkPlace = Coordinates & {
  id: string;
  name: string;
  address?: string;
  isOpen?: boolean;
  rating?: number;
  distanceMeters?: number;
  source: PlaceSource;
};

export type NearbySearchOptions = {
  origin: Coordinates;
  openNow: boolean;
  radiusMeters: number;
};

