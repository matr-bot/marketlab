import { expect, test } from "@playwright/test";
import { computed } from "./colors";

// D-100 (design v2 step C), D-106: the landing as financial press. Pitch, Figure 1 (the real engine replaying
// the rate shock, price against fair value, with three numbered notes on how a mission works), the missions,
// for classes, and the generated proof. Paper and ink, no amber, one fade on load.

test("the pitch: Newsreader headline on paper, ink primary action to the first mission, no amber, no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Read the news. Value the stock. Trade the panic.");
  expect(await h1.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Newsreader/i);
  await expect(page.getByTestId("hero-line")).toContainText("trade against 77 simulated traders"); // the crowd's size, from the agent list
  await expect(page.getByTestId("hero-line")).toContainText("scored");
  await expect(page.getByTestId("hero-line")).not.toContainText("move the price"); // said once, in the line below (D-106)
  // D-106: the comparison is two sentences under the hero, not a section of three claims.
  await expect(page.getByTestId("hero-versus")).toHaveText("Paper trading replays prices that ignore you. Here, your orders move the price, and you commit to a value before the crowd reacts.");
  await expect(page.getByRole("heading", { name: /How a mission works|Why it isn/ })).toHaveCount(0);
  await expect(page.locator('a[href="#how"]')).toHaveCount(0);
  await expect(page.getByTestId("classes")).toHaveText("Send your class a mission link. Everyone gets the same market, so scores compare, and students paste their result from the debrief. Nothing to install; no accounts.");
  const start = page.getByTestId("start-mission");
  await expect(start).toHaveAttribute("href", "/mission/fed-surprise");
  expect(await start.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("ink"));
  await expect(page.getByTestId("open-terminal")).toHaveAttribute("href", "/terminal?scn=free&seed=187");
  expect(await page.getByTestId("landing").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(computed("paper"));
  const accent = computed("accent");
  const amber = await page.evaluate((a) => [...document.querySelectorAll("body *")].filter((e) => { const cs = getComputedStyle(e); return cs.backgroundColor === a || cs.color === a || cs.borderTopColor === a; }).length, accent);
  expect(amber).toBe(0);
  // One fade on load, on the hero only; nothing else on the page animates.
  const animated = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => getComputedStyle(e).animationName !== "none").map((e) => [getComputedStyle(e).animationName, getComputedStyle(e).animationDuration]));
  expect(animated).toHaveLength(1);
  expect(animated[0][1]).toBe("0.3s");
  await expect(page.getByTestId("build")).toHaveText(/^v\d+\.\d+\.\d+ · ([0-9a-f]{7}|dev) · Pro terminal$/);
  await expect(page.getByTestId("missions-preview")).toHaveCount(0); // the temporary line is gone
  expect(errors).toEqual([]);
});

test("Figure 1 replays the rate shock from the real engine, price against fair value, with a caption from data", async ({ page }) => {
  test.setTimeout(70_000);
  await page.goto("/");
  await expect(page.getByTestId("figure-caption")).toContainText("Figure 1 — Rate shock, seed 187, replayed live.");
  const figure = page.getByTestId("figure");
  await expect(figure.getByTestId("chart-fair-tag")).toHaveText("Fair value");
  await expect(figure.getByTestId("chart-fair")).toHaveCount(1);
  await expect(page.getByTestId("replay-log")).toContainText("RATES +0.75", { timeout: 20_000 });
  // D-106: the trader table names its traders in full; the terminal can abbreviate, the landing cannot.
  await expect(figure.getByTestId("who")).toContainText("Market makers");
  await expect(figure.getByTestId("who")).not.toContainText(/\bMM\b/);
  await expect(figure).toHaveAttribute("data-loop", "1", { timeout: 50_000 }); // a new loop: a RERUN of the same market, after the hold
  // The market is a glass box: who the traders are, and the model behind each, one click away.
  const agents = page.getByTestId("agents");
  await agents.locator("summary").click();
  await expect(agents.locator("li[data-type=panic]")).toContainText("Granovetter, M. (1978)");
});

