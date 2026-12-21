import type { Locator, Page } from "@playwright/test";

/** Inbox drafts start as a short summary; the full form opens from Edit, or Review when something is missing. */
export const openDraft = (card: Locator) => card.getByRole("button", { name: /^(Edit|Review)$/ }).click();

/** The control that opens a record: the pencil on wide screens, the whole row on phones. */
export const editRow = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name: new RegExp(`^${name}\\b`) }).filter({ visible: true });
