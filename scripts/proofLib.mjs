// The proof on the landing page (D-085): pure functions over test and mutation reports, so every number
// shown is computed from a report, never typed. Used by scripts/proof.mjs and mutation-summary.mjs.

/**
 * Stryker's mutation score: detected (killed + timeout) over valid mutants (detected + survived + no
 * coverage), as a percentage. Compile and runtime errors and ignored mutants are not counted.
 * @param {{ files: Record<string, { mutants: Array<{ status: string }> }> }} report
 */
export function summarizeMutants(report) {
  const counts = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0 };
  let files = 0;
  for (const file of Object.values(report.files)) {
    files++;
    for (const m of file.mutants) if (m.status in counts) counts[m.status]++;
  }
  const detected = counts.Killed + counts.Timeout;
  const valid = detected + counts.Survived + counts.NoCoverage;
  return {
    files,
    mutants: valid,
    killed: counts.Killed,
    timeout: counts.Timeout,
    survived: counts.Survived,
    noCoverage: counts.NoCoverage,
    score: valid === 0 ? null : Math.round((10_000 * detected) / valid) / 100,
  };
}

/**
 * Unit test totals from a Vitest JSON report.
 * @param {{ numTotalTests: number, numPassedTests: number, numFailedTests: number, numPendingTests: number, testResults: Array<{ name: string, assertionResults: Array<{ fullName: string, status: string }> }> }} report
 */
export function summarizeUnit(report) {
  return { total: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests, skipped: report.numPendingTests, files: report.testResults.length };
}

/**
 * The claims, each backed by named tests and said in one plain sentence on the landing page (D-106); the
 * test names stay in proof.json. A claim is shown only if every one of its tests is found and
 * passed; otherwise it is left out (never shown on faith).
 */
export const CLAIMS = [
  { id: "replay", label: "DETERMINISTIC REPLAY", sentence: "The same seed gives the same market, fill for fill, at any speed or frame rate.", tests: [{ file: "src/engine/simulation.test.ts", title: /byte-identical fill log/ }, { file: "src/engine/feed.test.ts", title: /identical fill log for the same number of ticks/ }] },
  { id: "money", label: "INTEGER-CENT MONEY", sentence: "Money is kept in whole cents, so nothing is lost to rounding, and a price off the penny tick is rejected.", tests: [{ file: "src/engine/matchingEngine.test.ts", title: /rejects limit price off tick/ }, { file: "src/engine/boundary.test.ts", title: /integer money/ }] },
  { id: "network", label: "RUNS IN THE BROWSER", sentence: "The market runs in your browser: the engine and its worker never touch the network.", tests: [{ file: "src/lib/network.test.ts", title: /calls fetch only with an allowed same-origin path/ }, { file: "src/lib/network.test.ts", title: /keeps the engine and the worker off the network/ }] },
];

/**
 * Which claims their tests back.
 * @param {Array<{ file: string, title: string, name?: string, status: string }>} tests every test, file relative to the repo; `title` is the full name (describe blocks included), `name` the test's own
 */
export function backedClaims(tests) {
  return CLAIMS.flatMap((c) => {
    const found = c.tests.map((t) => tests.find((x) => x.file === t.file && t.title.test(x.title)));
    if (found.some((f) => f === undefined || f.status !== "passed")) return [];
    return [{ id: c.id, label: c.label, sentence: c.sentence, tests: found.map((f) => ({ file: f.file, title: f.title, name: f.name ?? f.title })) }];
  });
}

/** The CI jobs that prove cross-platform determinism (D-091): .github/workflows/ci.yml. */
export const CROSS_PLATFORM_JOBS = ["determinism (ubuntu-latest, 22)", "determinism (ubuntu-latest, 24)", "determinism (macos-latest, 22)", "determinism (macos-latest, 24)", "browser-determinism"];
/** In capitals like the other labels; the page sets it in sentence case, so the platform names live in the sentence. */
export const CROSS_PLATFORM_LABEL = "DETERMINISTIC REPLAY ACROSS SYSTEMS AND BROWSERS";
export const CROSS_PLATFORM_SENTENCE = "The same seed gives the same market, fill for fill, at any speed or frame rate, on Linux and macOS and in Chromium, Firefox and WebKit.";

/**
 * The cross-platform verdict from a commit's GitHub check runs:
 * - "failed" when any required job finished otherwise than successfully or cancelled: it blocks the build;
 * - "pending" when any is missing or still running (and none failed): the build waits;
 * - "incomplete" when all finished but one or more were cancelled (a runner that never came, D-103): the
 *   build proceeds like one whose jobs were still running at the deadline, without the cross-platform claim;
 * - "passed" when every one succeeded.
 * @param {Array<{ name: string, status: string, conclusion: string | null }>} runs
 */
export function crossPlatformVerdict(runs) {
  let pending = false;
  let cancelled = false;
  for (const job of CROSS_PLATFORM_JOBS) {
    // A job re-run leaves several runs with one name: the latest (last listed by the API first) decides.
    const run = runs.find((r) => r.name === job);
    if (run === undefined || run.status !== "completed") pending = true;
    else if (run.conclusion === "cancelled") cancelled = true;
    else if (run.conclusion !== "success") return "failed";
  }
  if (pending) return "pending";
  return cancelled ? "incomplete" : "passed";
}

/**
 * The replay claim with the cross-platform evidence folded in, when CI passed: the label becomes
 * CROSS_PLATFORM_LABEL, the sentence CROSS_PLATFORM_SENTENCE, and the CI jobs join the unit tests behind it.
 * @param {Array<{ id: string, label: string, sentence: string, tests: Array<{ file: string, title: string, name: string }> }>} claims
 * @param {string} runUrl
 */
export function withCrossPlatform(claims, runUrl) {
  return claims.map((c) => (c.id !== "replay" ? c : { ...c, label: CROSS_PLATFORM_LABEL, sentence: CROSS_PLATFORM_SENTENCE, tests: [...c.tests, ...CROSS_PLATFORM_JOBS.map((j) => ({ file: runUrl, title: `CI job: ${j}`, name: `CI ${j}` }))] }));
}

