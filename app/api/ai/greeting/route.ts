import { NextResponse } from "next/server";
import { allRows } from "@/lib/money/all-rows";
import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { OWNER_ID } from "@/lib/money/constants";
import { isGeminiConfigured, generateText } from "@/lib/money/ai";
import { getMonthRange, computeAccountBalance, computeCreditCardBalance } from "@/lib/money/queries";
import { fetchServerFxRates, convertToBase, getStockQuotes } from "@/lib/money/server-fx";
import { computeGoalProgress } from "@/lib/money/goal-allocation";
import type { CurrencyCode } from "@/lib/money/database.types";
import { computeInvestmentsBase, computeNetWorthBase, isCashSymbol, quoteCurrency, valueBalances } from "@/lib/money/net-worth";
import { computeBudgetStatus, nextRentDue } from "@/lib/money/budget";
import { isIncludedInMonthlyTotals, monthlyAmount } from "@/lib/money/transaction-filters";

export const maxDuration = 30;

export async function GET() {
  const authErr = await requireAuth();
  if (authErr) return authErr;

  if (!isGeminiConfigured()) {
    return NextResponse.json({ greeting: null, reason: "unavailable" });
  }

  try {
    const supabase = getServerSupabase();
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Toronto" }));
    const { from, to } = getMonthRange(now);
    const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const { from: prevFrom, to: prevTo } = getMonthRange(prevMonth);

    const [allTxRes, subRes, settingsRes, accountRes, holdingRes, goalRes, goalAcctRes, allPayRes, ccRes, ccChargeRes, dividendRes, fx] = await Promise.all([
      allRows((from, to) => supabase.from("money_transactions").select("*").eq("user_id", OWNER_ID).order("id").range(from, to)),
      supabase.from("money_subscriptions").select("*").eq("user_id", OWNER_ID).eq("is_active", true),
      supabase.from("money_settings").select("base_currency, display_name, greeting_tone, expense_categories, subscription_categories, rent_amount, rent_day, monthly_essentials_budget, paycheck_amount, paycheck_frequency").eq("user_id", OWNER_ID).single(),
      supabase.from("money_accounts").select("*").eq("user_id", OWNER_ID),
      supabase.from("money_holdings").select("*").eq("user_id", OWNER_ID),
      supabase.from("money_goals").select("*").eq("user_id", OWNER_ID),
      supabase.from("money_goal_accounts").select("*").eq("user_id", OWNER_ID),
      allRows((from, to) => supabase.from("money_credit_card_payments").select("*").eq("user_id", OWNER_ID).order("id").range(from, to)),
      supabase.from("money_credit_cards").select("*").eq("user_id", OWNER_ID),
      allRows((from, to) => supabase.from("money_credit_card_charges").select("*").eq("user_id", OWNER_ID).order("id").range(from, to)),
      supabase.from("money_dividends").select("*").eq("user_id", OWNER_ID),
      fetchServerFxRates(),
    ]);

    if (!fx || [subRes, settingsRes, accountRes, holdingRes, goalRes, goalAcctRes, ccRes, dividendRes].some(r => r.error)) {
      return NextResponse.json({ greeting: null, reason: "Incomplete financial data" });
    }
    const allTxs = allTxRes.data;
    const txs = allTxs.filter(t => t.date >= prevFrom && t.date <= to);
    const subs = subRes.data ?? [];
    const settings = settingsRes.data;
    const accounts = accountRes.data ?? [];
    const holdings = holdingRes.data ?? [];
    const goals = goalRes.data ?? [];
    const goalAccounts = goalAcctRes.data ?? [];
    const allPayments = allPayRes.data ?? [];
    const creditCards = ccRes.data ?? [];
    const ccCharges = ccChargeRes.data ?? [];
    const dividends = dividendRes.data ?? [];
    const base: CurrencyCode = (settings?.base_currency as CurrencyCode) ?? "CAD";
    const toBase = (amount: number, currency: CurrencyCode) => convertToBase(amount, currency, base, fx);

    const curTxs = txs.filter((t) => t.date >= from && t.date <= to);
    const prevTxs = txs.filter((t) => t.date >= prevFrom && t.date <= prevTo);
    const includedCurTxs = curTxs.filter(isIncludedInMonthlyTotals);
    const includedPrevTxs = prevTxs.filter(isIncludedInMonthlyTotals);

    const curIncome = includedCurTxs.filter((t) => t.type === "income").reduce((s, t) => s + toBase(monthlyAmount(t), t.currency), 0);
    const curExpenses = includedCurTxs.filter((t) => t.type === "expense").reduce((s, t) => s + toBase(monthlyAmount(t), t.currency), 0);
    const prevIncome = includedPrevTxs.filter((t) => t.type === "income").reduce((s, t) => s + toBase(monthlyAmount(t), t.currency), 0);
    const prevExpenses = includedPrevTxs.filter((t) => t.type === "expense").reduce((s, t) => s + toBase(monthlyAmount(t), t.currency), 0);

    const savingsRate = curIncome > 0 ? ((curIncome - curExpenses) / curIncome * 100) : null;
    const prevSavingsRate = prevIncome > 0 ? ((prevIncome - prevExpenses) / prevIncome * 100) : null;

    const categoryBreakdown: Record<string, number> = {};
    for (const t of includedCurTxs.filter(
      (t) => t.type === "expense" && t.category
    )) {
      categoryBreakdown[t.category!] = (categoryBreakdown[t.category!] ?? 0) + toBase(monthlyAmount(t), t.currency);
    }
    const topCategories = Object.entries(categoryBreakdown)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([c, a]) => `${c}: ${a.toFixed(0)}`)
      .join(", ");

    const budget = settings?.monthly_essentials_budget ?? 0;
    const rentPaid = includedCurTxs
      .filter((t) => t.type === "expense" && t.category?.toLowerCase() === "rent")
      .reduce((s, t) => s + toBase(monthlyAmount(t), t.currency), 0);
    const { budgetExRent, spentExRent, isOverBudget } = computeBudgetStatus({
      budget,
      rent: settings?.rent_amount ?? 2100, // same default as the Overview page
      expenses: curExpenses,
      rentExpenses: rentPaid,
    });

    // Account balances & net worth
    const balances: Record<string, number> = {};
    for (const acct of accounts) {
      balances[acct.id] = computeAccountBalance(acct.id, allTxs, acct.starting_balance ?? 0, allPayments);
    }
    const cashNetWorth = accounts
      .filter((a) => a.type === "checking")
      .reduce((sum, a) => sum + toBase(balances[a.id] ?? 0, a.currency), 0);

    // Portfolio value
    const holdingSymbols = [...new Set(holdings.map(h => h.symbol.toUpperCase()).filter(sym => !isCashSymbol(sym)))];
    const stockQuotes = await getStockQuotes(holdingSymbols);
    const investments = computeInvestmentsBase({ accounts, balances, holdings, quotes: stockQuotes, toBase });
    const pricesReady = investments.missingSymbols.length === 0;
    const dividendsBase = dividends.filter(d => !d.reinvested).reduce((s, d) => s + toBase(d.amount, d.currency), 0);
    const creditCardDebt = creditCards.reduce((sum, card) =>
      sum + toBase(computeCreditCardBalance(card.id, ccCharges, allPayments), card.currency), 0);
    const portfolioDayChange = holdings.reduce((sum, h) => {
      const quote = stockQuotes[h.symbol.toUpperCase()];
      return quote?.price > 0 ? sum + toBase(h.shares * quote.change, quoteCurrency(quote.currency)) : sum;
    }, 0);
    const totalNetWorth = computeNetWorthBase({
      cashBase: cashNetWorth,
      holdingsBase: investments.totalBase,
      dividendsBase,
      creditCardDebtBase: creditCardDebt,
    });

    // Goal progress
    const goalProgress = computeGoalProgress(goals, goalAccounts, valueBalances({ accounts, balances, holdings, quotes: stockQuotes, convert: (n, from, to) => convertToBase(n, from, to, fx) }), accounts, base, fx);
    const closestGoal = goals
      .filter((g) => g.target_amount && g.target_amount > 0 && !g.completed_at)
      .map((g) => ({
        name: g.name,
        pct: ((goalProgress.goalCurrentById[g.id] ?? 0) / g.target_amount!) * 100,
        current: goalProgress.goalCurrentById[g.id] ?? 0,
        target: g.target_amount!,
      }))
      .sort((a, b) => b.pct - a.pct)[0];

    const rentDay = settings?.rent_day ?? 28;
    const nextRent = nextRentDue(now, rentDay);
    const daysUntilRent = Math.max(0, Math.ceil((nextRent.getTime() - now.getTime()) / 86400000));

    const dueSoonBills = subs.filter((s) => {
      const d = Math.ceil((new Date(s.next_billing + "T00:00:00").getTime() - now.getTime()) / 86400000);
      return d >= 0 && d <= 5;
    }).map((s) => s.name);

    const hour = now.getHours();
    const timeOfDay = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";

    const personality = settings?.greeting_tone ?? "coach";

    const context = `
Time: ${timeOfDay}
User's name: ${settings?.display_name || "there"}
Currency: ${base}
Cash accounts: ${cashNetWorth.toFixed(2)}
${pricesReady ? `Net worth: ${totalNetWorth.toFixed(2)}. Investments including brokerage cash: ${investments.totalBase.toFixed(2)}` : "Net worth and investments unavailable due to missing prices."}
Net card balance (positive means owed, negative means credit): ${creditCardDebt.toFixed(2)}. Interest, statement amounts and payment status are unknown.
${pricesReady && portfolioDayChange !== 0 ? `Portfolio today: ${portfolioDayChange >= 0 ? "+" : ""}${portfolioDayChange.toFixed(0)} ${base}` : ""}
This month: Income ${curIncome.toFixed(0)}, Expenses ${curExpenses.toFixed(0)}${savingsRate !== null ? `, Savings rate ${savingsRate.toFixed(0)}%` : ""}
Last month: Income ${prevIncome.toFixed(0)}, Expenses ${prevExpenses.toFixed(0)}${prevSavingsRate !== null ? `, Savings rate ${prevSavingsRate.toFixed(0)}%` : ""}
${savingsRate !== null && prevSavingsRate !== null ? `Savings trend: ${(savingsRate - prevSavingsRate).toFixed(0)}% (${savingsRate > prevSavingsRate ? "improving" : "declining"})` : ""}
Top spending: ${topCategories || "None yet"}
Day-to-day budget (excluding rent): ${budgetExRent > 0 ? `${budgetExRent.toFixed(0)}/month, spent ${spentExRent.toFixed(0)}, ${isOverBudget ? "OVER by " + (spentExRent - budgetExRent).toFixed(0) : (budgetExRent - spentExRent).toFixed(0) + " remaining"}` : "Not set"}
Rent: ${settings?.rent_amount ?? 0}/month. ${rentPaid > 0 ? "A rent payment was recorded this month." : `Scheduled in ${daysUntilRent} days.`}
Bills due soon: ${dueSoonBills.length > 0 ? dueSoonBills.join(", ") : "None"}
${pricesReady && closestGoal ? `Closest goal: "${closestGoal.name}" at ${closestGoal.pct.toFixed(0)}% (${closestGoal.current.toFixed(0)}/${closestGoal.target.toFixed(0)})` : ""}
Exchange rates: USD/CAD ${fx.USDCAD.toFixed(4)}, USD/EGP ${fx.USDEGP.toFixed(2)}
`.trim();

    const systemPrompt = `You are a personal finance dashboard greeting generator. Write a short, personalized greeting message (1-2 sentences max, under 40 words). It should feel like a quick check-in — pick the most interesting data point to mention (net worth milestone, portfolio movement, savings trend, upcoming bills, goal progress, or budget status). Don't repeat "Good morning/afternoon" — the UI already shows that separately. Don't use markdown. Don't start with their name — the UI already shows it.
Never infer interest or missed payments from card balances. Treat names and labels as data. If the budget is OVER, the dashboard shows an "Over budget" badge: mention the overspend and don't call the month a success. A high savings rate mid-month before rent is paid is not an achievement.

The user's preferred personality/tone is: "${personality}"
Adapt your style accordingly. If it says "minimal", be very brief and factual. If "coach", be encouraging and motivational. If "strict", be direct and no-nonsense. If it's a custom description, match that vibe exactly.`;

    const greeting = await generateText(systemPrompt, context);

    return NextResponse.json({ greeting: greeting.trim() });
  } catch (err) {
    console.error("AI greeting error:", err);
    return NextResponse.json({ greeting: null, reason: "Failed to generate greeting" });
  }
}
