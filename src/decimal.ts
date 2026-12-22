/**
 * Exact decimal arithmetic helpers using decimal.js.
 * Eliminates IEEE-754 floating-point drift across all financial calculations.
 */

import { Decimal } from "decimal.js";

export type RoundingModeName = "HALF_UP" | "HALF_EVEN" | "UP" | "DOWN";

const ROUNDING_MAP: Record<RoundingModeName, Decimal.Rounding> = {
  HALF_UP: Decimal.ROUND_HALF_UP,
  HALF_EVEN: Decimal.ROUND_HALF_EVEN,
  UP: Decimal.ROUND_UP,
  DOWN: Decimal.ROUND_DOWN,
};

export function dec(value: number | string | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }
  if (value instanceof Decimal) return value;
  const s = typeof value === "string" ? value.trim() : value;
  try {
    const d = new Decimal(s);
    if (!d.isFinite()) return new Decimal(0);
    return d;
  } catch {
    return new Decimal(0);
  }
}

export function roundDec(
  value: number | string | Decimal,
  places = 2,
  mode: RoundingModeName = "HALF_UP"
): Decimal {
  return dec(value).toDecimalPlaces(places, ROUNDING_MAP[mode] ?? Decimal.ROUND_HALF_UP);
}

export function roundNum(
  value: number | string | Decimal,
  places = 2,
  mode: RoundingModeName = "HALF_UP"
): number {
  return roundDec(value, places, mode).toNumber();
}

export function sumDec(values: Array<number | string | Decimal | null | undefined>): Decimal {
  let total = new Decimal(0);
  for (const v of values) {
    if (v !== null && v !== undefined) {
      total = total.plus(dec(v));
    }
  }
  return total;
}

export function formatMoney(
  value: number | string | Decimal,
  currency = "USD",
  mode: RoundingModeName = "HALF_UP"
): string {
  const num = roundNum(value, 2, mode);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function formatFixed(
  value: number | string | Decimal,
  places = 2,
  mode: RoundingModeName = "HALF_UP"
): string {
  return roundDec(value, places, mode).toFixed(places);
}