test("Figure 1's three notes appear on the replay once each moment has happened, numbered and explained (D-106)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  const figure = page.getByTestId("figure");
  const items = page.getByTestId("figure-notes").locator("li");
  await expect(items).toHaveCount(3); // the list keeps its place; a line shows once its note is drawn
  await expect(items.nth(0)).not.toHaveAttribute("data-shown", /.*/);
  await expect(figure.getByTestId("chart-note")).toHaveCount(0);
  await expect(items.nth(0)).toHaveText("1RATES +0.75 vs +0.25 expected: fair value −3.0%. In a mission, the market holds here while you set your value.", { timeout: 20_000 });
  // Note 1 sits on the headline's marker line.
  const markerX = await figure.locator("svg line").evaluateAll((ls) => ls.filter((l) => l.getAttribute("x1") === l.getAttribute("x2") && l.nextElementSibling?.textContent === "RATES").map((l) => Number(l.getAttribute("x1"))));
  const box = async (n: number) => figure.locator(`[data-testid=chart-note][data-n="${n}"] rect`).evaluate((r) => Number(r.getAttribute("x")) + Number(r.getAttribute("width")) / 2);
  expect(markerX).toHaveLength(1);
  expect(Math.abs((await box(1)) - markerX[0])).toBeLessThanOrEqual(1);
  await expect(items.nth(1)).toHaveText(/^2Panic sellers push the price \d+\.\d% below fair value\.$/, { timeout: 30_000 });
  await expect(items.nth(2)).toHaveText("3Value traders buy it back toward fair value.");
  await expect(figure.getByTestId("chart-note")).toHaveCount(3);
  const [x1, x2, x3] = [await box(1), await box(2), await box(3)];
  expect(x1).toBeLessThan(x2);
  expect(x2).toBeLessThan(x3);
});

test("Figure 1 holds its last frame, all three notes on it, for 8 s before the loop starts again (D-106)", async ({ page }) => {
  test.setTimeout(80_000);
  await page.goto("/");
  const figure = page.getByTestId("figure");
  await expect(figure).toHaveAttribute("data-held", "true", { timeout: 45_000 });
  const clock = figure.getByTestId("replay").locator("span").nth(1);
  const heldAt = await clock.textContent();
  const shown = page.getByTestId("figure-notes").locator("li[data-shown]");
  await expect(shown).toHaveCount(3);
  // Still the same loop, the same frame and all three notes most of the way through the hold…
  await page.waitForTimeout(7_000);
  await expect(figure).toHaveAttribute("data-loop", "0");
  expect(await clock.textContent()).toBe(heldAt);
  await expect(shown).toHaveCount(3);
  await expect(figure.getByTestId("chart-note")).toHaveCount(3);
  // …then the same market starts again.
  await expect(figure).toHaveAttribute("data-loop", "1", { timeout: 5_000 });
  await expect(figure).not.toHaveAttribute("data-held", /.*/);
});

test("at 1280×720 Figure 1's chart is on the first screen, its notes in the margin beside it (D-108)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  const chart = page.getByTestId("figure").getByTestId("mission-chart");
  await expect(chart.locator("svg")).toBeVisible();
  const box = (await chart.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(720);
  // The headline alone on the left; the standfirst, the comparison and both actions in the right column,
  // the standfirst's top level with the headline's.
  const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const right = ["hero-line", "hero-versus", "start-mission", "open-terminal"];
  for (const id of right) expect((await page.getByTestId(id).boundingBox())!.x, id).toBeGreaterThan(h1.x + h1.width);
  expect(Math.abs((await page.getByTestId("hero-line").boundingBox())!.y - h1.y)).toBeLessThanOrEqual(2);
  await expect(page.getByTestId("figure-notes").locator("li[data-shown]")).toHaveCount(3, { timeout: 30_000 });
  const notes = (await page.getByTestId("figure-notes").boundingBox())!;
  expect(notes.x).toBeGreaterThan(box.x + box.width); // beside the chart, not under it
  expect(notes.y).toBeLessThan(box.y + box.height);
  // For classes is the missions section's last paragraph: no heading of its own, nothing in the nav.
  await expect(page.getByRole("heading", { name: /For classes/ })).toHaveCount(0);
  await expect(page.getByRole("navigation").getByText("For classes")).toHaveCount(0);
  await expect(page.locator("#missions #classes")).toHaveCount(1);
});

