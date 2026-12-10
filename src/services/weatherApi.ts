import type { Coordinates, HazardZone, WeatherObservation } from '../types/domain';
import { TtlCache } from './cache';
import type { AppConfig } from './config';
import { haversineKm } from './geo';
import { fetchJsonWithRetry } from './httpClient';
import { logger } from './logger';

interface GoogleWeatherResponse {
  temperature?: { degrees?: number };
  wind?: { speed?: { value?: number } };
  precipitation?: { qpf?: { quantity?: number }; probability?: { percent?: number } };
  weatherCondition?: { description?: { text?: string }; type?: string };
}

const weatherCache = new TtlCache<WeatherObservation>(5 * 60 * 1000, 150);

function weatherCacheKey(coords: Coordinates): string {
  return `wx:${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}`;
}

function buildDemoWeatherObservation(
  id: string,
  name: string,
  coordinates: Coordinates,
  hazards: HazardZone[],
): WeatherObservation {
  let maxWind = 32;
  let maxRain = 12;
  let condition = 'Tropical overcast with gusty rain';

  for (const h of hazards) {
    if (!h.active) continue;
    const dist = haversineKm(coordinates, h.center);
    if (dist <= h.radiusKm * 1.6) {
      maxWind = Math.max(maxWind, h.windSpeedKmh);
      maxRain = Math.max(maxRain, h.floodDepthCm > 40 ? 68 : 34);
      condition =
        h.severity === 'extreme'
          ? 'Severe cyclone squall & heavy flooding'
          : 'Cyclone outer rainband & strong gusts';
    }
  }

  return {
    locationId: id,
    locationName: name,
    coordinates,
    temperatureC: 27,
    windSpeedKmh: maxWind,
    precipitationMmHr: maxRain,
    condition,
    isSevere: maxWind >= 75 || maxRain >= 50,
    source: 'demo_simulation',
    observedAt: new Date().toISOString(),
  };
}

export interface WeatherApiOptions {
  fetchImpl?: typeof fetch;
}

export async function fetchLocationWeather(
  locationId: string,
  locationName: string,
  coordinates: Coordinates,
  hazards: HazardZone[],
  config: AppConfig,
  options: WeatherApiOptions = {},
): Promise<WeatherObservation> {
  const key = weatherCacheKey(coordinates);
  const cached = weatherCache.get(key);
  if (cached) {
    return {
      ...cached,
      locationId,
      locationName,
      source: 'cache',
    };
  }

  if (config.googleMapsServerKey) {
    const url =
      `https://weather.googleapis.com/v1/currentConditions:lookup` +
      `?key=${encodeURIComponent(config.googleMapsServerKey)}` +
      `&location.latitude=${encodeURIComponent(String(coordinates.lat))}` +
      `&location.longitude=${encodeURIComponent(String(coordinates.lng))}`;

    try {
      const res = await fetchJsonWithRetry<GoogleWeatherResponse>(url, {
        method: 'GET',
        timeoutMs: 4000,
        maxRetries: 2,
        fetchImpl: options.fetchImpl,
      });

      const windSpeedKmh = Math.round(res.wind?.speed?.value ?? 25);
      const precipitationMmHr = Math.round(res.precipitation?.qpf?.quantity ?? 0);
      const condition = res.weatherCondition?.description?.text ?? 'Observed conditions';

      const observation: WeatherObservation = {
        locationId,
        locationName,
        coordinates,
        temperatureC: Math.round(res.temperature?.degrees ?? 28),
        windSpeedKmh,
        precipitationMmHr,
        condition,
        isSevere: windSpeedKmh >= 75 || precipitationMmHr >= 50,
        source: 'google_weather',
        observedAt: new Date().toISOString(),
      };

      weatherCache.set(key, observation);
      return observation;
    } catch (err) {
      logger.warn('Google Weather API unavailable; using cyclone simulation fallback', {
        locationName,
        error: err instanceof Error ? err.message : 'unknown',
      });
    }
  }

  const demoObs = buildDemoWeatherObservation(locationId, locationName, coordinates, hazards);
  weatherCache.set(key, demoObs);
  return demoObs;
}

export function invalidateWeatherCache(): void {
  weatherCache.clear();
}
