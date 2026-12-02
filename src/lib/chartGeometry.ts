import type { Candle } from "@/engine/feed";

// The mission chart's geometry (D-101), pure so it is tested: which candles are drawn, the close line,
// each candle's low–high range (the band behind the line, so an overshoot inside a candle is visible), and
// the vertical scale, with a minimum range so a calm market is not drawn as a storm.

/** The smallest vertical range drawn, as a fraction of the price: ±0.5%. */
export const MIN_RANGE = 0.01;
/** Space above and below the data, as a fraction of the range. */
const PAD = 0.08;

export interface ChartGeometry {
  /** Closes at each candle's middle, oldest first. */
  readonly points: readonly { readonly t: number; readonly v: number }[];
  /** Each candle's low–high range at its middle, oldest first. */
  readonly band: readonly { readonly t: number; readonly lo: number; readonly hi: number }[];
  /** The vertical scale, in cents. */
  readonly yLo: number;
  readonly yHi: number;
}

/**
 * The candles in [x0, x1], their closes and ranges, and a scale that holds every value given (candle
 * highs and lows, and any `levels`: fair value, estimates, fills). If those span less than MIN_RANGE of
 * the last price, the range is widened to MIN_RANGE around their middle.
 */
export function chartGeometry(candles: readonly Candle[], candleMs: number, x0: number, x1: number, levels: readonly number[] = []): ChartGeometry {
  const shown = candles.filter((c) => c.start >= x0 && c.start <= x1);
  const points = shown.map((c) => ({ t: c.start + candleMs / 2, v: c.close }));
  const band = shown.map((c) => ({ t: c.start + candleMs / 2, lo: c.low, hi: c.high }));
  const values = [...band.flatMap((b) => [b.lo, b.hi]), ...levels];
  if (values.length === 0) return { points, band, yLo: 0, yHi: 1 };
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const ref = points.at(-1)?.v ?? (lo + hi) / 2;
  const min = ref * MIN_RANGE;
  if (hi - lo < min) {
    const mid = (lo + hi) / 2;
    lo = mid - min / 2;
    hi = mid + min / 2;
  }
  const pad = (hi - lo) * PAD;
  return { points, band, yLo: lo - pad, yHi: hi + pad };
}
