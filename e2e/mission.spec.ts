import { expect, test, type Page } from "@playwright/test";
import { computed } from "./colors";

// D-098: a mission end to end. Brief → the worker holds the market one tick before the headline (the
// dialog's headline comes from the mission's schedule; the feed never states fair value) → trade →
// debrief with a score and the fair-value reveal.

const errorsOn = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("live mission at 1280×720: the chart fills the height and both columns end at the bottom of the screen (D-108)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/mission/fraud");
  await page.getByTestId("mission-open").click();
  await expect(page.getByTestId("mission-chart").locator("svg")).toBeVisible({ timeout: 20_000 });
  const left = await page.getByTestId("mission-feed").evaluate((e) => e.getBoundingClientRect().bottom);
  const right = await page.locator("aside").evaluate((e) => e.getBoundingClientRect().bottom);
  expect(Math.abs(left - 720)).toBeLessThanOrEqual(1);
  expect(Math.abs(right - 720)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(720);
  // The chart took the space: taller than its 320px default.
  const h = await page.getByTestId("mission-chart").locator("svg").evaluate((e) => e.getBoundingClientRect().height);
  expect(h).toBeGreaterThan(320);
  // Nothing below the columns shows the page background: the right column's last panel is panel-colored.
  const last = await page.locator("aside > *").last().evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(last).toBe(computed("panelBg"));
});

test("no link to the same market before the debrief: the Pro terminal's narrator would state the answer (Codex review)", async ({ page }) => {
  test.setTimeout(90_000);
  const sameMarket = page.locator('a[href^="/terminal"]');
  await page.goto("/mission/fraud");
  await expect(page.getByTestId("mission-brief")).toBeVisible();
  await expect(sameMarket).toHaveCount(0);
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();
  await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 30_000 });
  await expect(sameMarket).toHaveCount(0);
  await page.getByTestId("estimate-input").fill("-6");
  await page.getByTestId("estimate-submit").click();
  await expect(page.getByTestId("mission-feed")).toContainText("FRAUD", { timeout: 20_000 });
  await expect(sameMarket).toHaveCount(0); // live, after the headline: still none
  await page.getByTestId("mission-finish").click();
  await expect(page.getByTestId("debrief")).toBeVisible();
  await expect(sameMarket.first()).toHaveAttribute("href", /seed=\d+/); // the debrief keeps it
});

test("Restart after a worker crash is the full reset: no estimate survives from the run that crashed (Codex review)", async ({ page }) => {
  test.setTimeout(90_000);
  // The worker's bootstrap, plus a listener that reports an engine error and stops the worker (as a real
  // engine error does) when the page sends an order.
  await page.route("**/turbopack-worker-*", async (route) => {
    const res = await route.fetch();
    const body = (await res.text()) + '\nself.addEventListener("message", (e) => { if (e.data && e.data.type === "order") { self.postMessage({ type: "error", message: "injected crash." }); self.close(); } });';
    const headers = { ...res.headers() };
    delete headers["content-length"]; // the body is longer now
    await route.fulfill({ status: res.status(), headers, body });
  });
  await page.goto("/mission/fraud");
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();
  await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("estimate-input").fill("-6");
  await page.getByTestId("estimate-submit").click();
  const timeline = page.getByTestId("mission-timeline");
  await expect(timeline).toContainText("−6.0%");
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-error")).toContainText("injected crash");
  await page.unroute("**/turbopack-worker-*");
  await page.getByTestId("mission-restart").click();
  // A fresh run: the headline is due again and asks for a value again; the old estimate is gone.
  await expect(timeline).toContainText("Due at 0:25", { timeout: 20_000 });
  await expect(timeline).not.toContainText("−6.0%");
  await page.getByRole("button", { name: "8×" }).click();
  await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 30_000 });
});

