"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Candle } from "@/engine/feed";
import { chartGeometry } from "@/lib/chartGeometry";
import { formatPrice } from "@/lib/format";
import styles from "./mission.module.css";

// The mission chart (D-098): one line, not candles. A first-time student reads a line; the Pro terminal
// keeps the candles. The x axis is the whole mission (it fills left to right), so the student sees how
// much time is left. Everything drawn comes from frames: prices from candles, markers from the headlines
// that have landed, the student's values from their own estimates, and in the debrief, fair value.

export interface ChartMarker {
  readonly time: number;
  readonly code: string;
}

/** A level that holds from `from` until the next one (or the right edge). */
export interface ChartLevel {
  readonly from: number;
  readonly cents: number;
}

export interface ChartFill {
  readonly time: number;
  readonly cents: number;
  readonly side: "buy" | "sell";
}

const PAD = { top: 20, right: 64, bottom: 24, left: 8 };
/** History shown before the mission opens, so the student sees the calm before the news: a quarter of the span shown, between 10 s and 60 s. */
export function preMs(startTime: number, endTime: number): number {
  return Math.min(60_000, Math.max(10_000, Math.round((endTime - startTime) / 4)));
}

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  const a = Math.abs(s);
  return `${s < 0 ? "−" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
};

export function MissionChart({
  candles,
  candleMs,
  startTime,
  endTime,
  now,
  markers,
  estimates = [],
  fair = [],
  fills = [],
  height = 320,
  label,
  fairLabel,
}: {
  candles: readonly Candle[];
  /** The candles' length (each point sits at its candle's middle). */
  candleMs: number;
  /** Sim ms the mission opened. */
  startTime: number;
  /** Sim ms it ends: the right edge. */
  endTime: number;
  /** Sim ms of the latest frame. */
  now: number;
  markers: readonly ChartMarker[];
  estimates?: readonly ChartLevel[];
  /** Fair value over time (the debrief only). */
  fair?: readonly { readonly time: number; readonly cents: number }[];
  fills?: readonly ChartFill[];
  height?: number;
  label: string;
  /** Name the fair-value line at its right end (the landing's Figure 1, D-100). */
  fairLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const x1 = Math.max(endTime, now);
  const x0 = startTime - preMs(startTime, x1);
  // Scale, closes and each candle's low–high range (D-101): the band shows an overshoot that happened inside a candle.
  const { points, band, yLo, yHi } = chartGeometry(candles, candleMs, x0, x1, [...estimates.map((e) => e.cents), ...fair.map((f) => f.cents), ...fills.map((f) => f.cents)]);

  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const X = (t: number) => PAD.left + ((t - x0) / (x1 - x0)) * innerW;
  const Y = (v: number) => PAD.top + (1 - (v - yLo) / (yHi - yLo)) * innerH;
  const line = (pts: readonly { t: number; v: number }[]) => pts.map((p, i) => `${i === 0 ? "M" : "L"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");

  const path = line(points);
  const rangePath = band.length === 0 ? "" : `${line(band.map((b) => ({ t: b.t, v: b.hi })))}${band.map((b) => `L${X(b.t).toFixed(1)},${Y(b.lo).toFixed(1)}`).reverse().join("")}Z`;
  const fairPath = line(fair.map((f) => ({ t: f.time, v: f.cents })));
  const last = points.at(-1);
  const step = [5, 10, 25, 50, 100, 200, 250, 500, 1000].find((s) => s >= (yHi - yLo) / 4) ?? 2000;
  const ticks: number[] = [];
  for (let v = Math.ceil(yLo / step) * step; v <= yHi; v += step) ticks.push(v);
  const tStep = [15_000, 30_000, 60_000, 120_000, 300_000].find((s) => s >= (x1 - x0) / 6) ?? 600_000;
  const timeTicks: number[] = [];
  for (let t = startTime; t <= x1; t += tStep) timeTicks.push(t);
  const levels = estimates.map((e, i) => ({ ...e, to: i + 1 < estimates.length ? estimates[i + 1].from : x1 }));

  // Tags at the right edge (D-101): the last price, and the student's current value in its own color. The
  // value's tag moves clear of the price's; an axis price under either tag is not drawn; nothing sits on the lines.
  const TAG_H = 20;
  const lastY = last === undefined ? null : Y(last.v);
  const current = levels.at(-1);
  let valueY = current === undefined ? null : Y(current.cents);
  if (valueY !== null && lastY !== null && Math.abs(valueY - lastY) < TAG_H) valueY = lastY + (valueY >= lastY ? TAG_H : -TAG_H);
  const underTag = (y: number) => [lastY, valueY].some((t) => t !== null && Math.abs(y - t) < TAG_H * 0.7);
  const lastFair = fair.at(-1);

  return (
    <div ref={box} className={styles.chartBox} style={{ height }} data-testid="mission-chart">
      <svg width={width} height={height} role="img" aria-label={label} className={styles.chartSvg}>
        <rect x={X(x0)} y={PAD.top} width={Math.max(0, X(startTime) - X(x0))} height={innerH} className={styles.chartPre} />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + innerW} y1={Y(v)} y2={Y(v)} className={styles.chartGrid} />
            {!underTag(Y(v)) && (
              <text x={width - PAD.right + 8} y={Y(v) + 4} className={styles.chartAxis}>
                {formatPrice(v)}
              </text>
            )}
          </g>
        ))}
        {timeTicks.map((t) => (
          <text key={t} x={X(t)} y={height - 6} textAnchor="middle" className={styles.chartAxis}>
            {clock(t - startTime)}
          </text>
        ))}
        {markers.map((m) => (
          <g key={`${m.code}-${m.time}`}>
            <line x1={X(m.time)} x2={X(m.time)} y1={PAD.top - 4} y2={PAD.top + innerH} className={styles.chartMarker} />
            <text x={X(m.time) + 4} y={PAD.top - 6} className={styles.chartMarkerText}>
              {m.code}
            </text>
          </g>
        ))}
        {rangePath !== "" && <path d={rangePath} className={styles.chartRange} data-testid="chart-range" data-low={Math.min(...band.map((b) => b.lo))} data-high={Math.max(...band.map((b) => b.hi))} />}
        {fairPath !== "" && <path d={fairPath} className={styles.chartFair} data-testid="chart-fair" />}
        {fairLabel !== undefined && lastFair !== undefined && (
          <text x={X(lastFair.time) - 4} y={Y(lastFair.cents) + (lastY === null || Y(lastFair.cents) >= lastY ? 14 : -6)} textAnchor="end" className={styles.chartFairText} data-testid="chart-fair-label">
            {fairLabel}
          </text>
        )}
        {levels.map((l) => (
          <line key={l.from} x1={X(l.from)} x2={X(l.to)} y1={Y(l.cents)} y2={Y(l.cents)} className={styles.chartEstimate} data-testid="chart-estimate" />
        ))}
        <path d={path} className={styles.chartLine} />
        {fills.map((f, i) => (
          <circle key={i} cx={X(f.time)} cy={Y(f.cents)} r={4} className={f.side === "buy" ? styles.fillBuy : styles.fillSell} />
        ))}
        {current !== undefined && valueY !== null && (
          <g data-testid="chart-value-tag">
            <rect x={width - PAD.right + 2} y={valueY - 10} width={PAD.right - 4} height={20} className={styles.chartValueBox} />
            <text x={width - PAD.right + 8} y={valueY + 4} className={styles.chartTagText}>
              {formatPrice(current.cents)}
            </text>
          </g>
        )}
        {last !== undefined && lastY !== null && (
          <g>
            <rect x={width - PAD.right + 2} y={lastY - 10} width={PAD.right - 4} height={20} className={styles.chartLastBox} />
            <text x={width - PAD.right + 8} y={lastY + 4} className={styles.chartTagText}>
              {formatPrice(last.v)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
