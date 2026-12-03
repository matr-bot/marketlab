import { WARMUP_TICKS } from "@/engine/demoMarket";
import { scenarioById, type Scenario } from "@/engine/scenarios";
import { normalizeMinus } from "@/lib/format";

// Missions (D-098): the event-driven investing layer on top of the scenarios. A scenario is the market
// (seed and scheduled headlines); a mission is the job a student does in it, the way an analyst would:
// read the news, decide what the stock is now worth, trade the gap between price and value, and get
// scored. Every headline's evidence is written so careful arithmetic gives exactly the fair-value change
// the engine applies (`missions.test.ts`): the answer is the scenario's own shock, never a second number.

/** The one company in MarketLab: fictional, like its ticker (D-041). It is deliberately not given a name. */
export const COMPANY = {
  ticker: "MLAB",
  description: "A fictional mid-cap industrial software company. Steady earnings, widely held by funds, trading at about 23 times expected earnings.",
  /** The valuation rule every mission uses: value moves one-for-one with expected earnings. */
  rule: "Hold the multiple constant: if expected earnings fall 4%, fair value falls 4%.",
} as const;

/** Evidence for one headline: what the student reads at the moment it lands. */
export interface MissionEvidence {
  /** The scenario headline's code, e.g. "FRAUD". */
  readonly code: string;
  /** Facts, one per line, written as an analyst's note. */
  readonly facts: readonly string[];
}

/**
 * An alternative-data clue (D-099): fictional, authored for the mission, never real data. It moves
 * nothing in the market; the page holds the market at its time and asks the student whether to trust it.
 */
export interface Clue {
  /** Seconds after the mission opens. */
  readonly atSec: number;
  /** What kind of data it is, e.g. "Satellite data". */
  readonly source: string;
  readonly text: string;
  /** The way it points for the next earnings print. */
  readonly points: "up" | "down";
}

/** event: value each headline. execution: work a large order. signal: alt-data clues, then an earnings print (D-099). */
export type MissionKind = "event" | "execution" | "signal";

export interface Mission {
  readonly id: string;
  readonly kind: MissionKind;
  readonly title: string;
  /** One concrete fact for the mission list, from the mission's own evidence, setup or clues (missions.test.ts). */
  readonly fact: string;
  readonly difficulty: "Intro" | "Core" | "Advanced";
  /** What the student is told before the market opens. */
  readonly setup: string;
  readonly objective: string;
  /** The scenario it runs on. */
  readonly scenarioId: string;
  /** Evidence per headline, in the order they land (event missions only). */
  readonly evidence: readonly MissionEvidence[];
  /** The lesson the debrief closes on. */
  readonly lesson: string;
  /** Signal missions: the clues, in time order, all before the earnings print. */
  readonly clues?: readonly Clue[];
  /** Signal missions: how positioning is scored. "result": by what the position earned; "restraint": by keeping it small, when the signals are mixed. */
  readonly positioning?: "result" | "restraint";
}

