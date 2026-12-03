"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Attribution } from "@/engine/attribution";
import type { UserOrder, UserQueueResult } from "@/engine/simulation";
import { formatElapsed as mmss, formatNumber, formatPercent, formatPrice, formatQty, formatSignedDollars as money, formatSignedPct } from "@/lib/format";
import { describeFailure } from "@/lib/marketFailure";
import { COMPANY, MISSION_START_MS, missionById, missionFeedLine, missionScenario, nextMission, schedule, stops, type Mission, type Stop } from "@/lib/missions";
import { sessionLink } from "@/lib/sessionLink";
import { formatUserEvent } from "@/lib/userMessages";
import { useMarket } from "../terminal/useMarket";
import { Debrief, landedHeadlines, type Estimate } from "./Debrief";
import { ClueDialog } from "./ClueDialog";
import { EstimateDialog } from "./EstimateDialog";
import { MissionChart } from "./MissionChart";
import { MissionTicket } from "./MissionTicket";
import styles from "./mission.module.css";

// A mission (D-098): BRIEF (read the setup; nothing runs) → LIVE (the scenario's market in the worker)
// → DEBRIEF (scored from the same frames). The market is the scenario's own seed, so every student sees
// the same headlines at the same moments; only their own orders differ.
//
// The hold: before each headline the student has not valued yet, and at the end, the page asks the
// worker not to run past that sim time (`holdAt`). The worker checks before every tick, so the market
// stops one tick before the headline lands: nobody has traded on it. The dialog's headline comes from the
// mission's schedule, because it is not in any frame yet.

const SPEEDS = [1, 2, 4, 8] as const;
const NOOP = () => undefined;

