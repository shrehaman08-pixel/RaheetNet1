import type { WeatherSentinelInput, WeatherSentinelOutput } from '../types/agents';
import type { AppConfig } from '../services/config';
import { fetchLocationWeather } from '../services/weatherApi';

export interface WeatherSentinelDeps {
  config: AppConfig;
  fetchImpl?: typeof fetch;
}

/**
 * Weather Sentinel Agent: Monitors weather across hubs and destinations
 * in parallel and surfaces active hazard zones.
 */
export async function runWeatherSentinelAgent(
  input: WeatherSentinelInput,
  deps: WeatherSentinelDeps,
): Promise<WeatherSentinelOutput> {
  const observations = await Promise.all(
    input.locations.map((loc) =>
      fetchLocationWeather(loc.id, loc.name, loc.coordinates, input.existingHazards, deps.config, {
        fetchImpl: deps.fetchImpl,
      }),
    ),
  );

  const hasGoogle = observations.some((o) => o.source === 'google_weather');
  const hasCache = observations.every((o) => o.source === 'cache');
  const source: WeatherSentinelOutput['source'] = hasGoogle
    ? 'google_weather'
    : hasCache
      ? 'cache'
      : 'demo_simulation';

  return {
    observations,
    hazardZones: input.existingHazards.filter((h) => h.active),
    checkedAt: new Date().toISOString(),
    source,
  };
}
