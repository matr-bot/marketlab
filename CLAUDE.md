<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


# MarketLab — Project Guide for Claude Code

## Repo layout (paths used in this guide)
- `/engine` in this guide = `src/engine/` (enforced by ESLint: no React/Next/DOM/UI imports)
- `/lib` = `src/lib/` (e.g. `src/lib/schemas.ts`)
- `/data` = `data/` at the repo root
- Commands: `npm run dev`, `npm test`, `npm run lint`, `npm run typecheck`,
  `npm run test:mutation` (Stryker), `npm run test:e2e` (Playwright, after `npm run build`),
  `npm run bench`

## What this is
MarketLab is an event-driven investing simulator (D-098): read the news, value the stock, and trade
the panic in a live market where your own orders move the price. A crowd of simulated traders
trades in a real limit order book. Prices are NOT scripted or drawn by a formula — they emerge from
agents trading.

The product is the **missions** (`/mission/<id>`): the market holds before each headline, the
student sets a fair value from the evidence an analyst would have, trades the gap between price
and value against the crowd, and gets a debrief that scores valuation, trading against value and
execution, then reveals fair value beside the price. The full **Pro terminal** (`/terminal`) stays
one click away for open labs.

In the Pro terminal, users can:
1. Type any news headline ("Fed surprise hike 75bps") → AI converts it into structured parameter
   changes → agents react → the market moves.
2. Describe a trading strategy in plain English → AI converts it into a validated rule spec →
   it trades live as an agent in the order book, with real slippage and a P&L.
3. Trade manually (buy/sell buttons) against the crowd.
4. Reveal the "glass box": the same strategy shown as English → rules → formulas → Python.
5. Rerun the same scenario with one variable changed ("what if market makers stayed liquid?").

It is a teaching/experimentation tool. It does NOT predict real markets and does NOT trade real
money.

## Product promise
"Trade the news before the crowd does." Users should feel: "this is how an analyst at an
event-driven fund actually thinks: what is it worth, how far did the crowd overshoot, and what
did my own trading cost?"

Founder story for the pitch: an accounting student who wants to work at a hedge fund found
nothing that taught how markets actually work, so he built the market itself and made it teach.

