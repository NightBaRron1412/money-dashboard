import { test, expect } from "@playwright/test";
test.use({serviceWorkers: "block"});

test("net worth views keep daily values accessible across ranges", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo", { waitUntil: "domcontentloaded" });
  const hero = page.locator(".money-worth-surface");
  await expect(hero.locator(".ds-trend-line")).toBeVisible({ timeout: 30000 });
  await hero.getByRole("button", { name: "Bar chart" }).click();
  for (const range of ["1M", "3M", "6M", "1Y"]) {
    await hero.getByRole("radio", { name: range }).click();
    await expect(hero.locator("svg text").filter({ hasText: /^Base / })).toBeVisible();
  }
  await expect(hero.locator(".worth-bar").last()).toBeAttached();
  const chart = hero.locator('[tabindex="0"][role="img"]');
  await chart.press("ArrowLeft");
  await expect(hero.locator(".worth-tip")).toBeVisible();
  await chart.press("Escape");
  await expect(hero.locator(".worth-tip")).toHaveCount(0);
  await hero.getByRole("button", { name: "Line chart" }).click();
  await expect(hero.locator(".ds-trend-line")).toBeVisible();
  await expect(hero.getByRole("radio", { name: "1Y" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".overview-activity")).toBeVisible();
  await page.getByRole("radio", { name: "Last month" }).click();
  await expect(page.getByRole("radio", { name: "Last month" })).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("daily changes replace the current estimate without scrolling or shifting the chart", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const closes = Array.from({ length: 31 }, (_, i) => ({
    date: new Date(Date.now() - (30 - i) * 86400000).toISOString().slice(0, 10),
    close: 100 + i * 2,
  }));
  await page.route("**/api/stocks**", (route) =>
    route.fulfill({
      json: {
        results: {
          "USDCAD=X": { price: 1.4 },
          "USDEGP=X": { price: 50 },
          ...Object.fromEntries(
            ["AAPL", "VOO", "AMD", "XEQT.TO", "COMI.CA"].map((symbol) => [
              symbol,
              {
                price: 160,
                change: 0,
                currency: "USD",
                name: symbol,
                closes,
                asOf: new Date().toISOString(),
              },
            ])
          ),
        },
      },
    })
  );

  const hero = page.locator(".money-worth-surface");
  const chart = hero.locator('[tabindex="0"][role="img"]');
  const estimate = hero.getByText("After-tax net worth");
  for (const width of page.viewportSize()!.width < 600 ? [320, 390] : [1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/demo", { waitUntil: "domcontentloaded" });
    await expect(estimate).toBeVisible();
    await chart.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await hero.locator(".ds-trend-line").waitFor();
    await chart.focus();
    const top = () =>
      chart.evaluate(
        (el) =>
          el.getBoundingClientRect().top -
          el.closest(".money-worth-surface")!.getBoundingClientRect().top
      );
    const start = await top();
    await chart.press("End");
    await chart.press("ArrowLeft");
    await chart.press("ArrowLeft");
    await expect(estimate).toBeHidden();
    const day = hero.locator(".worth-day");
    await expect(day.locator("dd").first()).toBeVisible();
    expect(
      await day.evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight
      )
    ).toBe(true);
    expect(Math.abs((await top()) - start)).toBeLessThan(1);
    await chart.press("Escape");
    await expect(estimate).toBeVisible();
  }
});

test("a selected day stays visible after release and can be stepped and dismissed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({ json: { results: {} } }));
  await page.goto("/demo");
  const hero = page.locator(".money-worth-surface");
  const chart = hero.locator('[tabindex="0"][role="img"]');
  await expect(hero.locator(".ds-trend-line")).toBeVisible();
  if (test.info().project.use.hasTouch) await chart.tap();
  else await chart.click();
  const day = hero.locator(".worth-navigation time");
  await expect(day).toBeVisible();
  const first = await day.getAttribute("datetime");
  await hero.getByRole("button", { name: "Previous day" }).click();
  await expect(day).not.toHaveAttribute("datetime", first!);
  await hero.getByRole("button", { name: "Next day" }).click();
  await expect(day).toHaveAttribute("datetime", first!);
  await hero.getByRole("button", { name: "Done" }).click();
  await expect(hero.locator(".worth-tip")).toHaveCount(0);
  await expect(hero.getByText("After-tax net worth")).toBeVisible();
});

test("category tiles open the selected month and override stale filters", async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({ json: { results: {} } }));
  await page.goto("/demo/expenses");
  await page.getByRole("searchbox", { name: "Search expenses" }).fill("no-match-xyz");
  await page.locator('a[href="/demo"]:visible').first().click();
  await page.getByRole("radio", {name: "Last month"}).click();
  if (isMobile) await page.getByRole("button", { name: /^Top categories/ }).click();
  const tile = page.locator(".category-tile").first();
  const href = await tile.getAttribute("href");
  const params = new URL(href!, page.url()).searchParams;
  await tile.click();
  await expect(page.getByRole("searchbox", { name: "Search expenses" })).toHaveValue("");
  await expect(page.locator('[aria-label="Filter by month"]')).toHaveValue(params.get("month")!);
  await expect(page.locator('[aria-label="Filter by category"]')).toHaveValue(params.get("category")!);
  await expect(page.locator(".expense-history tbody tr").first()).toBeVisible();
});

test("comparison opens its breakdown even if history has no closing prices", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({ json: {
    results: { "USDCAD=X": { price: 1.4 }, "USDEGP=X": { price: 50 }, AMD: { price: 100, currency: "USD" } },
  } }));
  await page.goto("/demo", {waitUntil: "domcontentloaded"});
  await expect(page.getByText(/Price history unavailable for AMD/)).toBeVisible();
  await page.getByRole("radio", {name:"Last month"}).click();
  await page.locator(".spending-review").click();
  const dialog = page.getByRole("dialog", {name:"Spending comparison"});
  await expect(dialog.getByText("Changes by category")).toBeVisible();
  await dialog.getByRole("link").first().click();
  await expect(page.locator(".expense-history tbody tr").first()).toBeVisible();
});
