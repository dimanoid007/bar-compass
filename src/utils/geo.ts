import type { Coordinates, DrinkPlace } from '../types';

const EARTH_RADIUS_METERS = 6371000;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

export function normalizeDegrees(value: number) {
  return ((value % 360) + 360) % 360;
}

export function calculateBearing(from: Coordinates, to: Coordinates) {
  const fromLat = toRadians(from.latitude);
  const toLat = toRadians(to.latitude);
  const deltaLon = toRadians(to.longitude - from.longitude);

  const y = Math.sin(deltaLon) * Math.cos(toLat);
  const x =
    Math.cos(fromLat) * Math.sin(toLat) -
    Math.sin(fromLat) * Math.cos(toLat) * Math.cos(deltaLon);

  return normalizeDegrees(toDegrees(Math.atan2(y, x)));
}

export function haversineDistance(from: Coordinates, to: Coordinates) {
  const deltaLat = toRadians(to.latitude - from.latitude);
  const deltaLon = toRadians(to.longitude - from.longitude);
  const fromLat = toRadians(from.latitude);
  const toLat = toRadians(to.latitude);

  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(deltaLon / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters?: number) {
  if (meters == null || !Number.isFinite(meters)) {
    return '...';
  }

  if (meters < 950) {
    return `${Math.round(meters)} м`;
  }

  return `${(meters / 1000).toFixed(meters < 9500 ? 1 : 0)} км`;
}

export function withDistance<T extends DrinkPlace>(place: T, origin: Coordinates): T {
  return {
    ...place,
    distanceMeters: haversineDistance(origin, place)
  };
}

export function sortByDistance<T extends DrinkPlace>(places: T[], origin: Coordinates) {
  return places
    .map((place) => withDistance(place, origin))
    .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
}

