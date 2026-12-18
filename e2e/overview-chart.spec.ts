import { test, expect } from "@playwright/test";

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
