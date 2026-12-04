import { expect, test, type Page, type Route } from "@playwright/test";

// D-097 (design v2, step D): every state the terminal can be in says what it is. Loading names the
// crowd, an empty area is one quiet sentence, a crash is named with a Restart, and the AI reads inline.

// The production build starts every worker through Turbopack's bootstrap script; /terminal has one worker.
const WORKER = "**/turbopack-worker-*";

/** Hold every request to `url` until the returned function is called; then let them through. */
async function hold(page: Page, url: string): Promise<() => void> {
  const waiting: Route[] = [];
  let open = false;
  await page.route(url, (route) => (open ? route.continue() : void waiting.push(route)));
  return () => {
    open = true;
    for (const r of waiting.splice(0)) void r.continue();
  };
}

test("loading: a slow start says it is starting the 77 agents, after the first second", async ({ page }) => {
  const release = await hold(page, WORKER);
  await page.goto("/terminal?seed=187");
  const opening = page.getByTestId("opening");
  await expect(opening).toHaveText("Starting 77 agents…");
  await expect(opening).toHaveCSS("opacity", "0"); // hidden for the first second: a normal load shows nothing
  await expect(opening).toHaveCSS("opacity", "1", { timeout: 3_000 });
  release();
  await expect(page.getByTestId("last-price")).toBeVisible({ timeout: 10_000 });
  await expect(opening).toHaveCount(0);
});

test("empty areas are one quiet sentence, not a dash", async ({ page }) => {
  await page.goto("/terminal?seed=187");
  await expect(page.getByTestId("last-price")).toBeVisible();
  await page.getByTestId("ticket-tab-FILLS").click();
  await expect(page.getByTestId("exr-empty")).toHaveText("No orders yet.");
  await page.getByTestId("ticket-tab-OPEN").click();
  await expect(page.getByTestId("open-orders")).toHaveText("No resting orders.");
  await page.getByTestId("drawer-tab-NEWS").click();
  await expect(page.getByTestId("news-panel")).toContainText("No headlines yet.");
  await page.getByTestId("workspace-STRATEGY").click();
  await expect(page.getByTestId("ws-empty")).toHaveText("No strategy has run yet.");
  await expect(page.getByTestId("ws-stats")).toHaveCount(0);
});

test("a worker that fails to load is named, and Restart opens the market once it can", async ({ page }) => {
  await page.route(WORKER, (route) => route.fulfill({ contentType: "text/javascript", body: 'throw new Error("injected load failure");' }));
  await page.goto("/terminal?seed=187");
  const error = page.getByTestId("market-error");
  await expect(error).toHaveAttribute("data-failure", "load");
  await expect(error).toContainText("The simulation worker failed to load");
  await expect(page.getByTestId("market-restart")).toBeFocused(); // Enter restarts
  await page.unroute(WORKER);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("last-price")).toBeVisible({ timeout: 10_000 });
  await expect(error).toHaveCount(0);
});

test("an engine error is named with its detail, and Restart reopens the same run", async ({ page }) => {
  await page.route(WORKER, (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'self.onmessage = () => self.postMessage({ type: "error", message: "injected engine fault." });' }),
  );
  await page.goto("/terminal?seed=187");
  const error = page.getByTestId("market-error");
  await expect(error).toHaveAttribute("data-failure", "engine");
  await expect(error).toContainText("The engine stopped on an error");
  await expect(page.getByTestId("market-error-detail")).toHaveText("injected engine fault");
  await page.unroute(WORKER);
  await page.getByTestId("market-restart").click();
  await expect(page.getByTestId("last-price")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("playback-session").click();
  await expect(page.getByTestId("session-seed")).toHaveText("187");
});

