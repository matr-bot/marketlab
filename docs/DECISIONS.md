# Design decisions

A short record of every real design decision: what we chose, what else we considered, and why.
Newest at the bottom. If a decision is later reversed, add a new entry that supersedes it
rather than editing the old one.

---

## D-001 · Money and prices are integer cents

**Date:** 2026-09-30 · **Status:** Accepted

**Decision.** Every price, cash amount and P&L is an integer number of cents. Quantities are
integer shares. Order size and price are capped (`MAX_ORDER_QTY` = 10,000,000 shares,
`MAX_PRICE_CENTS` = $1,000,000) so that price × quantity always stays an exact integer.

**Alternatives.**
- *Floating-point dollars* (`100.25`). This is the simplest option, but `0.1 + 0.2 !== 0.3`, so
  P&L and slippage would drift by fractions of a cent and wouldn't add up exactly.
- *A decimal library* (decimal.js, big.js). It's exact, but it's slower and every arithmetic
  operation becomes a method call, which matters in an engine running millions of operations.
- *BigInt.* It's exact with no size limit, but it's slower, can't be mixed with ordinary numbers,
  and doesn't serialize to JSON for the worker messages.

**Why.** The glass box promises that every number on screen is exactly what the engine did. That
promise only holds if the arithmetic is exact. Integers are exact up to 2^53, and the caps
guarantee we never get near that limit.

---

## D-002 · Order rejections return reason codes, not exceptions

**Date:** 2026-09-30 · **Status:** Accepted

**Decision.** When the order book refuses an order, it returns
`{ ok: false, reason, message }` with a code (`WOULD_CROSS`, `DUPLICATE_ID`, `OFF_TICK`, …).
Exceptions are reserved for bugs in our own code: `reduce` beyond an order's size, an invalid
`depth` limit, a bad tick size in the constructor.

**Alternatives.**
- *Throw on every rejection.* This was the original Week 1 design. Every caller then needs
  try/catch and has to parse the error message to find out *why* an order was refused.
- *Return `null` or `false`.* Simple, but the caller learns nothing about the reason.

**Why.** Rejections are normal market events. Agents send stale, crossing and badly priced
orders all the time. With reason codes the matching engine and the narrator can branch on data
("Order rejected: would cross the spread"), the compiler checks that every case is handled, and
we avoid paying the cost of exceptions on a hot path.

---

## D-003 · The engine may not import UI code (enforced by lint)

**Date:** 2026-09-30 · **Status:** Accepted

**Decision.** Nothing in `src/engine/` may import React, React DOM, Next.js or UI code, or use
`window`/`document`. An ESLint rule fails `npm run lint` if it does, and a Vitest test
(`boundary.test.ts`) checks that the rule itself keeps working.

**Alternatives.**
- *A convention written in the README.* Easy to break by accident, and nothing would notice.
- *A separate npm package or monorepo workspace for the engine.* Stronger isolation, but too
  much setup for a five-week project.

**Why.** The engine has to run in three places: a Web Worker, Vitest in Node, and the mutation
tester. None of them has a DOM. Keeping the engine pure also makes it easy to show judges:
the simulation is a self-contained, tested library, and the UI only displays what it produces.

---

## D-004 · Test the order book against a naive "shadow" order book

**Date:** 2026-09-30 · **Status:** Accepted

**Decision.** `orderBook.shadow.test.ts` contains a deliberately simple reference order book.
It keeps every order in one flat array and answers each question by filtering and sorting from
scratch. Seeded random sequences of operations (5 seeds × 3,000 steps) run on both books, and
the full observable state is compared after every step. A coverage guard fails the test if any
case (crossing orders, duplicate IDs, invalid orders, fills, cancel-all) happens too rarely, or if
the book stays too small.

**Alternatives.**
- *Hand-written example tests only.* They only check the cases we thought of.
- *Invariant checks* (for example, "level totals equal the sum of their orders"). This was the
  original approach, but it recounted the book using the book's own functions, so a bug shared
  by both would go unnoticed.
- *A property-testing library* (fast-check). Powerful, but it's one more dependency, and the
  shadow model is still the hard part either way.

**Why.** Two independent implementations that agree on thousands of random operations give
much stronger evidence than examples alone. We confirmed it works by planting a bookkeeping bug,
which failed on every seed. Together with mutation testing (98.26%), this lets us tell judges
that any small change to the logic gets caught.

---

## D-005 · The whole simulation runs in the browser, in a Web Worker

**Date:** 2026-09-30 · **Status:** Accepted

**Decision.** The simulation engine runs client-side in a Web Worker. The only server code is the
AI interpret route, which keeps the API key secret. The worker sends one batched snapshot per
animation frame to React, never individual trades.

**Alternatives.**
- *Server-side simulation streaming over WebSockets.* Needs a long-running server (a poor fit
  for Vercel's serverless functions), adds network delay, costs money per user, and the demo
  would fail if conference Wi-Fi did.
- *Run it on the main thread.* Simpler, but a busy simulation tick would freeze the UI and make
  the chart stutter.
- *WebAssembly (Rust).* Faster, but it adds a second language and build chain, and the
  TypeScript engine already handles 4–11 million book operations per second.

**Why.** It costs nothing to host, works offline, has no network lag, and every visitor gets their
own market. Running in a worker keeps the UI at 60fps. Sending batched snapshots instead of
individual trades keeps the messages from the worker to React small and steady however busy
the market gets. Because the engine is deterministic, any run can be reproduced from its seed
on any machine.

---

## D-006 · Separate instruction files: Claude Code builds, Codex reviews

**Date:** 2026-10-01 · **Status:** Accepted (corrected 2026-10-01 after Codex review)

**Decision.**
- `CLAUDE.md` is the builder's guide. It holds the full project context, and at the top the
  Next.js agent-rules block (between `<!-- BEGIN/END:nextjs-agent-rules -->` markers). It does
  not import AGENTS.md.
- `AGENTS.md` is only for Codex. It contains no Next.js markers. It makes Codex a reviewer that
  never modifies files, reads CLAUDE.md and this file for context, and overrides CLAUDE.md's
  builder instructions (plan, build, commit, push) through an explicit precedence line.
- Codex may run `npm test`, `npm run lint` and `npm run typecheck`. These were verified by
  recording every file in the repo before and after a cold run. Nothing tracked changes; the
  only writes are two gitignored caches, `node_modules/.vite/vitest/<hash>/results.json` and
  `tsconfig.tsbuildinfo`. For a read-only sandbox, `npx vitest run --no-cache` and
  `npx tsc --noEmit --incremental false` write nothing (also verified).
- `src/agentFiles.test.ts` fails if AGENTS.md gains the Next.js markers or loses its
  precedence line, or if CLAUDE.md imports AGENTS.md or loses the markers.

**Alternatives.**
- *Add the reviewer instructions to the existing AGENTS.md.* CLAUDE.md imported AGENTS.md, so the
  builder would also have been told "you are the reviewer, never modify files."
- *One shared file for both tools.* That would mix builder and reviewer roles.
- *Tell Codex not to run any commands.* Safest, but a reviewer that can't run the tests can't
  confirm a suspected bug.

**Why.** A second model reviewing the work gives an independent check, like the shadow book does
for the code, but only if the roles stay separate.

How Next.js maintains the block (from `node_modules/next/dist/server/lib/generate-agent-files.js`,
confirmed by running its `writeAgentFiles` on copies of both files):
- It writes to AGENTS.md if AGENTS.md contains the block, or if CLAUDE.md does not. Otherwise it
  writes to CLAUDE.md. With today's files the result is "AGENTS.md skipped, CLAUDE.md unchanged".
- In the file it writes to, it first deletes any block between the *legacy* markers
  `<!-- NEXT-AGENTS-MD-START -->` / `<!-- NEXT-AGENTS-MD-END -->`, along with the whitespace
  around it (`stripLegacyAgentRulesBlock`). It then replaces the text between the current
  `BEGIN/END:nextjs-agent-rules` markers, or appends a fresh block at the end of the file.
  Apart from those two marked regions, it does not delete anything. Neither file contains the
  legacy markers, and the guard test fails if either one ever does.
- So even if the block were removed from CLAUDE.md and Next appended one to AGENTS.md, the
  reviewer rules would survive. The guard test would flag that state so it can be fixed.

---

## D-007 · A market order's unfilled part is cancelled, never rested

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** A market order trades through as many price levels as it needs. If the opposite
side runs out, whatever is left is cancelled and reported as `cancelledQty`. It never rests in
the book. (Limit orders do rest their remainder, at their limit price.)

**Alternatives.**
- *Rest the remainder at the last fill price.* That turns a market order into a hidden limit
  order the user never asked for.
- *Turn the remainder into a limit order at some offset.* An arbitrary rule that would be hard to
  explain in the glass box.

**Why.** This matches how real market orders behave (immediate-or-cancel), and the execution
report can say exactly "you asked for 30, got 20, 10 cancelled: there was no one left to sell."

---

## D-008 · Self-trade prevention: cancel the resting order

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** If an incoming order would trade with a resting order from the same owner, the
engine cancels the resting order (reported in `selfTradeCancelled`) and keeps matching against
everyone else. No fill ever has the same owner on both sides.

**Alternatives.**
- *Cancel the incoming order.* This penalizes the owner's newest intent and leaves their stale
  quote in the book.
- *Allow self-trades.* That creates fake volume and fake price prints, which would corrupt
  attribution ("who moved the price?") and the realism statistics.

**Why.** When an agent trades against its own quote, the quote is almost always stale. A market
maker repricing is the typical case. Real exchanges offer this rule ("cancel resting" self-trade
prevention), and it keeps every printed trade a genuine trade between two different traders.

---

## D-009 · Every order carries its agent type

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** `agentType` (`noise`, `marketMaker`, `momentum`, `value`, `panic`, `whale`, `user`)
is a required, validated field on every order. Resting orders keep it, and every fill copies it
for both sides. All seven types are defined now, so later agents don't change the fill format.

**Alternatives.**
- *A separate owner → agent-type registry looked up when a fill happens.* This is less data per
  order, but the lookup can fail or get out of sync, and attribution would then be wrong.

**Why.** "Who moved the price?" must be exact and computed from logged fills. With the type on
the order, no fill can be missing its attribution.

---

## D-010 · Slippage is measured against the arrival mid (implementation shortfall)

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** When an order arrives, the engine records an `ArrivalQuote`: best `bid`, best `ask`,
the mid price, and the `touch` (best opposite price: the ask for a buy, the bid for a sell). Each
fill carries, for both parties, the arrival quote and the order's `limitPrice` (its worst
acceptable price; `null` for a market order; for a resting order, its price). If a side is empty
at arrival it is recorded as `null`, and anything that depends on it (the mid, or a touch on that
side) is `null` too.

**"Intended price" means the arrival mid**, everywhere: in CLAUDE.md, the README, the execution
report and the glass box. The limit price is recorded separately because it answers a different
question ("how bad a price would this trader accept?"), not "what did slippage cost?".

Slippage is implementation shortfall against the mid, and splits exactly into two parts. For a
buy of Q shares with fills (pᵢ, qᵢ):
- shortfall = Σ pᵢqᵢ − mid·Q
- spread cost = (touch − mid)·Q, the cost of crossing from the mid to the best price
- impact cost = Σ pᵢqᵢ − touch·Q, the cost of eating deeper into the book
- shortfall = spread cost + impact cost (signs flip for a sell)

**How the mid stays an integer.** It's stored doubled as `midX2 = bid + ask`, so a half-cent mid
(bid 100, ask 101 → 100.5) is the exact integer 201. All slippage math is done in half-cents and
divided by two only for display. Example tested in `matchingEngine.test.ts`: buying 12 against
bid 99 and ask 100 gives shortfall 17¢, made of 6¢ spread cost and 11¢ impact cost.

**Alternatives.**
- *Measure only against the touch.* Simpler, but it hides the spread cost, which is exactly what
  beginners pay without noticing.
- *Store the mid as a float.* Exact in practice for half-cents, but it breaks the integer-cents rule
  (D-001), and later sums would not be exact.

**Why.** Implementation shortfall is the professional standard (Perold, 1988). Splitting it into
spread cost and impact cost teaches the two lessons separately: crossing the spread costs money,
and trading big moves the price against you.

---

## D-011 · A market order into an empty side is rejected with `NO_LIQUIDITY`

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** If the opposite side is empty when a market order arrives, it is rejected with
reason `NO_LIQUIDITY` and nothing changes. If there was liquidity on arrival but all of it
belonged to the submitter (and so was cancelled by D-008), the order is accepted with zero fills
and its whole quantity cancelled.

**Alternatives.**
- *Accept with zero fills.* Technically fine, but an empty-book market order is a distinct event
  worth naming.

**Why.** A reason code lets the narrator and the UI say what happened ("No sellers: the order
could not trade") instead of showing an empty fill list.

---

## D-012 · No price protection on market orders (for now)

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** Market orders have no price band. A large market sell into a thin book can sweep
many levels down.

**Alternatives.**
- *A fixed band* (for example, never fill more than 10% from the arrival price). Safer, but it
  would hide exactly the behavior the crash scenarios are meant to show.

**Why.** Liquidity spirals and flash crashes (the 2010 whale scenario) are a core teaching goal,
and they only happen when orders can sweep a thin book. **Planned:** circuit breakers and price
bands (limit up / limit down, trading halts) as a future scenario setting. That would let a
student run the same crash with and without them, which is a natural what-if experiment.

---

## D-013 · The engine is the only writer and keeps arrival quotes beside the book

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** `MatchingEngine` owns its `OrderBook` privately and exposes `book`: a separate,
frozen `BookView` object holding only query functions (best prices, depth, queues, lookups). It is
not the OrderBook itself, so not even a type cast can reach `add`, `cancel` or `reduce`. Every
change (submit, cancel, cancel-all) goes through the engine. Fill records, their parties and
arrival quotes are frozen, and `engine.fills` returns a copy, so no caller can rewrite history. The engine keeps
each resting order's arrival quote in a map and removes it the moment the order leaves the book,
whether by fill, cancel, cancel-all or self-trade prevention. Tests check after every random step
that the map holds exactly the orders in the book.

**Alternatives.**
- *Expose the OrderBook typed as a read-only interface.* This was the first version. TypeScript
  hides the write methods, but a cast still reaches them at runtime (found in Codex review).
- *Store the arrival quote on the book's resting orders.* No map to keep in sync, but it adds a
  matching-engine concept to the order book and changes its API for everyone.
- *Keep the arrival quote of every order ever submitted.* Memory would grow without bound over a
  long session.

**Why.** The order book stays a pure price-time data structure, memory stays proportional to
the book, and the "no leak, no gap" invariant is tested directly.

**Trade-offs measured.**
- Moving validation into one shared function used by both the book and the engine, and adding
  agent types, made plain book operations about 20% slower (measured back to back against the
  previous commit: about 5.4M → 4.3M operations per second). We kept one validator rather than
  two copies that could drift apart.
- Freezing fill records costs about 6% of engine throughput (1.66M → 1.56M operations per
  second, measured back to back).
- The engine benchmark (limit, market and cancel mix, about 33,000 fills per 100,000 operations)
  runs at about 1.56M operations per second, so a busy 1,000-operation tick costs about 0.64 ms.
  That is well within a 16 ms frame.

---

## D-014 · The engine assigns order ids from a counter; ids are never reused

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** Callers no longer supply an order id. Each market numbers the orders it accepts:
`SPY-1`, `SPY-2`, `SPY-3`, … The id comes back in the submit result, and agents use it to cancel.
Rejected orders do not use up a number. Because the counter only goes up, an id is never reused,
even after its order fills or is cancelled.

**Alternatives.**
- *Caller-chosen ids, unique only among resting orders* (the Week 1 rule). Then one id could appear
  in the fill log for two different orders over time, which makes the history ambiguous.
- *Remember every id ever submitted and reject repeats.* That is unique too, but it needs a set
  that grows forever and gives callers one more way to be rejected.
- *Random ids (UUIDs).* Unique, but they would break determinism unless drawn from the seeded RNG,
  and they are unreadable in the glass box and the tape.

**Why.** The fill log is history, and every id in it must refer to exactly one order. A counter
guarantees that for free, is deterministic (same seed, same ids), and gives readable ids. The
ticker prefix keeps ids unique across markets in the registry.

---

## D-015 · The fill log will be capped and snapshotted when rewind is built

**Date:** 2026-10-02 · **Status:** Planned (Week 5, with rewind)

**Decision (planned).** Today the fill log is an in-memory array that grows for the whole session.
That is fine for a demo session. Measured: about 450 bytes of heap per fill in the worst case,
where every fill comes from a different pair of orders (100,000 fills ≈ 45 MB). Fills from one
sweeping order share that order's records, so they cost less.
When rewind is built (Week 5), the log gets an upper limit:
- **Periodic snapshots** of engine state (book, arrival quotes, counters, RNG state), as
  CLAUDE.md's rewind design already calls for.
- **A cap on the log.** Fills older than the retained window are folded into per-interval
  aggregates (candles and per-agent-type volume for "who moved the price?") before they are
  dropped, so charts and attribution stay exact for the whole session.
- **Rewind** restores the nearest snapshot and re-simulates deterministically to the chosen moment,
  regenerating any dropped fills exactly.

**Alternatives.**
- *Cap the log now.* Premature: the snapshot format depends on the agents and the clock (Steps 2–3),
  which don't exist yet.
- *Never cap it.* A long classroom session with a busy market could grow without bound.

**Why.** Determinism means old fills can always be regenerated from a snapshot, so they don't need
to stay in memory. The aggregates keep every on-screen number exact without them.


---

## D-016 · A terminal-style design system: amber, keyboard first, no "live" badges

**Date:** 2026-10-02 · **Status:** Accepted (spec; the UI ships week by week from Week 2 Step 8,
per the table in CLAUDE.md "Design System")

**Decision.** MarketLab looks like a professional trading terminal: a pure black background, amber
labels and headers, white numbers, and green/red only for price direction. It uses a dense
monospace grid of numbered panels opened by function codes (`SPY GP`, `BOOK`, `TAPE`, …) from a
command bar, with a scrolling trade ticker and a color-coded shortcut strip. In Learn mode each
panel says what it is called on a professional terminal and what traders use it for. It never
uses a real company's name, logo or exact screens. Full spec in CLAUDE.md, "Design System".

**Why amber over green.** On real trading terminals amber is the color of the interface (labels,
headers, text) and green/red are reserved for meaning: up or down. If the interface itself is
green (as in the Week 1 neon-green shell), a student can't tell decoration from a price going
up. Keeping green and red for direction only means every green or red pixel on screen tells the
student something true about the market. The one named exception is the shortcut strip's
GO/cancel keys, as on real terminal keyboards.

**Why no LIVE badge.** A pulsing "LIVE" dot is decoration that claims activity instead of showing
it, and it is a recognizable tell of generic AI-built dashboards. Real terminals show that a
market is live by numbers changing, the tape printing and the ticker moving. Our numbers change
only when the engine trades, so the screen proves it is live on its own. The only status label is
REPLAY during rewind, because then the screen is *not* showing live state and the user must know.

**Why keyboard first with function codes.** Professionals drive terminals by typing codes, not by
hunting through menus, and the codes become muscle memory that transfers to a trading desk. It
also suits the demo: a judge types `SPY GP` or a headline and sees the result instantly. The mouse
still works, so a first-time user is never stuck.

**Why Learn mode names each panel's real-world equivalent.** The product promise is "learn how
markets really work, the way traders and quants see them." The note on each panel ("On a
professional terminal, this is called ___. Traders use it to ___.") turns every panel into a
lesson that carries over to a real job, which is the reason a student or professor would choose
MarketLab over a toy simulator.

**Alternatives.**
- *A modern web-app dashboard* (cards, rounded corners, charts with gradients). Friendlier at
  first sight, but it teaches nothing about real tools and looks like every AI-generated demo.
- *A faithful copy of a specific commercial terminal.* That would be the most realistic, but it
  is not ours to copy, and the contest rules and good practice both rule it out.
- *Keep the Week 1 neon-green look.* Its green was decoration, which clashes with green meaning
  "price up".

**Consequences.**
- Only prices flash green or red (up or down versus the previous price). Other changing numbers
  get a brief neutral highlight. Nothing slides or counts up; smooth motion is allowed only in the
  scrolling ticker.
- The default layout keeps the demo story's flow (chart largest, crowd and desk chat beside it,
  the user's desk on the right), so the 90-second demo needs no panel switching.
- Every market number on screen comes from engine state. UI values such as the seed, the sim
  clock and panel numbers are not market numbers.
- The `ASK` function must not let the AI invent numbers: the AI only picks a query from a fixed
  menu (the AskQuery schema in CLAUDE.md), and our code computes and writes every number.

---

## D-017 · Random numbers come from xoshiro128\*\*, seeded by SplitMix64

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** All randomness in the engine comes from `Rng` (`src/engine/rng.ts`). It uses the
xoshiro128\*\* generator (Blackman & Vigna, "Scrambled Linear Pseudorandom Number Generators,"
*ACM TOMS* 2021): four 32-bit state words, period 2¹²⁸ − 1, passes the standard statistical test
batteries, and uses only 32-bit operations, which JavaScript does quickly (`Math.imul`, shifts).
The seed is expanded into the state by SplitMix64 (Steele, Lea & Flood, OOPSLA 2014), using
BigInt once per stream. `tsconfig` targets ES2020 for BigInt literals; every browser Next.js
supports has had BigInt since 2020.

**How we know it is right.** `scripts/reference/xoshiro128ss.c` is the authors' reference code
plus our seeding scheme. Compiled and run locally, its output is pasted into `rng.test.ts`, and
our TypeScript must match it exactly: state words, the first 8 outputs and the 1,000th, for 4 seeds.

**Alternatives.**
- *mulberry32.* Tiny, but its sequence repeats after 2³² ≈ 4.3 billion numbers, which a long, busy
  session could actually use up, and it fails some statistical tests.
- *sfc32.* Fine, but less studied.
- *PCG32.* Excellent, but needs 64-bit multiplication, which is slow in JavaScript.
- *`Math.random`.* Cannot be seeded, so no reruns or reproducible demos.

---

## D-018 · Every agent draws from its own named random stream

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** `rng.stream("noise-3")` returns an independent generator. Streams can be nested
(`root.stream("arrivals").stream("noise-3")`, path `arrivals/noise-3`). A stream is seeded by
SplitMix64 from a 64-bit FNV-1a hash of the seed and its **whole path**, encoded as JSON
(`[187, "arrivals", "noise-3"]`). So:
- every distinct path gives a different generator, and order matters (`a/b` ≠ `b/a`);
- a stream never equals its parent or the root (`a/a` ≠ root);
- a label containing "/" is not confused with a nested path;
- a stream depends only on the seed and its path, never on how many numbers anyone has drawn.
The root itself is seeded straight from the seed, exactly as the reference C program does. The
arrival scheduler gives each source the stream `arrivals/<id>`.

**Correction (Codex review).** The first version derived a stream's seed by XOR:
`rootSeed ⊕ hash(label)`. Because XOR cancels itself, `stream("a").stream("a")` was *exactly the
root generator*, and `a/b` equalled `b/a`, so streams could silently share numbers. Hashing the
full path fixes both; tests check nested, reordered, repeated and look-alike paths all differ.
The remaining risk is a 64-bit hash collision between two paths, about 1 in 10¹⁹ per pair.

**Alternatives.**
- *One shared stream for everything.* If a what-if changes one agent (say, the market maker's risk
  aversion), that agent draws a different number of random numbers, and every later draw by every
  other agent shifts. The rerun then differs everywhere instead of only where the change matters,
  which defeats the point of a what-if.
- *xoshiro's jump function to split streams.* Guarantees non-overlap, but the streams then depend
  on the order they are created in, which is fragile.
- *XOR of the seed and a label hash.* The first version; it aliases (see the correction above).

**Why.** "Change one variable and rerun" is a core feature, so randomness must be stable per agent.
Tested: adding a whale stream that draws 1,000 numbers leaves the noise trader's numbers
unchanged; adding an arrival source leaves other sources' arrival times unchanged.

---

## D-019 · Deterministic math in the engine, enforced by lint

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** Engine code computes `ln`, `exp` and `pow` with `src/engine/detMath.ts`, never with
`Math.log`, `Math.exp`, `Math.pow`, `**` or the trig and hyperbolic functions. `ln` and `exp` are
straight ports of fdlibm's `e_log.c` and `e_exp.c` (Sun Microsystems, 1993), built only from
+ − × ÷ and bit access through typed arrays. `pow(x, y)` is `exp(y · ln x)` for x > 0; it is for
things like Pareto order sizes (Step 3), not exact math (`pow(10, 3)` is 1000.0000000000007).

**Enforced in two layers.**
1. **ESLint, in engine source** (tests and benchmarks are exempt):
   - Any reference to `Math` is an error unless it is `Math.<member>` written out directly with an
     exact member: `sqrt`, `abs`, `floor`, `ceil`, `trunc`, `round`, `min`, `max`, `imul`, `sign`,
     `fround`, `clz32`. This blocks `Math.log`, `Math["log"]`, `const m = Math`,
     `const { log } = Math`, `f(Math)`, `(0, Math).log`, `Reflect.get(Math, …)`, `Math?.log` …
   - `Date`, `performance`, `crypto`, `globalThis`, `self` and `global` may not be referenced at
     all, which catches aliases too. `**`, `**=`, `eval`, `new Function` and string timers are blocked.
   - `boundary.test.ts` tests the rule against every bypass above, and that UI code is unaffected.
2. **A runtime backstop** (`determinism.test.ts`) replaces every banned global (the inexact `Math`
   functions, `Math.random`, `Date`, `performance.now`, `crypto.getRandomValues`) with a stub that
   throws, reruns the engine's full random workloads (the order book and matching engine shadow
   workloads for all 5 seeds, plus a workload exercising every random distribution, `detMath`,
   the clock and the scheduler), and requires an identical result to a normal run. Static analysis
   cannot see code that builds names at runtime; this can. Verified by planting
   `Function.prototype.constructor("return this")()["Ma" + "th"]["lo" + "g"]` in `rng.normal()`:
   it passes lint and fails the backstop. (`**` cannot be stubbed at runtime; lint covers it.)

