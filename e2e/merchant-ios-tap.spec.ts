import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
});

// iOS Safari blurs the input before a tapped suggestion's click fires; the pick must survive that order.
test("merchant suggestion applies when the input blurs before the click (iOS tap order)", async ({ page }) => {
  await page.goto("/demo/expenses");
  await page.getByRole("button", { name: /Add expense/ }).first().click();
  const input = page.locator("#expense-merchant");
  await input.click();
  const option = page.getByRole("listbox", { name: "Merchant suggestions" }).getByRole("option").first();
  const name = (await option.innerText()).split("\n")[0].trim();

  await option.dispatchEvent("pointerdown", { pointerType: "touch" });
  await input.evaluate((el: HTMLInputElement) => el.blur());
  await option.click();

  await expect(input).toHaveValue(name);
  await expect(page.getByRole("listbox", { name: "Merchant suggestions" })).toHaveCount(0);
});
