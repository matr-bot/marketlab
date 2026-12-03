import { describe, expect, it } from "vitest";
import { MarketFeed, type FrameHeadline } from "@/engine/feed";
import type { ChatMessage } from "@/engine/narrator";
import { createScenarioMarket } from "@/engine/scenarios";
import { WARMUP_TICKS } from "@/engine/demoMarket";
import { clueRight, hideFairValue, MISSION_LIST, MISSION_START_MS, missionById, nextMission, printDirection, stops, missionFeedLine, MISSIONS, missionScenario, parseEstimate, schedule } from "./missions";

describe("missions (D-098)", () => {
  it("each runs on a real scenario, with unique ids", () => {
    expect(MISSIONS.map((m) => m.id)).toEqual(["fed-surprise", "fraud", "earnings-miss", "whipsaw", "quiet-buy", "alt-data-1", "alt-data-2", "alt-data-3"]);
    for (const m of MISSIONS) expect(missionScenario(m).id).toBe(m.scenarioId);
    expect(missionById(" FRAUD ")?.id).toBe("fraud");
    expect(missionById("nope")).toBeUndefined();
  });

  it("knows when every mission's market opens: the end of the warm-up, whatever the scenario", () => {
    for (const m of MISSIONS) {
      const s = missionScenario(m);
      expect(createScenarioMarket(s, s.seed).clock.now, m.id).toBe(MISSION_START_MS);
      expect(new MarketFeed(createScenarioMarket(s, s.seed), s.seed).frame().time, m.id).toBe(MISSION_START_MS);
    }
    expect(MISSION_START_MS).toBe(WARMUP_TICKS * 100);
  }, 30_000); // warms up every mission's market twice: passes alone, but ran past 5 s beside the other files

  it("lists a mission with versions once, and its next mission is never another version of it", () => {
    expect(MISSION_LIST.map((m) => m.id)).toEqual(["fed-surprise", "fraud", "earnings-miss", "whipsaw", "quiet-buy", "alt-data-1"]);
    for (const m of MISSIONS) expect(nextMission(m).title, m.id).not.toBe(m.title);
    expect(nextMission(missionById("alt-data-2")!).id).toBe("fed-surprise");
  });

  it("gives evidence for every headline of an event mission, in the order they land; the execution mission has none", () => {
    for (const m of MISSIONS) {
      if (m.kind !== "execution") expect(m.evidence.map((e) => e.code)).toEqual(schedule(m).map((h) => h.code));
      else expect([m.evidence, schedule(m)]).toEqual([[], []]);
    }
  });

  it("has evidence whose arithmetic gives the engine's own fair-value change, to within 0.0001 (BEAT: 0.0005)", () => {
    // Each figure is the arithmetic a student does with the mission's facts (the numbers in the facts).
    const fromEvidence: Record<string, number[]> = {
      "fed-surprise": [-((0.75 - 0.25) / 0.25) * 0.015],
      fraud: [7.52 / 8 - 1],
      "earnings-miss": [1.95 / 2 - 1, 7.35 / 7.5 - 1],
      whipsaw: [7.72 / 8 - 1, 8.07 / 7.72 - 1],
      "alt-data-1": [2.1 / 2 - 1],
      "alt-data-2": [1.92 / 2 - 1],
      "alt-data-3": [2.01 / 2 - 1],
    };
    expect(Object.keys(fromEvidence).sort()).toEqual(MISSIONS.filter((m) => m.kind !== "execution").map((m) => m.id).sort());
    for (const [id, expected] of Object.entries(fromEvidence)) {
      const actual = schedule(missionById(id)!).map((h) => h.fairValuePct);
      expect(actual).toHaveLength(expected.length);
      // BEAT alone: $7.72 → $8.07 is +4.53% against the engine's +4.5%. The student compares against the
      // consensus they just saw, in whole cents; the score stays against the engine's +4.5% (D-098).
      const tolerance = (code: string) => (code === "BEAT" ? 0.0005 : 0.0001);
      const codes = schedule(missionById(id)!).map((h) => h.code);
      expected.forEach((x, i) => expect(Math.abs(x - actual[i]), `${id} #${i}: evidence ${x}, engine ${actual[i]}`).toBeLessThan(tolerance(codes[i])));
    }
  });

  it("lists each mission with one fact whose every number comes from its own evidence, setup or clues (D-106)", () => {
    for (const m of MISSIONS) {
      const source = [m.setup, ...m.evidence.flatMap((e) => e.facts), ...(m.clues ?? []).map((c) => c.text)].join(" ");
      const counts = m.clues === undefined ? [] : [String(m.clues.length)];
      const numbers = m.fact.match(/\d[\d,.:]*\d|\d/g) ?? [];
      expect(numbers.length, m.id).toBeGreaterThan(0);
      for (const n of numbers) expect(source.includes(n) || counts.includes(n), `${m.id}: ${n}`).toBe(true);
    }
  });

  it("states the numbers it uses in its facts (the arithmetic above is not invented)", () => {
    const text = (id: string) => missionById(id)!.evidence.flatMap((e) => e.facts).join(" ");
    for (const n of ["+0.25", "+0.75", "1.5%"]) expect(text("fed-surprise")).toContain(n);
    for (const n of ["$8.00", "$7.52"]) expect(text("fraud")).toContain(n);
    for (const n of ["$2.00", "$1.95", "$7.50", "$7.35"]) expect(text("earnings-miss")).toContain(n);
    for (const n of ["$8.00", "$7.72", "$8.07"]) expect(text("whipsaw")).toContain(n);
    for (const [id, eps] of [["alt-data-1", "$2.10"], ["alt-data-2", "$1.92"], ["alt-data-3", "$2.01"]]) for (const n of ["$2.00", eps]) expect(text(id)).toContain(n);
  });
});

