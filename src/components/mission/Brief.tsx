"use client";

import { COMPANY, missionScenario, type Mission } from "@/lib/missions";
import { Shell } from "./Shell";
import styles from "./mission.module.css";

export function Brief({ mission, onStart }: { mission: Mission; onStart: () => void }) {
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
