import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getServerSupabase, requireAuth } from "@/lib/supabase-server";
import { OWNER_ID, SESSION_COOKIE } from "@/lib/money/constants";

/**
 * A reset restores these defaults (same as supabase/schema.sql) instead of deleting the
 * settings row. The row holds the PIN: without it, the next visitor could choose a new one.
 */
const DEFAULT_SETTINGS = {
  base_currency: "CAD",
  display_name: "User",
  greeting_tone: "coach",
  expense_categories: ["Food", "Transport", "Bills", "Rent", "Fun", "Health", "Personal Care", "Other"],
  subscription_categories: ["Streaming", "Music", "Software", "Cloud", "Gaming", "News", "Fitness", "Food", "Finance", "Other"],
  rent_amount: 1500,
  rent_day: 1,
  rent_reminder_days: 7,
  bill_reminder_days: 3,
  monthly_essentials_budget: 2000,
  paycheck_amount: 3000,
  paycheck_frequency: "bi-weekly",
  auto_apply_allocation: true,
  dismissed_merchants: [],
};

export async function POST() {
  const authError = await requireAuth();
  if (authError) return authError;

  const supabase = getServerSupabase();

  const tables = [
    "money_capture_drafts",
    "money_net_worth_snapshots",
    "money_credit_card_payments",
    "money_credit_card_charges",
    "money_credit_cards",
    "money_dividends",
    "money_holdings",
    "money_subscriptions",
    "money_reconciliation_actions",
    "money_reconciliation_sessions",
    "money_transactions",
    "money_goal_accounts",
    "money_goals",
    "money_allocation_plans",
    "money_notification_logs",
    "money_push_subscriptions",
    "money_accounts",
  ];

  const failures: string[] = [];
  for (const table of tables) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(table === "money_reconciliation_sessions" || table === "money_reconciliation_actions" ? "owner_id" : "user_id", OWNER_ID);
    if (error) {
      console.error(`reset: failed to clear ${table}:`, error.message);
      failures.push(table);
    }
  }

  const { error: settingsError } = await supabase
    .from("money_settings")
    .update(DEFAULT_SETTINGS)
    .eq("user_id", OWNER_ID);
  if (settingsError) {
    console.error("reset: failed to restore money_settings:", settingsError.message);
    failures.push("money_settings");
  }

  if (failures.length > 0) {
    return NextResponse.json(
      { error: "Reset was only partially completed. Review server logs before retrying." },
      { status: 500 }
    );
  }

  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);

  return NextResponse.json({ ok: true });
}
