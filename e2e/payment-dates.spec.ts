import { expect, test, type Page } from "@playwright/test";
import { format, parseISO } from "date-fns";

test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("demo-tour-completed", "true"));
  await page.route("**/api/stocks**", route => route.fulfill({ json: { results: {} } }));
});

async function confirmYesterday(page: Page, merchant: string, submit: string) {
  const dialog = page.getByRole("dialog");
  const date = dialog.getByLabel("Payment date");
  const today = await date.inputValue();
  expect(await date.getAttribute("max")).toBe(today);
  await dialog.getByRole("button", { name: "Yesterday" }).click();
  const selected = await date.inputValue();
  expect(selected < today).toBe(true);
  await dialog.getByRole("button", { name: submit, exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: "Expenses", exact: true }).filter({ visible: true }).first().click();
  await page.getByRole("searchbox", { name: "Search expenses" }).fill(merchant);
  const rows = page.locator("tbody tr").filter({ hasText: merchant });
  await expect(rows.filter({ hasText: format(parseISO(selected), "MMM d, yyyy") }).first()).toBeVisible();
}

test("recurring entries show the entire status and wait for a date", async ({ page }) => {
  await page.goto("/demo");
  const list = page.locator(".recurring-list");
  await list.locator("summary").click();
  const badge = list.getByText("Logged", { exact: true }).first();
  await expect(badge).toBeVisible();
  expect(await badge.evaluate(el => {
    const box = el.getBoundingClientRect();
    const row = el.closest(".recurring-meta")!.getBoundingClientRect();
    return box.right <= row.right + 1 && box.left >= row.left - 1;
  })).toBe(true);
  await list.getByRole("button", { name: "Log Acme Robotics", exact: true }).click();
  await expect(page.getByLabel("Date received")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await list.getByRole("button", { name: "Log Condo Management", exact: true }).click();
  await confirmYesterday(page, "Condo Management", "Log payment");
});

for (const merchant of ["Netflix", "GitHub Copilot"]) {
  test(merchant + " renewal uses the chosen payment date", async ({page}) => {
    await page.goto("/demo/subscriptions");
    await page.locator("tbody tr").filter({hasText: merchant}).locator(`[title="Mark as paid"], [aria-label="Mark ${merchant} paid"]`).filter({visible: true}).click();
    await confirmYesterday(page, merchant, "Mark as paid");
  });
}
