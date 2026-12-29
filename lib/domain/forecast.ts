/**
 * Short-horizon cash flow forecast from the deterministic daily series.
 * Method: project the trailing average daily net forward, with a band of one
 * standard deviation of recent daily nets per day (widening with the square
 * root of the horizon). Simple, explainable, and labelled as a projection.
 */

import type { DailyPoint } from './ledger';
import { dateRange } from './ledger';
import type { Kobo } from './types';

export interface ForecastPoint {
  /** YYYY-MM-DD */
  date: string;
  projectedKobo: Kobo;
  lowKobo: Kobo;
  highKobo: Kobo;
}

export interface Forecast {
  points: ForecastPoint[];
  /** Average daily net over the lookback window. */
  dailyNetKobo: Kobo;
  /** Days of history the projection rests on. */
  lookbackDays: number;
  /** First projected day on which the projected balance falls below the floor, if any. */
  floorBreachDate: string | null;
  /** First projected day on which the pessimistic band falls below the floor, if any. */
  floorBreachDatePessimistic: string | null;
}

export function forecastBalance(series: DailyPoint[], floorKobo: Kobo, horizonDays = 14, lookbackDays = 7): Forecast {
  const empty: Forecast = { points: [], dailyNetKobo: 0, lookbackDays: 0, floorBreachDate: null, floorBreachDatePessimistic: null };
  if (series.length === 0) return empty;
  const recent = series.slice(-lookbackDays);
  const nets = recent.map((p) => p.netKobo);
  const mean = nets.reduce((n, v) => n + v, 0) / nets.length;
  const sd = Math.sqrt(nets.reduce((n, v) => n + (v - mean) ** 2, 0) / nets.length);
  const last = series.at(-1)!;
  const start = new Date(Date.parse(`${last.date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const end = new Date(Date.parse(`${last.date}T00:00:00Z`) + horizonDays * 86_400_000).toISOString().slice(0, 10);
  const points = dateRange(start, end).map((date, i) => {
    const k = i + 1;
    const projected = Math.round(last.closingBalanceKobo + mean * k);
    const band = Math.round(sd * Math.sqrt(k));
    return { date, projectedKobo: projected, lowKobo: projected - band, highKobo: projected + band };
  });
  return {
    points,
    dailyNetKobo: Math.round(mean),
    lookbackDays: recent.length,
    floorBreachDate: points.find((p) => p.projectedKobo < floorKobo)?.date ?? null,
    floorBreachDatePessimistic: points.find((p) => p.lowKobo < floorKobo)?.date ?? null,
  };
}
