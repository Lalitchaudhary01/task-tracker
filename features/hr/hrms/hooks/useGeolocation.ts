'use client';

import { useCallback, useState } from 'react';
import { verifyGeofence } from '../utils/haversine';

export interface GeoLocationState {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  distanceMeters: number | null;
  withinGeofence: boolean | null;
  loading: boolean;
  error: string | null;
}

export function useGeolocation(policy?: {
  officeLatitude: number;
  officeLongitude: number;
  geofenceRadiusMeters: number;
} | null) {
  const [state, setState] = useState<GeoLocationState>({
    latitude: null,
    longitude: null,
    accuracy: null,
    distanceMeters: null,
    withinGeofence: null,
    loading: false,
    error: null,
  });

  const captureLocation = useCallback(async (): Promise<{
    latitude: number;
    longitude: number;
    distanceMeters: number | null;
    withinGeofence: boolean | null;
  } | null> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: 'Browser geolocation is not supported in this environment.',
      }));
      return null;
    }

    setState((prev) => ({ ...prev, loading: true, error: null }));

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const latitude = pos.coords.latitude;
          const longitude = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy || 0);

          let distanceMeters: number | null = null;
          let withinGeofence: boolean | null = null;
          if (policy) {
            const check = verifyGeofence({
              employeeLat: latitude,
              employeeLng: longitude,
              officeLat: policy.officeLatitude,
              officeLng: policy.officeLongitude,
              maxRadiusMeters: policy.geofenceRadiusMeters,
            });
            distanceMeters = check.distanceMeters;
            withinGeofence = check.withinGeofence;
          }

          setState({
            latitude,
            longitude,
            accuracy,
            distanceMeters,
            withinGeofence,
            loading: false,
            error: null,
          });
          resolve({ latitude, longitude, distanceMeters, withinGeofence });
        },
        (err) => {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: err.message || 'Location permission denied.',
          }));
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
      );
    });
  }, [policy]);

  return { ...state, captureLocation };
}
