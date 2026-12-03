"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Attribution } from "@/engine/attribution";
import type { UserQueueResult } from "@/engine/simulation";
import { describeFailure } from "@/lib/marketFailure";
import { MISSION_START_MS, missionById, missionScenario, nextMission, schedule, stops, type Mission, type Stop } from "@/lib/missions";
import { sessionLink } from "@/lib/sessionLink";
import { useMarket } from "../terminal/useMarket";
import { Brief } from "./Brief";
import { Debrief, landedHeadlines, type Estimate } from "./Debrief";
import { LiveMission } from "./LiveMission";
import { Shell } from "./Shell";
import styles from "./mission.module.css";

// A mission (D-098): BRIEF (read the setup; nothing runs) → LIVE (the scenario's market in the worker)
// → DEBRIEF (scored from the same frames). The market is the scenario's own seed, so every student sees
// the same headlines at the same moments; only their own orders differ.
//
// The hold: before each headline the student has not valued yet, and at the end, the page asks the
// worker not to run past that sim time (`holdAt`). The worker checks before every tick, so the market
// stops one tick before the headline lands: nobody has traded on it. The dialog's headline comes from the
// mission's schedule, because it is not in any frame yet.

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
  /** Signal missions: the student's call on each clue, by clue index (true = trust it). */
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
    // State setters never change; listed because LiveMission receives them too.
    [setNotice, setWho],
  );

  const run = started ? { seed: scenario.seed, scenarioId: scenario.id, runId, strategy: null } : null;
  // The next stop not yet answered (a clue to call, a headline to value); hold there, or at the end once all are done.
  const done = (s: Stop) => (s.kind === "clue" ? calls.has(s.index) : estimates.has(s.index));
  const next: Stop | null = stops(mission).find((s) => !done(s)) ?? null;
  const endAt = MISSION_START_MS + scenario.durationSec * 1_000;
  const holdAt = next !== null ? MISSION_START_MS + next.atSec * 1_000 : endAt;

  const { status, sendOrder, sendCancel, requestWho } = useMarket(run, { speed, paused: userPaused || finished, holdAt }, handlers);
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
  }, [setRunId, setEstimates, setCalls, setWho, setFinished, setUserPaused, setNotice]);

  if (!started) return <Brief mission={mission} onStart={() => setStarted(true)} />;
  if (status.kind === "error") {
    const { name, detail } = describeFailure(status.failure, status.message);
    return (
      <Shell mission={mission}>
        <div className={styles.opening} role="alert" data-testid="mission-error">
          <p>{name}</p>
          <p className={styles.dim}>{detail}</p>
          {/* The same full reset as "Run it again": a fresh market with no estimates or clue calls from the
              run that crashed (a new run id starts a new worker). */}
          <button type="button" className={styles.action} onClick={retry} autoFocus data-testid="mission-restart">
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

  return (
    <LiveMission
      mission={mission}
      scenario={scenario}
      plan={plan}
      market={market}
      elapsed={elapsed}
      awaiting={awaiting}
      done={done}
      estimates={estimates}
      calls={calls}
      speed={speed}
      userPaused={userPaused}
      notice={notice}
      setSpeed={setSpeed}
      setUserPaused={setUserPaused}
      setFinished={setFinished}
      setEstimates={setEstimates}
      setCalls={setCalls}
      setNotice={setNotice}
      sendOrder={sendOrder}
      sendCancel={sendCancel}
    />
  );
}
