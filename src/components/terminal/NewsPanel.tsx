"use client";

import type { Scenario } from "@/engine/scenarios";
import { LISTED_SCENARIOS } from "@/engine/scenarios";
import type { AgentType } from "@/engine/types";
import { formatDollars, formatElapsed, formatPercent, formatPrice, formatQty, formatBps } from "@/lib/format";
import { fairValueChange, releaseLine, releaseValue } from "@/engine/economicReleases";
import { formatSimTime } from "@/engine/simClock";
import { scenarioProgress, type HeadlineState, type MarketState } from "@/lib/marketState";
import { Explain } from "./Learn";
import styles from "./terminal.module.css";

const TYPE_LABELS: Partial<Record<AgentType, string>> = {
  marketMaker: "Market makers",
  noise: "Noise traders",
  value: "Value traders",
  panic: "Panic sellers",
  user: "You",
};
const TYPE_ORDER: readonly AgentType[] = ["marketMaker", "value", "panic", "noise", "user"];

/** The first-minute P&L of the newest headline that has one, by trader type. */
function latestImpact(headlines: readonly HeadlineState[]): HeadlineState | null {
  for (let i = headlines.length - 1; i >= 0; i--) if (headlines[i].pnlByType !== null) return headlines[i];
  return null;
}

/**
 * NEWS: the scenario and its headlines. Headlines are typed in the command bar, and the AI's
 * parameters are checked and edited in the NEWS strip under it (D-052); this panel is the record.
 * The brief and task say what the situation is and what to do; the numbers underneath (price since the open, progress on the target, who made and lost money
 * in the minute after each headline) come from the engine, so they are the debrief.
 */
