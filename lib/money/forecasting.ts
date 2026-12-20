import type {
  Transaction,
  Subscription,
  Settings,
  Goal,
  GoalAccount,
  Account,
  CurrencyCode,
} from "./database.types";
import { convertCurrency, type FxRates } from "./fx";
import { isIncludedInMonthlyTotals, monthlyAmount } from "./transaction-filters";
import { subscriptionMonthlyEquivalent } from "./subscription-costs";

/* ------------------------------------------------------------------ */
/*  Cash Flow Forecasting                                              */
/* ------------------------------------------------------------------ */

export interface ForecastPoint {
  date: string; // YYYY-MM-DD
  balance: number;
  income: number;
  spending: number;
  label?: string;
}

export interface CashFlowForecast {
  points: ForecastPoint[];
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyNet: number;
}

export function forecastCashFlow(
  transactions: Transaction[],
  subscriptions: Subscription[],
  settings: Settings,
  currentCashBalance: number,
  daysAhead = 90,
  fx?: FxRates,
  baseCurrency?: CurrencyCode
): CashFlowForecast {
  const toBase = (amount: number, currency: CurrencyCode): number => {
    if (!fx || !baseCurrency) return amount;
    return convertCurrency(amount, currency, baseCurrency, fx);
  };

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
  const dayAt = (offset: number) => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
  const cutoff = dayAt(-89);

  const recent = transactions.filter(
    (t) =>
      t.date >= cutoff && t.date <= today &&
      t.type !== "transfer" &&
      isIncludedInMonthlyTotals(t)
  );

  let totalIncome = 0;
  let totalExpenses = 0;
  for (const t of recent) {
    const amt = toBase(monthlyAmount(t), t.currency);
    if (t.type === "income") totalIncome += amt;
    else if (t.type === "expense") totalExpenses += amt;
  }

  const months = 90 / 30.44;
  const monthlyIncome = totalIncome / months;
  const monthlyExpenses = totalExpenses / months;

  const activeSubs = subscriptions.filter((s) => s.is_active);
  let monthlySubCost = 0;
  for (const s of activeSubs) {
    const amtBase = toBase(s.amount, s.currency);
    monthlySubCost += subscriptionMonthlyEquivalent(amtBase, s.frequency);
  }

  const rentMonthly = settings.rent_amount || 0;
  const projectedMonthlyExpenses = Math.max(monthlyExpenses, monthlySubCost + rentMonthly);
  const round = (value: number) => Math.round(value * 100) / 100;
  const points: ForecastPoint[] = [];
  for (let d = 0; d <= daysAhead; d++) {
    const milestone = d === 30 || d === 60 || d === 90;
    if (daysAhead > 30 && d % 7 && !milestone && d !== daysAhead) continue;
    const income = round(monthlyIncome * d / 30.44);
    const spending = round(projectedMonthlyExpenses * d / 30.44);
    points.push({
      date: dayAt(d),
      income,
      spending,
      balance: round(currentCashBalance + income - spending),
      ...(milestone ? { label: d + "d" } : {}),
    });
  }

  return {
    points,
    monthlyIncome: Math.round(monthlyIncome * 100) / 100,
    monthlyExpenses: Math.round(projectedMonthlyExpenses * 100) / 100,
    monthlyNet: Math.round((monthlyIncome - projectedMonthlyExpenses) * 100) / 100,
  };
}

/* ------------------------------------------------------------------ */
/*  Goal Completion Prediction                                         */
/* ------------------------------------------------------------------ */

export interface GoalPrediction {
  goalId: string;
  goalName: string;
  currentAmount: number;
  targetAmount: number;
  monthlySavingsRate: number;
  monthsRemaining: number | null; // null = never at current rate
  predictedDate: string | null; // ISO date string
  onTrack: boolean;
}

