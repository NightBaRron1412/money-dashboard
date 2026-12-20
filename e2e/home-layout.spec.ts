import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({ json: {
    results: { "USDCAD=X": {price: 1.4}, "USDEGP=X": {price: 50} },
  }}));
  await page.goto("/demo", {waitUntil:"domcontentloaded"});
});

test("layout supports saving, resetting and cancelling", async ({page}) => {
  const open = page.getByRole("button", {name:"Customize overview"});
  const dialog = page.getByRole("dialog", {name:"Customize overview"});
  const activity = page.locator(".overview-activity");
  const save = dialog.getByRole("button", {name:"Save layout"});
  await open.click();
  await dialog.getByRole("button", {name:"Move Insights up"}).click();
  await dialog.getByRole("button", {name:"Hide Expenses & categories"}).click();
  await save.click();
  await expect(activity).toHaveCount(0);
  await page.reload({waitUntil:"domcontentloaded"});
  await open.click();
  await expect(dialog.locator("li").first()).toContainText("Insights");
  await expect(activity).toHaveCount(0);
  await dialog.getByRole("button", {name:"Reset"}).click();
  await dialog.getByRole("button", {name:"Close dialog"}).click();
  await expect(activity).toHaveCount(0);
  await open.click();
  await dialog.getByRole("button", {name:"Reset"}).click();
  await save.click();
  await expect(activity).toBeVisible();
});

test("explains changes and switches forecast horizons", async ({page}) => {
  await page.getByRole("button", {name:"Explain net worth change"}).click();
  const detail = page.getByRole("dialog", {name:"Net worth change"});
  await expect(detail.getByText("Investment price changes")).toBeVisible();
  await detail.getByRole("button", {name:"Close dialog"}).click();
  if (page.viewportSize()!.width < 640) await page.getByRole("button",{name:/90-day forecast/}).click();
  const panel = page.locator(".forecast-panel");
  for (const days of [30,60,90]) {
    const tab = panel.getByRole("radio",{name:days+" days"});
    await tab.click();
    await expect(tab).toHaveAttribute("aria-checked","true");
    await expect(panel.getByText("Expected spending")).toBeVisible();
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});
