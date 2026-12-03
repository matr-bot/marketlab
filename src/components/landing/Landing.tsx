import Link from "next/link";
import type { ReactNode } from "react";
import { FREE_PLAY } from "@/engine/scenarios";
import { MISSION_LIST, missionScenario, type Mission } from "@/lib/missions";
import type { AgentModel } from "@/lib/models";
import { Figure } from "./Figure";
import styles from "./landing.module.css";

// The landing page (D-100): financial press on paper. One idea,
// said once: an event-driven investing simulator. Read the news, value the stock, trade the panic, get
// scored. Figure 1 is the real engine replaying the rate shock, price against fair value, with three
// numbered notes that show how a mission works. The missions are the product; the Pro terminal and the
// generated proof are one click away. No stat is typed by hand: the crowd,
// the seed, the build and the proof come from data. No amber on this page.

const KIND: Readonly<Record<Mission["kind"], string>> = { event: "Event", execution: "Execution", signal: "Alternative data" };

/** "MARKET MAKERS" → "Market makers": the models' labels, in the page's sentence case. */
const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function Landing({ agents, models, demoSeed, build, proof }: { agents: number; models: ReadonlyArray<AgentModel & { count: number }>; demoSeed: number; build: { version: string; sha: string }; proof?: ReactNode }) {
  const first = MISSION_LIST[0];
  const terminal = `/terminal?scn=${FREE_PLAY.id}&seed=${demoSeed}`;
  return (
    <div className={styles.page} data-testid="landing">
      <header className={styles.masthead}>
        <Link className={styles.brand} href="/">
          MarketLab
        </Link>
        <nav className={styles.nav} aria-label="Sections">
          <a href="#missions">Missions</a>
          <a href="#proof">Proof</a>
          <a href={terminal} data-testid="nav-terminal">
            Pro terminal
          </a>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="pitch">
        {/* Wide: the headline alone on the left; the standfirst, the comparison and the actions beside it,
            top-aligned with the headline, so Figure 1 is on the first screen (D-108). Narrow: one column. */}
        <div className={styles.pitch}>
          <p className={styles.kicker}>An event-driven investing simulator</p>
          <div className={styles.pitchMain}>
            <h1 id="pitch" className={styles.headline}>
              Read the news. Value the stock. Trade the panic.
            </h1>
          </div>
          <div className={styles.pitchSide}>
            <p className={styles.standfirst} data-testid="hero-line">
              The market holds when a headline lands. You work out what the stock is now worth, then trade against {agents} simulated traders in a real order book. Then you get scored like an analyst.
            </p>
            <p className={styles.versus} data-testid="hero-versus">
              Paper trading replays prices that ignore you. Here, your orders move the price, and you commit to a value before the crowd reacts.
            </p>
            <p className={styles.actions}>
            <a className={styles.primary} href={`/mission/${first.id}`} data-testid="start-mission">
              Start the first mission
            </a>
            <a className={styles.textLink} href={terminal} data-testid="open-terminal">
              Open the Pro terminal
            </a>
            </p>
          </div>
        </div>
        <Figure seed={demoSeed} />
        {/* The market itself is a glass box: who the traders in Figure 1 are, and the published model behind each, one click away. */}
        <details className={styles.layer} data-testid="agents">
          <summary>
            <span className={styles.plus} aria-hidden />
            Who the {agents} traders are, and the published model behind each
          </summary>
          <ul className={styles.agents}>
            {models.map((m) => (
              <li key={m.type} data-type={m.type}>
                <span className={styles.agentHead}>
                  <b>{sentence(m.label)}</b> <span className={styles.mono}>{m.count}</span> · {m.plain}
                </span>
                <span>
                  {m.model}. <span className={styles.dim}>{m.citation}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className={styles.section} id="missions" aria-labelledby="missions-h">
        <h2 id="missions-h" className={styles.sectionTitle}>
          The missions
        </h2>
        <ul className={styles.missions} data-testid="missions">
          {MISSION_LIST.map((m) => (
            <li key={m.id}>
              <a className={styles.mission} href={`/mission/${m.id}`}>
                <span className={styles.missionMeta}>
                  {KIND[m.kind]} · {m.difficulty}
                </span>
                <span className={styles.missionTitle}>{m.title}</span>
                <span className={styles.missionFact}>{m.fact}</span>
                <span className={styles.missionLength}>About {Math.round(missionScenario(m).durationSec / 60)} minutes of market time</span>
              </a>
            </li>
          ))}
        </ul>
        {/* For classes, as the missions section's last word (D-108); #classes still lands here. */}
        <p className={styles.lead} id="classes" data-testid="classes">
          Send your class a mission link. Everyone gets the same market, so scores compare, and students paste their result from the debrief. Nothing to install; no accounts.
        </p>
      </section>

      {proof}

      <footer className={styles.footer}>
        <span>{agents} simulated traders · a real limit order book · deterministic replay. A simulated market: no real securities, no real money, not investment advice.</span>
        <span data-testid="build">
          v{build.version} · {build.sha} ·{" "}
          <a className={styles.textLink} href={terminal}>
            Pro terminal
          </a>
        </span>
      </footer>
    </div>
  );
}
