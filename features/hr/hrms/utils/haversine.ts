export interface GeofenceVerificationResult {
  withinGeofence: boolean;
  distanceMeters: number;
  maxRadiusMeters: number;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters using the Haversine formula.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

/**
 * Evaluates whether a coordinate falls inside the configured office radius.
 */
export function verifyGeofence(params: {
  employeeLat: number;
  employeeLng: number;
  officeLat: number;
  officeLng: number;
  maxRadiusMeters: number;
}): GeofenceVerificationResult {
  const distanceMeters = calculateDistanceMeters(
    params.employeeLat,
    params.employeeLng,
    params.officeLat,
    params.officeLng
  );
  return {
    withinGeofence: distanceMeters <= params.maxRadiusMeters,
    distanceMeters,
    maxRadiusMeters: params.maxRadiusMeters,
  };
}