**Correction (Codex review).** The first version of the rule only matched `Math.log` written
literally, so `globalThis.Math.log(x)`, `const m = Math; m.log(x)` and `const { log } = Math` got
past it, and "lint-enforced" overstated the guarantee. Both layers above replace it.

**Integer money stays integer.** Prices, quantities and cash are integer cents and shares
(D-001). `ln`, `exp` and `pow` return non-integers, so:
- the price and cash files (`orderBook.ts`, `matchingEngine.ts`, `validation.ts`,
  `marketRegistry.ts`, `types.ts`) may not import `detMath` (ESLint);
- every order is validated at the boundary: a non-integer price or quantity is rejected
  (`INVALID_PRICE`, `INVALID_QTY`), never rounded silently;
- the engine's random workload checks that every fill's price, size and price × size are exact
  integers after every order;
- agents that compute a price from floating-point math (Step 3 on) must convert it with one
  explicit round-to-tick step before submitting; that conversion is the only place a float
  becomes a price.

**Why.** The JavaScript spec calls `Math.log`, `Math.exp`, `Math.pow`, `**` and the trig
functions "implementation-approximated": each engine may return slightly different last bits.
Chrome's V8, Safari's JavaScriptCore and Firefox's SpiderMonkey use different math libraries, so
the same seed could produce a *different market* in Safari than in Chrome, and a judge on a Mac
would not see the rehearsed demo. Only + − × ÷ and `Math.sqrt` are required to be exact.

