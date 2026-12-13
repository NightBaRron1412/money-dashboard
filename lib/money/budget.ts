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
