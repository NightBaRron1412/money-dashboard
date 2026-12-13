import { test, expect, type Page } from "@playwright/test";

// Pretend to be the installed iOS web app, which is the only place pull-to-refresh is on.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("demo-tour-completed", "true");
    Object.defineProperty(navigator, "standalone", { value: true });
  });
});

async function drag(page: Page, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  const at = (y: number) => [{ x: 200, y }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(150) });
  for (let i = 1; i <= 10; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(150 + (dy * i) / 10) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test("pulling down from the top reloads the installed app; a short pull does not", async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || !isMobile, "needs CDP touch input");
  await page.goto("/demo/expenses");
  await page.getByRole("button", { name: /Add expense/ }).first().waitFor();
  await page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });

  await drag(page, 80); // under the threshold
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);

  const reloaded = page.waitForEvent("load");
  await drag(page, 200);
  await reloaded;
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBeUndefined();
});