export function MissionRunner({ missionId }: { missionId: string }) {
  const mission = missionById(missionId) as Mission;
  const scenario = missionScenario(mission);
  const plan = schedule(mission);

  const [started, setStarted] = useState(false);
  const [runId, setRunId] = useState(0);
  const [speed, setSpeed] = useState<number>(2);
  const [userPaused, setUserPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  const [estimates, setEstimates] = useState<ReadonlyMap<number, Estimate>>(new Map());
  /** Signal missions (D-099): the student's call on each clue, by clue index (true = trust it). */
  const [calls, setCalls] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [notice, setNotice] = useState<string | null>(null);
  const [who, setWho] = useState<ReadonlyMap<number, Attribution>>(new Map());

  const handlers = useMemo(
    () => ({
      onShockResult: NOOP,
      onOrderResult: (r: UserQueueResult) => setNotice(r.ok ? null : r.message),
      onWho: (a: Attribution) => setWho((m) => new Map(m).set(a.from, a)),
      onRunData: NOOP,
    }),
    [],
  );

  const run = started ? { seed: scenario.seed, scenarioId: scenario.id, runId, strategy: null } : null;
  // The next stop not yet answered (a clue to call, a headline to value); hold there, or at the end once all are done.
  const done = (s: Stop) => (s.kind === "clue" ? calls.has(s.index) : estimates.has(s.index));
  const next: Stop | null = stops(mission).find((s) => !done(s)) ?? null;
  const endAt = MISSION_START_MS + scenario.durationSec * 1_000;
  const holdAt = next !== null ? MISSION_START_MS + next.atSec * 1_000 : endAt;

  const { status, restart, sendOrder, sendCancel, requestWho } = useMarket(run, { speed, paused: userPaused || finished, holdAt }, handlers);
  const market = status.kind === "live" ? status.market : null;
  const awaiting: Stop | null = market !== null && next !== null && market.frame.time >= holdAt ? next : null;
  const timeUp = market !== null && market.frame.time >= endAt;
  const ended = finished || timeUp;
  const elapsed = market === null ? 0 : Math.min(scenario.durationSec, Math.max(0, Math.floor((market.frame.time - market.startTime) / 1000)));

  // On the way into the debrief, ask the worker who traded in the minute after each headline.
  const landedTimes = market === null ? "" : landedHeadlines(mission, market).map((h) => h.time).join(",");
  useEffect(() => {
    if (!ended || landedTimes === "") return;
    for (const t of landedTimes.split(",").map(Number)) requestWho(t, t + 60_000);
  }, [ended, landedTimes, requestWho]);

  const retry = useCallback(() => {
    setRunId((n) => n + 1);
    setEstimates(new Map());
    setCalls(new Map());
    setWho(new Map());
    setFinished(false);
    setUserPaused(false);
    setNotice(null);
  }, []);

  if (!started) return <Brief mission={mission} onStart={() => setStarted(true)} />;
  if (status.kind === "error") {
    const { name, detail } = describeFailure(status.failure, status.message);
    return (
      <Shell mission={mission}>
        <div className={styles.opening} role="alert">
          <p>{name}</p>
          <p className={styles.dim}>{detail}</p>
          <button type="button" className={styles.action} onClick={restart} autoFocus>
            Restart
          </button>
        </div>
      </Shell>
    );
  }
  if (market === null) {
    return (
      <Shell mission={mission}>
        <div className={styles.opening}>Starting the market…</div>
      </Shell>
    );
  }


  const proLink = sessionLink(scenario, scenario.seed, false);
  if (ended) {
    return (
      <Shell mission={mission}>
        <Debrief mission={mission} market={market} estimates={estimates} calls={calls} who={who} onRetry={retry} nextMission={nextMission(mission)} proLink={proLink} />
      </Shell>
    );
  }

  const last = market.frame.last;
  const change = last !== null && market.openPrice !== null ? last - market.openPrice : null;
  const landed = landedHeadlines(mission, market);
  const levels = [...estimates.values()].sort((a, b) => a.time - b.time).map((e) => ({ from: e.time, cents: Math.round(e.baseCents * (1 + e.estimatePct)) }));
  const lastEvent = market.userEvents.at(-1);
  const target = scenario.target;
  const bought = target === undefined ? 0 : Math.min(target.qty, Math.max(0, target.side === "buy" ? market.desk.position : -market.desk.position));
  // The narrator's lines, with each called clue as its own line at its time (clues are mission data, D-099).
  const clueLines = (mission.clues ?? []).flatMap((c, i) => (calls.has(i) ? [{ seq: `clue-${i}`, time: MISSION_START_MS + c.atSec * 1_000, kind: "clue", text: `Alt data · ${c.text}` }] : []));
  const feed = [...market.chat.filter((c) => c.time >= market.startTime).map((c) => ({ ...c, seq: String(c.seq), text: missionFeedLine(c, market.headlines) })), ...clueLines].sort((a, b) => a.time - b.time);

  const lockIn = (index: number, pct: number) => {
    const at = MISSION_START_MS + plan[index].atSec * 1_000;
    setEstimates((m) => new Map(m).set(index, { index, time: at, estimatePct: pct, baseCents: market.frame.last ?? market.frame.open, positionBefore: market.desk.position }));
  };

  // While a dialog waits for the student, everything behind it is inert (D-104): Tab stays in the dialog,
  // and nothing behind it, Finish and debrief included, can be reached, clicked or skipped to.
  const blocked = awaiting !== null;

  return (
    <Shell
      mission={mission}
      inert={blocked}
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

          {/* Shares and P&L only: an average price would need a cost-basis ledger the score does not use (D-098). */}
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
  );
}

/** `paper`: the brief's surface, paper and ink like the landing page (D-106); the market itself is dark. */
function Shell({ mission, bar, inert = false, paper = false, children }: { mission: Mission; bar?: ReactNode; inert?: boolean; paper?: boolean; children: ReactNode }) {
  return (
    <div className={paper ? `${styles.page} ${styles.paper}` : styles.page} data-surface={paper ? "paper" : "terminal"}>
      <header className={styles.top} inert={inert}>
        <Link href="/" className={styles.brand}>
          MarketLab
        </Link>
        <span className={styles.crumb}>
          Missions <span className={styles.dim}>/</span> {mission.title}
        </span>
        <span className={styles.simTag}>Simulated · no real money</span>
        {bar}
      </header>
      {children}
    </div>
  );
}

function Brief({ mission, onStart }: { mission: Mission; onStart: () => void }) {
  const scenario = missionScenario(mission);
  return (
    <Shell mission={mission} paper>
      <div className={styles.brief} data-testid="mission-brief">
        <div className={styles.briefMain}>
          <span className={styles.label}>
            {mission.kind === "event" ? "Event-driven mission" : mission.kind === "signal" ? "Alternative-data mission" : "Execution mission"} · {mission.difficulty}
          </span>
          <h1 className={styles.title}>{mission.title}</h1>
          <p className={styles.prose}>{mission.setup}</p>
          <div className={styles.objective}>
            <span className={styles.label}>Objective</span>
            <p className={styles.prose}>{mission.objective}</p>
          </div>
          <ol className={styles.steps}>
            {mission.kind === "signal" ? (
              <>
                <li>
                  <b>Weigh the clues.</b> Each clue holds the market. Trust it or ignore it. The clues are fictional and can be wrong.
                </li>
                <li>
                  <b>Position before the print.</b> Buy or sell before 2:00 if you believe the clues, or stay small if they disagree.
                </li>
                <li>
                  <b>Value the print, then debrief.</b> See which clues were right, what your position earned, and what your orders cost.
                </li>
              </>
            ) : mission.kind === "event" ? (
              <>
                <li>
                  <b>Value it.</b> Before news lands, the market holds. Read the evidence and set your fair value.
                </li>
                <li>
                  <b>Trade it.</b> Buy below your value, sell above it. Your orders hit a live order book and move the price.
                </li>
                <li>
                  <b>Debrief.</b> See the real fair value, where the crowd overshot, and what your trades earned and cost.
                </li>
              </>
            ) : (
              <>
                <li>
                  <b>Plan it.</b> Look at how many shares sit near the price before you send anything.
                </li>
                <li>
                  <b>Work it.</b> Send slices, or rest limit orders and let sellers come to you.
                </li>
                <li>
                  <b>Debrief.</b> See how much you finished and what your orders cost against the price when you sent each one.
                </li>
              </>
            )}
          </ol>
          <div>
            <button type="button" className={styles.action} onClick={onStart} data-testid="mission-open" autoFocus>
              Open the market
            </button>
          </div>
          <p className={styles.dim}>About {Math.round(scenario.durationSec / 60)} minutes of market time. Runs at 2× by default; change the speed any time.</p>
        </div>
        <aside className={styles.company}>
          <span className={styles.label}>The company</span>
          <p>
            <span className={styles.mono}>{COMPANY.ticker}</span> · {COMPANY.description}
          </p>
          <span className={styles.label}>Valuation rule</span>
          <p>{COMPANY.rule}</p>
          <span className={styles.label}>Who you&apos;re trading against</span>
          <ul className={styles.crowd}>
            <li>
              <b>Market makers</b> quote both sides and pull back when it gets dangerous.
            </li>
            <li>
              <b>Value traders</b> buy below fair value and sell above it, like you.
            </li>
            <li>
              <b>Panic sellers</b> dump shares once the drop passes their pain point.
            </li>
            <li>
              <b>Noise traders</b> are the everyday background of small random orders.
            </li>
          </ul>
        </aside>
      </div>
    </Shell>
  );
}
