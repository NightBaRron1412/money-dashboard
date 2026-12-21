import type { RecurrenceFrequency } from "./database.types";

export function subscriptionYearlyEquivalent(
  amount: number,
  frequency: RecurrenceFrequency
): number {
  switch (frequency) {
    case "weekly":
      return amount * 52;
    case "bi-weekly":
      return amount * 26;
    case "monthly":
      return amount * 12;
    case "yearly":
      return amount;
  }
}

export function subscriptionMonthlyEquivalent(
  amount: number,
  frequency: RecurrenceFrequency
): number {
  return subscriptionYearlyEquivalent(amount, frequency) / 12;
}

// Calendar days in the dashboard's zone. A DST transition is still one day.
export function renewalDays(next: string, today: string): number {
  return (Date.parse(next) - Date.parse(today)) / 86_400_000;
}
