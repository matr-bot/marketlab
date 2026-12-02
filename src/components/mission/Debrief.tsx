"use client";

import Link from "next/link";
import { useState } from "react";
import type { Attribution } from "@/engine/attribution";
import { formatPrice, formatQty } from "@/lib/format";
import type { MarketState } from "@/lib/marketState";
import { money, scoreEventMission, scoreExecutionMission, scoreSignalMission, valuePnl, type ValuationCall } from "@/lib/missionScore";
import { clueRight, COMPANY, MISSION_START_MS, missionScenario, printDirection, schedule, type Mission } from "@/lib/missions";
import { MissionChart } from "./MissionChart";
import styles from "./mission.module.css";

// The debrief (D-098): the score, then the reveal. The chart now draws what was hidden while the student
// traded: fair value, the line the value traders were trading toward, so an overshoot is the visible gap
// between two lines. Every figure comes from this run's frames.

export interface Estimate {
  /** Index of the headline in the mission's schedule. */
  readonly index: number;
  /** Sim ms the headline was due (the market was held one tick before it). */
  readonly time: number;
  /** The student's fair-value change, as a fraction. */
  readonly estimatePct: number;
  /** The last price before the news (cents). */
  readonly baseCents: number;
  /** The student's shares when the market stopped before the news (signal missions score it, D-099). */
  readonly positionBefore: number;
}

const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;

/** The headlines that landed this run, each with its index in the mission's schedule (matched in order). */
export function landedHeadlines(mission: Mission, market: MarketState) {
  const landed = market.headlines.filter((h) => h.time >= market.startTime);
  const out: Array<(typeof landed)[number] & { readonly index: number }> = [];
  let from = 0;
  schedule(mission).forEach((s, index) => {
    const at = landed.findIndex((h, j) => j >= from && h.code === s.code);
    if (at < 0 || out.length < index) return;
    out.push({ index, ...landed[at] });
    from = at + 1;
  });
  return out;
}

/** What happened around one headline, from the run's own candles, fair-value samples and attribution. */
function story(market: MarketState, time: number, until: number, fairPct: number, who: Attribution | undefined): string[] {
  const before = [...market.fair].reverse().find((f) => f.time <= time)?.cents ?? null;
  const after = market.fair.find((f) => f.time > time)?.cents ?? null;
  const window = market.candles.filter((c) => c.start >= time - 10_000 && c.start < until);
  const lines: string[] = [];
  if (before !== null && after !== null) lines.push(`Fair value moved ${pct(fairPct)}, from ${formatPrice(Math.round(before))} to ${formatPrice(Math.round(after))}.`);
  if (after !== null && window.length > 0) {
    const extreme = fairPct < 0 ? Math.min(...window.map((c) => c.low)) : Math.max(...window.map((c) => c.high));
    const gap = (extreme - after) / after;
    const past = (fairPct < 0 && gap < 0) || (fairPct > 0 && gap > 0);
    lines.push(
      past
        ? `The price ${fairPct < 0 ? "bottomed" : "peaked"} at ${formatPrice(extreme)}, ${Math.abs(gap * 100).toFixed(1)}% ${fairPct < 0 ? "below" : "above"} fair value. That gap is the overreaction an investor can trade.`
        : `The price ${fairPct < 0 ? "fell" : "rose"} only to ${formatPrice(extreme)} and never passed fair value: no overshoot this time.`,
    );
  }
  if (who !== undefined) {
    const panic = who.selling.byType.panic ?? 0;
    const valueBuy = who.buying.byType.value ?? 0;
    if (panic > 0) lines.push(`In the first minute, panic sellers dumped ${formatQty(panic)} shares, ${who.selling.pct.panic ?? 0}% of all aggressive selling.`);
    if (valueBuy > 0) lines.push(`Value traders bought ${formatQty(valueBuy)} shares into it.`);
  }
  return lines;
}

