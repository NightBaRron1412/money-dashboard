/**
 * Day-to-day budget status, shared by the Overview badge and the AI greeting so they can't disagree.
 * Rent is reserved out of the essentials budget whether or not it has been paid yet this month.
 */
export function computeBudgetStatus(input: {
  budget: number;
  rent: number;
  expenses: number;
  rentExpenses: number;
}) {
  const budgetExRent = Math.max(0, input.budget - input.rent);
  const spentExRent = input.expenses - input.rentExpenses;
  return { budgetExRent, spentExRent, isOverBudget: budgetExRent > 0 && spentExRent > budgetExRent };
}

/** Keep today's due date through midnight and clamp a day like 31 to month end. */
export function nextRentDue(today: Date, day: number) {
  const due = (month: number) => {
    const last = new Date(today.getFullYear(), month + 1, 0).getDate();
    return new Date(today.getFullYear(), month, Math.max(1, Math.min(day, last)));
  };
  const current = due(today.getMonth());
  return current.getDate() >= today.getDate() ? current : due(today.getMonth() + 1);
}