## Positioning
- Target user: college finance/economics professors, trading labs, investment clubs, and
  students preparing for investing careers (event-driven funds, research, trading). (Say "college
  students", never "kids".)
- Event-driven investing, taught by doing (D-098): each mission is a real kind of market event
  (a Fed surprise, an accounting fraud, a miss and a guidance cut, a downgrade then a beat, a large
  order to execute quietly). Missions are seeded, so a whole class gets the same market and
  comparable scores; they double as ready-made assignments.
- Pitch line: "Investing is taught with finished charts. Paper trading replays prices that ignore
  you; a chatbot can explain a panic but cannot put you inside one. MarketLab makes you value the
  news while it lands, then trade against a crowd your own orders move."
- Differentiators vs paper trading, chatbots and backtesters: (1) the user's own orders move the
  price (market impact), (2) the market holds on the headline so the student values it before the
  crowd reacts, then reveals the true fair value, (3) every move is explained from logged fills
  (who sold, who bought), (4) glass-box teaching of rules, formulas and code in the Pro terminal.

## Contest context
Busch School AI Vibe Coding Contest ("How Crazy Can You Get?"). Judges are software engineers:
correctness, robustness and clear architecture matter more than feature count. Anything shown on
screen must be true to what the engine actually did.

## The 90-second demo story (everything serves this; D-100)
1. 0–15 s · PITCH — the landing: "Read the news. Value the stock. Trade the panic." Figure 1 replays
   the rate shock from the real engine, the price overshooting the fair-value line.
2. 15–45 s · FRAUD MISSION — the market holds one tick before "CEO arrested for accounting fraud";
   the student works the evidence ($8.00 → $7.52), estimates −6%, resumes, and buys the panic.
3. 45–65 s · DEBRIEF — the reveal: the fair-value line beside the price, the overshoot below it, who
   dumped and who bought, and the grade.
4. 65–80 s · ALT-DATA, VERSION 2 — the trucks clue says up, the print misses; the clue check marks it
   misleading: a signal, not proof.
5. 80–90 s · PRO TERMINAL — one click to the full terminal, and one generated proof line (tests passed,
   from proof.json).

## Non-goals (do not build unless explicitly asked)
- Real-money trading, brokerage connections, live market data dependencies
- User accounts / login, multiplayer, mobile-first layout
- Full options market or implied-volatility surface (stretch at most: simple option pricing)

## Design System (professional terminal; the UI overhaul, D-068 onward)
This section is the spec. It replaces the earlier amber-label design. The overhaul ships in steps
(✅ = shipped):

| Step | What ships |
| --- | --- |
| 1 ✅ | Color tokens (one file), amber in three places only, PAUSED badge (D-068) |
| 2 ✅ | Type hierarchy; panel numbers dropped (D-070) |
| 2b ✅ | Code-only panel titles, no panel scrollbars or fades, BOOK without SIDE, GP active (D-071) |
| 3 ✅ | Learn mode (`?learn=1`), abbreviation dictionary; ticker crawl, hint text and default-view sentences removed (D-072) |
| 4a ✅ | Status strip + playback + SESSION popover (D-073) |
| 4b ✅ | 65-35 grid + two-pane drawer, auto-open rules, playback trimmed (D-074) |
| 4c ✅ | Ticket tabs ORDER / FILLS (EXR) / OPEN, every code routed (D-075) |
| 5 ✅ | Panel content: WHO fixed table with NET, FILLS totals, no overflowing text (D-076) |
| 5b ✅ | Compact DESK drawer for shocks, DESK newest on top, chart ≥ 60% of its column (D-077) |
| 5.5a ✅ | JetBrains Mono (tnum, zero), big figure, 150ms tick flash only, 4px scale, 20px rows (D-078) |
| 5.5b ✅ | Chart: crosshair + OHLCV, dashed last, ~12 axis labels, markers with hover text, double-click zoom (D-079) |
| 5.5c ✅ | Keymap (Space, F1-F4, TKT letters) with hints in controls, `.mmm` timestamps (D-080) |
| 5.5d ✅ | TAPE prices fully up/down; BOOK cents bright, dollars gray (D-081) |
| 6 ✅ | Landing page at `/` (replay hero, problem, how it works, generated proof, launcher); terminal at `/terminal` (D-082 to D-085). Rebuilt as financial press in D-100 |
| 7 ✅ | Workspaces: TRADE · STRATEGY (rule builder, live glass box, equity curve per sim second) (D-086) |

Functions that have not shipped are not drawn: no placeholder panels, never a blank or fake state.

### Principle
The terminal shows data. Explanation lives in HELP, tooltips and Learn mode. No sentences in the
default view; honest status and error replies (AI unavailable, values capped) are the exception.
MarketLab looks like a professional trading terminal so students move easily to real ones, but it
never uses a real company's name, logo or exact screens.

### Colors (`src/components/terminal/tokens.ts`, the only place a color may be written)
- Background `#000000`; panels `#0A0A0A`; borders `#1F1F1F`.
- Data `#E6E6E6`: all numbers. Labels `#7A7A7A`: panel titles, column headers, units, secondary text.
- Up `#26A65B` / down `#E5484D`: price direction (candles, last price and its flash, change, the TAPE
  price and arrow by tick). Also, as the side of the book: BOOK depth bars in their own fainter tints
  (`depthUp`/`depthDown`, half the ticket's, so a number on a bar keeps 90% of its contrast; D-108), and
  the TKT BUY/SELL toggle when selected (`upTint`/`downTint`). TAPE's side column is a neutral gray B/S (D-067, refined by D-068).
- Accent amber `#F5A623`: ONLY the active panel's border, the one primary action on a screen (TKT
  SEND; START SESSION on the launcher) and the command-line cursor. `tokens.test.ts` enforces it.
- PAUSED: a white-on-red `● Paused` badge (`alert`), never amber and never the price-down red.
- Buttons (D-069): primary = amber fill, one per screen; secondary = outlined (transparent, 1px
  `#E6E6E6` border and text, square, `#1F1F1F` hover) for STRAT START, BACKTEST, the launcher's
  secondary actions, and STOP while a strategy runs; everything else a quiet gray chip. No filled
  white buttons.
- Focus ring white; text selection gray; hover rows `#141414`.

### Look
- Design v2 (`docs/design-v2-spec.md`, D-094 onward): IBM Plex Sans for labels, buttons and panel names
  (sentence case, 11–13px); IBM Plex Mono for numbers only (tabular figures, slashed zero), right-aligned so
  digits line up. No all-caps labels except acronyms (P&L, B/S, FV, MM, Max DD), the ticker MLAB and
  function codes. Full words where they fit; Qty, Px, Avg and Slip only in tight columns (D-096).
- One minus sign (D-104): every negative number on screen uses the true minus (−), from
  `src/engine/text.ts` (re-exported by `src/lib/format.ts`; the engine's own sentences use it too), and a
  price in a sentence carries its $. Number inputs read − and - the same (`normalizeMinus`). The copied
  result and the generated Python keep the ASCII hyphen.
- Fonts (D-105): files in `src/app/fonts/` loaded with `next/font/local`, never `next/font/google`. Weights
  400/500/600 only (Newsreader 500/600), all upright; ask for no other weight or italic (`fonts.test.ts`).
- 1px solid hairlines, sharp corners, no shadows, gradients or glow; dense rows, no big empty boxes.
  The chart's dashed last-price line and dotted crosshair are the only dashed lines (D-079).
- No LIVE badge or glowing dot; the moving numbers show it is live. Status labels: a permanent
  Simulated badge, and Paused while paused.
- Fictional ticker MLAB (D-041), never a real symbol.
- The market is already running when the terminal opens (calm regime, demo seed); a brief "Starting 77
  agents…" state covers a slow start (hidden for the first second). An empty area is one quiet sentence;
  "—" only for a single missing value inside a row. A crash names what failed and offers Restart (D-097).

### Layout (target, D-068 onward)
```
┌ MLAB 186.93 −0.02 (−0.01%) │ BID 186.93 × 6,342  ASK 186.94 × 113 │ VOL 221.5K │ 09:40:20 │ ● PAUSED │ SIMULATED │ PAUSE 1X 2X 4X 8X │ SESSION HELP ┐
├ > command line ───────────────────────────────────────────────────────────────────────────────────────────┤
│ CHART (~65% width, ~60% height)                                  │ BOOK                                   │
│                                                                  │                                        │
├──────────────────────────────┬───────────────────────────────────┼────────────────────────────────────────┤
│ TAPE                         │ WHO                               │ TICKET  [ORDER | FILLS | OPEN]          │
├──────────────────────────────┴───────────────────────────────────┴────────────────────────────────────────┤
│ drawer STRATEGY │ DESK NEWS (collapsed by default; open = strategy pane | DESK or NEWS pane)             │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- Panel titles are 11px gray sentence case with the function code as a gray mono hint (`Tape TAPE`,
  `Who traded WHO … 60s`); no numbered boxes (D-096).
- EXR is the ticket's FILLS tab (D-075); OPEN lists resting orders. STRAT,
  CHAT and NEWS share the bottom drawer (D-074, D-077): a shock opens it compact (DESK alone, five
  lines, newest on top); STRATEGY opened by hand (or NEWS) shows the strategy pane beside DESK or NEWS.
  It opens on its code or a click, when a strategy starts, on a headline / panic / vacuum desk
  message, and (NEWS) when a non-free-play scenario loads. Once collapsed it stays shut until the next
  headline; the side not showing carries an unread count.
- Function codes: `GP`, `BOOK`, `TAPE`, `WHO` focus their panel; `TKT`, `EXR` select the ticket tab;
  `STRAT`, `CHAT`, `NEWS` open their drawer tab (replaces D-066's panel swapping).
- Playback (Pause / 1× 2× 4× 8× │ Session Help) is a compact segmented control on the status strip;
  the selected speed is white on `#1F1F1F`. Scenario and seed are in the SESSION popover and on the
  launcher, so any run can still be reproduced.
- Workspaces (D-086): TRADE (⌥1) is the terminal; STRATEGY (⌥2, or BACKTEST / F4) is the rule builder,
  the glass box (English → rules → formulas → Python, live for the preview too) and the results (equity
  per sim second from the engine, metrics, the strategy's fills in BPS, the price in the corner).
- No scrolling ticker crawl and no bottom hint bar: TAPE and the command line cover them.
- Keyboard first (D-080): every primary action has a key, shown inside the control in label gray
  (`Send ↵`, `Pause ␣`, `Help F1`); single letters only inside TKT; HELP lists the keymap.

### Learn mode
`?learn=1` (a checkbox on the launcher). Every sentence removed from the default view lives in
`src/lib/explain.ts` and shows through `<Explain id>` only in Learn mode, together with HELP and the
hover explanations. Pro (the default) shows data only.

### Proof (D-085)
Every figure on the landing page is generated: `npm run build` runs `scripts/proof.mjs` (unit tests, a
red test fails the build) into `public/proof.json`; the mutation score is the committed summary of the
last `npm run test:mutation` run (`data/proof/mutation.json`), dated. `noFigures.test.ts` fails on any
figure typed into the landing components.

### Landing (`/`, D-100, design v2 step C)
Financial press on paper: paper and ink tokens, a Newsreader headline, Plex Sans for words and Plex Mono
for figures, a 12-column grid, 96px between sections with thin rules, no amber, and one 300ms fade on
the hero at load (no scroll reveals). In order (D-106, D-108): the pitch, a 48px headline with the
standfirst, and beside it at wide widths two sentences on paper trading and the actions (ink "Start the
first mission", the Pro terminal as a text link); Figure 1, on the first 1280×720 screen: the real engine
replaying the rate shock with price against fair value, three numbered notes placed from the replay's data
(`figureNotes.ts`; how a mission works), in a margin column beside it at wide widths, and a caption from
data (the trader models one click away under it); the missions (`MISSION_LIST`, each with one fact from its
own data and its length), ending with one paragraph for classes; the generated proof, one plain sentence
per claim. Mission briefs are on paper too; the mission turns dark when the market opens. Charts mark the
open with a hairline labelled "before" and draw each candle's range as a thin vertical line; the live
mission fills the screen's height.
Static. No launcher: scenario, seed and Learn mode live in the terminal (SESSION, `SCN`, `SEED`,
`?learn=1`), and old `/?scn=&seed=` links still redirect to `/terminal`.

### Numbers must move like a real market
- Price movement comes ONLY from engine trades, never from UI animation or fake data.
- The stock starts around $187 with penny ticks.
- The tick flash (last price, changed book levels, 150ms, up/down background) is the only animation
  in the app (D-078), apart from the landing's one 300ms fade on load (D-100). No neutral highlights,
  sliding, counting-up, fades or transitions; the drawer and tabs open instantly.
- The tape and book update exactly when trades and orders happen; exact prices and sizes, never
  rounded.

### Desk chat (the narrator; deterministic, not AI)
Short desk-style updates generated by our code from engine events and the fill log, so every number
in them is true. It lives in the drawer's DESK tab.

## Command bar
Accepts function codes (`MLAB GP`, `BOOK`, `HELP`, …), commands (`SHOCK <headline>`, `RUN`,
`PAUSE`, `REWIND`, `RERUN`, `WHATIF`) and plain words. Known codes and commands are matched
first; any other input is treated as a headline. Friendly errors, never crashes.

## "Who moved the price?" (attribution)
The engine logs every fill with the agent type on each side. Clicking any candle shows buy and
sell volume by agent type for that interval ("62% of selling came from panic traders"). Must be
exact, computed from logged fills.

## Rewind
Because the engine is seeded and deterministic, the user can scrub back to any moment and replay
it exactly. Implement via periodic snapshots + deterministic re-simulation from the nearest
snapshot.

## Architecture
```
Browser UI (Next.js)
  ├─ Web Worker: Simulation Engine (pure TypeScript, no network)
  │    Sim Clock → Agents → MarketRegistry (one OrderBook per ticker) → Matching Engine
  │    → Event Stream (trades, quotes, fills) → Analytics
  └─ /api/interpret (Next.js route) → LLM → JSON validated with Zod → engine parameters
```
- The ENTIRE simulation runs in the browser in a Web Worker. No simulation server.
- The ONLY network call is the AI interpret route (keeps the API key server-side).
- The engine never calls the LLM. The LLM never writes or runs code. The LLM only outputs data
  matching a Zod schema; invalid output is rejected and retried or shown as an error.

## Engine rules (important)
- Prices and cash are integers in cents (or ticks). Never use floats for money.
- Matching: continuous double auction, price-time priority. Order types: limit, market, cancel.
- Seeded random number generator for ALL randomness → same seed + same inputs = same result.
  Required for fair "what if" reruns, rewind, multi-seed robustness tests, and deterministic
  tests.
- Multi-stock ready from day one: MarketRegistry holds one OrderBook per ticker.
- /engine has zero React/DOM imports so it is testable in isolation.
- Every fill records, for both sides, the order's arrival quote (bid, ask, mid, touch), its limit
  price (null for market orders) and its agent type, next to the executed price. The intended
  price for slippage is the arrival mid (implementation shortfall, D-010), so slippage is exact and
  splits into spread cost (mid → touch) and impact cost (touch → average fill); the agent types
  make attribution exact.
- Rejections return reason codes instead of throwing. Order flow (anything an agent or user
  sends: add, cancel) returns `{ ok: false, reason, message }` with a `RejectReason` code, so
  callers branch on data. Only engine misuse throws (e.g. `reduce` beyond an order's qty, an
  invalid `depth` limit, a bad tick size in a constructor), because that is a bug in our code.
- The worker sends one batched snapshot per frame to React, never individual trades. The
  engine may produce thousands of events per second; the worker coalesces them and posts at
  most one message per animation frame (quotes, depth, new candles, fills since last frame).
- Determinism is checked across Node 22/24 × Linux x64/macOS arm64 and in Chromium, Firefox and WebKit
  (D-091, CI jobs `determinism` and `browser-determinism`). Test inputs that feed pinned bits are built
  from integer bit words, never `Math.pow`/`**`; a NaN's payload is not part of a pin; the market must
  never hold NaN or ±Infinity. Node is pinned to 22.x (`engines`).
- The real clock only decides HOW MANY ticks run, never what happens in them. A test pins it:
  two runs of the worker's tick loop with different frame timings give the identical fill log
  for the same number of ticks.

## Agents (Tier 1 set)
Common interface (D-023): an agent acts only at its own Poisson arrival times, never on a fixed
rhythm. `act(ctx)` receives the time, a read-only book view, the last trade price, the opening
price, its position, the mid's realized volatility (D-029 to D-032) and its own resting orders
(oldest first), and may `submit` or `cancel`; the simulation
stamps its owner id and agent type on every order. Each agent draws arrival times from
`arrivals/<id>` and decisions from `decisions/<id>`, so a behavior change never moves arrival
times. Computed prices become cents only through `toTick` (buys round down, sells up).
- MarketMaker — quotes both sides; widens spread and cuts size under stress/inventory risk
  (Avellaneda–Stoikov, D-033 to D-036; k = 1.5 from fill rates, D-049; skew and half-spread
  capped at 25¢, D-047)
- NoiseTrader — random small orders; baseline activity
- MomentumTrader — buys rising / sells falling prices
- ValueTrader — trades toward a belief about fair value (D-044)
- PanicTrader — dumps on sharp drops; sentiment-sensitive; rebuilds when calm (D-045)
- Whale — occasional very large orders
- UserStrategyAgent — executes a validated StrategySpec

Most agents are cheap rule-based code. The LLM shifts their parameters (sentiment, fair value,
risk tolerance, liquidity, activity rate); it never decides individual trades.

Tuning done Sun 10/18: noise traders spread out and widen with volatility (D-046: 4× volatility
now widens the visible spread from 1.43¢ to about 5¢); k recalibrated from fill rates (D-049).
What did not meet its target is in docs/LATER.md.

## Agent algorithms (use published models; cite them in the glass box)
- Crowd overall: Chiarella–Iori fundamentalist–chartist–noise (FCN) framework.
- MarketMaker: Avellaneda–Stoikov — quotes around an inventory-adjusted reservation price;
  spread widens with volatility and risk aversion.
- NoiseTrader: zero-intelligence orders arriving as a Poisson process.
- ValueTrader: trades toward a fair value that follows a random walk and jumps on news.
- MomentumTrader: moving-average crossover signal.
- PanicTrader: heterogeneous threshold cascade — each has a different drawdown pain point, so
  one panic triggers the next.
- Whale: execution algorithm slicing a large order (TWAP or percent-of-volume). Scenario
  variant: sells a fixed % of volume regardless of price (2010 Flash Crash style).

## Analytics
Log returns, rolling volatility, kurtosis (fat tails), autocorrelation of absolute returns
(volatility clustering), Sharpe, max drawdown, slippage / implementation shortfall, VWAP.
Stretch: Cholesky decomposition for correlated multi-stock moves.

## AI contracts (Zod schemas in /lib/schemas.ts)
- ScenarioParams: sentiment shift, fair-value shock %, volatility multiplier, market-maker
  liquidity multiplier, panic sensitivity, duration, severity (mild/severe/catastrophic), and a
  plain-English explanation of each change. UI shows these visibly and lets the user edit them.
  Values are clamped to sensible ranges, so weird headlines still map to sensible parameters.
- StrategySpec: hypothesis (text), entry rule, exit rules, position size, stop loss, take
  profit — from a fixed menu of rule types only.
- AskQuery (for `ASK`): the LLM maps a plain-English question to one query from a
  fixed menu (e.g. "volume by agent type between t1 and t2", "spread now vs before the
  headline"), validated with Zod. Our code computes the answer from engine data and writes every
  number into the reply. The LLM never writes a number. Same `/api/interpret` route, so it stays
  the only network call.

## Glass box rules (must be exactly true)
- Python shown to users is GENERATED FROM THE StrategySpec USING TEMPLATES, never written by
  the LLM, so displayed code always matches what the engine ran.
- Formulas are shown with the user's actual numbers plugged in.
- Metric definitions are consistent everywhere: Sharpe = (mean return − risk-free rate) ÷
  std dev of returns, annualized using the SIM's actual clock (not a hardcoded 252 days).
  The formula, the displayed number and the displayed code must agree.
- Depth of explanation is handled by Learn/Pro modes and on-demand math (below), replacing the
  earlier Beginner/Intermediate/Advanced education-level slider.

## Math and code: layered, on demand (never cluttering the screen)
- Hover any metric → its formula with the user's real numbers plugged in.
- Click any agent type → its rule and the published model behind it (the market itself is a
  glass box).
- Full-screen glass box for the user's strategy: English → rules → formulas → Python (Python
  generated from templates, never by the LLM).

## Missions (the product, D-098)
A mission (`src/lib/missions.ts`) = an existing scenario + an investor's framing (setup, objective,
lesson) + for each headline the evidence an analyst would have + a scored debrief. Never cut.
Rules:
- The evidence's arithmetic gives exactly the scenario's fair-value change (to 0.0001;
  `missions.test.ts`): the answer key is the scenario's own shock, never a second number.
- The worker holds the market one tick before each headline (`holdAt`, checked every tick), so no
  agent trades on the news before the student has valued it. The dialog's headline comes from the
  mission's schedule. Fair value never appears in the live mission feed; the debrief reveals it.
- Scores come only from the run's frames (`missionScore.ts`): valuation 40, trading against fair
  value 40, execution 20; the execution mission scores completion 50 and cost 50.
- MLAB stays an unnamed fictional company (no company name that could be real).
Shipped (D-098): Fed surprise, Accounting fraud, Miss then a guidance cut, Downgrade then a beat,
Buy 50,000 quietly. D-099: Mission 6 "Alt-data edge", three authored versions on their own seeds
(fictional clues that hold the market; right, one misleading, mixed), unlisted in the terminal.
Alt-data clues are always fictional, authored mission data, never real data, and the brief and
debrief say they can be wrong. Later ideas: be the market maker; stop the crash or cause it; skill
or luck (multi-seed testing).

## Data
- Historical daily prices for a few tickers (index ETF, NVDA, AAPL, etc.) bundled as static
  files in /data, used to calibrate each stock's volatility, drift, beta and correlation.
- Regime presets (e.g. 2008, 2020, 2022) load era-specific volatility and macro settings.
- No live data at demo time.

## Execution quality bar
- Smooth 60fps (one batched snapshot per frame from the worker).
- No blank or broken states; AI failures show a friendly message; weird headlines still map to
  sensible, clamped parameters.
- Demo mode with rehearsed preset seeds, plus live mode for judges.
- Every market number on screen comes from engine state. Nothing is faked. (UI values such as
  the seed, the sim clock and panel numbers are not market numbers.)

## Build order (components and dependencies)
1. OrderBook → 2. Matching Engine → 3. Seeded RNG + Sim Clock → 4. Basic agents →
5. Worker + event stream → 6. Chart / order book / trade feed UI → 7. Remaining agents + tuning →
8. Realism panel → 9. AI interpret route + ScenarioParams panel → 10. StrategySpec +
UserStrategyAgent + execution report → 11. Glass box → 12. Multi-stock + macro + regimes →
13. What-if reruns + Strategy Arena → 14. Polish.
Each step must work and be tested before the next depends on it. Scheduling follows the Roadmap
below: multi-stock, macro, regime presets and Strategy Arena (parts of 12–13) are now stretch.

## Roadmap
Done: Week 1 (repo, deploy, layout shell, OrderBook), Steps 1–3 (matching engine, seeded RNG +
sim clock, noise traders + simulation loop), Steps 4–5 (realized volatility + Avellaneda–Stoikov
market makers).

New priority: everything visible. The engine is strong; judges can only grade what they can see.

- **Sun 10/18 ✅ (done Sat 10/17):** Web Worker + terminal UI (status bar, ticker, `GP` chart, `TAPE`, `BOOK` basics)
  + market alive on load. Milestone: prices moving on the live site.
- **Mon 10/19 ✅ (done Sun 10/18, D-043 to D-049):** value traders (fair value), panic sellers
  (threshold cascade), headline shock = a fair-value jump; offline presets FED / CEO / BEAT /
  DOWNGRADE from the command bar; noise retune; k = 1.5 from fill rates. Open items in
  docs/LATER.md.
- **Tue 10/20 ✅ (done Sun 10/18, D-052 to D-055):** `/api/interpret` for headlines
  (claude-haiku-5-5) → clamped, editable parameters; `NEWS` input; `CHAT` narrator
  (deterministic); `WHO` attribution.
- **Added ahead of schedule (D-056 to D-061):** `TKT` manual trading through a deterministic
  command queue, `EXR` execution report (slippage split into spread and impact, P&L on the desk),
  `NEWS` scenario panel (slot 7 until `STRAT` ships), six assignable scenarios with `?scn=&seed=`
  links, PAUSE / RUN / SPEED / SEED / RERUN / LINK, `HELP` overlay, a bottom control strip.
- **Wed 10/21 ✅ (D-062 to D-066):** strategy agent from a fixed rule menu (StrategySpec via the same
  route, offline parser labelled offline), STRAT in slot 7, glass box (English → rules → formulas
  with real numbers → template-generated Python, proved equal to the engine by running it), Sharpe
  annualized with the sim clock and max drawdown, function codes in the active panel (NEWS by code).
  `TKT` ✅ done early.
- **Thu 10/22:** tuning; `EXR` ✅ done early. Open items in docs/LATER.md (GP trade markers, EXR
  subtotals by source, the live strategy-prompt check).
- **Fri 10/23:** feature freeze, bug bash, demo script, backup video.
- **Cut unless ahead:** momentum, whale, full depth view, realism panel, Learn/Pro,
  rewind, what-if, `ASK`, shortcut strip.
- **If time:** Sharpe and max drawdown in `EXR` (they exist for the strategy, in STRAT and the glass
  box); a Limit Up–Limit Down band (±5% around the
  5-minute average price, the real rule for large stocks: a 15 s limit state, then a short trading
  pause), with CEO as the halt demo (D-051). When it is built, check FED on the demo seed (187) so
  the main demo never halts unexpectedly.

Never cut: the missions (D-098), the market moving on screen, the headline reaction, "who moved the
price?", the strategy agent + glass box, the execution report.

### Daily process
- One short plan per day. Build, then one Codex review at the end of the day.
- Fix High/Medium review findings immediately; list Low findings in `docs/LATER.md`.
- Mutation testing: engine code only, once per day before committing.
- UI: a Playwright smoke test (page loads, prices change within 5 seconds, no console errors)
  runs in CI next to typecheck, lint and unit tests.
- Never break the live site: check the Vercel deploy after every push.

## Conventions
- TypeScript strict mode. Small, focused commits with clear messages.
- Every engine change comes with Vitest tests. Run tests before committing.
- Plan before large changes: explain the plan, then implement.
- Decision IDs (D-107): DECISIONS.md, commit messages and test names carry them; in code, at most one per
  file, in its header comment.
- Visual style: see "Design System" above (tokens only, gray labels, white numbers, amber only for
  the active panel / primary action / cursor, sharp borders, keyboard first).
