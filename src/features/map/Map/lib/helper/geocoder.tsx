import type { LatLngExpression } from 'leaflet';
import Geohash from 'ngeohash';

import { coordinates } from '@/features/discovery/nearbyData';

export const decodeGeoHash = (item: { location?: unknown; user?: { location?: unknown } } | null) =>
  coordinates(item?.location ?? item?.user?.location);

export const encodeGeoHash = (position: LatLngExpression): string => {
  if (!Array.isArray(position) || position.length !== 2) {
    throw new Error("Invalid LatLngExpression format. Expected [latitude, longitude].");
  }
  const [latitude, longitude] = position;
  const encodedHash = Geohash.encode(latitude, longitude);

  return encodedHash;
};