export function predictGoalCompletion(
  goals: Goal[],
  goalAccounts: GoalAccount[],
  accounts: Account[],
  transactions: Transaction[],
  balances: Record<string, number>,
  fx?: FxRates,
  baseCurrency?: CurrencyCode
): GoalPrediction[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const toBase = (amount: number, currency: CurrencyCode): number => {
    if (!fx || !baseCurrency) return amount;
    return convertCurrency(amount, currency, baseCurrency, fx);
  };
  const accountToBase = (amount: number, accountId: string | null | undefined): number => {
    if (!accountId) return amount;
    const acct = accountById.get(accountId);
    if (!acct) return amount;
    return toBase(amount, acct.currency);
  };

  const now = new Date();
  const threeMonthsAgo = new Date(now);
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
  const cutoff = threeMonthsAgo.toISOString().slice(0, 10);

  const recent = transactions.filter(
    (t) =>
      t.date >= cutoff &&
      t.type !== "transfer" &&
      isIncludedInMonthlyTotals(t)
  );
  let totalIncome = 0;
  let totalExpenses = 0;
  for (const t of recent) {
    const amt = toBase(monthlyAmount(t), t.currency);
    if (t.type === "income") totalIncome += amt;
    else if (t.type === "expense") totalExpenses += amt;
  }

  const months = Math.max(
    1,
    (now.getTime() - threeMonthsAgo.getTime()) / (30.44 * 86400000)
  );
  const monthlySavings = (totalIncome - totalExpenses) / months;

  return goals.map((goal) => {
    const linkedGAs = goalAccounts.filter((ga) => ga.goal_id === goal.id);
    let currentAmount = 0;

    if (goal.linked_account_id) {
      currentAmount = accountToBase(balances[goal.linked_account_id] ?? 0, goal.linked_account_id);
    } else {
      for (const ga of linkedGAs) {
        currentAmount += accountToBase(ga.allocated_amount ?? 0, ga.account_id);
      }
    }

    const targetAmount = goal.target_amount ?? 0;
    const remaining = targetAmount - currentAmount;

    let monthsRemaining: number | null = null;
    let predictedDate: string | null = null;

    if (remaining <= 0) {
      monthsRemaining = 0;
      predictedDate = now.toISOString().slice(0, 10);
    } else if (monthlySavings > 0) {
      monthsRemaining = Math.ceil(remaining / monthlySavings);
      const predicted = new Date(now);
      predicted.setMonth(predicted.getMonth() + monthsRemaining);
      predictedDate = predicted.toISOString().slice(0, 10);
    }

    const onTrack =
      goal.target_date && predictedDate
        ? predictedDate <= goal.target_date
        : monthsRemaining !== null;

    return {
      goalId: goal.id,
      goalName: goal.name,
      currentAmount: Math.round(currentAmount * 100) / 100,
      targetAmount,
      monthlySavingsRate: Math.round(monthlySavings * 100) / 100,
      monthsRemaining,
      predictedDate,
      onTrack,
    };
  });
}

/* ------------------------------------------------------------------ */
/*  Spending Anomaly Detection                                         */
/* ------------------------------------------------------------------ */

export interface SpendingAnomaly {
  category: string;
  currentMonthSpend: number;
  averageSpend: number;
  months: number;
  largest: { merchant: string | null; amount: number; date: string };
  ratio: number;
  severity: "warning" | "alert";
}

export function detectSpendingAnomalies(
  transactions: Transaction[],
  toBase = (amount: number, _currency: string) => amount,
  today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date())
): SpendingAnomaly[] {
  const [year, month] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 4, 1)).toISOString().slice(0, 10);
  const current = today.slice(0, 7);
  const groups = new Map<string, {
    prior: Map<string, number>;
    total: number;
    largest?: SpendingAnomaly["largest"];
  }>();

  for (const t of transactions) {
    if (t.type !== "expense" || !t.category || t.date < start || t.date > today) continue;
    const amount = toBase(monthlyAmount(t), t.currency);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    let group = groups.get(t.category);
    if (!group) {
      group = { prior: new Map(), total: 0 };
      groups.set(t.category, group);
    }
    const key = t.date.slice(0, 7);
    if (key !== current) {
      group.prior.set(key, (group.prior.get(key) ?? 0) + amount);
      continue;
    }
    group.total += amount;
    if (!group.largest || amount > group.largest.amount)
      group.largest = { merchant: t.merchant, date: t.date, amount };
  }

  const alerts: SpendingAnomaly[] = [];
  for (const [category, { prior, total, largest }] of groups) {
    if (!prior.size || !largest) continue;
    const average = [...prior.values()].reduce((sum, value) => sum + value, 0) / prior.size;
    const ratio = total / average;
    if (average < 10 || ratio < 1.5) continue;
    alerts.push({
      category,
      currentMonthSpend: total,
      averageSpend: average,
      months: prior.size,
      largest,
      ratio: Math.round(ratio * 10) / 10,
      severity: ratio >= 2 ? "alert" : "warning",
    });
  }
  return alerts.sort((a, b) => b.currentMonthSpend - b.averageSpend - (a.currentMonthSpend - a.averageSpend));
}