export const MISSIONS: readonly Mission[] = [
  {
    id: "fed-surprise",
    kind: "event",
    title: "Fed surprise",
    fact: "Rates rise +0.75 points against +0.25 expected.",
    difficulty: "Intro",
    setup: "The market is calm. The Fed decides on rates in thirty seconds. Everyone expects a quarter-point hike.",
    objective: "When the decision lands, estimate MLAB's new fair value, then trade the gap between price and value.",
    scenarioId: "rate-shock",
    evidence: [
      {
        code: "RATES",
        facts: ["Expected hike: +0.25 percentage points.", "Actual hike: +0.75 percentage points.", "Desk rule of thumb: every 0.25 point of surprise lowers MLAB's value by 1.5%."],
      },
    ],
    lesson: "Surprise, not news, moves value. The market had priced in +0.25; only the extra +0.50 mattered, and the panic that followed pushed the price further than the surprise justified.",
  },
  {
    id: "fraud",
    kind: "event",
    title: "Accounting fraud",
    fact: "EPS restated from $8.00 to $7.52.",
    difficulty: "Core",
    setup: "No warning. Twenty-five seconds in, the CEO is arrested and the auditors restate the books.",
    objective: "Work out what the restatement does to fair value, then decide: sell the news, or buy the panic?",
    scenarioId: "fraud",
    evidence: [{ code: "FRAUD", facts: ["Reported earnings per share: $8.00.", "Restated earnings per share: $7.52.", "The business itself is unchanged; assume the multiple holds."] }],
    lesson: "The restatement took 6% off fair value, but panic sellers and retreating market makers can take the price well past that. An investor with a number in hand can buy what forced sellers dump.",
  },
  {
    id: "earnings-miss",
    kind: "event",
    title: "Miss, then a guidance cut",
    fact: "EPS of $1.95 against $2.00, then guidance cut from $7.50 to $7.35.",
    difficulty: "Core",
    setup: "Quarterly results come out twenty seconds in. Management is on the call afterwards, and may say more.",
    objective: "Value each headline as it lands. Watch how the second one hits a market that has already moved.",
    scenarioId: "earnings-miss",
    evidence: [
      { code: "MISS", facts: ["Expected quarterly EPS: $2.00.", "Reported quarterly EPS: $1.95.", "The miss carries into the full-year estimate in proportion."] },
      { code: "CUT", facts: ["Full-year EPS estimate going into the call: $7.50.", "New company guidance: $7.35.", "Value the cut on its own, from where fair value stood just before it."] },
    ],
    lesson: "Bad news in sequence compounds. The second headline lands on a book that market makers have already thinned, so the same size of news can move the price more.",
  },
  {
    id: "whipsaw",
    kind: "event",
    title: "Downgrade, then a beat",
    fact: "The estimate cut from $8.00 to $7.72, then a beat that implies $8.07.",
    difficulty: "Advanced",
    setup: "An analyst publishes a downgrade twenty seconds in. Earnings are due two minutes later.",
    objective: "Value the downgrade, value the earnings, and position for the gap between price and value at each step.",
    scenarioId: "whipsaw",
    evidence: [
      { code: "DOWN", facts: ["The analyst cuts next year's EPS estimate from $8.00 to $7.72.", "No change to the company's own guidance."] },
      { code: "BEAT", facts: ["Earnings beat.", "Consensus after the downgrade: $7.72. New company guidance implies $8.07."] },
    ],
    lesson: "Overreaction is an opportunity only if you know the value. The downgrade's selling can overshoot; the beat lifts value above where it started. Traders who bought the overshoot can be paid twice.",
  },
  {
    id: "quiet-buy",
    kind: "execution",
    title: "Buy 50,000 quietly",
    fact: "50,000 shares to buy, with a few thousand on the book.",
    difficulty: "Core",
    setup: "Your portfolio manager wants 50,000 shares of MLAB. No news is scheduled. The book holds a few thousand shares near the price.",
    objective: "Buy all 50,000 shares at the lowest cost you can. Slice the order; use limit orders.",
    scenarioId: "quiet-buy",
    evidence: [],
    lesson: "A great idea can be ruined by execution. One large order walks up the book and pays every level; slicing over time lets liquidity refill between pieces.",
  },
  ...altDataVersions(),
];

