import type { TodayPayload } from "./today";
import type { WeatherPayload } from "./weather";

export interface WeatherCacheEntry {
  at: number;
  data: WeatherPayload;
}

export interface TodayCacheEntry {
  date: string;
  cityId: string;
  at: number;
  data: TodayPayload;
  complete: boolean;
}

export const weatherCache = new Map<string, WeatherCacheEntry>();
export const weatherInflight = new Map<string, Promise<WeatherPayload>>();

export const todayCache = new Map<string, TodayCacheEntry>();
export const todayInflight = new Map<string, Promise<TodayPayload>>();

export function invalidateWeatherCache(): void {
  weatherCache.clear();
  weatherInflight.clear();
}

export function invalidateTodayCache(): void {
  todayCache.clear();
  todayInflight.clear();
}

export function invalidateAllRuntimeCaches(): void {
  invalidateWeatherCache();
  invalidateTodayCache();
}