export function Debrief({ mission, market, estimates, calls, who, onRetry, nextMission, proLink }: { mission: Mission; market: MarketState; estimates: ReadonlyMap<number, Estimate>; calls: ReadonlyMap<number, boolean>; who: ReadonlyMap<number, Attribution>; onRetry: () => void; nextMission: Mission; proLink: string }) {
  const scenario = missionScenario(mission);
  const [copied, setCopied] = useState(false);
  const landed = landedHeadlines(mission, market);
  const fairNow = market.frame.fairValue;
  const totals = market.exr?.totals ?? null;

  const valuation: ValuationCall[] = landed.map((h) => ({ code: h.code, actualPct: h.fairValuePct, estimatePct: estimates.get(h.index)?.estimatePct ?? null }));
  const clues = mission.clues ?? [];
  const print = landed.at(-1);
  const before = print === undefined ? undefined : estimates.get(print.index);
  // Fair value just after the print: the first sample after it lands (one per sim second), from the run's frames.
  const fairAfter = print === undefined ? null : (market.fair.find((f) => f.time > print.time)?.cents ?? fairNow);
  const score =
    mission.kind === "event"
      ? scoreEventMission(valuation, market.desk, totals, fairNow)
      : mission.kind === "signal"
        ? scoreSignalMission(
            clues.map((c, i) => ({ right: clueRight(mission, c), trusted: calls.get(i) ?? null })),
            mission.positioning ?? "result",
            before === undefined || fairAfter === null ? null : { position: before.positionBefore, priceBefore: before.baseCents, fairAfter },
            valuation[0] ?? null,
            totals,
          )
        : scoreExecutionMission(scenario.target ?? { side: "buy", qty: 1 }, market.desk, totals);
  const levels = [...estimates.values()].sort((a, b) => a.time - b.time).map((e) => ({ from: e.time, cents: Math.round(e.baseCents * (1 + e.estimatePct)) }));
  const fills = (market.exr?.orders ?? []).map((o) => ({ time: o.time, cents: o.avgPrice, side: o.side }));

  const copy = async () => {
    const text = [`MarketLab · ${mission.title} (seed ${scenario.seed})`, `Score ${score.total}/100 · grade ${score.grade}`, ...score.parts.map((p) => `${p.label}: ${p.points}/${p.max}. ${p.detail}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={styles.debrief} data-testid="debrief">
      <section className={styles.scoreHead}>
        <div className={styles.grade} data-grade={score.grade} aria-label={`Grade ${score.grade}`} data-testid="grade">
          {score.grade}
        </div>
        <div>
          <span className={styles.label}>Debrief · {mission.title}</span>
          <div>
            <span className={styles.score} data-testid="score">
              {score.total}
            </span>
            <span className={styles.dim}> / 100</span>
          </div>
          <p className={styles.dim}>
            Same market for everyone on this mission ({COMPANY.ticker}, seed {scenario.seed}). Only your own orders were different.
          </p>
        </div>
        <div className={styles.scoreActions}>
          <button type="button" className={styles.action} onClick={onRetry}>
            Run it again
          </button>
          <Link className={styles.action} href={`/mission/${nextMission.id}`}>
            Next: {nextMission.title}
          </Link>
          <button type="button" className={styles.chip} onClick={copy}>
            {copied ? "Copied" : "Copy result for your professor"}
          </button>
        </div>
      </section>

      <section className={styles.parts}>
        {score.parts.map((p) => (
          <div key={p.key} className={styles.card} data-part={p.key}>
            <div className={styles.row}>
              <span>{p.label}</span>
              <span className={styles.mono}>
                {p.points}
                <span className={styles.dim}> / {p.max}</span>
              </span>
            </div>
            <span className={styles.track}>
              <span className={styles.fill} style={{ width: `${(100 * p.points) / p.max}%` }} />
            </span>
            <p className={styles.dim}>{p.detail}</p>
          </div>
        ))}
      </section>

      <section className={styles.card}>
        <div className={styles.row}>
          <span className={styles.label}>The reveal: price against fair value</span>
          <span className={styles.legend}>
            <span data-k="price">Price</span>
            {mission.kind !== "execution" && <span data-k="fair">Fair value</span>}
            {levels.length > 0 && <span data-k="you">Your value</span>}
            {fills.length > 0 && <span data-k="fills">Your fills</span>}
          </span>
        </div>
        <MissionChart
          candles={market.candles}
          candleMs={market.frame.candleMs}
          startTime={market.startTime}
          endTime={market.frame.time}
          now={market.frame.time}
          markers={[...clues.map((c, i) => ({ time: MISSION_START_MS + c.atSec * 1_000, code: `ALT ${i + 1}` })), ...landed]}
          estimates={levels}
          fair={mission.kind !== "execution" ? market.fair : []}
          fills={fills}
          height={360}
          label="Price, fair value and your trades over the mission"
        />
      </section>

      {mission.kind === "signal" && (
        <section className={styles.card} data-testid="clue-check">
          <span className={styles.label}>Clue check</span>
          <p className={styles.dim}>
            The clues were fictional, written for this mission, and any of them could have been wrong. The print went {printDirection(mission) === "flat" ? "nowhere much: in line with estimates" : printDirection(mission)}.
          </p>
          <table className={styles.clueTable}>
            <thead>
              <tr>
                <th>Clue</th>
                <th>Pointed</th>
                <th>Turned out</th>
                <th>Your call</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {clues.map((c, i) => {
                const right = clueRight(mission, c);
                const call = calls.get(i);
                const ok = call !== undefined && call === right;
                return (
                  <tr key={i} data-right={right} data-testid="clue-row">
                    <td>{c.text}</td>
                    <td>{c.points === "up" ? "Up" : "Down"}</td>
                    <td>{right ? "Right" : "Misleading"}</td>
                    <td>{call === undefined ? "No call" : call ? "Trusted" : "Ignored"}</td>
                    <td className={ok ? styles.up : styles.down}>{ok ? "✓" : "✗"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <div className={styles.debriefGrid}>
        <section className={styles.card}>
          <span className={styles.label}>What happened</span>
          {landed.length === 0 ? (
            <p className={styles.prose}>{mission.kind === "event" ? "You finished before any news landed." : "No news on this mission: every move came from the crowd, and from you."}</p>
          ) : (
            landed.map((h, i) => (
              <div key={h.seq} className={styles.story}>
                <div>
                  <span className={styles.code}>{h.code}</span> {h.headline}
                </div>
                <ul>
                  {story(market, h.time, landed[i + 1]?.time ?? h.time + 120_000, h.fairValuePct, who.get(h.time)).map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <section className={styles.card}>
          <span className={styles.label}>Your numbers</span>
          <dl className={styles.kv}>
            <div>
              <dt>Shares traded</dt>
              <dd>{formatQty(totals?.qty ?? 0)}</dd>
            </div>
            <div>
              <dt>Position at the end</dt>
              <dd>{formatQty(market.desk.position)}</dd>
            </div>
            <div>
              <dt>P&amp;L at the market price</dt>
              <dd>{money(market.desk.pnl)}</dd>
            </div>
            {mission.kind !== "execution" && (
              <div>
                <dt>P&amp;L at fair value</dt>
                <dd>{money(valuePnl(market.desk, fairNow))}</dd>
              </div>
            )}
            <div>
              <dt>Execution cost</dt>
              <dd>{totals?.slippageBps == null ? "—" : `${totals.slippageBps.toFixed(1)} bps`}</dd>
            </div>
          </dl>
          <span className={styles.label}>The lesson</span>
          <p className={styles.prose}>{mission.lesson}</p>
          <Link className={styles.proLink} href={proLink}>
            Replay this exact market in the Pro terminal →
          </Link>
        </section>
      </div>
    </div>
  );
}
