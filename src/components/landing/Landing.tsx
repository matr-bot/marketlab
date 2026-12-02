import Link from "next/link";
import type { ReactNode } from "react";
import { FREE_PLAY } from "@/engine/scenarios";
import { MISSION_LIST, type Mission } from "@/lib/missions";
import type { AgentModel } from "@/lib/models";
import { Figure } from "./Figure";
import styles from "./landing.module.css";

// The landing page (D-100, design v2 step C): financial press on paper. One idea, said once: an
// event-driven investing simulator. Read the news, value the stock, trade the panic, get scored. Figure 1
// is the real engine replaying the rate shock, price against fair value. The missions are the product; the
// Pro terminal and the generated proof are one click away. No stat is typed by hand (D-085): the crowd,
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
          <a href="#how">How it works</a>
          <a href="#missions">Missions</a>
          <a href="#classes">For classes</a>
          <a href="#proof">Proof</a>
          <a href={terminal} data-testid="nav-terminal">
            Pro terminal
          </a>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="pitch">
        <div className={styles.pitch}>
          <p className={styles.kicker}>An event-driven investing simulator</p>
          <h1 id="pitch" className={styles.headline}>
            Read the news. Value the stock. Trade the panic.
          </h1>
          <p className={styles.standfirst} data-testid="hero-line">
            The market holds when a headline lands. You work out what the stock is now worth, then trade against {agents} simulated traders in a real order book, where your own orders move the price. Then you get scored like an analyst.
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
        <Figure seed={demoSeed} />
        {/* The market itself is a glass box (D-083): who the traders in Figure 1 are, and the published model behind each, one click away. */}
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

      <section className={styles.section} id="how" aria-labelledby="how-h">
        <h2 id="how-h" className={styles.sectionTitle}>
          How a mission works
        </h2>
        <div className={styles.columns3} data-testid="how">
          <div>
            <h3 className={styles.columnTitle}>Value it</h3>
            <p>The market holds before the headline lands, so nobody has traded on it yet. You read the evidence an analyst would have, such as restated earnings, a rate surprise or new guidance, and set your fair value.</p>
          </div>
          <div>
            <h3 className={styles.columnTitle}>Trade it</h3>
            <p>The crowd reacts. Panic sellers overshoot, market makers pull back, value traders buy the gap. Buy below your value and sell above it; a large order walks the book and costs you.</p>
          </div>
          <div>
            <h3 className={styles.columnTitle}>Debrief</h3>
            <p>The real fair value is drawn beside the price, so the overreaction is the gap between two lines. You are scored on your valuation, your trading against value, and what your orders cost.</p>
          </div>
        </div>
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
                <span className={styles.missionTag}>{m.tagline}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="why-h">
        <h2 id="why-h" className={styles.sectionTitle}>
          Why it isn&apos;t a chatbot or paper trading
        </h2>
        <div className={styles.columns3}>
          <div>
            <h3 className={styles.columnTitle}>Your orders move the price</h3>
            <p>Paper trading replays prices that ignore you. Here every order goes through a real limit order book: sell into a panic and you push the price down yourself.</p>
          </div>
          <div>
            <h3 className={styles.columnTitle}>You value the news first</h3>
            <p>A chatbot can explain a panic after the fact. Here the market holds on the headline, you commit to a number, and only then do you see the crowd react and the true fair value.</p>
          </div>
          <div>
            <h3 className={styles.columnTitle}>Every move is explained</h3>
            <p>Each fill records who traded. The debrief says how many shares the panic sellers dumped and how many the value traders bought, computed from the fill log, not written by an AI.</p>
          </div>
        </div>
      </section>

      <section className={styles.section} id="classes" aria-labelledby="classes-h">
        <h2 id="classes-h" className={styles.sectionTitle}>
          For classes and investment clubs
        </h2>
        <div className={styles.classes}>
          <p className={styles.lead}>Assign a mission with a link. Every student who opens it gets the same market, with the same headlines at the same moments, so their scores are comparable. They copy their scored result for you from the debrief.</p>
          <ul className={styles.checks}>
            <li>No accounts and no installs: it runs in the browser.</li>
            <li>The same seeded market for the whole class.</li>
            <li>Scores for valuation, trading against value and execution.</li>
            <li>The Pro terminal for open labs: order book, tape, plain-English strategies and their Python.</li>
          </ul>
        </div>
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
