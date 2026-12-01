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
- Light page: bg #F3EFE7, ink #141414, rules in #D8D2C6. Newsreader headline ~56px, tracking -2%, sentence case.
- The dark replay (chart + WHO + replay log) sits on the page as a framed object with a thin ink border, like a figure in a newspaper, with a caption line in Plex Sans ("Figure 1 — Rate shock, seed 187, replayed live").
- Sections as newspaper columns on a 12-col grid, 96px section gaps, thin rules between sections. Agent table and proof in Plex Mono figures.
- One 300ms fade on hero load. No scroll reveals.

STEP D — States
- Loading: "Starting 77 agents…" with live count. Empty: one quiet sentence (no "—"). Worker crash: named error + Restart. AI interpreting: inline "Reading…". Test each state.

Type scale: 56 / 22 / 13 / 11 on the landing; 22 (last price) / 13 / 11 in the terminal. Nothing in between.
Motion: tick flash 150ms, drawer 120ms ease-out, slight background lift on hover. Nothing else moves.

---

## How it maps to the decision log

- D-094 and D-095: step A's fonts and tokens, and step B.
- D-096: the rest of step A. Labels, buttons and panel names move to Plex Sans in sentence case; the
  function code stays as a gray mono hint (D-094).
- D-097: step D (states).
- D-098: the missions, ported onto design v2 (the event-driven direction, decided 2026-12-01).
- D-099: step C, the landing as financial press, written for the event-driven pitch, with a missions
  section that links to the real mission pages.

Reordered on 2026-12-01 (it was C then D, then the missions) so the landing is built once, after the
missions exist.