test("fraud: held before the headline, value it, trade it, get scored", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = errorsOn(page);
  await page.goto("/mission/fraud");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting fraud");
  // D-106: the brief is reading, on paper with ink like the landing page; the market opens dark.
  const surface = page.locator("[data-surface]").first();
  await expect(surface).toHaveAttribute("data-surface", "paper");
  expect(await surface.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("paper"));
  expect(await page.getByRole("heading", { level: 1 }).evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Newsreader/);
  expect(await page.getByTestId("mission-open").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("ink"));
  await page.getByTestId("mission-open").click();
  await expect(surface).toHaveAttribute("data-surface", "terminal");
  expect(await surface.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("bg"));
  await page.getByRole("button", { name: "8×" }).click();

  // Held one tick before FRAUD: the dialog shows the headline from the schedule, with the evidence.
  const dialog = page.getByTestId("estimate-dialog");
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveAttribute("data-code", "FRAUD");
  await expect(page.getByTestId("estimate-headline")).toHaveText("FRAUD CEO arrested for accounting fraud");
  await expect(dialog).toContainText("$7.52");
  // The headline has not landed: no marker on the chart, nothing in the feed, and nothing trades.
  await expect(page.getByTestId("mission-chart").locator("text", { hasText: /^FRAUD$/ })).toHaveCount(0);
  await expect(page.getByTestId("mission-feed")).not.toContainText("FRAUD");
  const clock = await page.getByTestId("mission-clock").textContent();
  const volume = await page.locator("dl").first().textContent();
  await page.waitForTimeout(1_500);
  expect(await page.getByTestId("mission-clock").textContent()).toBe(clock);
  expect(await page.locator("dl").first().textContent()).toBe(volume);
  await expect(page.getByTestId("mission-send")).toBeDisabled();

  // While the dialog waits, nothing behind it can be reached (D-104): Tab stays inside, Finish is off.
  await expect(page.getByTestId("mission-finish")).toBeDisabled();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.closest("[data-testid=estimate-dialog]") !== null || document.activeElement === document.body)).toBe(true);
  }
  // Typed with the display minus, as the page shows it (D-104).
  await page.getByTestId("estimate-input").fill("−6");
  await page.getByTestId("estimate-submit").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("mission-finish")).toBeEnabled();
  // Released: the headline lands and the feed reads it as the news itself, never with fair value.
  await expect(page.getByTestId("mission-feed")).toContainText("FRAUD · CEO arrested for accounting fraud", { timeout: 10_000 });
  await expect(page.getByTestId("mission-chart").getByTestId("chart-value-tag")).toHaveText("175.73"); // the student's value: a tag at the right edge (D-101)

  await page.getByRole("button", { name: "1K" }).click();
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-message")).toContainText(/Buy 1,000 filled/, { timeout: 10_000 });
  await expect(page.getByTestId("mission-position")).toHaveText("1,000");
  await expect(page.getByTestId("mission-feed")).not.toContainText(/fair value/i);

  await page.getByTestId("mission-finish").click();
  await expect(page.getByTestId("grade")).toHaveText(/^[A-F]$/);
  await expect(page.locator("[data-part=valuation]")).toContainText("40");
  await expect(page.locator("[data-part=valuation]")).toContainText("FRAUD: you said −6.0%, actual −6.0%");
  await expect(page.getByText("The reveal: price against fair value")).toBeVisible();
  await expect(page.getByTestId("chart-fair")).toHaveCount(1);
  await expect(page.getByTestId("debrief").getByTestId("chart-fair-tag")).toHaveText(/^\d{3}\.\d{2}$/); // fair value's own tag, whole cents (D-102)
  await expect(page.getByTestId("debrief")).toContainText(/Fair value moved −6\.0%/);
  // The low the debrief names is drawn: the chart's low–high band reaches it (D-101).
  // "bottomed at X" after an overshoot, "fell only to X" before one: either way X is the window's lowest low.
  const bottom = (await page.getByTestId("debrief").textContent())!.match(/(?:bottomed at|fell only to) \$([\d,.]+)/)?.[1];
  expect(bottom, "the fraud debrief names the low").toBeDefined();
  await expect(page.getByTestId("debrief").getByTestId("chart-range")).toHaveAttribute("data-low", String(Math.round(Number(bottom!.replace(/,/g, "")) * 100)));
  expect(errors).toEqual([]);
});

test("the execution mission has no headlines to value: buy, then the debrief scores completion and cost", async ({ page }) => {
  const errors = errorsOn(page);
  await page.goto("/mission/quiet-buy");
  await page.getByTestId("mission-open").click();
  await expect(page.getByTestId("mission-price")).toBeVisible();
  await page.getByTestId("mission-qty").fill("5000");
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-bought")).toHaveText("5,000 / 50,000", { timeout: 10_000 });
  await expect(page.getByTestId("estimate-dialog")).toHaveCount(0);
  await page.getByTestId("mission-finish").click();
  await expect(page.locator("[data-part=completion]")).toContainText("You bought 5,000 of 50,000 shares.");
  await expect(page.locator("[data-part=cost]")).toContainText(/bps \(\S+%; 1 bps = 0\.01%\) (more|better) than the price when you sent each order/);
  await expect(page.getByTestId("chart-fair")).toHaveCount(0); // no news, no fair-value line
  expect(errors).toEqual([]);
});

test("an unknown mission is a 404", async ({ page }) => {
  const res = await page.goto("/mission/not-a-mission");
  expect(res?.status()).toBe(404);
});

