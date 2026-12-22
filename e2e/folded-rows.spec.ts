import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 430, height: 932 } });

test("every folded Overview row looks the same", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.locator(".recurring-list")).toBeVisible();
  await expect(page.locator(".phone-collapse > button").first()).toBeVisible();

  const rows = await page.locator(".phone-collapse > button, .money-disclosure").evaluateAll((els) =>
    els.map((el) => {
      const row = el.getBoundingClientRect();
      const label = el.matches("button") ? el : el.querySelector("summary")!;
      const note = el.matches("button") ? el.lastElementChild! : el.querySelector(".disclosure-note")!;
      const text = document.createRange();
      text.selectNodeContents(label);
      const value = document.createRange();
      value.selectNodeContents(note);
      // On a button the note also holds the 16px chevron and its 8px gap.
      const chevron = el.matches("button") ? 24 : 0;
      return {
        height: Math.round(row.height),
        left: Math.round(text.getBoundingClientRect().left - row.left),
        valueToEdge: Math.round(row.right - value.getBoundingClientRect().right + chevron),
        size: getComputedStyle(note).fontSize,
      };
    }),
  );

  expect(rows.length).toBeGreaterThan(5);
  for (const row of rows) expect(row).toEqual(rows[0]);
});
