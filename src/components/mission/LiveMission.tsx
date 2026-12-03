"use client";

import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";
import type { UserOrder } from "@/engine/simulation";
import type { Scenario } from "@/engine/scenarios";
import { formatElapsed as mmss, formatNumber, formatPercent, formatPrice, formatQty, formatSignedDollars as money, formatSignedPct } from "@/lib/format";
import type { MarketState } from "@/lib/marketState";
import { COMPANY, MISSION_START_MS, missionFeedLine, stops, type Mission, type ScheduledHeadline, type Stop } from "@/lib/missions";
import { formatUserEvent } from "@/lib/userMessages";
import { landedHeadlines, type Estimate } from "./Debrief";
import { ClueDialog } from "./ClueDialog";
import { EstimateDialog } from "./EstimateDialog";
import { MissionChart } from "./MissionChart";
import { MissionTicket } from "./MissionTicket";
import { Shell } from "./Shell";
import styles from "./mission.module.css";

// The live mission screen: the market running, the dialog at each hold, the ticket and the position.
// MissionRunner owns the state and the worker; this draws them.

const SPEEDS = [1, 2, 4, 8] as const;

export function LiveMission({
  mission,
  scenario,
  plan,
  market,
  elapsed,
  awaiting,
  done,
  estimates,
  calls,
  speed,
  userPaused,
  notice,
  proLink,
  setSpeed,
  setUserPaused,
  setFinished,
  setEstimates,
  setCalls,
  setNotice,
  sendOrder,
  sendCancel,
}: {
  mission: Mission;
  scenario: Scenario;
  plan: readonly ScheduledHeadline[];
  market: MarketState;
  elapsed: number;
  awaiting: Stop | null;
  done: (s: Stop) => boolean;
  estimates: ReadonlyMap<number, Estimate>;
  calls: ReadonlyMap<number, boolean>;
  speed: number;
  userPaused: boolean;
  notice: string | null;
  proLink: string;
  setSpeed: Dispatch<SetStateAction<number>>;
  setUserPaused: Dispatch<SetStateAction<boolean>>;
  setFinished: Dispatch<SetStateAction<boolean>>;
  setEstimates: Dispatch<SetStateAction<ReadonlyMap<number, Estimate>>>;
  setCalls: Dispatch<SetStateAction<ReadonlyMap<number, boolean>>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
  sendOrder: (order: UserOrder) => void;
  sendCancel: () => void;
}) {
  const last = market.frame.last;
  const change = last !== null && market.openPrice !== null ? last - market.openPrice : null;
  const landed = landedHeadlines(mission, market);
  const levels = [...estimates.values()].sort((a, b) => a.time - b.time).map((e) => ({ from: e.time, cents: Math.round(e.baseCents * (1 + e.estimatePct)) }));
  const lastEvent = market.userEvents.at(-1);
  const target = scenario.target;
  const bought = target === undefined ? 0 : Math.min(target.qty, Math.max(0, target.side === "buy" ? market.desk.position : -market.desk.position));
  // The narrator's lines, with each called clue as its own line at its time (clues are mission data).
  const clueLines = (mission.clues ?? []).flatMap((c, i) => (calls.has(i) ? [{ seq: `clue-${i}`, time: MISSION_START_MS + c.atSec * 1_000, kind: "clue", text: `Alt data · ${c.text}` }] : []));
  const feed = [...market.chat.filter((c) => c.time >= market.startTime).map((c) => ({ ...c, seq: String(c.seq), text: missionFeedLine(c, market.headlines) })), ...clueLines].sort((a, b) => a.time - b.time);

  const lockIn = (index: number, pct: number) => {
    const at = MISSION_START_MS + plan[index].atSec * 1_000;
    setEstimates((m) => new Map(m).set(index, { index, time: at, estimatePct: pct, baseCents: market.frame.last ?? market.frame.open, positionBefore: market.desk.position }));
  };

  // While a dialog waits for the student, everything behind it is inert: Tab stays in the dialog,
  // and nothing behind it, Finish and debrief included, can be reached, clicked or skipped to.
  const blocked = awaiting !== null;

  return (
    <Shell
      mission={mission}
      inert={blocked}
      fill
      bar={
        <div className={styles.controls}>
          <div className={styles.clock} aria-label="Time in the mission">
            <span className={styles.mono} data-testid="mission-clock">
              {mmss(elapsed)}
            </span>
            <span className={styles.track}>
              <span className={styles.fill} style={{ width: `${Math.min(100, (100 * elapsed) / scenario.durationSec)}%` }} />
            </span>
            <span className={`${styles.mono} ${styles.dim}`}>{mmss(scenario.durationSec)}</span>
          </div>
          <div className={styles.segmented} role="group" aria-label="Speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
          <button type="button" className={styles.chip} aria-pressed={userPaused} onClick={() => setUserPaused((p) => !p)}>
            {userPaused ? "Resume" : "Pause"}
          </button>
          <button type="button" className={styles.action} onClick={() => setFinished(true)} disabled={blocked} data-testid="mission-finish">
            Finish and debrief
          </button>
        </div>
      }
    >
      <div className={styles.live}>
        <section className={styles.main}>
          <div className={`${styles.card} ${styles.quote}`} inert={blocked}>
            <div>
              <span className={styles.label}>{COMPANY.ticker}</span>
              <div className={styles.price} data-testid="mission-price">
                {last === null ? "—" : formatPrice(last)}
                {change !== null && market.openPrice !== null && <span className={change > 0 ? styles.up : change < 0 ? styles.down : styles.dim}>{formatPercent(change, market.openPrice)}</span>}
              </div>
            </div>
            <dl className={styles.stats}>
              <div>
                <dt className={styles.label}>Bid</dt>
                <dd>{market.frame.bid === null ? "—" : formatPrice(market.frame.bid)}</dd>
              </div>
              <div>
                <dt className={styles.label}>Ask</dt>
                <dd>{market.frame.ask === null ? "—" : formatPrice(market.frame.ask)}</dd>
              </div>
              <div>
                <dt className={styles.label}>Volume</dt>
                <dd>{formatQty(market.frame.volume)}</dd>
              </div>
            </dl>
          </div>

          <div className={styles.chartWrap}>
            <MissionChart
              candles={market.candles}
              candleMs={market.frame.candleMs}
              startTime={market.startTime}
              endTime={market.startTime + scenario.durationSec * 1_000}
              now={market.frame.time}
              markers={landed}
              estimates={levels}
              label={`${COMPANY.ticker} price since the mission opened`}
              fill
            />
            {awaiting?.kind === "headline" && <EstimateDialog key={`h${awaiting.index}`} headline={plan[awaiting.index]} evidence={mission.evidence[awaiting.index]?.facts ?? []} base={market.frame.last ?? market.frame.open} onSubmit={(pct) => lockIn(awaiting.index, pct)} />}
            {awaiting?.kind === "clue" && <ClueDialog key={`c${awaiting.index}`} clue={mission.clues![awaiting.index]} number={awaiting.index + 1} of={mission.clues!.length} onCall={(trusted) => setCalls((m) => new Map(m).set(awaiting.index, trusted))} />}
            {userPaused && awaiting === null && <span className={styles.pausedTag}>Paused</span>}
          </div>

          <section className={`${styles.card} ${styles.feed}`} aria-label="What's happening" data-testid="mission-feed" inert={blocked}>
            <span className={styles.label}>What&apos;s happening</span>
            <ol>
              {feed.length === 0 ? (
                <li className={`${styles.dim} ${styles.feedEmpty}`}>Calm so far. The crowd is trading quietly around the price.</li>
              ) : (
                [...feed]
                  .reverse()
                  .slice(0, 6)
                  .map((c) => (
                    <li key={c.seq} data-kind={c.kind}>
                      <span className={styles.feedTime}>{mmss(Math.floor((c.time - market.startTime) / 1000))}</span>
                      <span>{c.text}</span>
                    </li>
                  ))
              )}
            </ol>
          </section>
        </section>

        <aside className={styles.side} inert={blocked}>
          <section className={styles.card}>
            <span className={styles.label}>Your objective</span>
            <p>{mission.objective}</p>
            {mission.kind !== "execution" ? (
              <ul className={styles.timeline} data-testid="mission-timeline">
                {stops(mission).map((s) => {
                  const now = awaiting !== null && awaiting.kind === s.kind && awaiting.index === s.index;
                  const state = done(s) ? "done" : now ? "now" : "upcoming";
                  if (s.kind === "clue") {
                    const call = calls.get(s.index);
                    return (
                      <li key={`c${s.index}`} data-state={state}>
                        <span className={styles.code}>ALT {s.index + 1}</span>
                        <span>{call !== undefined || now ? mission.clues![s.index].source : `Due at ${mmss(s.atSec)}`}</span>
                        <span>{call === undefined ? "" : call ? "Trusted" : "Ignored"}</span>
                      </li>
                    );
                  }
                  const h = plan[s.index];
                  const e = estimates.get(s.index);
                  return (
                    <li key={`h${s.index}`} data-state={state}>
                      <span className={styles.code}>{h.code}</span>
                      <span>{e !== undefined || now ? h.headline : `Due at ${mmss(h.atSec)}`}</span>
                      <span className={styles.mono}>{e === undefined ? "" : formatSignedPct(e.estimatePct)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              target !== undefined && (
                <dl className={styles.kv}>
                  <div>
                    <dt>Bought</dt>
                    <dd data-testid="mission-bought">
                      {formatQty(bought)} / {formatQty(target.qty)}
                    </dd>
                  </div>
                  <div>
                    <dt>Cost so far</dt>
                    <dd>{market.exr?.totals.slippageBps == null ? "—" : `${formatNumber(market.exr.totals.slippageBps, 1)} bps`}</dd>
                  </div>
                </dl>
              )
            )}
          </section>

          <MissionTicket
            bid={market.frame.bid}
            ask={market.frame.ask}
            disabled={awaiting !== null}
            openOrders={market.desk.openOrders.length}
            onSend={(order: UserOrder) => {
              setNotice(null);
              sendOrder(order);
            }}
            onCancel={sendCancel}
            message={notice ?? (lastEvent === undefined ? null : formatUserEvent(lastEvent))}
          />

          {/* Shares and P&L only: an average price would need a cost-basis ledger the score does not use. */}
          <section className={styles.card}>
            <span className={styles.label}>Position</span>
            <dl className={styles.kv}>
              <div>
                <dt>Shares</dt>
                <dd data-testid="mission-position">{formatQty(market.desk.position)}</dd>
              </div>
              <div>
                <dt>P&amp;L at market</dt>
                <dd className={market.desk.pnl > 0 ? styles.up : market.desk.pnl < 0 ? styles.down : undefined}>{money(market.desk.pnl)}</dd>
              </div>
            </dl>
          </section>

          <Link className={styles.proLink} href={proLink}>
            Open this market in the Pro terminal →
          </Link>
        </aside>
      </div>
    </Shell>
  );}