describe("Alt-data edge: three authored versions (D-099)", () => {
  const versions = ["alt-data-1", "alt-data-2", "alt-data-3"].map((id) => missionById(id)!);

  it("each version has its own seed, three fictional clues before the print, and the market holds at each in time order", () => {
    expect(new Set(versions.map((m) => missionScenario(m).seed)).size).toBe(3);
    for (const m of versions) {
      expect(m.kind).toBe("signal");
      const earn = schedule(m);
      expect(earn.map((h) => [h.code, h.atSec])).toEqual([["EARN", 120]]);
      expect(m.clues!.map((c) => c.atSec)).toEqual([15, 45, 75]);
      expect(stops(m).map((s) => `${s.kind}@${s.atSec}`)).toEqual(["clue@15", "clue@45", "clue@75", "headline@120"]);
      expect(m.setup).toContain("fictional");
      expect(m.setup).toContain("can be wrong");
      expect(missionScenario(m).listed).toBe(false);
    }
  });

  it("is right, misleading or mixed as authored: judged against the print's own direction, not a typed answer", () => {
    const right = (m: (typeof versions)[number]) => m.clues!.map((c) => clueRight(m, c));
    expect(versions.map(printDirection)).toEqual(["up", "down", "flat"]);
    expect(right(versions[0])).toEqual([true, true, true]); // (a) all right
    expect(right(versions[1]).filter((r) => !r)).toHaveLength(1); // (b) exactly one misleads…
    expect(versions[1].clues![right(versions[1]).indexOf(false)].text).toContain("trucks"); // …the busy factories
    expect(right(versions[2])).toEqual([false, false, false]); // (c) none carried through…
    expect(new Set(versions[2].clues!.map((c) => c.points))).toEqual(new Set(["up", "down"])); // …and they disagreed
    expect(versions.map((m) => m.positioning)).toEqual(["result", "result", "restraint"]);
  });
});

describe("the live mission feed never states fair value (D-098)", () => {
  it("hides it in every line each mission's own market produces on its seed", () => {
    for (const m of MISSIONS) {
      const scenario = missionScenario(m);
      const feed = new MarketFeed(createScenarioMarket(scenario, scenario.seed), scenario.seed);
      const chat: ChatMessage[] = [];
      const headlines: FrameHeadline[] = [];
      for (let t = 0; t < scenario.durationSec * 10; t += 50) {
        feed.advance(50);
        const f = feed.frame();
        chat.push(...f.chat);
        headlines.push(...f.headlines);
      }
      expect(headlines.map((h) => h.code), m.id).toEqual(schedule(m).map((h) => h.code));
      const fairDollars = [...new Set(feed.sim.shocks.flatMap((s) => [s.fairValueAfter, s.fairValueBefore]))].map((c) => (c / 100).toFixed(2));
      const lines = chat.map((c) => missionFeedLine(c, headlines));
      expect(chat.length, m.id).toBeGreaterThan(0);
      // Not vacuous: the narrator's own lines do state fair value in every event mission.
      if (m.kind === "event") expect(chat.some((c) => /fair value/.test(c.text)), m.id).toBe(true);
      for (const line of lines) {
        expect(line, m.id).not.toMatch(/fair value|price MLAB at/i);
        for (const d of fairDollars) expect(line, m.id).not.toContain(d);
      }
      // A headline reads as the news itself.
      for (const h of schedule(m)) expect(lines, m.id).toContain(`${h.code} · ${h.headline}`);
    }
  }, 60_000);

  it("strips the figure and leaves the rest of a line as it was", () => {
    expect(hideFairValue("Value traders bought the overshoot: MLAB back to $175.47, fair value $175.90.")).toBe("Value traders bought the overshoot: MLAB back to $175.47.");
    expect(hideFairValue("Panic selling has started: 2 of 20 panic sellers triggered.")).toBe("Panic selling has started: 2 of 20 panic sellers triggered.");
  });
});

describe("parseEstimate (D-098)", () => {
  it("reads a signed percent, with or without the sign and the % mark, within ±15", () => {
    expect(["-6", "−6.0%", "+4.5", " 0 ", "15", "-15.0"].map(parseEstimate)).toEqual([-6, -6, 4.5, 0, 15, -15]);
    expect(["", "abc", "15.1", "-16", "1e1", "6-", "--6", "Infinity"].map(parseEstimate)).toEqual([null, null, null, null, null, null, null, null]);
  });

  it("reads the display minus (−) and the hyphen the same (D-104)", () => {
    expect(parseEstimate("−6")).toBe(parseEstimate("-6"));
    expect(parseEstimate("−6")).toBe(-6);
    expect(["−4.5%", "-4.5%", "–4.5"].map(parseEstimate)).toEqual([-4.5, -4.5, -4.5]);
    expect(parseEstimate("−−6")).toBeNull();
  });
});