test("charts mark the open with a hairline labelled before, and each candle's range as a thin line (D-108)", async ({ page }) => {
  await page.goto("/");
  const chart = page.getByTestId("figure").getByTestId("mission-chart");
  await expect(chart.getByTestId("chart-start")).toContainText("before");
  await expect(chart.getByTestId("chart-start").locator("rect")).toHaveCount(0);
  await expect(chart.getByTestId("chart-range")).toHaveAttribute("d", /^(M[\d.]+,[\d.]+V[\d.]+)+$/, { timeout: 15_000 });
});

test("at phone width Figure 1's notes stay a list under the chart (D-108)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("figure-notes").locator("li[data-shown]")).toHaveCount(3, { timeout: 30_000 });
  const chart = (await page.getByTestId("figure").getByTestId("mission-chart").boundingBox())!;
  const notes = (await page.getByTestId("figure-notes").boundingBox())!;
  expect(notes.y).toBeGreaterThan(chart.y + chart.height);
});

test("at phone width nothing runs past the screen: the page never scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("figure")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // …and the figure fits too: its chart is drawn to the frame's width, not wider.
  await expect(page.getByTestId("mission-chart")).toBeVisible();
  const [frame, chart] = await Promise.all([page.getByTestId("replay").evaluate((e) => e.clientWidth), page.getByTestId("mission-chart").locator("svg").evaluate((e) => e.getBoundingClientRect().width)]);
  expect(chart).toBeLessThanOrEqual(frame);
});

test("the missions: six, each linking to its page; Alt-data edge once, to its first version", async ({ page }) => {
  await page.goto("/");
  const links = page.getByTestId("missions").getByRole("link");
  await expect(links).toHaveCount(6);
  expect(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/mission/fed-surprise", "/mission/fraud", "/mission/earnings-miss", "/mission/whipsaw", "/mission/quiet-buy", "/mission/alt-data-1"]);
  // D-106: each row is one concrete fact from the mission's own data, and its length.
  const fraud = page.getByTestId("missions").locator("li").nth(1);
  await expect(fraud).toContainText("EPS restated from $8.00 to $7.52.");
  await expect(fraud).toContainText(/About \d+ minutes of market time/);
  await expect(page.getByTestId("missions").locator("li").nth(5)).toContainText("3 clues before earnings at 2:00, and any of them can be wrong.");
  await links.nth(1).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting fraud");
});

test("Proof shows exactly the numbers in proof.json, and its claims with the tests behind them (D-085)", async ({ page, request }) => {
  const proof = await (await request.get("/proof.json")).json();
  await page.goto("/");
  const stats = page.getByTestId("proof-stats");
  await expect(stats.locator("[data-stat=unit]")).toHaveText(`${proof.unit.passed.toLocaleString("en-US")} unit tests passed`);
  await expect(stats.locator("[data-stat=browser]")).toHaveText(`${proof.browser.listed} browser tests · CI`);
  if (proof.mutation?.score != null) await expect(stats.locator("[data-stat=mutation]")).toHaveText(`${proof.mutation.score.toFixed(1)}% mutation score · engine`);
  else await expect(stats.locator("[data-stat=mutation]")).toHaveCount(0);
  for (const c of proof.claims) {
    const row = page.getByTestId("proof-claims").locator(`[data-claim=${c.id}]`);
    await expect(row).toContainText(c.label.charAt(0) + c.label.slice(1).toLowerCase());
    // One plain sentence per claim (D-106); the test names stay in the layer and in proof.json.
    await expect(row).toContainText(`${c.sentence} ✓`);
    for (const t of c.tests) await expect(row).not.toContainText(t.name);
  }
  expect(proof.unit.failed).toBe(0);
  await page.getByTestId("proof-layer").locator("summary").click();
  await expect(page.getByTestId("proof-layer")).toContainText(proof.claims[0].tests[0].title);
  await expect(page.getByTestId("proof-repo")).toHaveAttribute("href", proof.repo);
  await expect(page.getByTestId("proof-terminal")).toHaveAttribute("href", "/terminal?scn=free&seed=187");
});