/** Mission 6, "Alt-data edge" (D-099): three authored versions, each on its own seed, so a class shares one. */
function altDataVersions(): Mission[] {
  const trucks: Omit<Clue, "atSec"> = { source: "Satellite data", text: "Satellite counts of trucks at MLAB customers' factories up 8% vs last quarter.", points: "up" };
  const shared = {
    kind: "signal" as const,
    title: "Alt-data edge",
    fact: "3 clues before earnings at 2:00, and any of them can be wrong.",
    difficulty: "Advanced" as const,
    setup: "Earnings are due at 2:00. Before then, three pieces of alternative data arrive. The clues are fictional, written for this mission, and any of them can be wrong.",
    objective: "Decide which clues to trust, position before the print, then value the earnings when they land.",
  };
  const earn = (reported: string) => [{ code: "EARN", facts: ["Consensus quarterly EPS: $2.00.", `Reported quarterly EPS: ${reported}.`, "The quarter carries into the full-year estimate in proportion; assume the multiple holds."] }];
  return [
    {
      ...shared,
      id: "alt-data-1",
      scenarioId: "alt-data-1",
      evidence: earn("$2.10"),
      clues: [
        { ...trucks, atSec: 15 },
        { atSec: 45, source: "Job postings", text: "Job postings for MLAB implementation engineers up 30% this quarter.", points: "up" },
        { atSec: 75, source: "Flight tracking", text: "MLAB's corporate jet landed near a large customer's headquarters twice this month.", points: "up" },
      ],
      positioning: "result",
      lesson: "Every clue pointed the same way and the print confirmed them. They were still evidence, not proof: you were paid for the risk you took before the print, not for being certain.",
    },
    {
      ...shared,
      id: "alt-data-2",
      scenarioId: "alt-data-2",
      evidence: earn("$1.92"),
      clues: [
        { ...trucks, atSec: 15 },
        { atSec: 45, source: "Freight data", text: "Freight invoices show MLAB's component costs up 15% per unit.", points: "down" },
        { atSec: 75, source: "Card data", text: "Card data shows MLAB subscription renewals down 3% vs last quarter.", points: "down" },
      ],
      positioning: "result",
      lesson: "Two clues were right and one misled. Busier customer factories did not mean more profit for MLAB once its own costs rose. A signal is not proof: ask what each one actually measures.",
    },
    {
      ...shared,
      id: "alt-data-3",
      scenarioId: "alt-data-3",
      evidence: earn("$2.01"),
      clues: [
        { ...trucks, atSec: 15 },
        { atSec: 45, source: "Web traffic", text: "Web traffic to MLAB's customer portal down 6% vs last quarter.", points: "down" },
        { atSec: 75, source: "App data", text: "App logins by MLAB customers up 10% vs last quarter.", points: "up" },
      ],
      positioning: "restraint",
      lesson: "None of the signals carried through to earnings. When clues disagree, a small position is the honest one.",
    },
  ];
}

const BY_ID: ReadonlyMap<string, Mission> = new Map(MISSIONS.map((m) => [m.id, m]));

/** One entry per mission title: a mission with several versions is listed once, by its first version (D-099). */
export const MISSION_LIST: readonly Mission[] = MISSIONS.filter((m, i) => MISSIONS.findIndex((x) => x.title === m.title) === i);

/** The mission after this one in the list, skipping other versions of the same mission (wraps around). */
export function nextMission(m: Mission): Mission {
  const at = MISSION_LIST.findIndex((x) => x.title === m.title);
  return MISSION_LIST[(at + 1) % MISSION_LIST.length];
}

export function missionById(id: string): Mission | undefined {
  return BY_ID.get(id.trim().toLowerCase());
}

/** The mission's scenario. Every mission names one that exists (missions.test.ts). */
export function missionScenario(m: Mission): Scenario {
  const s = scenarioById(m.scenarioId);
  if (s === undefined) throw new Error(`mission ${m.id}: unknown scenario ${m.scenarioId}`);
  return s;
}

/**
 * Sim ms a scenario's market opens: the end of the warm-up, the same for every scenario and seed
 * (`missions.test.ts` pins it against the engine). The page needs it to hold before the first frame
 * arrives, so it is known here rather than read from a frame.
 */
export const MISSION_START_MS = WARMUP_TICKS * 100;

/** A scheduled headline of the mission, from the scenario's own calendar. */
export interface ScheduledHeadline {
  readonly code: string;
  readonly headline: string;
  /** Seconds after the mission opens. */
  readonly atSec: number;
  /** The fair-value change (fraction) the engine applies: the answer key. */
  readonly fairValuePct: number;
}

