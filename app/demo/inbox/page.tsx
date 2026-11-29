"use client";
import { MoneyShell } from "../../components/money-shell";
import { InboxContent } from "../../inbox/inbox-content";
export default function MoneyDemoInboxPage() {
  return (<MoneyShell demoMode routeBase="/demo"><InboxContent /></MoneyShell>);
}