test("Alt-data edge, version 2: held at each fictional clue, one misleads, the debrief checks every call (D-099)", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = errorsOn(page);
  await page.goto("/mission/alt-data-2");
  await expect(page.getByTestId("mission-brief")).toContainText("fictional");
  await expect(page.getByTestId("mission-brief")).toContainText("can be wrong");
  await page.getByTestId("mission-open").click();
  await page.getByRole("button", { name: "8×" }).click();

  // Clue 1 holds the market: nothing moves and nothing can be sent.
  const clue = page.getByTestId("clue-dialog");
  await expect(clue).toHaveAttribute("data-clue", "1", { timeout: 20_000 });
  await expect(page.getByTestId("clue-text")).toHaveText("Satellite counts of trucks at MLAB customers' factories up 8% vs last quarter.");
  await expect(clue).toContainText("Fictional");
  const clock = await page.getByTestId("mission-clock").textContent();
  await page.waitForTimeout(1_200);
  expect(await page.getByTestId("mission-clock").textContent()).toBe(clock);
  await expect(page.getByTestId("mission-send")).toBeDisabled();
  await page.getByTestId("clue-trust").click(); // the one that misleads

  await expect(clue).toHaveAttribute("data-clue", "2", { timeout: 20_000 });
  await page.getByTestId("clue-trust").click(); // freight costs: right
  await expect(clue).toHaveAttribute("data-clue", "3", { timeout: 20_000 });
  await page.getByTestId("clue-ignore").click(); // renewals: right, but ignored
  await expect(page.getByTestId("mission-feed")).toContainText("Alt data · Card data shows MLAB subscription renewals down 3%");

  // Position before the print (at 1×, so the order surely fills well before 2:00), then value it when the market holds at EARN.
  await page.getByRole("button", { name: "1×" }).click();
  await page.getByRole("button", { name: "1K" }).click();
  await page.getByTestId("mission-send").click();
  await expect(page.getByTestId("mission-position")).toHaveText("1,000", { timeout: 10_000 });
  await page.getByRole("button", { name: "8×" }).click();
  const dialog = page.getByTestId("estimate-dialog");
  await expect(dialog).toHaveAttribute("data-code", "EARN", { timeout: 20_000 });
  await expect(dialog).toContainText("$1.92");
  await page.getByTestId("estimate-input").fill("-4");
  await page.getByTestId("estimate-submit").click();
  await expect(page.getByTestId("mission-feed")).toContainText("EARN · Earnings miss estimates as margins fall", { timeout: 10_000 });

  await page.getByTestId("mission-finish").click();
  const check = page.getByTestId("clue-check");
  await expect(check).toContainText("fictional");
  await expect(check).toContainText("could have been wrong");
  const rows = check.getByTestId("clue-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute("data-right", "false");
  await expect(rows.nth(0)).toContainText("Misleading");
  await expect(rows.nth(0)).toContainText("Trusted");
  await expect(page.locator("[data-part=clues]")).toContainText("1 of 3 calls right");
  await expect(page.locator("[data-part=positioning]")).toContainText("holding 1,000 shares");
  await expect(page.locator("[data-part=valuation]")).toContainText("EARN: you said −4.0%, actual −4.0%");
  expect(errors).toEqual([]);
});

test("the Alt-data versions are not listed in the terminal's menus, but their link still opens them (D-099)", async ({ page }) => {
  await page.goto("/terminal?seed=187");
  await expect(page.getByTestId("last-price")).toBeVisible();
  await page.getByTestId("drawer-tab-NEWS").click();
  await expect(page.getByTestId("scn-whipsaw")).toBeVisible();
  await expect(page.locator("[data-testid^=scn-alt-data]")).toHaveCount(0);
  await page.goto("/terminal?scn=alt-data-2");
  await expect(page.getByTestId("scenario-title")).toHaveText("Alt-data edge");
});

// D-104: mission pages fit a phone. The chart used to start 800px wide and push the page sideways,
// cutting off the clue dialog's "Ignore it".
test.describe("mission pages at phone width: nothing runs past the screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const fits = async (page: Page, where: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBeLessThanOrEqual(390);
  };
  const onScreen = async (page: Page, testId: string) => {
    const box = (await page.getByTestId(testId).boundingBox())!;
    expect(box.x, testId).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, testId).toBeLessThanOrEqual(390);
  };

  test("fraud: brief, live, the estimate dialog and the debrief", async ({ page }) => {
    test.setTimeout(90_000);
    const errors = errorsOn(page);
    await page.goto("/mission/fraud");
    await fits(page, "brief");
    await page.getByTestId("mission-open").click();
    await expect(page.getByTestId("mission-price")).toBeVisible();
    await fits(page, "live");
    await page.getByRole("button", { name: "8×" }).click();
    await expect(page.getByTestId("estimate-dialog")).toBeVisible({ timeout: 30_000 });
    await fits(page, "estimate dialog");
    await onScreen(page, "estimate-input");
    await onScreen(page, "estimate-submit");
    await page.getByTestId("estimate-input").fill("-6");
    await page.getByTestId("estimate-submit").click();
    await page.getByTestId("mission-finish").click();
    await expect(page.getByTestId("grade")).toBeVisible();
    await fits(page, "debrief");
    expect(errors).toEqual([]);
  });

  test("alt-data version 2: the clue dialog's buttons are on screen", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/mission/alt-data-2");
    await fits(page, "brief");
    await page.getByTestId("mission-open").click();
    await expect(page.getByTestId("clue-dialog")).toBeVisible({ timeout: 30_000 });
    await fits(page, "clue dialog");
    await onScreen(page, "clue-trust");
    await onScreen(page, "clue-ignore");
  });
});