export function NewsPanel({ scenario, market, onCommand }: { scenario: Scenario; market: MarketState; onCommand: (text: string) => void }) {
  const p = scenarioProgress(market, scenario);
  const headlines = [...market.headlines].reverse().slice(0, 4);
  const impact = latestImpact(market.headlines);
  const pnl = impact?.pnlByType ?? null;
  const done = p.elapsedSec >= scenario.durationSec;
  const mm = pnl?.marketMaker;
  const informed = pnl?.value;
  const releaseHeadline = headlines.find((h) => h.release !== undefined);
  const scheduled = scenario.shocks.filter((s) => s.release !== undefined);
  return (
    <div className={styles.newsWrap} data-testid="news-panel">
      {/* Pinned: what the scenario is, how far along, and the target if it has one, always visible (QA #6). */}
      <div className={styles.newsPinned}>
        <div className={styles.scnHead}>
          <span className={styles.scnTitle} data-testid="scenario-title">
            {scenario.title}
          </span>
          <span className={styles.dim} title="Time since the scenario opened, of the suggested time.">
            {formatElapsed(p.elapsedSec)} / {formatElapsed(scenario.durationSec)}
            {done ? " · time" : ""}
          </span>
        </div>
        <div className={styles.progress} aria-hidden>
          <div className={styles.progressBar} style={{ width: `${Math.min(100, (100 * p.elapsedSec) / scenario.durationSec)}%` }} />
        </div>
        {p.target !== null && (
          <div className={styles.statRow} data-testid="scenario-target">
            <span>
              <span className={styles.label}>Target</span> {p.target.side} {formatQty(p.target.qty)}
            </span>
            <span>
              <span className={styles.label}>Done</span> {formatQty(p.target.filled)}
            </span>
            <span>
              <span className={styles.label}>Left</span> {formatQty(p.target.remaining)}
            </span>
            <span title="Your slippage across all your orders, in basis points of their value.">
              <span className={styles.label}>Slippage</span> {formatBps(p.target.slippageBps)} <span className={styles.label}>bps</span>
            </span>
          </div>
        )}
      </div>
      <div className={styles.newsScroll}>
        <p className={styles.para}>
          <span className={styles.label}>Task </span>
          {scenario.task}
        </p>
        <Explain id="news.brief">
          <p className={styles.para}>{scenario.brief}</p>
        </Explain>
        <Explain id="news.teaches">
          <span className={styles.label}>Teaches </span>
          {scenario.teaches}
        </Explain>

        <div className={styles.statRow} data-testid="scenario-stats">
          <span title="The last trade price when the scenario opened.">
            <span className={styles.label}>Open</span> {p.open === null ? "—" : formatPrice(p.open)}
          </span>
          <span>
            <span className={styles.label}>Last</span> {p.last === null ? "—" : formatPrice(p.last)}
          </span>
          <span>
            <span className={styles.label}>Change</span> {p.open === null || p.last === null ? "—" : formatPercent(p.last - p.open, p.open)}
          </span>
          <span>
            <span className={styles.label}>Low</span> {p.low === null ? "—" : formatPrice(p.low)}
          </span>
          <span>
            <span className={styles.label}>High</span> {p.high === null ? "—" : formatPrice(p.high)}
          </span>
        </div>

        {scheduled.length > 0 && <div className={styles.releaseCalendar} data-testid="release-calendar">
          <div className={styles.sectionHead}>Hypothetical release calendar</div>
          {scheduled.map((s) => {
            const at = market.startTime + s.atSec * 1_000;
            const landed = market.headlines.some((h) => h.time >= at && h.code === s.code && h.release !== undefined);
            return <div key={`${s.code}-${s.atSec}`} className={styles.releaseRow} data-indicator={s.code} data-state={landed ? "released" : "upcoming"}>
              <span>{formatSimTime(at).slice(0, 8)}</span>
              <span>{s.code}</span>
              <span>Forecast {releaseValue(s.release!.indicator, s.release!.forecast)}</span>
              <span>{landed ? "Released" : `in ${formatElapsed(Math.ceil((at - market.frame.time) / 1000))}`}</span>
            </div>;
          })}
        </div>}

        {releaseHeadline?.release !== undefined && <div className={styles.releaseCard} data-testid="release-card" data-indicator={releaseHeadline.release.indicator}>
          <div className={styles.sectionHead}>Hypothetical release · {releaseHeadline.release.indicator}</div>
          <p>{releaseLine(releaseHeadline.release)}</p>
          <p>Fair value {fairValueChange(releaseHeadline.fairValuePct)} · {releaseHeadline.reaction === null ? "30 s reaction pending" : releaseHeadline.reaction.pricePct === null ? "no post-release trades in 30 s" : `peak ${releaseHeadline.reaction.peakPct! > 0 ? "+" : ""}${releaseHeadline.reaction.peakPct!.toFixed(2)}% · at 30 s ${releaseHeadline.reaction.pricePct > 0 ? "+" : ""}${releaseHeadline.reaction.pricePct.toFixed(2)}%${releaseHeadline.reaction.overshoot ? " (overshoot)" : ""}`}</p>
          <p>Panic {releaseHeadline.release.shock.panicSensitivity.toFixed(2)}× · volatility {releaseHeadline.release.shock.volatilityMultiplier.toFixed(2)}× · liquidity {releaseHeadline.release.shock.liquidityMultiplier.toFixed(2)}×</p>
          <Explain id="news.release" />
        </div>}


        <div className={styles.sectionHead}>Headlines</div>
        {headlines.length === 0 ? (
          <>
            <p className={styles.dim}>No headlines yet.</p>
            {scenario.shocks.length === 0 && <Explain id="news.noHeadlines" />}
          </>
        ) : (
          headlines.map((h) => (
            <div key={h.seq} className={styles.headlineRow} data-testid="headline-row">
              <span className={styles.dim}>{formatElapsed((h.time - market.startTime) / 1000)}</span>
              <span className={styles.headlineCode}>{h.code}</span>
              <span className={styles.headlineText}>{h.headline}</span>
              <span title="The jump in what the stock is worth.">FV {h.fairValuePct > 0 ? "+" : ""}{(h.fairValuePct * 100).toFixed(1)}%</span>
            </div>
          ))
        )}

        {pnl !== null && impact !== null && (
          <div data-testid="impact">
            <div className={styles.sectionHead} title="Change in cash + shares × mid for each kind of trader in the 60 seconds after the headline.">
              Who made or lost money · 60 s after {impact.code}
            </div>
            {TYPE_ORDER.filter((t) => pnl[t] !== undefined && (t !== "user" || pnl[t] !== 0)).map((t) => (
              <div key={t} className={styles.impactRow}>
                <span>{TYPE_LABELS[t]}</span>
                <span>{formatDollars(pnl[t]!, true)}</span>
              </div>
            ))}
            {mm !== undefined && informed !== undefined && mm < 0 && informed > 0 && (
              <Explain id="news.adverse" />
            )}
          </div>
        )}

        {/* Last, so the brief and task get the room on a short screen; SCN <name> does the same from the keyboard. */}
        <div className={styles.sectionHead}>Scenarios · SCN &lt;name&gt;</div>
        <div className={styles.scnPicker} role="group" aria-label="Scenarios">
          {LISTED_SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`${styles.chip} ${s.id === scenario.id ? styles.segOn : ""}`}
              aria-pressed={s.id === scenario.id}
              data-testid={`scn-${s.id}`}
              title={`${s.title}. ${s.brief}`}
              onClick={() => onCommand(`SCN ${s.id}`)}
            >
              {s.id}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
