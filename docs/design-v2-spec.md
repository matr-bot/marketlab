# Design v2 spec (approved 2026-11-18)

The approved spec, verbatim. Where the build deliberately differs (the four changes approved with it, and
the gutter contrast measured at 1:1), the decision records it: D-094 (tokens, fonts, ink primary on the
landing, instant drawer, function codes as gray hints, Plex Mono numbers) and D-095 (surface values).
The decision log wins where the two disagree.

---

STEP A — Type + tokens
- Self-host IBM Plex Sans (UI), IBM Plex Mono (numbers only, tnum + slashed zero), Newsreader (landing display only). Remove JetBrains Mono.
- Labels/buttons/panel names → Plex Sans, sentence case, 11–13px. No ALL-CAPS mono labels anywhere except ticker symbol MLAB. Update the abbreviation test to allow sentence-case labels.
- Tokens: surface #0C0C0D, gutter #000 (2px), up #3FA36B, down #D9534F; amber only for SEND + 2px focus/active line.

STEP B — De-box the terminal
- Remove all panel border boxes; separate panels by 2px black gutters and tonal surfaces.
- Remove panel header bars; panel name = small gray sans label on the surface; meta right-aligned same line.
- Chart: borderless, edge to edge, no vertical gridlines, OHLC readout overlaid top-left.
- Active panel: 2px amber top line only.
- Segmented controls (speeds, BUY/SELL, MKT/LMT, workspace tabs, ticket tabs): no borders; active = tonal fill (#1C1C1E) + white text.
- Qty presets and secondary actions: plain text buttons; hover = tonal fill.

STEP C — Landing as financial press
- Light page: bg #F3EFE7, ink #141414, rules in #D8D2C6. Newsreader headline 48px (56px until D-108), tracking -2%, sentence case.
- The dark replay (chart + WHO + replay log) sits on the page as a framed object with a thin ink border, like a figure in a newspaper, with a caption line in Plex Sans ("Figure 1 — Rate shock, seed 187, replayed live").
- Sections as newspaper columns on a 12-col grid, 96px section gaps, thin rules between sections. Agent table and proof in Plex Mono figures.
- One 300ms fade on hero load. No scroll reveals.

STEP D — States
- Loading: "Starting 77 agents…" with live count. Empty: one quiet sentence (no "—"). Worker crash: named error + Restart. AI interpreting: inline "Reading…". Test each state.

Type scale: 48 / 22 / 13 / 11 on the landing (the headline was 56; 48 since D-108, so Figure 1 is on a 1280×720 first
screen); 22 (last price) / 13 / 11 in the terminal; the mission debrief's grade keeps 56. Nothing in between.
Motion: tick flash 150ms, drawer 120ms ease-out, slight background lift on hover. Nothing else moves.

---

## How it maps to the decision log

- D-094 and D-095: step A's fonts and tokens, and step B.
- D-096: the rest of step A. Labels, buttons and panel names move to Plex Sans in sentence case; the
  function code stays as a gray mono hint (D-094).
- D-097: step D (states).
- D-098: the missions, ported onto design v2 (the event-driven direction, decided 2026-12-01).
- D-099: Mission 6, "Alt-data edge" (below).
- D-100: step C, the landing as financial press, written for the event-driven pitch, with a missions
  section that links to the real mission pages (done). Design v2 is complete.

Reordered on 2026-12-01 (it was C then D, then the missions) so the landing is built once, after the
missions exist. Mission 6 was added the same day as D-099, which moved the landing to D-100.

## Mission 6, "Alt-data edge" (D-099, built 2026-12-01: authored variants, data only; see the decision log)

**The idea.** Before an earnings headline, alternative-data clues land during the session, for example
"Parking-lot counts at MLAB sites up 8% vs last quarter" or "MLAB's corporate jet landed near a
competitor's HQ". The student decides whether to take a position before earnings. The earnings headline
then lands with its real fair-value change, and the debrief shows whether each clue was right. Not every
clue is: some missions or seeds have a clue that misleads, so the lesson is "a signal, not proof". The
clues are authored scenario data, fictional like MLAB, never real data.

**What it would need:**
- *Clues as scenario data.* Each clue has a time, its text, and the direction it points (up or down).
  - If clues do not move the market, they are mission data the page shows at their time. The worker
    hold from D-098 (`holdAt`) can stop on each one, so no engine change is needed.
  - Use the narrator's headline path only if a clue should appear in DESK. It must not be logged as a
    shock: a zero shock would still print "fair value +0.0%" and open a P&L window.
- *Misleading clues across seeds.* With a fixed seed and a fixed earnings shock, a clue's correctness
  is fixed too, so "some seeds mislead" needs one of two things:
  - **(a) Authored outcomes.** Author several variants (seed → earnings shock and clue set). This is a
    scenario-data change only.
  - **(b) A drawn outcome.** Draw the earnings shock's sign and size from its own seeded random stream
    (`scenario/earnings`), so the same seed always gives the same outcome. This is a scenario-engine
    change. It needs determinism tests, and the determinism pins must stay identical for every
    existing scenario.

  The debrief then compares each clue's direction with the realized change.
- *Optional realism.* To make informed traders act on a true clue before earnings (a drift), value
  traders would need a partial, early move in fair value: a small pre-announcement shock in the
  fundamental. That is an engine change, kept off by default.
- *Scoring.* A new part, "Positioning": the pre-earnings position's P&L marked to fair value after the
  headline, alongside a call per clue (did the student trust the right ones?). This goes in
  `missionScore.ts`, with unit tests.
- *Honesty.* The brief and the debrief say the clues are fictional and authored, and that a clue can be
  wrong.