test("a silent worker times out to Restart instead of leaving the market stuck", async ({ page }) => {
  await page.clock.install();
  await page.route(WORKER, (route) => route.fulfill({ contentType: "text/javascript", body: "self.onmessage = () => {};" }));
  const workerRequested = page.waitForRequest(WORKER);
  await page.goto("/terminal?seed=187");
  await workerRequested;
  await page.clock.fastForward(15_001);
  const error = page.getByTestId("market-error");
  await expect(error).toHaveAttribute("data-failure", "message");
  await expect(error).toContainText("did not send a frame within 15 seconds");
  await page.unroute(WORKER);
  await page.getByTestId("market-restart").click();
  await expect(page.getByTestId("last-price")).toBeVisible({ timeout: 10_000 });
});

test("a worker that stops answering after opening also reaches Restart", async ({ page }) => {
  await page.clock.install();
  await page.route(WORKER, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({
      response,
      body: `let sentFrames = 0;
const originalPostMessage = self.postMessage.bind(self);
self.postMessage = (message) => {
  if (message.type === "frame" && ++sentFrames > 1) return;
  originalPostMessage(message);
};
${source}`,
    });
  });
  await page.goto("/terminal?seed=187");
  await expect(page.getByTestId("last-price")).toBeVisible();
  await page.clock.runFor(100); // The next request reaches the worker, which withholds its reply.
  await page.clock.fastForward(15_001);
  await expect(page.getByTestId("market-error")).toHaveAttribute("data-failure", "message");
  await page.unroute(WORKER);
  await page.getByTestId("market-restart").click();
  await expect(page.getByTestId("last-price")).toBeVisible({ timeout: 10_000 });
});

test("the watchdog stays quiet through a long Pause, rapid controls and a headline hold", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/terminal?seed=187");
  await expect(page.getByTestId("last-price")).toBeVisible();
  await page.getByTestId("playback-pause").click();
  await expect(page.getByTestId("paused-tag")).toBeVisible();
  const pausedClock = await page.getByTestId("sim-clock").textContent();
  await page.waitForTimeout(20_250);
  await expect(page.getByTestId("sim-clock")).toHaveText(pausedClock!);
  await expect(page.getByTestId("market-error")).toHaveCount(0);

  await page.getByTestId("playback-pause").click();
  await page.getByTestId("playback-speed-8").click();
  await page.getByTestId("playback-pause").click();
  await page.getByTestId("playback-speed-2").click();
  await page.getByTestId("playback-pause").click();
  await expect.poll(() => page.getByTestId("sim-clock").textContent()).not.toBe(pausedClock);
  await expect(page.getByTestId("market-error")).toHaveCount(0);

  await page.goto("/mission/fraud");
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();
  await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 20_000 });
  const heldClock = await page.getByTestId("mission-clock").textContent();
  await page.waitForTimeout(20_250);
  await expect(page.getByTestId("estimate-dialog")).toBeVisible();
  await expect(page.getByTestId("mission-clock")).toHaveText(heldClock!);
  await expect(page.getByTestId("mission-error")).toHaveCount(0);
});

test("the AI reads inline: Reading… in the command reply, the NEWS strip and the strategy builder", async ({ page }) => {
  const release = await hold(page, "**/api/interpret");
  await page.goto("/terminal?seed=187");
  await expect(page.getByTestId("last-price")).toBeVisible();
  const input = page.getByTestId("command-input");
  await input.fill("Chip supplier halts all deliveries to MLAB");
  await input.press("Enter");
  await expect(page.getByTestId("command-reply")).toHaveText("Reading…");
  await expect(page.getByTestId("news")).toHaveAttribute("data-phase", "interpreting");
  await expect(page.getByTestId("news")).toContainText("Reading…");
  await page.getByTestId("drawer-tab-STRAT").click();
  await page.getByTestId("strat-input").fill("buy 500 after a 3% drop");
  await page.getByTestId("strat-input").press("Enter");
  await expect(page.getByTestId("strat-reading")).toHaveText("Reading…");
  release(); // no API key in tests: the route answers offline, which replaces Reading…
  await expect(page.getByTestId("command-reply")).not.toHaveText("Reading…", { timeout: 10_000 });
  await expect(page.getByTestId("strat-reading")).toHaveCount(0, { timeout: 10_000 });
});