/**
 * The mission's headlines, in order, from the scenario's calendar (never from the frames). The page holds
 * the market before each one lands (D-098), so its text has to come from here: the headline is not in
 * any frame yet when the student is asked to value it.
 */
export function schedule(m: Mission): readonly ScheduledHeadline[] {
  return missionScenario(m).shocks.map((s) => ({ code: s.code, headline: s.headline, atSec: s.atSec, fairValuePct: s.shock.fairValuePct }));
}

/** Where the market holds in a mission, in time order: each clue (signal missions) and each headline to value. */
export type Stop = { readonly kind: "clue"; readonly index: number; readonly atSec: number } | { readonly kind: "headline"; readonly index: number; readonly atSec: number };

export function stops(m: Mission): readonly Stop[] {
  if (m.kind === "execution") return [];
  const clues: Stop[] = (m.clues ?? []).map((c, index) => ({ kind: "clue", index, atSec: c.atSec }));
  const headlines: Stop[] = schedule(m).map((h, index) => ({ kind: "headline", index, atSec: h.atSec }));
  return [...clues, ...headlines].sort((a, b) => a.atSec - b.atSec || (a.kind === "clue" ? -1 : 1));
}

/** A move of fair value at least this large (either way) counts as up or down; smaller is in line (D-099). */
export const DIRECTION_THRESHOLD = 0.01;

/** Which way an earnings print went: from the scenario's own shock, never typed by hand. */
export function printDirection(m: Mission): "up" | "down" | "flat" {
  const earn = schedule(m).at(-1);
  if (earn === undefined) return "flat";
  return earn.fairValuePct >= DIRECTION_THRESHOLD ? "up" : earn.fairValuePct <= -DIRECTION_THRESHOLD ? "down" : "flat";
}

/** Whether a clue turned out right: it pointed the way the print went. */
export function clueRight(m: Mission, clue: Clue): boolean {
  return clue.points === printDirection(m);
}

/**
 * A desk-chat line with fair value taken out, for the live mission feed. Fair value is the answer to
 * the student's valuation and the target of their trading, so it stays hidden until the debrief. (The
 * terminal's narrator states it, D-055: the terminal is a lab, not a test.) `missions.test.ts` runs every
 * mission's market and checks that no line it would show still states fair value.
 */
export function hideFairValue(text: string): string {
  return text
    .replace(/\s*(?:→|·)\s*fair value [+−-]?\d+(?:\.\d+)?%(?::.*)?$/, ".")
    .replace(/,\s*fair value \$?\d[\d,]*(?:\.\d+)?/g, "")
    .replace(/\.\.$/, ".")
    .trim();
}

/**
 * One line of the live mission feed (D-098). A headline reads as the news itself (`FRAUD · CEO arrested
 * for accounting fraud`); every other narrator line loses any fair-value figure.
 */
export function missionFeedLine(c: { readonly kind: string; readonly text: string; readonly time: number }, headlines: readonly { readonly code: string; readonly headline: string; readonly time: number }[]): string {
  if (c.kind === "headline") {
    const h = [...headlines].reverse().find((x) => x.time <= c.time && c.text.startsWith(`${x.code} `));
    if (h !== undefined) return `${h.code} · ${h.headline}`;
  }
  return hideFairValue(c.text);
}

/** The largest fair-value change a student can enter, in percent either way. */
export const ESTIMATE_LIMIT_PCT = 15;

/** A typed fair-value change in percent ("-6", "−6.0%", "+4.5"), or null when it is not a number within the limit. */
export function parseEstimate(text: string): number | null {
  const t = normalizeMinus(text).trim().replace(/%$/, "").replace(/^\+/, "").trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Math.abs(n) <= ESTIMATE_LIMIT_PCT ? n : null;
}