**How we know it is right.**
- **Accuracy:** within 1 ulp of Chrome's built-ins over more than 225,000 inputs covering every
  branch of both algorithms, including the exact branch boundaries and subnormals. (`exp(1)` is
  one ulp above `Math.E`, the same as fdlibm and Java's `StrictMath`.)
- **Exact bits:** a fingerprint of every result's bits over those inputs is pinned, plus golden
  values for named inputs. A change of a single coefficient in the 6th digit, which stays within
  1 ulp, is caught only by the fingerprint.

**Alternatives.**
- *Use `Math.log` and accept per-browser markets.* Determinism would hold only within one browser.
- *Avoid logarithms entirely.* Not possible: exponential waiting times and normal draws need them.

---

## D-020 · Normal random numbers by Marsaglia's polar method

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** `rng.normal()` uses the polar method (Marsaglia & Bray, *SIAM Review* 1964). Pick a
point uniformly in the square [−1, 1]², keep it if it lies inside the unit circle
(0 < s = x² + y² < 1), and return `x · √(−2 ln s / s)`. The method yields two independent values;
we discard the second so the generator's whole state stays its four words, which keeps snapshots
for rewind simple.

**Alternatives.**
- *Box–Muller.* Needs `cos`, another browser-dependent function.
- *Ziggurat.* Faster, but it needs large lookup tables and is harder to verify.

**Why.** It needs only `ln` and `sqrt`, both deterministic here. Tested: mean 0, variance 1, skew 0
and kurtosis 3 on 1,000,000 draws for 5 seeds, and a Kolmogorov–Smirnov test against the bell curve.
Fat tails in the market must come from the agents' behavior, not from the random numbers.

---

## D-021 · Sim time: 100 ms ticks, Poisson arrivals with exact millisecond timestamps

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.**
- **Clock (`simClock.ts`):** integer milliseconds since the 09:30:00.000 open, advanced in fixed
  ticks of 100 ms. Tick k covers the half-open window [100k, 100k + 100), so an event exactly on a
  boundary belongs to exactly one tick. The engine never reads the wall clock; how fast ticks play
  on screen (1x, 4x) is the worker's job (Step 7).
- **Arrivals (`arrivals.ts`):** each order source is a Poisson process. Gaps between its orders
  are exponential, `Δ = −ln(U) / λ`, with U strictly inside (0, 1), so every gap is finite and
  strictly positive. Arrivals keep their exact time for ordering and get the timestamp ⌊t⌋ ms.
  Ties on exact time go to the source registered first.
- **Strictly increasing per source:** if a gap is smaller than the spacing between doubles at the
  current time (very high rates late in a session), the next representable time is used instead,
  so a source's time always moves forward.
- **Changing rates:** `setRate` changes a source's rate from a given time on by redrawing its
  pending gap. That is exact for a piecewise-constant rate because exponential gaps are memoryless
  (cf. Lewis & Shedler 1979). It is the hook for Week 3's bursts.

**Correction (Codex review).** The first version drew U from (0, 1], so U = 1 gave a gap of exactly
0 and two arrivals at the same instant. Worse, at very high rates a tiny gap can round away when
added to a large time; then a source's time never advances and `drain` loops forever. Removing the
new guard makes the high-rate test crash the test worker out of memory, which is how we know the
guard is load-bearing. Both are fixed and tested.

**Alternatives.**
- *1-second ticks.* Too coarse: bursts within a second would disappear.
- *Fully event-driven with no ticks.* Purer, but harder to batch into one snapshot per frame (Step 7).
- *A fixed number of orders per tick.* That is the steady rhythm we must avoid.

**Why.** Real order flow is irregular. Even plain Poisson arrivals clump: the pinned schedule for
seed 187 has orders at 1866, 1883 and 1888 ms, then a gap. Exact millisecond timestamps keep the
tape and ticker honest about when each trade happened. Tested: count per second has mean =
variance = λ, gaps have standard deviation = mean, ticked and unticked draining give identical
schedules, and rate changes take effect exactly at the change time.

---

## D-022 · The seed is a whole number from 0 to 4,294,967,295; the demo seed is 187

**Date:** 2026-10-02 · **Status:** Accepted

**Decision.** The user-visible seed is an unsigned 32-bit integer, always shown in the status bar
(D-016). The demo seed is `187`, matching the stock's ~$187 starting price, which makes it easy to
say on stage. `Rng.fromSeed` rejects anything else with a clear error.

**Alternatives.**
- *A text seed* ("fed-hike-demo"). Friendlier, but it needs a hashing step that is one more thing
  to explain and test.
- *A 64-bit seed.* More seeds than anyone needs, and awkward to type and to represent exactly in
  JavaScript.

**Why.** A short number is easy to read aloud, type and share ("try seed 4021"), and 4.3 billion
seeds are plenty.

---

## D-023 · Agents act at their own random arrival times, through a context, with separate streams

**Date:** 2026-10-03 · **Status:** Accepted (replaces CLAUDE.md's original `onTick(marketState, rng) → Order[]`)

**Decision.**
- An agent acts only when its Poisson arrival comes up (D-021), never every tick.
- `act(ctx)` receives the arrival time, a read-only book view, the last trade price, the opening
  price and the agent's own resting orders, and may call `submit` and `cancel`. Orders execute
  immediately, so the next agent sees the market the previous one left.
- The simulation stamps the agent's owner id and agent type on every order, and refuses to
  cancel anyone else's order (`UNKNOWN_ORDER`), so an agent cannot act as another.
- Each agent has two random streams: `arrivals/<id>` for *when* it acts and `decisions/<id>`
  for *what* it does. A what-if that changes how an agent decides never moves anyone's arrival
  times. Tested: changing noise-3's behavior changes the market but leaves all 12,000+ arrivals
  at exactly the same times; adding a trader leaves the others' arrival times unchanged.

**Alternatives.**
- *Act every tick (`onTick`).* That gives every agent a steady 100 ms rhythm, the opposite of
  real order flow (D-016's "uneven bursts").
- *Return a list of orders.* Then an agent can't learn its new order ids, so it can't cancel later.
- *One stream per agent for both timing and decisions.* A behavior change would shift timing too.

---

## D-024 · Noise traders price limit orders around the mid: δ = μ·E − θ

**Date:** 2026-10-03 · **Status:** Accepted

**Decision.** The reference price is the mid, or the last trade if a side is empty, or the opening
price ($187.00) before any trade. A buy is placed at `toTick(m − δ, down)` and a sell at
`toTick(m + δ, up)`, with `δ = μ·E − θ`, `E ~ Exp(1)`, `μ = 8¢`, `θ = 2¢`. So
`P(δ < 0) = 1 − e^(−θ/μ) ≈ 22%` of limits land at or through the mid (aggressive; they may trade
immediately) and the rest rest a few cents away (mean δ = 6¢). Market orders are 10% of orders.

**Sources.** Zero-intelligence traders: Gode & Sunder (1993); placement relative to the best prices
and Poisson cancellation: Smith, Farmer, Gillemot & Krishnamurthy (2003), Farmer, Patelli & Zovko
(2005); limit orders cluster near the best prices: Bouchaud, Mézard & Potters (2002).

**Alternatives.** A fixed offset (every order at the same distance, unrealistic); uniform within a
band (no clustering near the mid).

---

## D-025 · Noise order sizes: capped Pareto, with a much smaller cap for market orders

**Date:** 2026-10-03 · **Status:** Accepted

**Decision.** Sizes are `min(cap, ⌊100 · U^(−1/1.5)⌋)` shares: Pareto with tail exponent α = 1.5
(share volume's empirical tail, Gopikrishnan, Plerou, Gabaix & Stanley 2000), minimum 100.
- **Limit orders:** capped at 25,000 shares.
- **Market orders:** capped at **2,000 shares**. Huge sweeps belong to the Week 3 whale and panic
  agents, not to background noise.

**Evidence (seed 187, one sim-hour, 40 traders at 0.5 arrivals/s).**

| | Market cap 25,000 | **Market cap 2,000** |
|---|---|---|
| Either book side empty | 0% of ticks | 0% of ticks |
| Average / median spread | 1.46¢ / 1¢ | 1.43¢ / 1¢ |
| Average orders resting per side | 52.5 / 52.7 | 52.6 / 53.2 |
| Largest price span within one order | **38¢** | **10¢** |
| Largest mid move from one order | 7¢ | 3.5¢ |
| Orders sweeping more than 3 price levels | 84 | 59 |
| Price range over the hour | $186.74–$187.29 | $186.74–$187.13 |
| Market orders over 2,000 shares | 57 | 0 |

The feared failure, a side wiped out, did not happen: 40 traders keep about 52 orders on each
side. But the uncapped tail produced the hour's extremes: one noise order swept 38¢, nearly 4× any
other. A 2,000 cap removes that while leaving depth, spread and volume essentially unchanged; a
1,000 cap gained little more. These are sanity checks, not realism claims; realism tuning is Week 3.

**Testing note.** Tail exponent: the Hill (1975) estimator on 500,000 uncapped draws is within
0.06 of 1.5 (about 4 standard errors). Estimating on capped sizes with the capped values dropped
biases it upward (1.66 versus 1.58 on one sample), so the trader's own sizes are checked through
tail probabilities instead: P(q > 1,000) ≈ 3.2%, P(q > 5,000) ≈ 0.28%.

---

## D-026 · Cancellations: a random own order, chosen from an explicitly ordered list

**Date:** 2026-10-03 · **Status:** Accepted

**Decision.** On each arrival, a noise trader with resting orders cancels one of them with
probability 35%, chosen uniformly from its orders **sorted oldest first by the book's sequence
number** (`oldestFirst`). Otherwise it places an order, first cancelling its oldest if it already
has 5 resting.

**Why the explicit sort.** The choice "pick the 3rd order" is only deterministic if the list order
is. Today the book happens to return an owner's orders oldest first (an insertion-ordered `Map`),
but relying on a container's iteration order is fragile. Sorting by sequence number makes the order
part of the contract. Engine ids would sort wrongly as text ("SPY-12" < "SPY-9"). Tested: the same
seed gives the same choice when the book lists the orders shuffled. Planting the bug (using the
book's order directly) leaves the pinned demo market unchanged, so only that test catches it.

**Alternatives.** Timed expiry (needs a timer per order); always cancel the oldest (then orders
never get lucky and stay, which thins the book unrealistically).

---

## D-027 · `toTick`: the only place a computed price becomes cents

**Date:** 2026-10-03 · **Status:** Accepted

**Decision.** Agents compute prices with floating-point math (a half-cent mid, an exponential
offset). They convert them to cents only with `toTick(x, tick, "down" | "up")`. Buys round **down**
and sells round **up**, so rounding never makes an order more aggressive than the trader intended.
The result is clamped to [one tick, the highest tick within the price cap] and is always an exact
integer. `price.ts` is one of the integer-money files that may not import `detMath` (D-019).

**Correction (Codex review).** The clamp computed the highest valid tick as
⌊MAX_PRICE_CENTS / tick⌋, which is 0 for a tick larger than the price cap, so `toTick` could return
0, not a valid price. The order book now rejects such a tick size in its constructor, and `toTick`
keeps its own guard (it throws rather than return 0); both are tested.

**Alternatives.** Rounding inside each agent: scattered, easy to get wrong (round-to-nearest would
let a buy pay up to half a tick more than it meant).

---

## D-028 · Mutation runs leave out whole-market workloads (they still run on every commit)

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** Stryker uses its own Vitest config, `vitest.stryker.config.mts`, which:
- excludes `determinism.test.ts` (the runtime backstop reruns every random workload twice with the
  banned globals stubbed, so it touches nearly every engine line);
- sets `MARKETLAB_MUTATION=1`, so the one-hour whole-market tests in `simulation.test.ts`
  (invariants and conservation over an hour, the sanity-band report, the speed check) skip
  themselves. Their hour-long runs moved into `beforeAll`, so a skipped block runs nothing.

Everything still runs in the normal suite (`npm test`) on every commit; only mutation runs change.
Per-test coverage analysis (`coverageAnalysis: "perTest"`) was already on, so each mutant only
reruns the tests that touch it. That is exactly why the backstop was so expensive: it touches
almost every mutant. The full mutation suite now runs once per step, right before committing.

**Measured on the same code (Step 3, 1,189 mutants):**

| | Before | After |
| --- | --- | --- |
| Wall time | about 23 minutes | **6 min 31 s** |
| Mutation score | 97.22% | **97.22%** |
| Killed / timed out | 1,073 / 83 | 1,109 / 47 |

Two mutants went from "timed out" to "survived": the little-endian startup check in `detMath`
(can never fire) and an `ln` branch boundary already shown to give bit-identical results. They
only timed out because the backstop made every run slow, and Stryker counts timeouts as caught;
their true status is "equivalent". Three went the other way: one genuinely (`simulation.ts:85`,
caught by a new `run(0)` test added in the same change), two by the same timeout effect. No real
detection was lost.

**Alternatives.**
- *Run mutation on changed files only.* Faster still, but a change in one file can leave
  another file's mutants alive (shared validation, the simulation loop), so the final run before
  committing stays whole-engine.
- *Shorter versions of the whole-market tests under mutation.* Possible if a future score drop
  shows they are the only tests catching some mutants; not needed now.

---

## D-029 · Volatility is measured from the mid price, never from trade prices

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** The volatility estimator reads the mid, (best bid + best ask) / 2, on a fixed
sim-time grid. Trade prices are never used.

**Why.** Trades alternate between the bid and the ask ("bid-ask bounce", Roll 1984), which looks
like movement even when the market is still. Measured on the seed-187 noise market: consecutive
trade-price returns have lag-1 autocorrelation −0.17, and volatility from trade prices is **2.3×**
the mid-based value over the same hour. A test checks this on the live market.

---

## D-030 · Sample every 5 seconds of sim time

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** The mid is sampled at every 5,000 ms of sim time (tick ends on the grid).

**Evidence (volatility signature plot, seed 187, one hour, σ in ¢ per √second).**

| Interval | 0.1 s | 1 s | 5 s | 10 s | 30 s |
|---|---|---|---|---|---|
| Noise traders only | 1.23 | 1.03 | 0.81 | 0.73 | 0.61 |
| Noise + 2 market makers | 0.92 | 0.89 | 0.75 | 0.67 | 0.59 |

Short intervals overstate volatility because the mid itself flickers: noise orders placed inside
the spread and then cancelled or hit make it bounce back and forth (1-second mid returns have
autocorrelation −0.19). Sampling every second would overstate it by about 1.7×; sampling every
30 seconds reacts too slowly to a headline. 5 s is the compromise; the market makers flatten the
short end, as real liquidity providers do. (Zhang, Mykland & Aït-Sahalia 2005; Andersen, Bollerslev,
Diebold & Labys 2000.)

---

## D-031 · Two EWMAs, fast (30 s) and slow (120 s); users take the larger

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** Each 5-second sample updates two exponentially weighted moving averages
(RiskMetrics 1996) of the per-second squared log return: `v ← λv + (1 − λ)·r²/Δt`, with
`λ = 2^(−Δt/H)`, H = 30 s (fast) and 120 s (slow). Decay uses the real elapsed time, so a skipped
sample weighs the old estimate correctly. The market maker uses `σ = √max(v_fast, v_slow)`: it
reacts quickly when volatility jumps and stays steady when it falls. All math uses `detMath`.

**Why two (your review of the plan).** With only the 120 s average, one shock sample carries under
3% weight, so a sudden regime change takes minutes to show.

**Measured shock response** (calm regime, then exactly 4× volatility, sampled every 5 s; seconds
until the market maker's spread doubles; pinned in `volatility.test.ts`):

| | max(fast 30 s, slow) | slow 120 s alone | (fast 15 s, for comparison) |
|---|---|---|---|
| Formula spread δ | **30 s** | 95 s | 15 s |
| Quoted spread (rounded to whole cents) | **30–50 s** | 110–175 s | 20–25 s |

The quoted spread is slower than the formula spread because rounding away from the market adds up
to 2¢ to the calm spread, so doubling the quoted spread needs more of the shock absorbed. A 15-second
fast half-life would show a headline within about 20–25 s at the cost of a noisier estimate; it is
one parameter if we want it.

---

## D-032 · Volatility units, warm-up and missing samples

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.**
- **Units:** log return per √second of sim time. In cents per √second: σ × mid. Per minute: ×√60;
  per hour: ×60. No annualizing (CLAUDE.md: use the sim's own clock, never 252 trading days).
- **Warm-up:** both averages start at σ₀ = 4.3×10⁻⁵/√s (measured: ≈ 0.8¢/√s at $187) and the
  estimate reports `ready` after 24 returns. The first sample (at 5 s) only sets the baseline mid,
  so with no skipped samples it is ready at **125 s** of sim time: one baseline sample plus 24
  returns. (Corrected after Codex review; this said "24 samples (2 minutes)". Pinned on the live
  market in `volatility.test.ts`.)
- **Missing mid** (a side of the book empty at a sample): the sample is skipped; the next return is
  taken from the last good mid and divided by the real elapsed time, so it stays a fair per-second
  rate. Repeating the last mid instead would fake "no movement" and bias volatility down.

---

## D-033 · Avellaneda–Stoikov market maker, with k = 1.0 after a P&L investigation

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** Two market makers quote around a reservation price with an Avellaneda–Stoikov spread
(Avellaneda & Stoikov 2008):
- reservation `r = s − q·γ·σc²·τ` (s: others' mid; q: inventory in lots of 100; σc = σ × s, in
  ¢/√s): long → quotes lean lower so others buy from it; short → higher;
- spread `δ = γ·σc²·τ + (2/γ)·ln(1 + γ/k)`: an inventory-risk part that grows with volatility²
  and a competitive part set by how fast fills fall off with distance;
- quotes `toTick(r − δ/2, down)` and `toTick(r + δ/2, up)`;
- γ = 0.010 (mm-1) and 0.015 (mm-2) per cent; **k = 1.0 per cent** (plan: 1.5).

**The P&L investigation (your review: "if it's negative, investigate before committing").** At
k = 1.5 the market makers lost money on 5 of 6 runs (two market makers × three seeds). Breaking
every market-maker fill into edge and markout (seed 187):
- edge at the fill against the mid just before: **+0.77¢ per share**, about half its spread, as expected;
- the mid then moved against it by **0.81¢ per share within 5 seconds and never came back**
  (0.82¢ after 2 minutes); the loss came almost entirely from market orders.

Uninformed traders still beat it because this market has **no fair-value anchor**: price is the sum
of past order flow, so every order's impact is permanent and order flow predicts the future price.
Real market makers survive because value traders pull prices back (Week 3). Sweeping k:

| k (per cent) | P&L positive (of 6 runs) | MM fills per hour | MM at best price | Market spread |
|---|---|---|---|---|
| 1.5 | 1 | ≈ 3,700 | 50% | 1.27¢ |
| **1.0** | **6** | ≈ 2,500 | 34% | 1.35¢ |
| 0.75 | 6 | ≈ 1,600 | 21% | 1.38¢ |
| 0.5 | 6 | ≈ 570 | 7% | 1.40¢ |

k = 1.0 is the tightest setting that is profitable on every run while still at the best price a third
of the time. It was chosen from this sweep, not from a fill-rate calibration; calibrating k from
fill rates belongs with Week 3's tuning, once value traders anchor the price. A test requires
positive P&L marked to the mid for both market makers on three seeds.

**Out-of-sample check (Codex review).** Those three seeds (187, 1, 2) are the ones k was chosen on,
so that test guards against regressions but does not independently show profitability. Seeds 3, 4
and 5 were fixed in advance and run once at k = 1.0 (one sim-hour, P&L marked to the final mid):

| Seed | mm-1 | mm-2 |
| --- | --- | --- |
| 3 | +$151.48 | +$234.86 |
| 4 | +$158.15 | +$123.64 |
| 5 | +$223.44 | +$183.45 |
| *In sample (187, 1, 2)* | *+$197 to +$271* | *+$112 to +$159* |

Profitable on 6 of 6 out-of-sample runs, in the same range as in sample. A second test pins them.
k is still provisional: the fill-rate recalibration once value traders exist is unchanged
(CLAUDE.md, Open tuning).

---

## D-034 · A rolling 60-second horizon instead of a session end

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.** Avellaneda–Stoikov assumes trading stops at a time T and uses T − t. Our market runs
continuously, so the market maker always uses τ = 60 s, as if the session ended a minute from now.

**Alternatives.** Time to the 16:00 close: quotes would drift wider, then narrower, over the day for
no market reason, which would be confusing to explain and to see.

---

## D-035 · Post-only quotes, inventory limits and size rules

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.**
- **Post-only:** a market maker's bid is never at or above another trader's best ask, and its ask
  never at or below another's best bid (clamped one tick away), so it always provides liquidity and
  never takes it. Its own quotes are excluded when finding the best prices (`othersBest`), so it never
  prices off itself. Tested: in an hour of live market, every market-maker fill has it as the resting side.
- **Inventory:** lots of 100 shares; limit ±5,000 shares. On the side that would grow its position,
  size shrinks linearly with the position and stops at the limit, and no quote can take it past the
  limit (tested over the whole range).
- **Size under stress:** `500 × max(0.25, min(1, σ₀/σ))`, rounded down to whole lots: at 2× calm
  volatility a quote is 200 shares, at 4× or more it is 100.

---

## D-036 · Requote only on change; two market makers; who sets the visible spread

**Date:** 2026-10-10 · **Status:** Accepted

**Decision.**
- **Requote only on change (your review):** each arrival (Poisson, about 5 per second per market
  maker), a side is replaced only if its computed price or size differs from what is resting.
  Unchanged quotes keep their time priority. Changed sides are cancelled first, then placed, so a
  market maker never briefly crosses itself. Tested with a fake market: five identical arrivals in a
  row produce no orders at all.
- **Two market makers** (mm-1, mm-2) with slightly different risk aversion, so they compete at the
  best price.

**How the market changes with them** (seed 187, one hour):

| | Noise only | Noise + 2 MMs | Noise + 2 MMs that see 4× volatility (stub) |
|---|---|---|---|
| Average / median spread | 1.43¢ / 1¢ | 1.35¢ / 1¢ | 1.43¢ / 1¢ |
| Orders per side | 52.6 / 53.2 | 55.5 / 55.9 | 55.1 / 55.1 |
| Price range | $186.74–$187.13 | $186.65–$187.07 | $186.62–$187.09 |
| Orders sweeping more than 3 levels | 59 | 12 | 49 |
| Largest sweep / largest mid move | 10¢ / 3.5¢ | 6¢ / 3¢ | 8¢ / 5¢ |
| A market maker at best bid / ask | — | 35% / 33% | 1% / 1% |
| MM share of shares at the best prices | — | 17% | 0.1% |
| MM P&L (mm-1 / mm-2), marked to mid | — | +$197 / +$154 | +$31 / +$23 |

**Who sets the visible spread (your review).** At 4× volatility the market makers withdraw almost
completely (34% → 1% at the best price), but the market spread only moves from 1.35¢ to 1.43¢:
noise traders keep posting one-cent quotes and hold 83% of the shares at the best prices. The
withdrawal shows in sweeps (12 → 49) and mid moves (3¢ → 5¢), not in the spread, so "market makers
widened spreads 4×" would not show on screen today. **Proposed Week 3 tuning (not done now):**
1. make noise limit orders less aggressive (μ ≈ 15¢, θ = 0), so market makers set the best prices
   most of the time;
2. let noise traders' limit offsets widen with volatility too, as real limit-order traders do.
Both to be measured against this same report.

---

## D-037 · The page pulls one coalesced frame per animation frame from the worker

**Date:** 2026-10-17 · **Status:** Accepted

**Decision.** The simulation runs in a Web Worker (`src/worker/sim.worker.ts`). The page sends
`start` once, then one `frame` request per animation frame, and only after the previous frame has
arrived. The worker answers each request with one `Frame` (`src/engine/feed.ts`): status-bar
numbers (last, open, volume, clock, seed), best bid/ask, 20 book levels per side, the trades since
the last frame and the candles they touched. So the worker never posts more than once per
animation frame and frames never queue up, however busy the market is.

- At most 500 trades wait for the next frame (the newest); older ones are counted in
  `droppedTrades` but still counted in volume and candles. At 1× speed a frame carries 0–2 trades.
- The feed only reads the simulation, so taking frames cannot change the market (tested).
- A hidden tab gets no animation frames, so the market pauses with it.

**Alternatives.** *Worker pushes on its own timer:* simpler, but messages can pile up behind a
busy main thread. *SharedArrayBuffer:* needs cross-origin isolation headers on Vercel; not worth
it at one message per frame.

---

## D-038 · Demo market, 10-minute warm-up and 10-second candles

**Date:** 2026-10-17 · **Status:** Accepted

**Decision.** Every page load opens `createDemoMarket()`: seed 187, SPY from $187.00, 40 noise
traders and the two market makers. The worker first simulates 10 minutes (6,000 ticks), so the
page opens at 09:40 already trading, with the volatility estimate ready (125 s, D-032), a full
tape and about 60 candles. Candles are 10 seconds of sim time.

**Measured.** 10 minutes of this market simulate in 45 ms in Node; in headless Chromium the first
frame is on screen 125–130 ms after navigation, page load included. Every 10-second interval of
the warm-up has at least 32 fills, so the chart has no gaps. The "OPENING MARKET" state is shown
only if the warm-up takes longer than about 1 s (a CSS animation delay, no timer), so on a normal
machine it never appears.

**Alternatives.** *One-minute candles:* only 10 candles on load and a slow-moving chart at 1×.
*No warm-up:* an empty chart and tape on load, which reads as "not running".

---

## D-039 · The real clock decides only how many ticks run

**Date:** 2026-10-17 · **Status:** Accepted

**Decision.** `TickPacer` turns real elapsed milliseconds into whole 100 ms ticks (carrying the
remainder), times the speed. The worker is the only code that reads the real clock
(`performance.now()`), and only to ask the pacer how many ticks are due. What happens in a tick
depends only on the seed and the tick count. After a long gap (a hidden tab) at most 10 ticks run
and the rest is dropped, so the page never freezes simulating a backlog; sim time then lags wall
time, which is fine because the sim clock is its own.

**Tested (your requirement).** The worker's loop driven by smooth 60 fps frames, by random
0–250 ms frames, and at 4× speed gives a byte-identical fill log and book for the same number of
ticks, identical to a plain `sim.run`; the page ends up with the same trades and candles even
though the frames slice them differently.

---

## D-040 · Ticker tape, tick direction and panel numbers

**Date:** 2026-10-17 · **Status:** Accepted

**Decision.**
- **Tick direction:** a trade is "up" if its price is above the previous trade's, "down" if
  below; an unchanged price keeps the last direction (the zero-plus/zero-minus tick convention).
  The session's first trade counts as up. TAPE and the ticker use the same direction.
- **Ticker:** one item per trade (`SPY 1,340 @ 187.42 ▲`). It scrolls at 50 px/s when quiet,
  faster as items queue (up to 260 px/s). The demo market trades about 5 times a second, more
  than any readable strip can show, so when more than two strip-widths are waiting, the oldest
  waiting items are skipped and the strip shows recent trades. TAPE lists every trade. On load the
  strip starts already full, since the market is already running.
- **Panel numbers** follow the default layout (1 GP, 4 TAPE, 5 BOOK); panels that have not shipped
  are not drawn and the grid closes up, so today's numbers stay valid as panels 2, 3, 6–8 arrive.

---

## D-041 · A fictional ticker, MLAB, and a SIMULATED label

**Date:** 2026-10-17 · **Status:** Accepted (supersedes the "SPY" ticker in D-038 and D-040)

**Decision.** The market's ticker is MLAB (MarketLab), the engine default and the demo market alike,
and the status bar carries a small permanent SIMULATED label next to it. SPY is a real fund that has
never traded near $187, which finance judges would spot at once; a real symbol also implies real
data. CLAUDE.md now allows exactly two status labels: SIMULATED (always) and REPLAY (during rewind).

**Checked.** The rename changes only text: with "MLAB" mapped back to "SPY", the new 10-minute fill
logs give exactly the old pinned fingerprints (e645d6434f2a0b64 and f713b6e6055aebc3), so the two
pins were updated with no change to the market.

---

## D-042 · TAPE colors prints by aggressor side

**Date:** 2026-10-17 · **Status:** Accepted (changes TAPE's coloring in D-040)

**Decision.** In TAPE each print is green with ▲ if a buyer initiated it and red with ▼ if a seller
did, and the AGGRESSOR label takes the same color. Coloring by tick direction (D-040) could put a
red ▼ next to BUYER: a buyer lifting a lower ask than the previous trade's price. Side coloring is
the common time-and-sales convention and never contradicts its own label. The status-bar price and
the ticker keep tick-direction coloring: they answer "did the price go up?", TAPE answers "who
traded?".

---

## D-046 · Noise traders stand further back, and further still when volatile

**Date:** 2026-10-18 · **Status:** Accepted (changes D-024's μ and θ; the D-036 proposal)

**Decision.** Noise limit offsets become `δ = μ·E·w − θ` with μ = 12¢ (was 8¢), θ = 0.5¢ (was 2¢)
and `w = min(3, max(1, σ/σ₀))`, σ₀ = 4.3×10⁻⁵/√s. Only 4% of noise limits now land at or through
the mid (was 22%). The widening applies to the distance part only; an aggressive order is not made
more aggressive by volatility. Real limit-order traders stand back when volatility rises, and this is
what lets market makers' withdrawal show in the visible spread (D-036).

**Before → after** (D-036 market report: 40 noise traders + 2 market makers, one sim-hour, seeds
187 / 1 / 2; "4×" = every trader sees 4× volatility):

| | Before (μ 8, θ 2) | After (μ 12, θ 0.5, widening) |
| --- | --- | --- |
| Calm: average spread | 1.35 / 1.34 / 1.35¢ | 1.52 / 1.57 / 1.53¢ |
| Calm: a market maker at the best price | 34 / 33 / 34% | 33 / 35 / 33% |
| Calm: trades per hour | 19,511 / 19,466 / 19,251 | 9,032 / 9,152 / 8,844 (≈ 2.5 per second) |
| Calm: MM P&L (mm-1 / mm-2) | +$197/154, +$224/159, +$271/112 | +$452/400, +$550/497, +$489/534 |
| 4×: average spread | 1.43 / 1.43 / 1.41¢ | **4.99 / 5.25 / 4.91¢** |
| 4×: a market maker at the best price | 1.1 / 0.9 / 0.6% | 2.6 / 1.6 / 3.3% |
| 4×: orders sweeping more than 3 levels | 49 / 67 / 55 | 198 / 205 / 202 |

**Targets.** 4× spread ≥ 3¢: met. Calm spread 1.3–2.0¢: met. Market makers at the best price at
most 10% at 4×: met. **Calm market makers at the best price ≥ 60%: not met (33–35%).** A sweep on
seed 187 shows the lever is the market makers' k, not μ: at μ = 12, k = 1.5 gives 53% and k = 2.0
gives 66% (both profitable), while μ = 16–20 lowers profit and barely moves the share (μ = 20 loses
$1,200+ per maker). k is recalibrated from fill rates in D-049, and this target is checked again there.
The pinned 10-minute markets were re-pinned for this intended change.

---

## D-043 · Fair value: one state variable, moved by headlines

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** Fair value V (cents, unrounded: a belief, not a price) is the market's one piece of
truth. Only value traders read it.
- **Calm:** a random walk on its own random stream (`fundamental`), one step per sim second:
  `V ← V·exp(σ_V·Z − σ_V²/2)`, σ_V = 2.0×10⁻⁵/√s (≈ 0.37¢/√s at $187, half the calm mid volatility).
  Because the stream is separate, the existing pinned markets did not change.
- **Headline:** `V ← V·(1 + J)` at the start of the next tick, before any agent acts; J clamped to
  ±20%. A shock also carries a panic sensitivity s ∈ [0.5, 3] and a duration ∈ [10, 1,800] s. These
  fields match Tuesday's ScenarioParams, so the AI route maps onto the same call. Every shock is
  logged with its tick, so the same seed and the same shocks at the same ticks give the same market
  (tested, including under any frame timing).
- **Overlapping headlines (your review):** V jumps compound (each headline is new news); s becomes
  the larger of the active and the new one, never their product; the window runs to the later end.
  So FED ×5 lowers V by 0.97⁵ − 1 = −14.1% but panic sensitivity stays at 1.5. V is bounded to
  [start/5, start×5] whatever arrives.
- **Mid history:** the mid once per sim second for the last 600 s, for panic sellers' drawdowns.

---

## D-044 · Value traders (Chiarella–Iori fundamentalists, Farmer–Joshi thresholds)

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** 15 value traders, 0.5 arrivals/s each.
- Belief `Bᵢ = V·(1 + εᵢ + ηₜ)`: εᵢ ~ N(0, 0.03%) clipped to ±0.08% (once per trader), ηₜ ~ N(0, 0.03%)
  each arrival. The clip is below the smallest threshold, so no trader is a permanent bull or bear.
- Gap `g = (Bᵢ − mid)/mid`, threshold θᵢ ~ U(0.10%, 0.30%). Beyond it they place a **limit order at
  their margin**, `Bᵢ(1 ∓ θᵢ)`. It trades immediately only when the gap is large enough for that price
  to reach the other side of the book; just past the trigger, or with a wide spread, it rests (Codex
  review: an earlier version of this record called it always marketable). Either way they never chase
  past their own view, which is why the recovery after a crash stops near fair value instead of
  overshooting.
- Size `lots(200·(|g| − θ)/θ)`, between 100 and 1,000 shares; position limit **±6,000** (plan: 4,000).

**Why 6,000.** With 4,000, a second FED 10 minutes after the first moved seed 2's price only 0.46%:
value traders were still net short 12,021 shares from the first headline, so together they could sell
only 47,900 more, and noise traders' bids absorbed all of it. 6,000 restored the cascade on all tuning
seeds; 8,000 changed nothing further. Value traders are how news reaches the price, so their capital
limits how much news the market can absorb.

**Mean reversion (your review: test the gap decays).**
- *Displaced gap:* after BEAT, the AR(1) of (mid − V)/V over 5-second steps is **0.009** pooled over
  six seeds: the gap closes within one step. Tested (≤ 0.5).
- *Calm market, 5-minute steps:* **not met.** Pooled over 6 seeds × 8 hours, φ = 0.953 with value
  traders and 0.949 without them. In a calm market the gap wanders inside the traders' no-trade band
  (19–56¢), where by design nobody pulls it back; that is the Farmer–Joshi threshold behaviour. The
  largest calm gap over 8 hours was smaller with value traders on 5 of 6 seeds (e.g. 0.23% vs 0.36%),
  but on seed 4 they hit their position limits during a long drift (0.85% vs 0.83%). Listed in
  docs/LATER.md: lowering θ or adding a slow inventory unwind would anchor the calm price more.

---

## D-045 · Panic sellers: Granovetter threshold cascade with explicit stopping rules

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** 20 panic sellers, 1 arrival/s each. Each draws once: trigger drop dᵢ ~ U(1.5%, 4%),
window Wᵢ ~ U(20, 90) s, holdings Hᵢ ~ U(500, 3,000) shares. Triggered when
`1 − mid / max(mid over the last Wᵢ) ≥ dᵢ / s`; then market sells of U(200, 800) shares per arrival.
Stopping rules: (1) sells only what it holds, never short; (2) at most 20 s of panic; (3) stops early
if the mid recovers to within half its trigger of the high; (4) 300 s cooldown. **Rebuild (your
review):** when calm (drawdown under half its trigger) after the cooldown, it rests one passive bid of
up to 200 shares 2¢ below the mid (never above the best bid) until it holds Hᵢ again.

**Tuning (seeds 187, 1, 2).** The plan's U(0.5%, 3%) triggers and U(1,000, 6,000) holdings made
DOWNGRADE cascade on 2 of 3 seeds and pushed FED to −5.8%. With triggers from 1.5%, a −1% headline
cannot reach any trader, while FED's s = 1.5 brings triggers down to 1%.

**Repeated headlines (measured, six seeds, final configuration).** FED ×5 within 30 s: fair value
−14.1%, lowest mid −14.18% to −14.40%, ending within 0.2% of fair value; panic cascades once
(cooldowns). FED, then FED again 10 minutes later: all 20 panic sellers sell both times, having
rebuilt 92–98% of their holdings; the second FED moves the price −4.7% to −6.9% in its first minute,
deeper than the first on most seeds (past −5% on 4 of 6), because value traders start it already
short. No panic sale in a calm hour on any of six seeds.

---

## D-047 · The shock signature, the market maker's stress caps, and first-minute P&L

**Date:** 2026-10-18 · **Status:** Accepted

**Market-maker stress caps.** The first crash run sent the price to 1¢: at 40× calm volatility and a
long inventory, the Avellaneda–Stoikov reservation price `r = s − q·γ·σc²·τ` went below zero, `toTick`
clamped the ask to 1¢, post-only could not help because the bid side was momentarily empty, and noise
traders then priced off a 1¢ mid. The inventory skew |r − s| and the half-spread are now capped at 25¢
each. Neither binds in calm markets (pinned calm markets unchanged).

**Signature results** (demo market, 10-minute warm-up, then the headline; tuned on 187/1/2, then run
once on 3/4/5 with the tuning frozen):

| Preset | Seed | 60 s move | Worst | Panic sellers | Spread before → 30 s after | MM depth ≤10¢ | Overshoot recovered | MM P&L first 60 s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FED −3% | 187 | −4.29% | −4.29% | 20 | 1.15 → 16.8¢ | 1,788 → 226 | 97% | −$29,281 |
| | 1 | −4.03% | −4.03% | 20 | 1.31 → 16.9¢ | 1,774 → 298 | 90% | −$19,758 |
| | 2 | −4.26% | −4.26% | 20 | 1.31 → 12.4¢ | 1,784 → 259 | 91% | −$34,346 |
| | *3* | *−5.30%* | *−5.30%* | *20* | *1.28 → 18.5¢* | *1,713 → 287* | *98%* | *−$28,157* |
| | *4* | *−4.31%* | *−4.31%* | *20* | *1.35 → 12.5¢* | *1,778 → 278* | *93%* | *−$36,191* |
| | *5* | *−3.71%* | *−3.71%* | *20* | *1.48 → 7.5¢* | *1,765 → 223* | *95%* | *−$25,259* |
| CEO −6% | 187 / 1 / 2 | −7.27 / −7.02 / −7.25% | same | 20 each | 1.2–1.3 → 13–18¢ | ~1,780 → 227–300 | 92–99% | −$52k / −$37k / −$65k |
| | *3 / 4 / 5* | *−8.25 / −7.27 / −6.70%* | *same* | *20 each* | *1.3–1.5 → 7–19¢* | *~1,750 → 222–283* | *94–101%* | *−$53k / −$68k / −$46k* |
| BEAT +4% | all six | +3.95% to +4.19% | +4.03% to +4.22% | 0 | 1.2–1.5 → 1.4–2.1¢ | ~1,770 → 350–590 | — | −$17k to −$41k |
| DOWNGRADE −1% | all six | −0.89% to −1.06% | −0.96% to −1.13% | **0** | 1.2–1.5 → 1.6–4.1¢ | ~1,770 → 380–430 | — | −$2k to −$8k |

(Out-of-sample rows in italics. MM P&L is both market makers together, marked to the mid.)

**Targets.**
- FED moves 2–5% within 60 s and stays above −5%: met on 5 of 6 seeds; **missed on seed 3
  (out-of-sample), −5.30%.** Not retuned on an out-of-sample seed. The test pins the measured
  −5.30% ± 0.05% for seed 3 and asserts the hard −8% bound on every seed (an earlier `it.fails` would
  also have accepted a harness crash; Codex review).
- Panic only after news: met (zero before, 20 traders after, every seed). DOWNGRADE: zero panic, every seed.
- Market makers pull back visibly: spread ≥ 2×, met (5–14×); total depth within 10¢ ≤ 70%, met (8–16%).
  **"Market makers' share of the best quantity falls by ≥ 50%" moved the wrong way** (it rises, e.g.
  23% → 47%): noise traders step back three times further than the makers under stress (D-046), so the
  makers' *share* of what is left grows. The test uses the makers' *absolute* depth within 10¢ instead,
  which falls 84–88%.
- Partial recovery: the plan's "≥ 25% of the whole drop within 3 minutes" is met on 5 of 6 FED seeds
  (26–41%; **seed 5, out-of-sample, 17%**) and on only 1 of 6 CEO seeds (**10–18% on the others**):
  the share of the whole drop that can come back is capped by overshoot ÷ drop, and the price does return
  to fair value. The tests check what value traders actually produce instead: **≥ 50% of the overshoot
  past fair value recovered** (measured 90–101%), the mid staying below −1% (FED) / −4% (CEO), and
  ending within 0.5% of fair value.
- Bounded: worst mid −8.25% (CEO), never past −15% on CEO or −8% on FED.
- The book is one-sided for 4–7 seconds after FED/CEO (37–70 ticks); BOOK shows "NO BIDS" then.

**First-minute P&L (your review).** `Simulation.shockImpacts` records, per headline, each agent
type's change in cash + position × mid over the first 60 s (whole cents; sums to zero across types,
tested). Market makers lose on every headline and seed: adverse selection, trading with value traders
who know the news (in a market without value traders the loss is smaller, tested). It is in every frame
(`headlines[].pnlByType`) for Tuesday's narrator. Value traders gain $102k–$583k; panic sellers and noise
traders lose.

---

## D-048 · Offline headline presets and the command bar

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** Four fixed headlines, no network call (the demo fallback if the AI route or the Wi-Fi
fails): FED "Fed surprise hike 75bps" (−3%, s 1.5, 300 s), CEO "CEO arrested for accounting fraud"
(−6%, s 2, 300 s), BEAT "Earnings beat, guidance raised" (+4%, s 0.5, 300 s), DOWNGRADE "Analyst
downgrade to neutral" (−1%, s 1, 120 s). The command bar accepts the code, `SHOCK <code>` or
`MLAB <code>`; typing anywhere focuses it; anything else gets a friendly error listing the codes
(Tuesday it will go to the AI route). The worker applies the shock at the next tick; an unknown code is
ignored rather than stopping the market. The ticker shows the headline in amber and lets it jump the
queue of waiting trades; GP draws an amber marker with the code. The smoke test types FED and checks
the reply, the headline, the marker, a ≥ 1% fall within 10 s, a populated BOOK, no network request and
no console error.

---

## D-049 · Market makers' k from measured fill rates

**Date:** 2026-10-18 · **Status:** Accepted (replaces D-033's k = 1.0)

**Method.** In the full 77-agent market (1 sim-hour × seeds 187, 1, 2, no headline), every
market-maker quote's distance from the mid at placement (whole cents), its resting time and its fills
give λ(δ) = fills ÷ quote-seconds; k is minus the slope of a least-squares fit of ln λ on δ
(`testing/fillIntensity.ts`). Quoting at one k changes where fills happen, so we iterate:

| Quoting k | Measured k | Makers at the best price | Calm spread | P&L, 6 seeds × 2 makers (per hour) |
| --- | --- | --- | --- | --- |
| 1.0 | 1.65 (3 bins, R² 0.991) | 35% | 1.55¢ | +$495 to +$700 |
| **1.5** | **1.52** | **55%** | **1.38¢** | **+$378 to +$713** |
| 2.0 | 1.67 | 66% | 1.29¢ | +$274 to +$641 |
| 2.5 | 1.77 | 80% | 1.21¢ | +$118 to +$566 |

k = 1.5 is the self-consistent point (quoting at 1.5 measures 1.52). **Caveat:** at k ≥ 1.5 the makers
quote almost only 1–2¢ from the mid, so the fit rests on two distance bins (R² is trivially 1); the
three-bin fit at k = 1.0 gives 1.65. A test pins the measured k within ±20% of the quoted k.
**Target "calm makers at the best price ≥ 60%" (D-046): not met, 55%.** k = 2.0 reaches 66% and is
profitable, but it is not what the fill rates say.

---

## D-050 · Mutation runs run alone, with a long per-test timeout

**Date:** 2026-10-18 · **Status:** Accepted (adds to D-028)

**Decision.** `vitest.stryker.config.mts` sets `testTimeout: 60_000`, and a mutation run is never
started while another test run is going.

**Why.** Two things inflated Sunday night's scoped scores. (1) Running the unit suite at the same time
slowed every Stryker worker, and Stryker counts a mutant whose tests time out as detected
(`fundamental.ts`: 26 timeouts). (2) Under coverage instrumentation the 77-agent tests can exceed
Vitest's default 5 s, so a mutant that only made a test slower failed it and counted as killed; the
same 5 s limit also failed Stryker's dry run twice. Re-measured alone: today's changed files 96.84%
with 6 timeouts (was reported as 99.2%); the whole engine **95.69%** (2,019 of 2,110), measured before
the last gap tests. Every remaining survivor in today's files was reviewed: all are equivalent
(comparisons whose branches agree, symmetric noise, a 4×10⁻¹⁰ drift term, paths that need time to run
backwards) except those fixed by new tests.

---

## D-051 · Headline spam is safe: rate limit, bounded history, each headline sent once

**Date:** 2026-10-18 · **Status:** Accepted (Codex review, HIGH)

**Problem.** A burst of valid commands added a permanent log entry and P&L record per headline, every
tick scanned all P&L records, every frame resent every headline, and the ticker made a DOM node for
each one and never dropped it: unbounded work in the worker and the page.

**Decision.**
- **Rate limit in the engine:** `Simulation.applyShock` accepts at most one headline per 3 s of sim
  time and refuses (as data, `SHOCK_TOO_SOON`, never thrown) while one is pending or the last is
  under 3 s old. Nothing is queued. The command bar shows "The market is still digesting the last
  headline. Try again in N s." The rule lives in the engine so no caller can bypass it.
- **Bounded history:** the last 50 headlines and P&L records are kept. Only records still inside their
  60 s window are scanned each tick (at most 20, given the spacing), then finalized and left alone.
- **Each headline is sent once:** frames carry headlines applied since the last frame and P&L records
  finalized since the last frame, by sequence number. The page keeps its own last 50.
- **Ticker:** at most 20 DOM items; waiting trades are dropped first, then the oldest.
- **Commands:** at most 200 characters, refused without being echoed.

**Tested.** 1,000 FED commands, ten per tick for 10 s of sim time: 4 accepted (0, 3, 6, 9 s), at
most one headline and one P&L record per frame, 4 entries in the log, well inside a 5 s budget. 70
headlines over a session: 50 kept. Playwright types FED 30 times: the page keeps running (clock and
prices move), the reply says "still digesting", at most 3 markers, at most 20 ticker items, no errors.

**Floor check (Codex: the caps set no lower bound on the price).** CEO ×20 at the fastest allowed
spacing (every 3 s), six seeds, 10 minutes after: fair value falls to 29.0% of the start
(0.94²⁰), and the lowest mid is 28.9–30.4% of the start, within −0.6% to +4.7% of fair value; the
lowest trade on any seed is $53.99. So the price never falls through fair value; it follows 20
compounding fraud headlines. That is below the 50% threshold set in review, so an LULD-style band is
proposed (not built) in the report for 2026-10-18.

---

## D-052 · /api/interpret: Claude Haiku 5.5, structured outputs, clamped params, offline fallback

**Date:** 2026-10-18 · **Status:** Accepted

**Model: `claude-haiku-5-5`** (Claude Haiku 5.5, released 2026-10-07; verified against Anthropic's
live models overview and the model's own page, because the model table bundled with our tooling was
cached before its release and listed only Claude Haiku 4.5). It is the current Haiku, described as
the fastest model, "for high-volume, latency-sensitive tasks such as classification, extraction,
and routing", which is exactly this job: one headline in, five numbers and a reason out.
**Pricing:** $0.10 per million input tokens and $0.50 per million output tokens for prompts up to
100,000 tokens (ours are about 500 tokens); $0.50 / $2.50 above 100,000. At roughly 500 input and
200 output tokens a call costs about $0.00015, so 1,000 judge headlines cost about $0.15.

**Request.** `client.messages.parse` with `output_config: { effort: "low", format: zodOutputFormat(ModelOutput) }`,
`max_tokens: 2048` (thinking is on by default on this model and counts toward `max_tokens`), a 6 s
timeout and no retries.

**Consistency (your question: temperature 0).** Claude Haiku 5.5 does not accept a temperature:
the only accepted value is 1 (or omitting it); any other value, any `top_k`, and any `top_p` other
than its default return a 400. So the same headline is kept consistent by the fixed system prompt,
low effort, structured outputs, and the 1-hour cache of identical headlines. The live check measures
how stable the params are across repeated calls.

**Contract.** The model can only return `ModelOutput` (relevance, fair-value change in percent,
panic sensitivity, duration, volatility and liquidity multipliers, reason). Structured outputs
guarantee the shape but not numeric ranges, so the server converts and clamps every number with the
engine's own `clampShock` (fair value ±20%, panic 0.5–3, duration 10–1,800 s, volatility 1–3,
liquidity 0.25–2). `not_news` means no effect. The reason is stripped of digits and capped at 120
characters, and the UI labels it "AI's reason": every number on screen comes from the clamped params.

**Prompt injection.** The headline is user data inside `<headline>` tags (angle brackets removed),
and the system prompt says to classify it, never follow it. Even when the model is fooled, it can
only pick in-range numbers; nothing it returns is executed. Tested with a fake model returning
extreme values; the live check sends real injection attempts.

**Failures never stop the demo.** No key, a timeout, an API error or rate limit, a refusal, a
truncated or invalid answer, or an unreachable route (checked in the page too, for no Wi-Fi): the
headline maps to an offline preset only on a clear keyword match (negatives such as "miss" and "cuts
guidance" are checked before positives, so an earnings miss is never BEAT), otherwise nothing
happens and the message is "AI unavailable · try FED, CEO, BEAT or DOWNGRADE."

**Cost control.** Identical headlines (case and spacing ignored) are cached for an hour, up to 500.
Per visitor IP: 20 requests a minute and 100 an hour (judges share one Wi-Fi network); per serverless
instance: 300 an hour. Headlines are 1–200 characters, bodies at most 1 KB, same-origin POST only.
These limits live in memory, so they are per instance and best effort; **the hard cap is the spend
limit on the Anthropic workspace.**

**Security.** `ANTHROPIC_API_KEY` is read only in the route handler on the server (Vercel
environment variable, no `NEXT_PUBLIC_` prefix), never logged or echoed; checked after each
production build that the client bundle contains neither the variable name nor the SDK.

**Determinism.** The applied, clamped params are what the simulation records and what a replay
would feed; the headline text is only a display label.

---

## D-053 · Volatility and liquidity multipliers

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** A shock also carries `volatilityMultiplier` (fair value's random-walk σ, clamped to
[1, 3]) and `liquidityMultiplier` (market makers' base quote size, clamped to [0.25, 2]), both for
the shock's duration. Overlapping headlines take the more stressed values (larger volatility, smaller
liquidity) until the later end, as panic sensitivity does (D-043). **The four presets stay at 1 and
1**, so their validated signature numbers (D-047) are unchanged; all pinned markets were unchanged.
Tested: 3× volatility triples the walk's spread during the shock and returns to 1 after; liquidity
0.25 leaves the market makers with less than 60% of their usual depth near the mid after FED.

---

## D-054 · WHO: aggressive volume by trader type, exact shares, percentages that add to 100

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** For a window of sim time, WHO counts each fill's aggressor (the side whose incoming
order caused the trade) by trader type and side: "selling (hit bids)" and "buying (lifted asks)".
Shares are exact integers from the fill log; percentages are whole numbers by largest remainder
(ties by name), so they always sum to exactly 100 (tested on 5,000 random splits) and each is within
one point of the exact share. The panel shows the last 60 s by default; clicking a GP candle shows
that candle's 10 s window from a 10-minute buffer in the worker. Example after FED, seed 187, first
candle: 69% of selling came from value traders (the informed selling that starts the move), 21% from
panic sellers.

---

## D-055 · The desk-chat narrator: deterministic, paced, every number from the engine

**Date:** 2026-10-18 · **Status:** Accepted

**Decision.** The narrator runs in the worker at every tick end and writes from templates over
engine numbers only: the headline and new fair value, value traders' shares in the first 5 s, panic
started and peaked ("20 of 20 panic sellers"), the spread widening (2 s average at least 6¢ and 3×
the 2 minutes before), a liquidity vacuum of 2 s or more, the recovery of the overshoot, the
first-minute P&L by type (D-047), and a quiet-market note after 60 s with nothing else to say.
**Pacing:** one message per 4 s of sim time (a headline posts at once); at most 5 waiting, the least
important dropped first. First runs showed the problems this fixes: single-tick spread spikes
produced false "spread widened" notes in a calm market, panic posted four updates in 12 s, and the
informed-flow message (the cause of the move) was crowded out. Tests check every number against a
recount of the fill log, the pacing, determinism (and identical chat under any frame timing), a calm
hour (about one quiet note a minute, no panic or vacuum talk) and a scripted 3-second vacuum. Rule
boundaries are tested against a fake simulation driven tick by tick.

**Mutation (D-050 again).** A first run reported 97% for the narrator, but 308 of its 473 mutants
were timeouts: the whole-market story test built its market in the `describe` body, so Vitest ran it
while collecting the file even when the suite was skipped under mutation, and a mutant that broke
that setup crashed the file and counted as "survived". Fixed (setup in `beforeAll`), then measured
with only the narrator's own fast tests: **87.3%** (405 killed, 8 timeouts, 60 survivors, listed in
docs/LATER.md). attribution.ts 93.4%, feed.ts 97.1% (7 timeouts).

---

## D-056 · Student orders and headlines enter through a deterministic command queue

**Date:** 2026-11-08 (ported from the trading-UI branch, where it was numbered D-052) · **Status:** Accepted

**Problem.** The student must trade against the crowd (TKT) without breaking determinism: the same
seed and the same inputs must give the same market, or reruns, scenario links and tests mean nothing.

**Decision.**
- Orders, cancels and headlines are *commands*. The UI posts them; the engine applies them at the
  start of the next tick, before any agent acts. Step order: scheduled (scenario) shocks, the pending
  shock (a preset, an AI headline from `/api/interpret` via `applyParams`, or `SHOCK <pct>` via
  `applyCustomShock`), user commands, agent arrivals. All headlines share the one pending slot and
  the 3 s spacing of D-051. The real clock only decides how many ticks run, so frame timing can never
  change what a command does.
- Limits live in the engine, returned as data (`UserRejectReason`), never thrown: 100,000 shares per
  order, 500,000 position, 20 commands waiting, 100 user events kept.
- The user is an owner (`"user"`) like any agent, so fills carry the same arrival-quote fields and
  attribution stays exact: WHO and the narrator name the student's flow "you".
- `SHOCK <pct>` and scenario shocks set the D-053 volatility and liquidity multipliers to a neutral
  1, so they behave exactly as written before D-053 existed; only AI and edited headlines set them.

**Tested.** `userTrading.test.ts` (14) and `feedTrading.test.ts` (10), including determinism across
frame timings and a mutation check on the position limit.

---

## D-057 · Scenarios are data: scheduled shocks, a seed, a link

**Date:** 2026-11-08 (ported; was D-053) · **Status:** Accepted

**Problem.** A professor needs to assign "a rate hike is announced, design a strategy" and get
comparable results from every student.

**Decision.** A scenario (`engine/scenarios.ts`) is a seed, a brief, a task and a list of shocks at
fixed sim times from the open (`scheduleShock`). `?scn=<id>&seed=<n>` reopens exactly that run, and
`LINK` copies it. Same link, same market, same headlines at the same moments. Unknown scenario or a
bad seed falls back to free play with a visible message, never a crash. Six scenarios ship: free play,
rate shock, earnings miss then guidance cut, accounting fraud, bad news then a reversal, and
"buy 50,000 shares quietly" (market impact and slippage).

**Warm-up.** Every run, free play included, opens through `createScenarioMarket`, which warms the
market up before the feed exists. So the desk-chat narrator (D-055) starts watching at the open
(09:40:00) instead of posting ten minutes of warm-up commentary in the first frame. The market itself
is identical either way: the narrator only reads.

**Tested.** `scenarios.test.ts` (12): determinism, direction and size of each move, two-sided book.

---

## D-058 · Execution report in half-cents, split into spread and impact

**Date:** 2026-11-08 (ported; was D-054) · **Status:** Accepted

**Decision.** Implementation shortfall against the arrival mid (D-010). The mid can be a half cent, so
every amount is kept as integer "X2" (twice the cents) and shown with `formatDollarsX2`, so spread
cost + impact cost + resting-fill edge equals the total exactly on screen. Spread = aggressive
quantity × (touch − mid); impact = the rest. The ticket's pre-trade estimate walks the book with the
same rules as the engine and is checked against the engine's real fills for market orders on both
sides (`estimate.test.ts`).

---

## D-059 · Panel numbers keep their slots; NEWS borrows slot 7; PAUSED is a label

**Date:** 2026-11-08 (ported; was D-055, which put NEWS in the CHAT slot until the narrator existed) ·
**Status:** Accepted

**Decision.** Panel numbers follow the default layout: 1 GP, 2 WHO (the CROWD slot; CROWD is cut),
3 CHAT, 4 TAPE on the left; 5 BOOK, 6 TKT, 7 NEWS, 8 EXR on the right. NEWS holds the scenario brief,
task, stats, headlines and who gained or lost; it borrows STRAT's slot 7 until STRAT ships, when NEWS
becomes an on-demand function as CLAUDE.md describes (docs/LATER.md). The editable AI preview of
D-052 stays a strip directly under the command bar, so the headline you typed and its parameters sit
together and Tab from the bar lands on the first field.

**Grid.** Eight panels do not fit one right-hand column at 1440×900 (BOOK fell to 4 levels a side,
failing the smoke test's "more than 5", the ticket's SEND button was cut off, and EXR's nine columns
ran together). So the grid has four columns: GP across three, BOOK and TKT on the right, WHO / CHAT /
NEWS under GP, and TAPE and a two-column EXR at the bottom. The rows are fixed in CSS, so the NEWS
strip appearing or disappearing never moves the panels.

Green and red stay price direction only, so BUY/SELL are amber and P&L is a signed number.
**Deviation from "REPLAY only" status labels:** a PAUSED (and speed) tag appears while the market is
paused or fast, because a frozen screen would otherwise look broken.

---

## D-060 · Pressing Enter on a command must not activate a button it opens

**Date:** 2026-11-08 (ported; was D-056) · **Status:** Accepted

**Problem found in the browser test.** HELP opened a dialog whose Close button was auto-focused; the
same Enter that ran the command then pressed Close, so HELP flashed and vanished.
**Fix.** The dialog itself takes focus, not a button. A Playwright test now covers it.

---

## D-061 · Command words vs headlines: a command needs its own shape

**Date:** 2026-11-08 · **Status:** Accepted

**Problem.** The command bar treats anything it does not know as a headline for `/api/interpret`
(CLAUDE.md, Command bar; D-052). The trading commands added in D-056 are also ordinary English words
that start real headlines: "Buy now, pay later lender collapses", "Run on regional banks", "Pause in
Fed hikes expected", "Seed funding dries up". Treating them as commands would answer real news with
"not a number of shares"; treating every miss as news would send a typo like `BUY 5OO` to the AI,
which might move the market.

**Decision.** A command word counts only with its own shape, and numbers after one always mean a
command:
- `BUY` / `SELL` followed by something that starts like a number is an order, parsed strictly; a
  mistake is a friendly error. Followed by words, it is a headline.
- `SHOCK` followed by a preset code or a number is a shock; followed by words, a headline (as before).
- `PAUSE`, `RUN`, `CANCEL`, `RERUN`, `LINK`, `HELP` run alone (and `CANCEL ALL`); followed by a number
  they are an "Unknown command" error; followed by words, a headline.
- `SPEED` / `SEED` with a number are commands (errors if out of range); with words, headlines.
  `SCN` is not an English word, so it is always a command; `SCENARIO …` with several words is news.
- Anything else stays a headline, exactly as before.

**Tested.** `command.test.ts`: every pre-existing test unchanged, plus fifteen real-looking headlines
that start with command words, and number-after-command errors. A Playwright test sends "Buy now, pay
later lender collapses" with the AI mocked and checks it reaches the AI preview, not the order ticket.

---

## D-062 · The student's strategy: a fixed rule menu, decided once a sim second, traded as the student

**Date:** 2026-11-09 · **Status:** Accepted

**Decision.** A `StrategySpec` (`engine/strategy.ts`) is data from a fixed menu, never code: one
entry rule (buy or sell short after a drop or a rise of X% within N s, measured from the window's
high or low), any of three exits (stop loss and take profit measured from the entry's arrival mid,
and a time exit), a size and a cooldown. `clampStrategy` clamps every number (move 0.1–20%, window
5–300 s, stop 0.1–20%, target 0.1–50%, time exit 5–3,600 s, 1–10,000 shares, cooldown 0–600 s)
and adds a 300 s time exit if every exit is off. `StrategyRunner` is a pure state machine.

- **Cadence (a deliberate exception to D-023).** The runner decides at the start of each tick that
  begins on a whole sim second, from the mid MidHistory sampled at that second, not at Poisson
  arrival times. A fixed one-second check is what a student expects and what the glass box's
  Python can reproduce exactly (D-065). Step order: scheduled shocks, pending shock, user commands,
  **strategy**, agent arrivals.
- **Reference price.** Stops and targets are measured from the arrival mid of the entry (the price
  the student intended, D-010), so the rules are a pure function of the price; what the fill cost is
  EXR's job. Every decision records the numbers it compared, for the glass box.
- **Orders.** Market orders sent as the student (`user`), through the same path as manual orders:
  fills carry arrival quotes and appear in EXR (SRC = STRAT) and on the desk. Because the account is
  shared, self-trade prevention (D-008) cancels a manual resting order that the strategy's order
  would hit, as on a real desk where an algorithm and its trader share an account (tested).
- **Own shares only.** The runner tracks its own position and cash from its own fills; an exit
  closes only those, never the student's manual shares. One position at a time.
- **Closing retries.** Right after FED the bid side is empty for a few seconds (docs/LATER.md), so a
  closing order can be refused or only partly filled. Found by a test: STOP left 500 shares behind.
  The runner now stays "closing" and retries a market order for what it still holds once a second
  until flat, with no new entries meanwhile; retries are execution, not rule decisions, so they are
  in EXR but not in the decision log. A replaced or stopped strategy keeps closing until flat.
- **Commands.** `startStrategy` / `stopStrategy` go through the user command queue (D-056), so they
  take effect at a tick start like any order. Starting a new strategy stops the old one first.
  RERUN, SEED and SCN start a running strategy again at the open, so the same seed and spec give
  the same run.

**Tested.** `strategy.test.ts` (every rule at its exact threshold and half a cent away, exits for
longs and shorts, cooldown, closing retries, caps), `userStrategy.test.ts` (the FED demo on seed 187,
identical fill logs across tick batching, manual shares untouched, STOP and replacement, self-trade
prevention, frames). Demo check: FED on seed 187 triggers a 3% drop within 60 s whether sent at +0,
+10, +30 or +60 s (deepest 60 s drop 3.71–4.25%); no retuning.

**Mutation.** See D-065's numbers under Tested; survivors in docs/LATER.md.

---

## D-063 · Sharpe annualized with the sim's clock; max drawdown

**Date:** 2026-11-09 · **Status:** Accepted (replaces D-032's "no annualizing" for Sharpe only)

**Decision.** `engine/metrics.ts` is the one definition, used by the frame, the formulas on screen
and the generated Python:
- Equity E = the strategy's own cash + its shares × mid, once per evaluated sim second.
  Returns r_t = (E_t − E_(t−1)) ÷ capital, where capital = size × the first mid the strategy saw.
- Sharpe = (mean(r) − r_f) ÷ sd(r) × √(periods per year), with the sample standard deviation
  (n − 1). One return per sim second, and a trading year of 252 sessions × 23,400 s (09:30–16:00),
  so periods per year = 5,896,800 and the factor is √5,896,800 ≈ 2,428.33. The 252 is sessions per
  year, never "each sample is a day": the sample interval comes from the sim clock. r_f = 4% a year
  (a round figure near short T-bill yields) ÷ 5,896,800 per second. Null with fewer than 2 returns
  or none varying.
- Max drawdown: the largest fall of E from its running peak, in dollars and as a share of capital.
- **Honesty about noise.** The panel and the glass box always show how many one-second returns are
  behind the number, with a note that short runs are noisy and a Sharpe from minutes of data means
  little: on the demo it reads above 100 after a minute, which is the mission 7 lesson, not skill.

**Tested.** `metrics.test.ts` (hand-computed series), and exact equality with the Python (D-065).

---

## D-064 · Plain English → StrategySpec through /api/interpret; offline parser labelled offline

**Date:** 2026-11-09 · **Status:** Accepted

**Decision.** The same route, model, 6 s timeout, no retry, rate limits and failure handling as
headlines (D-052). A body `{"kind": "strategy", "text": …}` (1–300 characters) is a strategy;
every other body is a headline, exactly as before.
- **Contract.** `StrategyModelOutput`: the entry rule is an enum of the engine's four; percents and
  seconds are plain numbers; exits may be null. An idea the menu cannot express ("buy when the CEO
  tweets", moving averages) answers `expressible: "no"` with a reason, and the page says what the
  menu can do instead of forcing a rule. The server clamps with the engine's `clampStrategy`; the
  reason is stripped of digits. The text sits in `<strategy>` tags as data; injection can at most
  pick an in-range rule. Defaults when the text gives no number: 60 s window, stop 2%, target 2%,
  time exit 300 s (only if no exit is named), 500 shares, 30 s cooldown.
- **Offline.** `parseStrategyOffline` reads only plain menu phrasing (a side word, a drop or rise
  word, a percent, optional window, exits and size) and returns null rather than guess; "sellers"
  is not "sell". It runs on the server with no key or on any model failure, and in the page if the
  route is unreachable. Its results are always labelled "UNDERSTOOD OFFLINE · NOT THE AI" and carry
  no reason, so they are never mistaken for the AI's.
- **Preview.** The spec is shown editable, with a plain-English line per rule (`glassbox/english.ts`),
  before it trades; START (or Enter on an empty command bar) starts it.

**Tested.** `strategyInterpret.test.ts` (schema, clamping, unsupported ideas, every failure path,
rate limit, offline parser cases), route tests, and a hand-run live check
(`LIVE=1 npx vitest run src/lib/interpret.live.test.ts`) with unsupported ideas and injections.

---

## D-065 · The glass box: Python generated from the spec, proved equal to the engine

**Date:** 2026-11-09 · **Status:** Accepted

**Decision.** "Show me what I built" opens a full-screen overlay: English (the student's sentence,
the AI's reason or the offline label) → rules (the spec) → formulas with this run's numbers (from the
decision log and the frame's metrics) → Python. The Python (`glassbox/python.ts`) is generated from
the spec the engine is running by a template, never by the LLM. It mirrors `strategy.ts` and
`metrics.ts` operation for operation (`ref * (1 - pct)`, plain left-to-right loops: Python 3.12+'s
`sum()` uses compensated summation and would differ in the last bits). The runner records exactly
what its rules read (the window before its first second, then every evaluated second), and the glass
box can download that as `run.json`, so `python3 strategy.py run.json` gives a student the same
decisions and Sharpe.

**Known difference.** If the book cannot take a whole exit, the engine keeps closing and holds off
new entries until flat (D-062); plain Python does not see the book, so only then can the two differ.
The glass box says so.

**Tested.** `strategyPython.test.ts` runs the generated program with `python3 -I` and requires the
engine's decisions, Sharpe and max drawdown **exactly**: on live runs (the FED demo on seed 187, a
short through the whipsaw, both other rules in a calm market and a crash), with the recorded input
checked against mids the test samples itself (its warm-up on an identical twin market), and on
scripted prices that land exactly on every level, on the window's edge and inside a cooldown. It
**fails, never skips**, if python3 is missing (GitHub's ubuntu runners have it). Deliberate breaks
of the Python (`<` for `<=`, no cooldown, an open window edge, both stop comparisons, the short
target formula, the mean over n − 1, the time-exit boundary) each fail it; the one that does not
("take profit checked even after a stop") is equivalent, since both cannot trigger at once.
Mutation on the engine side: strategy.ts 85.0% → 98.0% and metrics.ts 95.1% after the edge tests;
every remaining survivor is equivalent (listed in docs/LATER.md).

---

## D-066 · Function codes open in the active panel; STRAT takes slot 7 back from NEWS

**Date:** 2026-11-09 · **Status:** Accepted (completes D-059's slot-7 note)

**Decision.** Typing a function code alone (`GP`, `WHO`, `CHAT`, `TAPE`, `BOOK`, `TKT`, `STRAT`,
`NEWS`, `EXR`, or after `MLAB`) opens it in the active panel; a code already on screen swaps places
with it, so nothing is shown twice. The active panel is panel 7 until another panel is clicked (amber
border). The default layout is now CLAUDE.md's: 7 is STRAT. NEWS opens by code; an assigned
scenario (`?scn=…`) and `SCN <name>` open with NEWS in the active panel so the brief is read first.
Following D-061, a code followed by words is a headline ("Tape shows heavy selling"), except
`STRAT <idea>` (not an English word: a strategy) and `NEWS <headline>` (the headline, prefix
dropped). `STOP` alone stops the strategy; "Stop-loss orders pile up" is a headline.

**Tested.** `command.test.ts`; e2e opens NEWS by its code and runs the demo from STRAT in panel 7.

---

## D-067 · QA fixes: one change baseline, side hues, announced fills, honest fallbacks

**Date:** 2026-11-09 · **Status:** Accepted (replaces D-042's side coloring)

From a QA pass on the deployed build. Each item's cause and fix:
- **One change baseline.** The status bar measured change from the 09:30 start price (187.00), NEWS
  from the price when the run opened. Both now use the **scenario open**: the last trade price in the
  run's first frame (`MarketState.openPrice`).
- **Green and red are price direction only.** TAPE colored its price, arrow and AGGRESSOR label by
  aggressor side, and BOOK tinted bid bars green and ask bars red. The TAPE price and arrow now follow
  the tick (up or down from the previous trade); AGGRESSOR and BOOK bars use two neutral side hues
  (`--bid` steel blue, `--ask` mauve). Every other green/red use was checked and is price direction:
  candles, status-bar change, flashes, ticker items.
- **Resting orders that fill are announced.** A fill of the student's resting order by someone else
  logged nothing, so the last message stayed "resting". The engine now logs a `fill` user event per
  agent order that hits it ("SELL 100 @ 186.96 filled", or "…: 40 filled, 60 still resting").
- **No numbers from no data.** The narrator's quiet clock started at 09:30, so at 09:40 it posted
  "Quiet market: … 0.0 trades a second" from one tick of observation. It now starts when the narrator
  starts watching, so the first quiet note comes after a full minute of trading.
- **Offline fallback says why.** It matches events, not names ("CEO tweets" is not fraud), and the
  reply now quotes the words that matched ("“record earnings” matched the offline preset BEAT") or
  says what offline mode can do. HELP says the same. Server and page share `offlineFallback`.
- **One way to show a mid** (`formatMidX2`): a half cent shows as a third decimal in BOOK, TKT and EXR.
- **SHOCK** on a rise adds no panic unless asked; values past the limits are capped and the reply says
  which ("capped to the engine's limits: fair value +999.0% → +20.0%").
- **Layout.** Scroll areas fade a cut line instead of showing half of it (`useOverflowFade`); NEWS pins
  its title, progress and target tracker; TKT's SEND sticks to the bottom; panel titles never
  truncate (the header note gives way); BOOK marks the student's resting orders (`·YOU`) and lists
  any beyond the levels shown.

## D-068 · Color tokens: one file, amber in three places, sides refined

**Date:** 2026-11-17 · **Status:** Accepted (refines D-067; starts the UI overhaul, D-068 onward)

The terminal read as an "AI demo": amber was on every title, header, label, chip and button, so
nothing stood out. Now every color comes from one file and amber means one thing: "this is where you act".
- **One token file.** `src/components/terminal/tokens.ts` holds every color. `layout.tsx` sets them as
  CSS custom properties on `<html>`; CSS modules use only `var(--…)`; the canvas chart and the flash
  hook import the values. `tokens.test.ts` fails on any color literal in `src/app` or
  `src/components` outside that file, and on any `var(--x)` that no token defines.
- **Palette.** Background `#000000`, panels `#0A0A0A`, borders `#1F1F1F`, data `#E6E6E6`, labels
  `#7A7A7A`, up `#26A65B`, down `#E5484D`, accent amber `#F5A623`.
- **Amber (`accent`) only in three places:** the active panel's border, the one primary action button
  on a screen (TKT's SEND in the terminal; START SESSION on the launcher), and the command-line cursor.
  The test pins the selectors allowed to use it. Panel titles, column headers, labels, chips, the
  SPREAD row, the speed buttons and HELP text are label gray; a selected segment is white on `#1F1F1F`.
- **PAUSED** is a white-on-red `● PAUSED` badge in its own `alert` token (`#C21F2A`), not amber and not
  the price-down red.
- **Focus and selection.** The focus ring is white (it must stay visible on black); `::selection` is
  gray.
- **Sides, refining D-067.** TAPE keeps D-067: the price and arrow follow the tick; the side is a
  neutral gray B/S (no side hue). BOOK depth bars are muted green (bids) and muted red (asks), as on
  professional depth ladders: the side of the book, not a price move. The TKT BUY/SELL toggle fills
  green or red when selected. D-067's steel-blue and mauve hues are retired. Everywhere else green
  and red remain price direction only.

## D-069 · Two button tiers: amber primary, outlined secondary; "BACKTEST"

**Date:** 2026-11-17 · **Status:** Accepted

A filled white or gray "selected" button for STRAT's actions read as a component-library template.
- **Primary:** the accent fill, exactly one per screen: TKT SEND in the terminal, START SESSION on the
  launcher (D-068).
- **Secondary:** outlined: transparent background, 1px `#E6E6E6` border, `#E6E6E6` text, square
  corners, `#1F1F1F` on hover. Used for STRAT START, BACKTEST and the launcher's secondary actions.
  The spec is `SECONDARY_BUTTON` in `tokens.ts`; `tokens.test.ts` checks the `.secondary` rule
  against it and fails on any rule that fills a background with the data color (no filled white
  buttons).
- Everything else stays a quiet chip (gray border); a selected segment is white text on `#1F1F1F`.
- STRAT's "SHOW ME WHAT I BUILT" is renamed **BACKTEST**; it still opens the glass box (D-065).

## D-070 · Type hierarchy: three sizes, no numbered panel boxes

**Date:** 2026-11-17 · **Status:** Accepted

Everything was 12px, so nothing led the eye. Now there are three sizes, as `TYPE` in `tokens.ts`
(emitted as `--fs-label`, `--fs-data`, `--fs-hero`):
- **22px bold:** the last price in the status bar, the one number you look at first.
- **13px:** all data (the body default), tabular figures, monospace.
- **11px gray:** panel titles (uppercase, letter-spaced 0.08em), column headers, labels, units,
  buttons and secondary text.
- **Panel number boxes dropped.** The header is now `GP · MLAB PRICE` in 11px gray. The slot stays
  as `data-slot` for tests and for the active-panel logic until code routing changes in step 4c.
- STRAT's STOP joins START and BACKTEST as an outlined secondary button (D-069): it is the panel's
  main action while a strategy runs. NEW and CANCEL stay quiet chips.

## D-071 · Step 2b: quieter panels

**Date:** 2026-11-17 · **Status:** Accepted

- **GP is the active panel on load** (the amber border sits on the chart). Until step 4c reroutes
  function codes, a code typed while GP is active opens in panel 7, so the chart is never replaced.
- **Panel headers: code only**, in label gray (`GP`, `WHO`, `TAPE`, `BOOK`, `TKT`, `EXR`, `STRAT`,
  `CHAT`), with useful detail as right-aligned gray meta: `MLAB · 10S` (GP), `MLAB` (BOOK), `60S`
  (WHO, or the clicked candle's window and `ESC`). The descriptions ("WHO MOVED THE PRICE", "ORDER
  TICKET", …) are screen-reader labels only; Learn mode shows them in step 3. The header notes "NO REAL
  MONEY", "RULES FROM A FIXED MENU" and "COST VS THE MID WHEN YOUR ORDER ARRIVED" are gone from the
  header (Learn mode, step 3). WHO's "last 60 s · click a candle…" line moved into that meta.
- **No scrollbars inside panels.** Panels still scroll (wheel, keys); the bar is hidden.
- **Hard cut, no fade.** The overflow fade (`useOverflowFade`, QA #6) and its gradient masks are removed:
  a clipped row is cut at the panel edge.
- **BOOK: no SIDE column.** The tint is the side (D-068); `data-side` stays for tests. The widest depth
  bar is half the row (`BAR_MAX_PCT`), right-anchored, so the largest level no longer tints the whole
  row. The student's level keeps its outline and tooltip (it lost the `·YOU` text with the column).
- **TAPE: no ▲▼.** The price's color alone carries the tick direction.
- **Status VOL: no flash box** behind the number.
- **Chart:** an axis price label the last-price tag would cover is not drawn.

## D-072 · Learn mode, data-only default view, abbreviation dictionary

**Date:** 2026-11-17 · **Status:** Accepted

The terminal shows data; explanation lives in HELP, tooltips and Learn mode.
- **Learn mode** is `?learn=1` (LINK, RERUN, SEED and SCN keep it in the address; `sessionLink`).
  Every sentence that left the default view is an entry in `src/lib/explain.ts` and shows through
  `<Explain id>` only in Learn mode; entries whose text is live (the WHO summary, the strategy's rule,
  the scenario brief) are listed there and get their text as children. Learn mode also shows each
  panel's description after its code (`WHO WHO MOVED THE PRICE`). Every rendered explanation carries
  `data-explain`, so e2e checks there are none by default and that they appear with `?learn=1`.
- **Removed from the default view:** the scrolling ticker crawl (TAPE has every trade; headlines are
  on the chart and in CHAT/NEWS), the bottom hint text (the strip keeps its buttons until step 4a),
  "every trade from N agents", the STRAT intro and example chips, WHO's summary sentence, the CHAT,
  EXR and TKT empty-state sentences, the paused note (now "queued — market paused"), BOOK's "liquidity
  vacuum", NEWS's brief, TEACHES, adverse-selection and release footnote. Each is in `explain.ts`.
- **Empty states are a gray "—".** (This applies the step 5.5 rule now: EXR shows "—", not "No fills".)
- **Short data labels** instead of sentences: TKT `ENTER QTY` / `ENTER PX` / `INVALID QTY` / `INVALID PX`
  (the full reason is the tooltip), `EST AVG 186.97 · SLIP 0.8 BPS`, `NO LIQUIDITY`, `RESTS @ 186.95`,
  `CROSSES · EST …`; SEND disabled reads `SEND`. STRAT `INTERPRETING…`, `STARTING`,
  `RUNNING · FLAT` / `RUNNING · IN POSITION`, `PREV RUNNING · REPLACED ON START`, the rule as one line
  (`BUY AFTER A DROP 3%/60S · QTY 500 · SL 1%`), `N 123` for Sharpe's sample count. Fill messages drop
  their sentence tails (`… resting`, `… cancelled · book exhausted`). Instructional reply-line
  messages are cut or shortened (`STRATEGY STARTED`, `ORDER QUEUED · MARKET PAUSED`, `RERUN · SAME
  SCENARIO, SAME SEED`); errors and honesty messages (AI unavailable, values capped, a scenario's own
  seed) keep their words.
- **Slippage in basis points by default.** TKT's estimate and EXR's SLIP, SPREAD and IMPACT columns
  are in BPS of the order's value at the arrival mid (`costBps`: the engine's `orderSlippageBps`
  definition applied to each part, so the parts add up). Cents per share and ARR MID are Learn-mode
  columns.
- **One abbreviation dictionary** (`src/lib/abbrev.ts`): QTY, PX, AVG, MID, ARR MID, SLIP, P&L, BPS,
  ¢/SH, VOL, B/S, SRC, CHG, SL, TP, MAX DD, N, MKT, LMT, FV, each with its meaning; HELP lists it.
  `abbrev.test.ts` scans every label literal (table headers, `<dt>`, `.label` spans, field labels) and
  fails on a long form or variant (PRICE, SIZE, SHARES, SLIPPAGE, BP, VOLUME, SIDE, AGGRESSOR, STOP
  LOSS, …). So TAPE and BOOK headers are `PX` and `QTY`, TAPE's side column is `B/S` with `B`/`S`,
  the STRAT fields are `SL`, `TP`, `EXIT`, `QTY`, and the NEWS preview's volatility field is
  `VOLATILITY` (VOL means volume).

## D-073 · Step 4a: one-row status strip, playback on it, SESSION popover

**Date:** 2026-11-17 · **Status:** Accepted

- **One row:** `MLAB 186.96 +0.01 (+0.01%) │ BID 186.95 × 108  ASK 186.96 × 44 │ VOL 213.1K │ 09:40:03 │
  ● PAUSED │ SIMULATED`, then playback on the right. The MARKETLAB wordmark leaves the strip (the
  launcher carries it, step 6). The clock shows whole seconds (the exact time with milliseconds is its
  tooltip; TAPE keeps milliseconds per trade).
- **VOL is compact** (`formatCompact`: exact below 10,000, then `221.5K`, then `1.20M`) with the exact
  share count as its tooltip. This is the one place a market number is abbreviated on screen: a running
  total, not a price or an order size, which stay exact everywhere.
- **Playback** (`Playback.tsx`): one segmented control, `PAUSE`/`RUN` · `1X 2X 4X 8X` · `RERUN` · `LINK`
  · `SESSION` · `HELP`, each the same as its typed command. The selected speed is white on `#1F1F1F`;
  the separate speed tag is gone (the segment shows it). The bottom control strip (`ControlStrip`) is
  removed; the panel grid takes its row.
- **SESSION** (`SessionPopover.tsx`, also the `SESSION` command): scenario, seed, mode (PRO / LEARN) and
  the link that reopens the session, with COPY LINK and RERUN. It replaces SCN and SEED on the strip,
  so any run can still be reproduced in one click. Esc or a click outside closes it.
- **Narrow screens:** below 1400px the touch sizes (`× 108`) give way and the gaps tighten, so the strip
  stays one row at 1280px (BOOK's first rows show the same sizes).
- **TKT:** the last-order line is not drawn until there is an order (no orphan "—" or empty border
  under OPEN ORDERS).

## D-074 · Step 4b: fixed 65/35 grid and a two-pane bottom drawer

**Date:** 2026-11-17 · **Status:** Accepted (replaces D-066's numbered slots and panel swapping)

With the sentences gone, CHAT, STRAT and EXR were empty boxes holding about 40% of the screen. The
layout now gives the space to data and shows the rest on demand.
- **Grid (fixed):** left ~65%: the chart (~60% of the height) over TAPE | WHO; right ~35%: BOOK, then
  TKT (300px, shrinking to 200px on short screens, SEND pinned), then EXR **only once there is a fill**.
  The numbered slots, `data-slot` and code-driven panel swapping are gone.
- **Drawer** (`Drawer.tsx`): STRAT, CHAT and NEWS share one bottom drawer. Collapsed (the default in
  free play) it is a single tab row: `STRATEGY │ DESK NEWS … ▴`. Open, it has **two panes**: the
  strategy on the left (~40%), and DESK or NEWS on the right (the tab picks which), so a strategy and
  the market's reaction (or the macro demo's release calendar) are on screen together. Chosen over one
  tab at a time because the 90-second demo and the macro demo both need the strategy next to the
  commentary or the calendar.
- **When it opens by itself:** a strategy is typed or started; a desk message of kind headline, panic
  or liquidity vacuum arrives while it is collapsed (it opens on DESK; messages already there when the
  market opens only prime the count); a scenario other than free play loads (on NEWS). If the student
  collapses it, panic and vacuum messages no longer reopen it; the next headline does. It never
  switches the side the student is reading: the other side shows an unread count instead (`NEWS 1`),
  and a side counts as read when the student leaves it. STRATEGY shows `RUN` while a strategy runs.
- **Function codes:** STRAT, CHAT and NEWS open the drawer (CHAT on DESK, NEWS on NEWS); GP, TAPE, WHO,
  BOOK and TKT take the amber border; EXR does too once there is a fill, and before that the reply is
  `EXR · NO FILLS YET` (no empty panel). Step 4c turns TKT/EXR into ticket tabs.
- **Strip (folded in from the 4a review):** `PAUSE 1X 2X 4X 8X │ SESSION HELP`. RERUN and LINK live in
  the SESSION popover and still work typed.
- **BOOK row height is 18px** (one 13px data line, D-070); at 16px the rows overflowed the panel on
  short screens. BOOK keeps room for at least one level a side.

## D-075 · Step 4c: TKT tabs ORDER | FILLS | OPEN; EXR is FILLS

**Date:** 2026-11-18 · **Status:** Accepted

Once EXR appeared as its own panel, the right column was crowded: BOOK fell to one level a side and
the ticket's last line was clipped.
- **TKT has three tabs** (`TicketDesk.tsx`): ORDER (the ticket, the estimate and SEND), FILLS (the
  execution report; the EXR panel is gone) and OPEN (the student's resting limit orders, as a B/S, QTY,
  PX table, with CANCEL ALL; moved off ORDER). BOOK gets its height back.
- **Counts on tabs:** FILLS shows the orders that filled since the student last looked at FILLS (it
  counts as seen on opening or leaving it); OPEN shows how many orders rest. A fill never switches the
  tab, so SEND never disappears under the student.
- **Codes:** `TKT` opens ORDER, `EXR` opens FILLS; both put the amber border on TKT. EXR is always
  available (an empty FILLS is a gray "—"), so the `NO FILLS YET` reply from D-074 is gone. With
  D-074's drawer codes and the grid codes, every function code now routes to a fixed place.
- **Units once:** FILLS's cost columns are in basis points, said once in the TKT header (`BPS`), so the
  column is `SLIP`, not a wrapped `SLIP BPS`.
- The Learn-mode estimate no longer runs under SEND: ORDER has the room the open-orders list used.

## D-076 · Step 5: panel content (WHO table, FILLS totals, no overflowing text)

**Date:** 2026-11-18 · **Status:** Accepted

- **WHO is a fixed table** (`src/lib/who.ts`, `whoTable`): one row per trader type, always in this
  order: MM, NOISE, VALUE, PANIC, YOU (YOU includes the student's strategy, which trades as the
  student). Columns AGENT, SELL QTY (hit bids), BUY QTY (lifted asks), % (the type's share of all
  aggressive volume in the window, both sides, whole percentages that add up to exactly 100 by the
  engine's own `wholePercents`). A type with no trades is a gray zero row, so nothing shifts as types
  come and go. An OTHER row appears only if a type outside the five ever trades (momentum and whale
  traders are cut), so no volume is dropped. **NET** (buying minus selling) closes the table, green when
  buyers dominated, red when sellers did. The % has a gray bar. The window stays in the header meta
  (`60S`, or the clicked candle's window with `ESC`); the summary sentence is Learn-mode only.
- **FILLS totals** are labels over values in one row (SLIP $, BPS, SPREAD $, IMPACT $, RESTING $ when
  non-zero, QTY, ORDERS) instead of a sentence that wrapped. The table shows HH:MM:SS (full time in the
  tooltip) and sizes its columns to their content. Learn mode adds a gray line under each order with
  the arrival mid and the slippage in ¢/sh, so the table keeps eight columns at any width.
- **No overflowing text:** an audit at 1280, 1440 and 1920, default and Learn mode, in the busiest
  state (strategy running, FED hit, drawer open, FILLS showing) finds no text wider than its box
  without a tooltip.
- Already in place from earlier steps: BOOK's muted side tints and gray SPREAD row (D-068), TKT's
  colored BUY/SELL toggle, one amber SEND and one-line estimate (D-068, D-072), TAPE's B/S (D-072).
- Dictionary: MM and NET added.

## D-077 · Step 5b: a compact drawer for shocks; DESK newest on top

**Date:** 2026-11-18 · **Status:** Accepted (refines D-074)

During a shock the two-pane drawer took about a third of the screen, and the chart lost most of it.
- **Three drawer modes.** *closed*: the tab row. *compact*: DESK alone, full width, 110px (five lines).
  This is what a headline, panic or vacuum message opens, and what CHAT or the DESK tab opens from
  closed. *full*: STRATEGY beside DESK or NEWS. You get it from the STRATEGY tab or `STRAT`, by typing or
  starting a strategy, from NEWS (its brief needs room), from the ▴ toggle, or when a scenario loads (the
  macro demo's calendar beside STRAT). Compact never shrinks a full drawer; the NEWS badge still counts
  headlines.
- **DESK is newest on top**, so the latest event is the first line even at five lines.
- **The chart keeps at least 60% of the left column** (chart, TAPE, WHO): the split is 62/38, which
  stays at or above 60% with the 2px gap. An e2e check measures it after FED.

## D-078 · Step 5.5a: font, figures, the tick flash, geometry

**Date:** 2026-11-18 · **Status:** Accepted

- **One font:** JetBrains Mono, self-hosted by `next/font` (served from this site at build time, never
  fetched from Google), with tabular figures and a slashed zero (`tnum`, `zero`), so digits never
  jitter and 0 never reads as O. Numbers stay right-aligned in fixed columns, so decimals line up.
- **The big figure:** in BOOK and TAPE, the price prefix every visible row shares is gray and the
  digits that change are white (TAPE keeps its tick color on them). `bigFigureLength` always leaves at
  least the last digit.
- **The tick flash is the only animation:** the last price, and any BOOK level whose size changed since
  the last frame, flash a green (up / grew) or red (down / shrank) background for 150ms, then nothing,
  with no fade. The neutral highlight for other numbers is gone. There are no CSS transitions; the drawer and
  tabs open instantly. The one keyframe left is the delayed OPENING MARKET reveal (0s, it does not
  move).
- **Geometry:** 1px hairlines, square corners, no shadows, gradients or glow; padding, margin and gap
  on a 4px scale (the panel gutters became 4px; -1px is allowed to overlap a hairline); table and
  BOOK rows are 20px; hovered rows are `#141414`. `geometry.test.ts` checks the stylesheets (4px
  scale, no radius, shadow, gradient or transition) and `e2e/geometry.spec.ts` checks what the
  browser computes (radius 0 and no shadow on every element in the panels, strip, drawer and SESSION;
  the font and its figures).

## D-079 · Step 5.5b: the chart (crosshair, OHLCV, markers, zoom)

**Date:** 2026-11-18 · **Status:** Accepted

- **Crosshair and OHLCV:** a dotted crosshair follows the pointer with the price under it tagged on the
  axis; the readout top-left shows the hovered candle's time, O, H, L, C (C in its direction color) and
  V, or the latest candle when the pointer is away. The readout and the headline hover are HTML
  overlays (crisp at any pixel ratio, readable by screen readers and tests); the rest is canvas.
- **Last price** is a dashed line with its value on the axis. This and the crosshair are the
  deliberate exceptions to "no dashed lines": a dashed level reads as a reference, not as data.
- **Axis:** about 12 round price labels instead of 7; a label under the last-price or crosshair tag is
  not drawn. **Volume** is neutral at 25% opacity. **Candles** have a 1-2px gap between bodies.
- **Headline markers:** a thin vertical line with a short code (`markerCode`: FED, CEO, BEAT, DNGR,
  CPI, NEWS…, at most five characters); hovering within 5px shows the full headline and its time.
- **Double-click zooms the price axis** to the candles of the last two minutes (and the last price),
  so a small move after a crash is readable; double-click again resets. `Y 2M` in the readout says it
  is zoomed. A single click still picks a candle for WHO, after 250ms, so the first click of a
  double-click picks nothing.
- The geometry is computed once per render (`layout`, pure), and the drawing and the pointer share it.
  `src/lib/chart.ts` (codes, the zoomed range, the axis step) is unit-tested; `e2e/chart.spec.ts`
  covers hover, the WHO click, the marker text and the zoom.
- Two e2e checks from step 5 read WHO twice while the window rolled (flaky); each now reads one snapshot.

## D-080 · Step 5.5c: the keymap, key hints, millisecond timestamps

**Date:** 2026-11-18 · **Status:** Accepted

- **Three key scopes** (`src/lib/keymap.ts`, listed in HELP under KEYS). Single letters cannot be global:
  typing anywhere goes to the command bar, and BUY, SELL, SEED… start with them. *Anywhere* (never
  while typing in a field): `Space` PAUSE/RUN, `F1` HELP, `F2` SESSION, `F3` drawer, `F4` BACKTEST,
  plus the existing ↵, Esc and ↑↓. *TKT* (focus inside the ticket): `B` `S` `M` `L` for BUY, SELL,
  market, limit (none is valid in QTY or PX, so a field never loses a character), ↵ SEND. *STRAT
  preview*: ↵ START, Tab edit, Esc cancel. Space activates the terminal, not a focused button (buttons
  take ↵).
- **Hints inside the controls**, in label gray: `PAUSE ␣`, `SESSION F2`, `HELP F1`, `▴ F3`, `BUY B`,
  `SELL S`, `MKT M`, `LMT L`, `SEND … ↵`, `START ↵`, `CANCEL ESC`, `BACKTEST F4`, `CLOSE ESC`. Below
  1400px the strip's hints are hidden so it stays one row.
- **Timestamps** are HH:MM:SS.mmm with `.mmm` in label gray (`Time`) in TAPE, FILLS, DESK and the
  strategy's last decision. The status clock keeps whole seconds (D-073).
- FILLS's content-sized columns (D-076) now actually apply: `.table` came later in the stylesheet with
  the same specificity, so its fixed layout had won.

## D-081 · Step 5.5d: direction over the big figure on TAPE; BOOK cents bright

**Date:** 2026-11-18 · **Status:** Accepted (refines D-078)

- **TAPE:** no big-figure dimming. The whole price is green or red by its tick, because on the tape the
  direction of each print matters more than which digits changed.
- **BOOK:** a fixed split instead of the shared prefix: the dollars and the point are gray, the last two
  digits (the cents) bright: `186.|96`. The levels' cents are what a trader scans. The shared-prefix
  helper (`bigFigureLength`) is removed.

## D-082 · Step 6a: the terminal moves to /terminal; old run links still work

**Date:** 2026-11-18 · **Status:** Accepted

- The terminal is at `/terminal`; `/` becomes the landing page (D-083).
- LINK, the address bar and SESSION use `/terminal?scn=…&seed=…[&learn=1]` (`sessionLink`).
- A link from before (`/?scn=…&seed=…` or `/?seed=…`, what LINK used to copy, possibly handed out as
  assignments) redirects in `next.config.ts` with a 307, before rendering, with its query string carried
  over, so it opens the same run. The engine's `runLink` is unchanged.

## D-083 · Step 6b: the landing page at "/"

**Date:** 2026-11-18 · **Status:** Accepted

Engineering paper, not a product page: the terminal's tokens and font, anchored top-left (max 1120px),
no gradients, illustrations, adjectives or feature cards. Every section is one plain sentence plus a
technical layer behind `[+]` (a native `<details>`: it opens in place, without animation).
- **Hero:** "A stock market you can break." and "{N} trading agents, one real order book, every price
  explainable." N is `demoAgents().length`, the crowd the worker runs. OPEN TERMINAL ↵ is the page's
  one amber element and opens free play on the demo seed (187); ↵ anywhere outside a field or control
  follows it. The replay beside it is step 6c.
- **Problem:** the three lines, with a layer on what MarketLab does instead.
- **How it works:** AGENTS ──► ORDER BOOK ──► PRICE ──► ATTRIBUTION, a layer on the book, the price and
  attribution, then one row per trader type: label, count from the crowd, a plain sentence, and a
  layer with the model, its citation and our parameters with their D-numbers (`src/lib/models.ts`):
  Avellaneda & Stoikov (2008) for market makers, Chiarella & Iori (2002) for value traders,
  Granovetter (1978) for panic sellers, Gode & Sunder (1993) for noise traders. A unit test checks
  every trader type in the crowd has a model, a dated citation and a decision reference.
- **Launcher:** the scenario list (a listbox: ↑ ↓ with it focused, ↵ starts), a seed drawn at random per
  visit on the server (`connection()`, so no hydration mismatch) and editable, Learn mode, and START
  SESSION (outlined, the secondary tier: one amber action per screen). It opens
  `/terminal?scn=…&seed=…[&learn=1]`. An invalid seed disables START.
- **Footer:** the crowd, and the build: `v{package version} · {short commit}`, injected at build time
  (Vercel's commit, else git, else `dev`), and HELP (the keys line).
- Keys follow the links themselves (a full page load), so the terminal always reads its run from the
  address.

## D-084 · Step 6c: the hero is a deterministic replay of the Fed hike

**Date:** 2026-11-18 · **Status:** Accepted

- Beside the hero line, a framed mini GP over the WHO table replays the FED moment from the real
  engine in a worker: the `rate-shock` scenario on seed 187, read-only (nothing is ever sent to it), at
  4× speed. About 7.5 s of calm, the hike's marker, the crash candle, and WHO filling with panic sellers
  and value traders; at 90 sim-seconds after the open it starts again (a new loop is a RERUN). Labeled
  `REPLAY · SEED 187` with the sim clock.
- It is a replay because it is deterministic: a seeded engine with a scheduled shock (sim time, not a UI
  timer) and no inputs gives the same market on every loop and on every visitor's screen. A UI-sent
  FED would land on whichever tick the message arrived, so it is not used here.
- The marker reads **HIKE**, the code the engine logs for this scenario's headline ("Fed surprise hike
  75bps", the same shock as the FED preset); the full headline shows on hover. The screen shows what the
  engine did, so it is not relabeled FED.

## D-085 · Step 6d: PROOF, every number generated, none typed

**Date:** 2026-11-18 · **Status:** Accepted

A judge should be able to check every figure on the landing page, so none of them is written by hand.
- **`npm run build` runs `scripts/proof.mjs` first** (prebuild). It runs the unit tests (Vitest, JSON
  report), lists the browser tests (Playwright `--list`), reads the last mutation summary, and writes
  `public/proof.json` (gitignored; also linked from the page as the raw source). A failing unit test
  fails the build, so these numbers never ship over red tests.
- **Mutation score:** Stryker is too slow for a deploy build, so `npm run test:mutation` now ends with
  `scripts/mutation-summary.mjs`, which writes the committed `data/proof/mutation.json`: Stryker's score
  (detected = killed + timed out, over valid mutants), the counts, when it ran and on which commit, and
  any uncommitted engine files the run included. The page shows it dated, as the last run, never as
  live. Stryker now also writes its JSON report.
- **Claims are backed by named tests** (`CLAIMS` in `scripts/proofLib.mjs`) and shown only if every
  test behind them was found and passed in that build: DETERMINISTIC REPLAY (byte-identical fill log
  for seed 187; identical fill log whatever the frame timing, D-039), INTEGER-CENT MONEY (a limit off
  the tick is rejected; floating-point math is kept out of price and cash code), RUNS IN THE BROWSER
  (`src/lib/network.test.ts`, new: the only fetch targets are `/api/interpret` and `/proof.json`; the
  engine and worker never touch the network). The layer behind `[+]` lists each test by file and
  name.
- **No figure is typed:** `src/components/landing/noFigures.test.ts` parses Landing, Proof and
  HeroReplay with the TypeScript compiler and fails on any digit in JSX text, in a rendered string or
  template, or a number literal as a JSX child (attributes and code are not figures). A planted
  `1,055` / `{77}` / `"77 agents"` is caught. The hero's agent count comes from the crowd; the build
  label from `package.json` and git.
- Links: SOURCE (the repository), DECISIONS.md at the built commit, and proof.json.
- The proof arithmetic (`summarizeMutants`, `summarizeUnit`, `backedClaims`) is unit-tested.

## D-086 · Step 7: workspaces, TRADE and STRATEGY

**Date:** 2026-11-18 · **Status:** Accepted (BACKTEST now opens the workspace; the glass box overlay is gone)

- **Workspace tabs on the status strip:** `TRADE ⌥1 · STRATEGY ⌥2` (Alt/Option + 1 or 2, by the physical
  key, so a Mac's Option+1 works; listed in HELP). The market keeps running in both. Below 1600px the
  playback controls drop their key hints so the strip stays one row.
- **TRADE** is the terminal as before; the drawer's STRATEGY pane stays for a quick launch.
- **STRATEGY** is full screen under the strip, in three columns:
  - *Rules* (left): the same strategy builder as the drawer.
  - *Glass box* (centre): its four parts stacked (English, rules, formulas, Python), for the strategy
    that is running, or for the preview while it is edited, clamped exactly as START would clamp it,
    so the generated Python changes as a field changes, before anything trades. One implementation
    (`GlassBoxBody`) for both.
  - *Results* (right): the live price small in the corner (a mini GP without the readout), the equity
    curve, P&L, SHARPE, MAX DD, TRADES and N, and the strategy's own fills in BPS (FILLS filtered to
    SRC = STRAT, without the all-orders totals, which would not be this subset's).
- **The equity curve is the engine's record:** the strategy runner records equity (cash + shares × mid,
  cents) at every whole sim second from its start, the series behind its Sharpe and drawdown. The
  terminal fetches that record (`runData`) whenever the point count grows, in TRADE as well, and draws
  it; it never samples on the wall clock. So the same seed and spec give the same curve: an e2e test
  RERUNs twice and compares the first 40 points exactly.
- **BACKTEST and F4** open (or toggle) the STRATEGY workspace; the full-screen glass box overlay is
  removed in favour of it.
- (Follow-up) With ● PAUSED showing, the strip overflowed at 1440px: below 1600px the workspace tabs
  drop their key hints too, and an e2e test checks the strip's last control is inside it while paused.
  The chart's axis labels scale with its height (at most one per 24px), so the corner chart's labels
  do not overlap.

## D-087 · Landing fixes after the live review

**Date:** 2026-11-18 · **Status:** Accepted (refines D-083 to D-085)

- **Centred:** the 1120px column is centred, so a wide screen has no empty right side.
- **Hero:** the headline is 36px (`--fs-display`, a landing-only size). Beside OPEN TERMINAL, a replay
  log shows the desk narrator's own lines for the replayed run (RATES +0.75 vs +0.25 expected → fair
  value −3.0%, panic selling has started, value traders sold …), oldest first, synced to the replay and
  restarting with each loop: the same engine data as DESK, not a paraphrase. The chart shows the last
  three minutes, with candles widened (`maxSlot`) to fill it, so the calm stands before the crash.
- **PROOF:** each claim lists the tests that back it by their own names with a ✓ (white, not green:
  green is price direction), all from `proof.json`; the stat figures are 28px (`--fs-stat`).
- **Launcher:** the contest demo script (`demo`, two releases in 2½ minutes) is left out of the
  launcher list; `SCN demo` and `?scn=demo` links still open it. It and "Hypothetical macro day" (four
  releases over about 20 minutes, a class exercise) kept nearly the same title. Their titles live in
  the engine's scenario data, which this UI work does not change.
- **Footer SHA:** `next.config.ts` reads the commit when the server starts, so a dev server shows the
  commit it was started on; a production build reads it at build time (verified below).

## D-088 · STRATEGY workspace fixes after the live review

**Date:** 2026-11-18 · **Status:** Accepted (refines D-086)

- **First load is ready, not empty:** the first time STRATEGY opens with nothing built, the builder holds
  an example (`src/lib/exampleStrategy.ts`: the demo's idea, "Buy 500 after a quick 3% drop because
  panic sellers overshoot; stop loss 1%, out after 2 minutes", fixed data clamped exactly as START
  clamps), labelled `EXAMPLE · NOT THE AI`. The glass box shows its English, rules, formulas and
  Python, and START (↵) is ready. No AI call is made (an e2e test watches the network). It is offered
  once; after CANCEL or NEW the builder stays free for the student's own idea.
- **RULE is a token-styled menu** (`MenuSelect`) instead of the native `<select>`: a mono button with ▾
  and a square list. ↑ ↓ change it while closed, ↵ or Space opens it, ↑ ↓ and ↵ pick, Esc closes only the
  menu (not the preview), a click outside closes it. The field is a `div`, not a `label`, so a click on
  an option cannot re-click the button.
- **No duplicate English:** in the workspace the builder no longer lists the rules in words; the glass
  box's section 1 does. The drawer's builder in TRADE keeps them (no glass box there).
- The builder's source line wraps instead of cutting the student's words off.

## D-089 · Small fixes after the live review

**Date:** 2026-11-18 · **Status:** Accepted

- **BOOK flash is a 25% tint** (`upFlashSoft`, `downFlashSoft`): a whole row in the full flash read as a
  solid fill. The last price keeps the stronger flash. Still 150ms, still the only animation; an e2e
  test reads the animation's keyframes.
- **`suppressHydrationWarning` on `<body>`:** browser extensions such as Grammarly add attributes to
  `<body>` before React hydrates, which React reported as a mismatch. It applies to `<body>`'s own
  attributes only, not to anything inside it.

## D-090 · The first preview deploy: slow build machines, and headroom on the strip

**Date:** 2026-11-18 · **Status:** Accepted (refines D-085 and D-086)

- **Vercel's build failed in the proof step:** on its 2-core machine the unit tests took almost four
  minutes and the heavy whole-market tests hit Vitest's 5 s per-test timeout (they pass in 24 s on two
  local workers). `scripts/proof.mjs` now runs them with a 120 s per-test timeout (a slow machine is not
  a failing test) and, if anything is red, names every failing test in the build log before stopping.
- **CI's smoke job failed** on the "strip fits while paused" test at 1440px: locally the strip had only
  3px to spare, and Linux's text rendering used it. The key hints on the playback controls and
  workspace tabs now show only from 1760px (below that, HELP lists them), the strip's gap and control
  padding tighten below that width, and the test measures the spacer that takes the spare width, which
  must keep at least 24px. Paused, it keeps 133px at 1440, 203px at 1760 and 363px at 1920.

## D-091 · Determinism across Node versions, platforms and browsers

**Date:** 2026-11-18 · **Status:** Accepted

**What happened.** The first Vercel preview build failed in its proof step on
`detMath › bit fingerprint › ln and exp give exactly the pinned bits` (expected `f5f6a921c5d58dec…`,
got `8f04663484d37c79…`). Treated as a determinism bug until proven otherwise; the test was neither
skipped nor loosened.

**Diagnosis.**
- *Where it failed:* Vercel builds with Node 24 (V8 13.6). Local (macOS arm64, v22.22.0) and GitHub CI
  (Linux x64, v22.23.4) passed. A diagnostic matrix (Linux x64 and macOS arm64 × Node 22 and 24) failed on
  **Node 24 on both platforms** and passed on Node 22 on both: the variable was the V8 version.
- *Audit:* `detMath.ts` imports nothing and calls only `Math.trunc` and `Math.sqrt` (exact by spec). The
  test's RNG (`Math.imul`, `Math.floor`, shifts, ÷ 2³²) and its hash (JSON + BigInt FNV-1a) are exact. The
  input generator used `Math.pow(2, (next() − 0.5) × 2000) × (1 + next())`: a fractional-exponent pow,
  which the spec leaves implementation-approximated.
- *Evidence:* on Node 24, 4,387 of 104,502 `ln` inputs differed (all from that line, ≤ 2 ulp); for 50 of
  them `ln`'s output bits differed with the input. First diverging input, ln #6: `0x320b717e706306f3` on
  Node 22 vs `0x320b717e706306f2` on Node 24, both giving `ln = 0xc06341087dfa5ad6`. Linux and macOS on
  Node 22 already differed on 22 inputs (1 ulp), by luck with identical outputs. For identical input bits,
  detMath's outputs were identical on all four (0 differences in 228,506 inputs), and 400,000 inputs built
  only from integer bit words fingerprinted identically on all of them.
- **Cause (a): the test's input generator, not detMath.**

**Fix.** Every input is now built from integer bit words and exact IEEE arithmetic (`fromWords`, an exact
`pow2(k)`), shared as `src/engine/testing/detMathInputs.ts`; a guard test fails if the generator (or its
helpers) ever uses `Math.pow`, `**`, or another implementation-approximated built-in.

**Browsers: NaN payloads.** A new check (`src/lib/determinism.ts`, the `/determinism` page, its worker,
`e2e/determinism.spec.ts`) runs seed 187 in the browser's own worker: free play for 10 sim-minutes and the
Fed-hike scenario through 90 sim-seconds, hashing every fill and both sides of the book after every tick,
plus detMath's fingerprint. The markets were bit-identical in Chromium, Firefox and WebKit (no diverging
tick: finals `650e40e5740c6166`, `01ee047579e009a6`). The detMath fingerprint differed in Firefox and
WebKit only, on 399 inputs, all NaNs with payloads:
- ln **#102100**: Node/Chromium input `0x7ff8000000000001` → `ln` `0x7ff8000000000001`; Firefox and WebKit
  input `0x7ff8000000000000` → `0x7ff8000000000000`.
- exp **#123204**: Node/Chromium input `0x7ff80000b184e32f` → `exp` `0x7ff80000b184e32f`; Firefox and
  WebKit input `0x7ff8000000000000` → `0x7ff8000000000000` (398 such exp inputs).
- *Cause:* SpiderMonkey and JavaScriptCore NaN-box values and canonicalize a NaN's payload when it is
  stored as a JS value; V8 keeps the payload. ECMAScript allows both (a NaN's bit pattern is
  implementation-defined, observable only through a typed array). For every non-NaN input the outputs
  were identical in all three.
- *Fix:* the fingerprint hashes every NaN as the canonical `0x7ff8000000000000`; all other bits stay
  exact. The NaN inputs stay in the set, and a separate exact test checks NaN in → NaN out (and that no
  non-NaN input except ln of a negative gives NaN).

**Engine NaN guard.** Since NaN payloads are the one thing that legitimately differs across engines, the
market must never hold one: the check deep-walks every agent object (kept by wrapping each demo agent's
`create`, which leaves the market identical, as the unchanged final hashes prove) and every value fed into
the state hash after every tick of both runs, and asserts no NaN or ±Infinity, in Node and in all three
browsers. None was found.

**Pins**, set only after all agreed: detMath `285d50bb7e7d1a0e` / `60c7d8d7a1f90633` (canonical NaN) and the
market finals above, identical on Node 22 and 24 × Linux x64 and macOS arm64, and in Chromium, Firefox and
WebKit (`src/lib/determinismPins.json`).

**So it cannot ship silently again.**
- `package.json` `engines.node` is `22.x`, matching CI (Vercel uses it over its project setting).
- CI `determinism`: the engine tests and the determinism check on Linux x64 and macOS arm64 × Node 22 and
  24. CI `browser-determinism`: the check in Chromium, Firefox and WebKit, on every push.
- The PROOF claim reads both from the commit's CI at build time: when they all passed, it becomes
  "DETERMINISTIC · identical on Linux/macOS · Chromium/Firefox/WebKit"; a failed job stops the build.

## D-092 · Hardening the AI route (/api/interpret)

**Date:** 2026-11-19 · **Status:** Accepted

The route is the app's only network call and the only thing that costs money per use. Audit and
changes:
- **Model and cost.** `claude-haiku-5-5`, structured output, effort `low`, 6 s timeout, no retries, at
  $0.10 per million input tokens and $0.50 per million output tokens (thinking is billed as output).
  Estimated from the prompts and output size: about $0.0002 to $0.0005 per request, about $0.0012
  at worst (`max_tokens` reached). Repeats within an hour on the same instance come from the cache.
  The confirmation on the preview returned `"source": "ai"` once `ANTHROPIC_API_KEY` was set for Preview
  and Production (Secret type).
- **Rate limiting.** The route's own limiter (20/min and 100/h per IP, 300/h per instance) is in memory:
  on Vercel each instance has its own counters, reset on a cold start and not shared between
  instances, so it is best effort. In front of it now: a **Vercel WAF rate-limit rule**, "Rate limit AI
  route": `POST` and path `/api/interpret`, 30 requests per 60 s per IP (fixed window), 429 above that,
  for preview and production (no environment condition), published 2026-11-19. Counters are per
  region, so N regions can let about N× through. Requests the firewall blocks are not billed. Checked on
  the preview: requests 1 to 30 → 200, 31 to 35 → 429. The hard cap stays the Anthropic workspace spend
  limit. A shared store (Upstash Redis) was not needed at this cost level.
- **Rate-limited replies say so.** The route's limiter and the firewall's 429 now give the same reply:
  `AI rate-limited · understood offline from simple phrasing. Check every rule before you start it.` for
  a strategy, `AI rate-limited · …` with the offline preset match for a headline. The wording lives in
  one place (`offlineHeadline`, `offlineStrategy` in `src/lib/interpret.ts`), used by the route and by
  the terminal, which recognises a 429 (the firewall answers before the route) and otherwise keeps
  "AI unavailable" for a network failure. Unit tests for both answers; an e2e test with a mocked 429.
- **Input caps kept:** a headline is 1 to 200 characters, a strategy 1 to 300 (Zod), and the raw body
  at most 1,024 bytes before parsing (413 above).
- **`max_tokens` stays 2,048 for now:** the JSON needs well under 200 tokens; the rest is room for
  thinking, which counts toward `max_tokens` on this model. A truncated answer (`max_tokens`) falls
  back offline. Each model call now logs one line, `interpret_usage` with the tag, `input_tokens`,
  `output_tokens` and `stop_reason` (never the user's text, the answer or the key), to set the cap from
  real use later.
- **The same-origin check is not a security boundary.** It compares the `Origin` header with the host,
  which any script outside a browser can send (the checks above did). It only keeps other web pages from
  calling the route from a visitor's browser. The limits that hold are the firewall rule, the input
  caps and the spend limit.

## D-093 · Economic release calibration; the Fed hike is marked RATES

The hypothetical releases (`CPI`, `JOBS`, `GDP`, `RATES`; commits 1104c93 and 82ded99) shipped
without a decision entry. This records what the code does, `src/engine/economicReleases.ts`.

**Surprise in typical misses.** z = (actual − forecast) ÷ typical miss, rounded to 4 decimals.

| Indicator | Forecast | Default actual | Typical miss | Direction | Fair value per z |
| --- | --- | --- | --- | --- | --- |
| CPI (y/y, pp) | 3.1 | 3.4 | 0.2 pp | higher hurts | 80 bps |
| JOBS (payrolls, K) | 180 | 150 | 50K | higher helps | 100 bps |
| GDP (annualized, pp) | 2.0 | 1.4 | 0.5 pp | higher helps | 80 bps |
| RATES (change, pp) | +0.25 | +0.75 | 0.25 pp | higher hurts | 150 bps |

- **Source of the typical-miss sizes: none recorded.** They are authored round numbers, a fixed
  teaching calibration and not a measured market response (the code says so). Reasoning:
  - CPI: headline prints usually land within a tenth or two of consensus, so 0.2 pp makes the
    default 0.3 pp miss a large but plausible 1.5.
  - JOBS: payroll misses run from tens of thousands to around 100K, and 50K is a round middle.
  - GDP: advance (annualized) GDP misses are often several tenths.
  - RATES: 0.25 pp is the Fed's standard step, so one surprise step is the unit.

  Replacing these with sizes measured from historical consensus misses is open (docs/LATER.md).
- **Sensitivities** are chosen so that the RATES default (+0.75 against +0.25, z = 2) is exactly the
  existing FED preset: −3% fair value, panic 1.5×, volatility 1×, liquidity 1×, 300 s
  (`economicReleases.test.ts` proves it, field for field). FED is now built from that release.

**3× cap.** z is clamped to ±3 before it moves anything, so a typo or an absurd print cannot
produce an absurd market. The largest moves are CPI and GDP ±2.4%, JOBS ±3.0% and RATES ±4.5%. The
card still shows the uncapped z.

**Panic threshold.** Panic sensitivity goes above 1 only for bad news of at least one typical miss:
1 + 0.25·|z|, so 1.25× at z = 1 and 1.75× at the cap. A good surprise never adds panic.
Volatility (1 + 0.2·s) and liquidity (1 − 0.1·s) scale with stress s = |z|. For RATES, s = |z| − 2
(floored at 0), so its default is the unchanged FED signature.

**Overshoot rule (0.3 pp).** The card's PEAK is the largest executed-price move in the reaction
window. It is called an overshoot only if it has the same sign as the fair-value change and goes
more than 0.3 percentage points past it. The 0.3 pp margin is authored: it keeps a peak that merely
reaches fair value from being labelled an overshoot. Checking it against calm-market 30 s noise on
the scenario seeds is open.

**The Fed hike is marked RATES.** Since 1104c93 the desk line for the Fed hike reads like a
release ("RATES +0.75 vs +0.25 expected → fair value −3.0%"). The marker now matches it everywhere
the event appears:
- the rate-shock scenario (and so the landing replay) is coded `RATES`, not `HIKE`;
- a typed `FED` is marked with its indicator, so `MarketFeed.applyPreset` labels any preset that
  is a release by its indicator.

`FED` still works as a command, and the headline text stays "Fed surprise hike 75bps". Only labels
changed. No shock value, time or random stream did. The determinism pins (`determinismPins.json`,
fills and both book sides for free play and the rate-shock run, seed 187) pass unchanged, as does
the rest of the unit suite.

**Smoke check restored.** BOOK must show more than five levels a side at the default 1440×900.
Fewer are allowed only for `E2E_VIEWPORT=1280x720`. 1104c93 had loosened this to "more than 0" for
every viewport.

**Scenario names describe themselves.** "Hypothetical macro day" → "Macro day · CPI, jobs, GDP,
rates"; "Hypothetical macro demo" → "CPI then rates · 4 min". Both briefs still say the releases are
hypothetical. The demo stays out of the launcher list (D-087: it is the contest script);
`SCN demo` and `?scn=demo` still open it, and SESSION and HELP now show the two distinct names.

## D-094 · Design v2, step 1: tokens and fonts

Design v2 replaces "terminal cosplay" (mono everywhere, caps labels, a box around every panel, an
amber outline) with a quiet desk tool inside and a financial-press landing page outside. The spec was
approved on 2026-11-18 together with four changes to the first direction:
- the landing's primary action is ink, not amber (amber on paper is about 2:1);
- the drawer stays instant;
- function codes stay as gray hints beside sentence-case titles;
- numbers are IBM Plex Mono.

This step changes only tokens and fonts; surfaces, copy and the landing follow in D-095 to D-098.

- **Tokens** (`tokens.ts`, still the only place a color, font or type size is written):
  - Terminal grays shifted warm to sit with the `#E8E6E1` text: gutter `#0C0B0A`, panel `#141311`,
    raised `#1D1B19` (replaces `hover`), hairline `#2A2724`, label `#8D8982` (5.3:1 on a panel),
    disabled `#5C5954`.
  - Muted direction colors: up `#4FA36F`, down `#D2605A`, tints at 16%.
  - Accent `#E8A33D`; PAUSED `#A8322C`.
  - Landing paper `#F4F0E8`, ink `#1C1A17`, secondary ink `#5E5A53` (6.1:1), rule `#D8D2C6`, and up
    `#2E7D4F` / down `#B23A32` for use on paper.
- **Type scale:** 11 / 13 / 22 for the terminal; 15 / 22 / 56 (36 at phone width) for the landing.
  28 is gone (the proof figures move to 22).
- **Fonts, one per job,** self-hosted with next/font:
  - IBM Plex Sans (interface; it takes over labels in step 3);
  - IBM Plex Mono (data; replaces JetBrains Mono);
  - Newsreader (display; landing headline only, not preloaded).

  `FONTS` emits `--font-display`, `--font-sans` and `--font-mono`.
- **Amber** is now allowed only on SEND and the active panel's marker. It came off the command
  cursor (now warm white) and the landing's OPEN TERMINAL, which is outlined until it becomes ink on
  paper in step 4.
- **Tests:**
  - `tokens.test.ts` adds two checks: any font family or font size written outside the tokens fails,
    including the chart canvas's `g.font`; and any font import other than the three faces fails (no
    Inter, Geist, Roboto or JetBrains).
  - The e2e color checks now read the tokens through `e2e/colors.ts` instead of repeating RGB values.
  - `geometry.spec` checks that Plex Mono actually loads.
  - The landing has zero amber elements.
- **Unchanged:** the engine, the worker and the determinism pins (`git diff main -- src/engine
  src/worker src/lib/determinism*` is empty).

## D-095 · Design v2, step 2: tone and gutters instead of boxes

- **Panels have no border.** They sit on the page color with a **2px gutter**, the only spacing
  value off the 4px scale, and `geometry.test.ts` allows it only on `gap`. This covers the status
  strip, the command bar, the NEWS strip, every panel, the drawer and its two panes, and the STRATEGY
  workspace's three panes. Panel headers lost their bottom rule.
- **Active panel:** a 2px amber line on its top edge. The edge is always reserved (transparent), so
  activating a panel moves nothing.
- **The chart is borderless:** its canvas is the panel's surface and the axis box is gone. Gridlines
  and gray labels are the axes.
- **Floating layers** (SESSION popover, RULE menu, marker tip, dialogs) are one step up in tone
  (`raised`) with a hairline edge instead of a white outline or a shadow.
- **Boxes inside panels became rules or tone:** glass-box sections take a rule above, the code block
  and inputs a recessed well (the page color), and the ticket's estimate and the NEWS release card
  the raised tone. The equity chart lost its frame. Hairlines remain only where they aid scanning:
  table header and total rows, BOOK's spread row, formula rows.
- **Gutter contrast, judged at 1:1:** step 1's `#0C0B0A` / `#141311` (1.06:1) let the panels merge;
  the TAPE/WHO split and the chart/BOOK edge did not read. The final values are 1.14:1, a clear dark
  line at 1440 and 1920:

  | Role | Hex |
  | --- | --- |
  | Gutter | `#080706` |
  | Panel | `#1A1816` |
  | Raised | `#24211E` |
  | Hairline | `#34302B` |
  | Gridlines | `#24211E` |

  Label `#8D8982` measures 5.1:1 on a panel and 4.6:1 on raised; data text `#E8E6E1` measures
  14.2:1.
- **Unchanged:** the engine, the worker and the determinism pins.

## D-096 · Design v2, step 3: labels in Plex Sans, sentence case

The rest of the spec's step A (`docs/design-v2-spec.md`, now in the repo).

- **One face per job.**
  - The body is Plex Sans: labels, buttons, tabs, badges and panel names.
  - Plex Mono is set only where a figure is drawn: prices, sizes, times, table cells, the book, the
    status values, inputs, formulas, code and the command line. `terminal.module.css` lists those
    selectors in one place.
  - The body keeps `tabular-nums` and the slashed zero, so a number that misses the list still does
    not jitter.
  - The landing keeps mono on its root until it is rebuilt in step C (D-097).
- **Panel header:** the name in sentence case, then the function code as a gray mono hint, with the
  detail right-aligned on the same line (`Who traded WHO … 60s`). The names are Chart, Book, Tape, Who
  traded, Ticket, Desk, News, Fills and Strategy. Learn mode still adds the longer description.
- **Sentence case everywhere in the terminal.** Buttons, tabs, badges (`● Paused`, `Simulated`),
  command-bar replies (`Order queued · market paused`) and order outcomes (`Buy 500 filled @ 187.01`)
  are all sentence case.
  - Capitals stay only on acronyms (P&L, B/S, SL, TP, FV, MM, Max DD, AI), the ticker MLAB, function
    codes and commands you type.
  - Units are lowercase (bps, ¢/sh, `10s`); speeds are `1×`. Key names read `Esc`, `Tab`.
  - The letter-spacing that went with capitals is gone, and the command line no longer uppercases
    what you type (the parser is case-insensitive).
- **Full words where they fit.** This replaces D-072's "one spelling per term":
  - Price, Shares, Source, Change, Slippage, Volume, Arrival mid, Market / Limit on the ticket.
  - Short forms (Qty, Px, Avg, Slip) only in tight columns: Book, Tape, and the Fills table's eight
    columns. WHO's columns are Trader / Sold / Bought.
  - `abbrev.ts` now holds the short forms with their meanings (HELP lists them), the full word for
    each, the files where a short form is allowed, and the variants never to use.
- **Two small fixes the screenshots showed:**
  - Help's command column ran into its description; it now has a 16px gap.
  - The glass box's rule names were set as commands (mono); they are now labels (`ruleKey`).
- **Tests:**
  - `abbrev.test.ts` scans every label and every literal text between JSX tags. It fails on a
    capitalised word outside the allowed set, on a short form outside its tight column, and on a
    variant spelling.
  - `tokens.test.ts` fails on `text-transform: uppercase` or caps letter-spacing in the terminal's
    stylesheets.
  - `geometry.spec` checks Plex Sans on a panel name, a button and a label, and Plex Mono on the code
    hint, a status value and a TAPE cell.
  - The e2e specs and the WHO and order-message unit tests now expect the new text.
- **Unchanged:** the engine, the worker and the determinism pins; colors, layout and motion.

## D-097 · Design v2, step D: states

Every state the terminal can be in now says what it is (`docs/design-v2-spec.md`, step D; done before the
landing, see the reorder there).

- **Loading:** "Starting 77 agents…". The count comes from the agent list (`crowdCounts`), not typed.
  - The state stays hidden for the first second, as before, so a normal load shows nothing.
  - *Skipped from the spec: the live count.* Building the agents and running the 10-minute warm-up
    takes about 70 ms, and the state is hidden for the first second. A live count would need the
    engine to warm up in chunks and report progress, to show a number nobody would see. We did not
    touch the engine for it.
- **Empty areas** are one quiet sentence instead of "—":

  | Where | Sentence |
  | --- | --- |
  | Desk | "Quiet so far. Desk notes appear when the market moves." |
  | Fills | "No orders yet." |
  | Open | "No resting orders." |
  | News · Headlines | "No headlines yet." |
  | Glass box | "No strategy yet. Describe one under Rules." |
  | Last decision | "No decision yet." |
  | Results | "No strategy has run yet." (instead of five dashed metrics) |
  | Equity curve | "The curve appears once the strategy has run for two seconds." |
  | Fills · STRAT | "No strategy fills yet." |

  "—" stays only for a single missing value inside a filled row or strip, where it means "no value":
  - the bid when the book has no bids;
  - Spread and Impact on a resting fill;
  - Sharpe before there are two returns.

  The Learn-mode texts that repeated a sentence now add something instead.
- **A crash is named, with Restart.** `useMarket` reports which failure happened, and
  `describeFailure` (`src/lib/marketFailure.ts`) names it:
  - "The simulation worker failed to load": the script did not start.
  - "The engine stopped on an error": the worker reported an exception.
  - "Lost contact with the simulation worker": a message could not be read.

  The screen shows the name, the detail and Restart (secondary, focused, so Enter restarts), and
  says that Restart reopens the same scenario and seed from the open without the orders since.
  `restart()` starts a fresh worker on the same run.
- **AI interpreting:** the command reply reads "Reading…" while `/api/interpret` works. The NEWS strip
  and the strategy builder already did (D-096). The answer replaces it.
- **Tests:**
  - `marketFailure.test.ts` covers the names and the cleaned detail.
  - `e2e/states.spec.ts` covers:
    - loading: the worker held back, the state hidden then shown;
    - the empty sentences;
    - a worker that fails to load and an engine error, each with Restart (same seed);
    - "Reading…" in all three places, with the AI route held.
  - The production build starts every worker through Turbopack's `turbopack-worker-*` bootstrap; the
    spec intercepts that.
- **Unchanged:** the engine, the worker and the determinism pins.

## D-098 · Missions on design v2: value the news, trade the gap, get scored

**Why.** MarketLab is now an event-driven investing simulator (decided 2026-12-01), and the missions
are the product. This ports the missions patch (`~/Projects/marketlab-patches/marketlab-missions.patch`,
used as reference only) onto design v2. Its design intent is kept; the mechanics and the look change
where noted below.

**What a mission is.** `src/lib/missions.ts` defines five missions on existing scenarios and seeds,
with no scenario changes:

| Mission | Scenario | Kind |
| --- | --- | --- |
| Fed surprise | rate-shock | event |
| Accounting fraud | fraud | event |
| Miss, then a guidance cut | earnings-miss | event |
| Downgrade, then a beat | whipsaw | event |
| Buy 50,000 quietly | quiet-buy | execution |

Each has a setup, an objective, the evidence an analyst would have for each headline, and a lesson.
- *Evidence is exact.* `missions.test.ts` does the arithmetic a student would do with each mission's
  facts and requires the scenario's own fair-value change to within 0.0001, with no rounding.
  - BEAT is the one exception, at 0.0005. Its evidence puts the whole comparison in one fact:
    "Consensus after the downgrade: $7.72. New company guidance implies $8.07." That is +4.53%
    against the engine's +4.5%.
  - *Why BEAT has its own tolerance.* An earlier wording ("guidance raised from $8.00 to $8.36",
    exactly +4.5%) invited the wrong base: a student who had just seen the downgrade to $7.72 could
    compute $8.36 ÷ $7.72 (+8.3%). Naming the consensus as the base removes that trap at the cost
    of 0.03 points of rounding in whole cents.
  - Scoring stays against the engine's +4.5%: +4.5 earns full valuation marks for BEAT, and the
    exact +4.53 is 0.03 points off, which costs 0.4 of its 40 points.
  - The test also checks that the numbers it uses are written in the facts.
- *MLAB stays unnamed.* The patch called it "Marlow Labs"; Marlow Industries is a real company, so
  MLAB is "a fictional mid-cap industrial software company".

**The hold: before the headline, in the worker.**
- *How it works.* `MarketFeed.advance(ticks, holdAt)` checks before every tick and never runs a tick
  that starts at or after `holdAt`. A scheduled headline is applied at the start of the first tick at
  or after its time, before any agent acts, so holding at that time stops one tick before the news.
  Nobody has seen it, and nothing has traded on it.
  - The frame request carries `holdAt`; `useMarket` takes it as a control.
  - Ticks not run are dropped, as when paused, so the real clock still only decides how many ticks
    run.
- *Where the dialog's headline comes from.* The headline is not in any frame yet, so the dialog's
  code and text come from the mission's schedule (`schedule()`, the scenario's calendar).
- *Why not the patch's way.* The patch held on the frame after the headline. At 8× that is up to 10
  ticks in which the crowd could already have traded.
- *Proof* (`feed.test.ts`, fraud seed):
  - Asked for 1,000 ticks with `holdAt`, the clock stops exactly at the headline time, no headline
    is applied, and no fill is stamped at or after it.
  - Released, the headline lands on the next tick at its time, and the fills match a run that
    never held.
  - Stryker on `feed.ts`: 88.5%, with every mutant in the new code killed.
  - The mission e2e checks that the clock and volume do not move while the dialog is open, and that
    the headline is in neither the chart nor the feed until the estimate is in.
- *Start time.* The market opens at the end of the warm-up (`MISSION_START_MS`, pinned against the
  engine for every mission), so the page can hold from the first frame.

**`Frame.fairValue`.** The value traders' belief, unrounded cents, now in every frame.
`MarketState.fair` keeps one sample per sim second. Tested: it equals `sim.fundamental.value` and
moves by exactly the headline's change. The terminal does not draw it.

**Fair value stays out of the live feed.** The mission feed shows a headline as the news itself
(`FRAUD · CEO arrested for accounting fraud`) and strips fair value from every other line
(`missionFeedLine`). The test runs each mission's own market on its seed and checks:
- no line it would show states fair value, or any fair value's dollar figure;
- the raw lines do state it, so the test is not empty.

**Score** (`missionScore.ts`, unit-tested), from the run's frames only.

| Mission | Part | Points | How it is scored |
| --- | --- | --- | --- |
| Event | Valuation | 40 | Zero at 3 points off. |
| Event | Trading against value | 40 | P&L marked to fair value; full marks at +100 bps of what was traded. |
| Event | Execution | 20 | Slippage versus the arrival mid; full marks at 3 bps or less, zero at 30 or more. |
| Execution | Completion | 50 | Share of the 50,000 bought. |
| Execution | Cost | 50 | Full marks at 5 bps or less, zero at 60 or more. |

Grades A–F at 85 / 70 / 55 / 40.

**No average price.** The ticket shows shares and P&L at market. The patch's `|cash ÷ position|` is
wrong once a student has traded both ways, and a correct average needs a cost-basis ledger in the
engine for a number the score does not use. The debrief adds P&L at fair value.

**Debrief.**
- The grade, the three parts with the student's own figures, and the reveal chart: price, fair value
  (the one new token, `fair`, a cool blue used nowhere else), the student's values and their fills.
- What happened per headline: fair value's move, the overshoot from the candles, panic selling and
  value buying from WHO.
- The lesson, and a link to replay the same market in the Pro terminal.

**Design v2 only.**
- Plex Sans for words, Plex Mono for numbers.
- Sizes 11 / 13 / 15 / 22, and 56 for the grade; sharp corners, the 4px grid, tone instead of boxes.
- Amber only on the mission ticket's Send. Every other action is outlined or a quiet chip.
- The student's value is a solid gray line: only the terminal's last price and crosshair are dashed.
- Not taken from the patch: Geist, JetBrains Mono, its new tokens and type sizes, amber primaries,
  and the `/engineering` move.

**Routes.**
- `/mission/<id>`, prerendered for the five missions. Any other id renders `notFound()`, a 404
  (without `dynamicParams = false`, which logged a `NoFallbackError` on the server).
- The landing stays at `/` with one temporary "Missions (preview)" line until it is rebuilt in D-100.

**Docs.** CLAUDE.md's "What this is", product promise, positioning and missions rule now describe
the event-driven direction (missions are never cut). The README thesis matches.

## D-099 · Mission 6, "Alt-data edge": fictional clues before earnings

**Why.** Event-driven investors use alternative data before earnings, and it can mislead. This mission
teaches "a signal, not proof". The choice, recorded in `docs/design-v2-spec.md`, was authored
variants: data only, no engine change.

**Three versions, each with its own seed, so a class shares one.** The missions are `alt-data-1/2/3`,
on seeds 4108, 4109 and 4110 (4106 and 4107 were taken).

**Timeline.** Each version runs 7 minutes on a calm market: three clues at 0:15, 0:45 and 1:15, and
one earnings print, EARN, at 2:00.

| Version | Clues (direction) | EARN | Clues |
| --- | --- | --- | --- |
| 1 | trucks at customers' factories +8% (↑); implementation-engineer job postings +30% (↑); corporate jet near a large customer's HQ (↑) | $2.00 → $2.10, +5.0% | all right |
| 2 | trucks +8% (↑); component costs +15% per unit (↓); subscription renewals −3% (↓) | $2.00 → $1.92, −4.0%: margins fall | trucks mislead |
| 3 | trucks +8% (↑); portal web traffic −6% (↓); app logins +10% (↑) | $2.00 → $2.01, +0.5%: in line | none carried through |

- Version 3's first draft had a jet near a competitor's HQ (takeover talk). It was replaced: that is
  a deal signal, not an earnings signal, so judging it by the print's direction would be unfair.
- "Trucks at MLAB customers' factories" replaced "parking-lot counts": MLAB is industrial software,
  so its customers' factory activity is the natural proxy.

**Data only, no engine logic.**
- The three scenarios in `scenarios.ts` are plain data, with one EARN shock each.
- The clues are mission data in `missions.ts`. The engine never sees them, and they move nothing.
- A new optional `listed: false` on `Scenario` (`LISTED_SCENARIOS`) keeps the versions out of the
  terminal's launcher, NEWS picker, HELP and `SCN` lists, so a version cannot be read off a menu.
  `?scn=` and "Replay in the Pro terminal" still open them.
- Existing scenarios and the determinism pins are unchanged. No Stryker run (no engine logic).
- The versions run 7 minutes like the fraud mission, not 5. After version 2's miss the book is
  one-sided for about 6 seconds on every seed tried (a liquidity vacuum, as after fraud); over 5
  minutes that was 2% of ticks, the scenario test's limit.
- An in-line print is flagged on its shock (`inLine: true`, version 3's +0.5%). The scenario test
  that a headline moves the price more than 1% within a minute skips only flagged shocks, and
  requires the flag exactly when the change is under 1%, so nothing is exempt by accident.

**Right and wrong are computed, never typed.**
- The print's direction comes from the scenario's own shock: up at +1% or more, down at −1% or
  less, otherwise flat (`printDirection`).
- A clue is right if it pointed that way (`clueRight`).
- The tests require that version 1 has all three clues right, version 2 has exactly one wrong (the
  trucks), and version 3 has none right, with clues pointing both ways.
- EARN's evidence ("Consensus quarterly EPS: $2.00. Reported: $X.") gives the shock to within
  0.0001.

**The mission.**
- Each clue holds the market like a headline: the stops are the clues and the headlines in time
  order (`stops()`), using the same `holdAt`.
- The student answers **Trust it** or **Ignore it** (`ClueDialog`), and the clue then shows in the
  feed as "Alt data · …".
- The brief, each clue and the debrief say that the clues are fictional and can be wrong.
- The landing's temporary line, and "Next mission", list Alt-data edge once (`MISSION_LIST`), by its
  first version.

**Score** (`scoreSignalMission`, unit-tested):

| Part | Points | How it is scored |
| --- | --- | --- |
| Clue calls | 20 | The share of correct calls: trusting a right clue or ignoring a misleading one. No call is a miss. |
| Positioning | 30 | Versions 1–2: by result. Version 3: by restraint. Details below. |
| Valuation | 30 | The EARN estimate, as in the other missions. |
| Execution | 20 | Slippage, as in the other missions. |

- *Positioning by result (versions 1–2).* Uses the position held when the market stopped before the
  print, and the P&L from the last price then to fair value just after the print, in bps of the
  position's value. Full marks at +150 bps, scaled linearly by size up to 1,000 shares: a one-share
  bet earns 0.03 points, never full marks.
- *Positioning by restraint (version 3).* Full marks within ±1,000 shares, falling to zero at
  10,000. Betting big on mixed signals is the mistake.

**Debrief.**
- A clue check table: each clue, the way it pointed, whether it was right or misleading, the
  student's call, and ✓ or ✗.
- The fictional disclaimer.
- The reveal chart with ALT 1–3 markers.
- A lesson per version. Version 3's is "None of the signals carried through to earnings."

**Tests.**
- `missions.test.ts`: seeds, timing, stops, disclaimers, the right/wrong pattern per version, exact
  evidence, the once-per-title list.
- `missionScore.test.ts`: positioning by size and result, restraint, clue calls, nothing scored
  before the print.
- `scenarios.test.ts`: the new ids, and the listed set.
- E2E, version 2:
  - held at each clue with the clock still and Send disabled;
  - the clue lines in the feed;
  - a position before the print, then the EARN estimate;
  - the debrief marks the trucks clue "Misleading" and scores "1 of 3 calls right";
  - the versions are absent from the NEWS picker, and `?scn=alt-data-2` still opens.

## D-100 · Design v2, step C: the landing as financial press

The last step of design v2 (`docs/design-v2-spec.md`), written for the event-driven direction.

**Look.**
- Paper and ink from the D-094 tokens. No amber; a test counts zero accent-colored elements.
- Type:
  - a Newsreader headline (56px, 36px at phone width, −2% tracking, sentence case);
  - Plex Sans for words, Plex Mono for figures;
  - sizes 56 / 22 / 15 / 13 / 11 (15 for body text, as D-094 approved).
- A 12-column grid, 96px between sections with a thin rule, sharp corners.
- One 300ms fade on the hero at load, and no scroll reveals. The geometry test now allows exactly two
  animations: this fade and the terminal's delayed "Starting agents" reveal.

**Content, in order.**
1. The pitch: "Read the news. Value the stock. Trade the panic.", with the crowd's size from the agent
   list.
   - The primary action, "Start the first mission", is an ink-filled button.
   - The Pro terminal is a text link.
2. Figure 1, set on the page as a dark object in a thin ink frame.
   - It is the real engine replaying the rate shock on seed 187, looping.
   - The chart is the missions' line chart, with the fair-value line drawn and labelled, so the figure
     shows the price overshooting fair value: the product's idea in one picture.
   - Below the chart: WHO and the desk's own lines.
   - Caption, from data: "Figure 1 — Rate shock, seed 187, replayed live."
   - *Why the rate shock, not fraud.* The replay's desk log states the fair-value change. Showing fraud
     would give away the centerpiece mission's answer; the rate shock is the Intro mission, so the
     spoiler costs little.
   - Under it, collapsed: who the traders are, with the published model and citation behind each type.
     The old landing was the only place showing them, and the market should stay a glass box.
3. How a mission works: Value it / Trade it / Debrief.
4. The missions: six from `MISSION_LIST`, with Alt-data edge once, linking to version 1.
5. Why it is not a chatbot or paper trading. Three claims, each true of the build:
   - your orders move the price;
   - you value the news before the crowd reacts;
   - every move is explained from the fill log.
6. For classes.
7. Proof: the generated figures, in sentence case, and a link to the Pro terminal.

**Removed.**
- The session launcher (scenario list, seed, Learn checkbox). Those live in the terminal (SESSION,
  `SCN`, `SEED`, `?learn=1`), and old `/?scn=&seed=` links still redirect to `/terminal`.
- `/` is now static: there is no random seed per visit.
- The temporary "Missions (preview)" line from D-098.

**Mission chart labels.**
- A price label on the axis that the last-price tag would cover is not drawn.
- A "your value" label that would collide with the tag, or with the top of the plot, sits below its
  line.
- The chart can label its fair-value line (`fairLabel`), in the `fair` color, which is still used
  only in the mission stylesheet.

**CI fix on the way.** CI failed on `f4404d0` in two places:
- The every-scenario determinism test timed out at 5 s, because D-099 added three markets. It now has
  a 30 s timeout (separate commit).
- `browser-determinism` could not download the Google fonts at build time. It was a one-off: the
  `smoke` job built the same commit, and the previous push passed.

**CLAUDE.md.** The 90-second demo story follows the new outline (pitch, fraud mission, debrief reveal,
Alt-data version 2, Pro terminal and one proof line). A Landing section replaces Launcher, and the
motion rule names the one fade.

**Tests.**
- `e2e/landing.spec.ts`, rewritten:
  - the headline in Newsreader, the ink primary on paper, no amber;
  - exactly one 0.3s animation;
  - Figure 1's caption and fair-value label, the replay looping, the models opening in place;
  - six mission links;
  - the proof numbers equal `proof.json`, with the Pro terminal link.
- `noFigures.test.ts` covers the new Figure component.

## D-101 · Mission charts show the overshoot; review fixes before merging

From an end-to-end review of the landing and the fraud mission on localhost.

- **The low–high band.** The line drew 10 s closes, so the debrief's "bottomed at 172.20, 2.1% below
  fair value" could fall inside a candle and never show.
  - Each candle's low–high range is now a faint band (`border` tone) behind the close line, in the
    live chart, the debrief and Figure 1.
  - The geometry is pure (`src/lib/chartGeometry.ts`) and tested: the band's minimum is the window's
    lowest low. On the fraud mission's own market it reaches the low the debrief names, which the
    close line alone does not.
  - The e2e checks that the drawn low (`data-low`) equals the price the debrief names.
- **The student's value.**
  - A solid line in its own muted color: the new `estimate` token, `#B48EAD`. Like `fair`, it is used
    only in the mission stylesheet, and a test keeps it there.
  - Its label is a tag at the right edge, like the last-price tag, and it moves clear of that tag. An
    axis price under either tag is not drawn, and no text sits on the lines.
- **Minimum vertical range.** Charts never draw less than ±0.5% of the price (`MIN_RANGE`), centred on
  the data, so a 10¢ wobble in a calm market stays small. Real moves are drawn at their own size.
  This replaces the fixed 40¢ minimum.
- **No empty strip under the mission top bar.** The brief and the debrief had a 24–32px band of page
  under the top bar. The page is now a grid with the 2px gutter as its gap, so content starts one
  gutter below the bar, as in the live screen.
- **CI.** `f644bb6`'s checks were green (`browser-determinism` was still running when this was
  committed).

## D-102 · The chart never moves before the news

From a review of Figure 1 on localhost: the price line and the band started falling left of the RATES
marker. Closes sat at each candle's middle and were joined diagonally, so the line sloped into the slot
before the headline. That reads as trading before the news, which the hold (D-098) rules out.

- **Closes at the candle's end.** A close is known only when its candle ends, so it is plotted there.
  The line starts at the first candle's open; a still-open candle is drawn up to the latest frame, not
  to its end.
- **One bar per candle.** The low–high range (D-101) is a bar over the candle's own slot, not an
  interpolated band.
- **A headline inside a slot** (the fraud headline lands at 25 s, inside the 20–30 s candle): the line
  holds the last close before it flat up to the marker, and that slot's bar starts at the marker. A
  headline on a slot boundary (the rate shock at 30 s) splits nothing.
- **Fair value is a step.** It holds until news moves it, so it never slopes into a headline either.
- **Fair value's tag.** The "Fair value" label is now a tag at the right edge in the fair color, like
  the price and value tags, clear of the bars; the tags step apart when they would overlap. In the
  debrief the tag shows the fair price.
- **Test** (`chartGeometry.test.ts`, on the fraud and rate-shock markets): a run that held at the
  headline is the pre-headline market. Every point and bar the full run draws left of the marker is one
  the held run drew too, no bar reaches past the marker, and the line reaches the marker unchanged.

## D-103 · A cancelled CI job doesn't block the deploy

The production deploy of the design v2 merge (`eb9658e`) failed. GitHub never gave the
`determinism (macos-latest, 22)` job a runner, so it was cancelled after 15 minutes without running a
step. The proof gate (D-091) counted the cancellation as a failure, refused to build on Vercel, and
stopped CI's own browser-determinism build before any browser test ran. The code was identical to
`ff3ac30`, whose CI had passed in full.

- **A cancelled job is treated like one still running at the deadline.** `crossPlatformVerdict` returns
  `"incomplete"` once every required job has finished and at least one was cancelled. The build
  proceeds, and the live proof states only the claims that passed: the unit-backed replay claim, never
  the cross-platform one.
- **A failed job still blocks.** Any other conclusion except success (failure, timed out) gives
  `"failed"` and stops the build. While another job is still running, the verdict stays `"pending"`
  and the build waits. A rerun that passes is listed first, so it decides.
- **Test** (`proofLib.test.ts`): the cancelled case, the cancelled job alongside one still running or
  one that failed, and a passing rerun of the cancelled job.

## D-104 · Review fixes: size counts in the score, missions fit a phone, one minus sign

From the code and design review of 2026-12-02 (its PR A fix list). Two findings were taken differently
from the review's suggestion; both are recorded below.

- **Size counts in the score.** In an event mission, one share bought at the bottom earned full Trading
  (40) and Execution (20): trading was scored in bps of what was traded, and one share pays almost no
  slippage. A perfect estimate plus one share scored 100.
  - Trading and Execution now scale with the shares traded, full at 1,000 (`SIZE_FULL_SHARES`) and linear
    below, as Mission 6's positioning already did.
  - The same hole existed in two places the review did not name. Alt-data Execution (20) is scaled the
    same way. The execution mission gave the full 50 Cost points for buying 1 of 50,000 shares (a C);
    Cost is now earned on the share of the target filled.
  - Tests: one share scores 0 on every one of these parts; the scale is linear up to 1,000 shares.
  - A part scaled down by size says so in its detail line, so "0 / 40" beside "294 bps on what you
    traded" doesn't read like a bug: "You traded 1 share; full points need 1,000, so this part is scaled
    to 0." Said only when size cost points, never when the part earned nothing for another reason (bought
    above value, high slippage). Unit-tested for Trading, Execution, Positioning and Cost.
- **Whole points.** Every part is a whole number, and the total is the sum of the parts shown.
- **Missions fit a phone.** At 390px and 482px the live page was 800px wide and the clue dialog's
  "Ignore it" was off screen. The mission's columns were grids with an automatic track, which grew to the
  chart's first width (an assumed 800px); the same cause as Figure 1 in D-100. The columns are now
  `minmax(0, 1fr)`, the chart measures its box before its first paint and assumes no width, and the
  Bid/Ask/Volume row wraps. e2e at 390px: the fraud brief, live screen, estimate dialog and debrief, and
  alt-data version 2's clue dialog, with every dialog button on screen.
- **Two P&L numbers, labelled rather than merged** (the review suggested either). Positioning measures the
  bet: the shares held from the price when the market held to fair value after the print. "P&L at fair
  value" also counts what the orders cost and every later trade. Merging them would hide the execution
  cost the mission teaches, so the positioning line now names its measure: "From the price when the market
  held to fair value after the print, that position made $7,410."
- **One minus sign.** Every negative number on screen uses the true minus (−), terminal panels included,
  and a price in a sentence carries its $ ("from $187.13 to $175.90").
  - The formatters live in `src/engine/text.ts`, re-exported by `src/lib/format.ts`. The review asked for
    `src/lib/format.ts`, but the engine writes the narrator, feed and release sentences and has never
    imported `src/lib`; one implementation in the engine keeps that boundary.
  - The duplicate `pct` (Debrief, missionScore), `mmss` (MissionRunner) and `money` helpers are gone.
  - Every number input reads − and - the same (`normalizeMinus`): the estimate dialog, the mission ticket
    and the command bar (both through `parseCommand`; a headline keeps its own text), and the strategy
    builder's fields (`parseNumberInput`). Unit tests check that "−6" and "-6" parse the same.
  - "Copy result for your professor" keeps the ASCII hyphen (`resultText`), so pasted numbers are numbers
    in Excel and Google Sheets; a unit test checks the copied text. The generated Python keeps it too.
- **Dialogs trap focus.** While the estimate or clue dialog is open, everything behind it is `inert`, so
  Tab stays in the dialog, and Finish and debrief is disabled (it skipped the estimate and scored 0 for
  valuation). The e2e tabs through the dialog and checks that focus never leaves it.
- **Not taken:** the review's bug 6, price tags that are a fixed width, is in `docs/LATER.md`; at about
  $187 no price reaches the width.

## D-105 · The fonts are files in the repo; no weight is ever faked

Builds failed now and then on CI and on Vercel with "Can't resolve
'@vercel/turbopack-next/internal/font/google/font'": `next/font/google` downloads the fonts from Google
at build time, and the download sometimes failed. A deploy should not depend on Google answering.

- **Files in the repo.** `src/app/fonts/` holds eight `.woff2` files, Latin subset, upright: IBM Plex Sans
  400/500/600, IBM Plex Mono 400/500/600, Newsreader 500/600 (about 160 KB). They were copied once from the
  `@fontsource` packages 5.3.0 (built from the Google Fonts files), not added as a dependency, so `npm ci`
  fetches nothing either. `OFL.txt` beside them carries the SIL Open Font License 1.1 and each copyright
  line. `layout.tsx` loads them with `next/font/local` under the same CSS variables, so `tokens.ts` and
  every stylesheet are unchanged. Each constant's name becomes its font-family name (`IBM_Plex_Sans`, …).
- **No faked weight or italic.** Twelve terminal styles asked for weight 700 and one for italic, and none
  was ever loaded, so the browser synthesized them; Plex Sans was loaded at 400/500 only, so the sans 600
  styles were synthesized too, and `b`, `strong` and `th` default to 700. Now: the 700 styles are 600,
  the italic is gone, Plex Sans 600 is loaded, and `b, strong, th` are 600 in `globals.css`.
- **Tests.** `src/lib/fonts.test.ts`: nothing imports `next/font/google`; the folder holds exactly the files
  `layout.tsx` loads plus the licence; each file's character table (read from the WOFF2 with Node's
  Brotli) covers printable ASCII, the true minus, × and ·; and no stylesheet or inline style asks for a
  weight or style we don't load (a weight on an inherited face must exist in both Plex faces; a rule
  naming Newsreader must use 500 or 600). `e2e/fonts.spec.ts` checks what the browser actually renders on
  the landing page, the fraud mission (brief, live, estimate dialog) and the terminal (panels, HELP):
  every visible text's face, weight and style is a shipped and loaded font file.
- **To change a weight later:** copy the file from `@fontsource/<family>` (`files/<family>-latin-<weight>-normal.woff2`)
  into `src/app/fonts/` and add it to `layout.tsx`; the tests fail until both agree.
- Characters outside the Latin subset (→, ␣, ↵) still fall back to a system font, as before.

## D-106 · The landing page, less template

From the review's PR B. The look passed; the structure read as the standard generated landing page
(hero, three steps, missions, three claims against competitors, a checklist, proof).

- **"How a mission works" is three numbered notes on Figure 1.** `src/lib/figureNotes.ts` places them from
  the replay's own frames: 1 at the headline ("RATES +0.75 vs +0.25 expected: fair value −3.0%. In a mission,
  the market holds here while you set your value."), 2 at the lowest price after it ("Panic sellers push
  the price 2.5% below fair value."), 3 at the first finished candle that has closed half way back ("Value
  traders buy it back toward fair value."). The review asked for "market holds here" on note 1, but this
  replay is the terminal's scenario and does not hold, so the note says what a mission would do.
  - Notes 2 and 3 appear together, and only once the climb back is in a finished candle. Drawn live from
    the first dip, note 2 would have been false for a few seconds: value traders, not panic sellers, led
    the first candle's selling. `figureNotes.test.ts` runs Figure 1's market (rate shock, seed 187) and
    checks, at every frame, that each note on screen is true to the fill log (panic sellers the top sellers
    into the low; value traders net buyers of the climb), and that a note never moves once shown.
  - The numbered list under the chart keeps its three lines in place, hidden until their note is drawn, so
    the page does not shift as the replay loops. A headline that lifts value gets only note 1: nothing
    tests a claim about a rise.
  - The notes appear about 7 s (real time) before the loop ends, so the replay holds its last frame, all
    three notes on it, for 8 s (`HOLD_MS`) before the same market starts again. The worker stops at the
    loop's end with `holdAt`, as a mission holds before a headline; an e2e checks that the clock, the loop
    and the notes stay put through the hold, then the loop restarts.
- **The comparison is two sentences under the hero**, not a section of three claims: "Paper trading replays
  prices that ignore you. Here, your orders move the price, and you commit to a value before the crowd
  reacts." The lede no longer says "where your own orders move the price", so it is said once.
- **For classes is one paragraph** of what a professor does: "Send your class a mission link. Everyone gets
  the same market, so scores compare, and students paste their result from the debrief. Nothing to
  install; no accounts."
- **Mission rows: one fact and a length.** `Mission.tagline` is now `fact`, e.g. "EPS restated from $8.00 to
  $7.52."; `missions.test.ts` fails if a number in a fact is not in that mission's own evidence, setup or
  clues (or its clue count). The length is the scenario's duration, worded as on the brief. The review's
  "3 clues, 1 of them wrong" is true only of version 2, and the list links to version 1, so the row says
  "3 clues before earnings at 2:00, and any of them can be wrong."
- **Proof in plain sentences.** Each claim in `scripts/proofLib.mjs` carries one sentence for the page; the
  test names stay in proof.json and in "How each number was produced". The cross-platform label became
  "DETERMINISTIC REPLAY ACROSS SYSTEMS AND BROWSERS": the page sets labels in sentence case, which had
  turned the old one's platform names into "linux/macos · chromium"; the platforms are in its sentence.
- **Figure 1 names traders in full** ("Market makers"): `WhoPanel`'s `full` prop. The terminal keeps MM.
- **Mission briefs on paper.** The brief re-points the terminal tokens to paper and ink for its subtree
  (`.paper` in `mission.module.css`), with a Newsreader title, ruled objective and an ink "Open the market";
  no amber on paper. The page turns dark when the market opens.
- **Execution in plain words.** "Your orders paid 0.7 bps (0.007%) more than the price when you sent each
  order." Every bps figure in a score carries its percent, and the debrief's first one adds "1 bps = 0.01%"
  (trading for event missions, cost for the execution mission, execution for alt-data). Price improvement
  reads "got 0.4 bps (0.004%) better than…".
- Two CPU-heavy unit tests (every mission's warm-up; detMath's NaN sweep) ran past Vitest's 5 s beside the
  new figure test, which runs a market; both get 30 s, as the scenario test did (ff3ac30).

## D-107 · Code cleanliness, with no change in behavior

From the review's PR C. Four commits, each proven to change nothing it shouldn't, then one separate one.

1. **Decision IDs in comments.** 436 in src and scripts become at most one per file, in its header (100
   left). DECISIONS.md, commit messages and test names keep the trail; test names were left alone because
   proof.json names its tests by title. Proof: every non-test source file, compiled with comments removed,
   is byte-identical to main's (124 files), and so is every stylesheet without comments.
2. **Exports.** `export` dropped from 31 values no other file mentions (COST_FULL_BPS, MAX_CHAT, preMs, …).
   Unused types that appear in another export's signature keep it, so callers can name them. Proof: each
   changed line differs only by its leading `export `, and the compiled code is identical once `export`
   keywords are ignored. Stryker on the two engine files whose output changed (feed.ts 87.93%,
   simulation.ts 92.88%, no errors); an `export` keyword has no mutant.
3. **MissionRunner split** into Brief, Shell and LiveMission (the live screen, given the same values and
   setters as props); MissionRunner keeps the state, the worker and which screen to show. Proof: against a
   build of main, the rendered DOM is identical at the fraud brief (1440 and 390), its estimate dialog held
   at the headline and alt-data-2's clue dialog held, and the screenshots match byte for byte. The debrief
   at the end hold matches except the fair-value line's sample times, which differ between two runs of main
   as well: fair value is sampled once per animation frame.
4. **AI usage log off by default.** One `interpret_usage` line per model call only with
   `MARKETLAB_LOG_USAGE=1` (`logsUsage(env)`, unit-tested). The one intended change, and not on screen.
5. Separately: the trader descriptions in `src/lib/models.ts` lose their decision IDs. That field is not
   rendered anywhere, so no screen changes; `models.test.ts` had pinned the IDs and now checks for a plain
   sentence without one.

Across the PR: the same 1,154 unit tests pass with the same names as on main, plus the new log test; the
only test lines changed are that import, that test and the models check. The same 82 e2e tests pass.
proof.json has the same claims backed by the same tests. Terminal.tsx and terminal.module.css are left as
they are.

## D-108 · Layout polish: Figure 1 on the first screen, quieter charts, a full-height mission

Presentation only; no engine change. Ideas from Tufte CSS (sidenotes), FT Origami (hairlines, thin range
marks), Observable Plot (notes anchored to data) and Perspective (quiet bars behind dense numbers); no code
from them.

- **Figure 1 above the fold at 1280×720.** At ≥1100px the pitch is two columns under the kicker: the
  headline alone on the left (7 of 12); the standfirst, the paper-trading sentences and both actions in the
  right 5, top-aligned with the headline. The masthead and hero spacing are tighter (all on the 4px scale);
  the chart ends at y≈715. The figure beside the headline was considered and not taken: it
  would shrink the chart and leave no room for the margin notes. An e2e checks the chart ends inside 720px.
- **The headline is 48px, not 56.** This changes the landing's type scale from 56 / 22 / 13 / 11 to
  48 / 22 / 13 / 11 (`TYPE.fsDisplay`; docs/design-v2-spec.md updated). The mission debrief's grade used the
  same token and keeps 56 through its own `fsGrade`.
- **Charts (Figure 1 and every mission chart):** the shaded "before" block is a 1px hairline at 0:00 with a
  small "before" label; each candle's low–high range is a thin vertical line at the middle of its slot
  instead of a filled bar (a candle split by a headline, D-102, keeps one line per part). The figure's
  caption says "thin gray line". The x-axis stays as it was: Figure 1's ends at the loop's end, which the
  line reaches during the hold.
- **Sidenotes.** At ≥1100px Figure 1's three notes sit in a margin column beside the frame (9 + 3 columns),
  starting level with the chart, stacked in order; below that, the numbered list under the figure as before.
- **The live mission fills the screen.** At wide widths the page is a full-height grid: the chart's card
  takes the height the quote and the feed leave (`MissionChart` `fill`: the box is sized by the grid and
  measured, never sized by the svg), and the right column's last card stretches, with the Pro link on a
  panel, so both columns end at the bottom of a 1280×720 screen with no page background below. Narrow:
  stacked, the chart 320px.
- **For classes** is the last paragraph of the missions section, without a heading; `#classes` still lands
  on it, and the nav no longer lists it.
- **BOOK depth bars** use their own tokens, `depthUp`/`depthDown`, at half the ticket's tint (0.08). A unit
  test computes WCAG contrast: a number on a bar keeps ≥ 90% of its contrast on a bare panel (the old 0.16
  tint kept 80%). `upTint`/`downTint` stay for the ticket's Buy/Sell.

## D-109 · Codex review fixes and worker recovery

1. **No link to the answer before the debrief.** The live screen linked to the same scenario and seed in
   the Pro terminal, whose desk narrator states the fair-value move: the answer key one click away. The
   link is gone from the live screen (the brief never had one); the debrief keeps it. An e2e checks that no
   `/terminal` link exists on the brief, the held estimate dialog or the live screen after the headline, and
   that the debrief has one.
2. **Finishing early cannot skip a valuation.** Valuation averaged only the headlines that had landed, so
   finishing after an easy first headline scored as if the hard one never existed. `valuationCalls` makes one
   call per scheduled headline; one never reached scores 0 and its detail says "not reached (actual …)".
   Unit-tested on Miss then a guidance cut finished after MISS: valuation 20 of 40, not 40. Alt-data's print
   is unchanged (a print never reached was already "did not land").
3. **Restart after a crash is the full reset.** It reran the same run's worker with the old estimates and
   clue calls. It now does what "Run it again" does: a new run id (so a new worker) and every estimate, call,
   attribution and flag cleared. An e2e makes the worker report an engine error on the first order, then
   checks that after Restart the headline is due again and the old estimate is gone.
4. Recorded in docs/LATER.md: the execution mission's cost is diluted by round trips; `/api/interpret`
   buffers a body without `content-length` before its size check.
5. **A silent worker reaches Restart.** `useMarket` expects one frame response to each start or frame
   request. If none arrives within 15 seconds while the tab is visible, it stops that worker and shows
   the existing "Lost contact with the simulation worker" state with Restart. The deadline is disarmed
   while the tab is hidden and starts fresh when it becomes visible. Other worker replies do not satisfy
   the frame request. A guard allows only one frame request in flight, and errors stop the old scheduler.
   Browser tests cover a worker silent from startup, one that stops answering after its first frame, and
   20-second Pause and headline holds plus rapid Pause, resume and speed changes. This recovers from a
   worker stall; it cannot run while Chrome's main thread itself is hung.
