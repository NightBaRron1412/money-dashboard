"use client";

import { useRef, useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownUp, Copy, Eye, EyeOff, Inbox, Moon, MoreHorizontal, Pencil, PiggyBank, Plus, Sun, Trash2, TriangleAlert, Wallet } from "lucide-react";
import { BalanceVisibilityProvider, useBalanceVisibility } from "../balance-visibility-provider";
import { useMotionPreference, type MotionSetting } from "../motion-provider";
import {
  AdaptiveDialog,
  AmountInput,
  Badge,
  Button,
  ChartTooltip,
  Chip,
  Dialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  List,
  ListRow,
  Menu,
  Money,
  Notice,
  SectionHeader,
  SegmentedControl,
  Select,
  Sheet,
  Skeleton,
  Stagger,
  StatTile,
  Surface,
  Switch,
  Textarea,
  TrendChart,
  chartAxis,
  chartColor,
  chartGrid,
} from "../components/ds";

// Sample figures for review only.
const trend = [71200, 72950, 72400, 74800, 76100, 75400, 77900, 79300, 78600, 81200, 82800, 82100, 84300, 85227, 87411.62];
const trendLabels = ["Sep 1", "Sep 15", "Oct 1", "Oct 8", "Oct 15", "Oct 22", "Nov 1", "Nov 8", "Nov 15", "Nov 22", "Dec 1", "Dec 4", "Dec 7", "Dec 9", "Today"];
const monthly = [
  { month: "Jul", income: 9600, spending: 3100 },
  { month: "Aug", income: 9800, spending: 2700 },
  { month: "Sep", income: 9600, spending: 3400 },
  { month: "Oct", income: 10400, spending: 2900 },
  { month: "Nov", income: 9800, spending: 3050 },
  { month: "Dec", income: 4800, spending: 562 },
];
// Full class names, so Tailwind sees each one.
const types = [
  ["hero", "font-display text-hero", "CA$87,411.62"],
  ["large-title", "font-display text-large-title", "Overview"],
  ["title-1", "font-display text-title-1", "Account balances"],
  ["title-2", "font-display text-title-2", "Monthly budget"],
  ["headline", "text-headline", "Everyday Checking"],
  ["body", "text-body", "Rent lands in 3 days and you are covered."],
  ["subhead", "text-subhead", "32 transactions this month"],
  ["footnote", "text-footnote", "Posted balance as of Dec 10"],
  ["caption", "text-caption", "Due Jan 1"],
] as const;
const tokens = [
  ["Ground", "bg-bg-main"],
  ["Surface", "bg-bg-secondary"],
  ["Fill", "bg-bg-elevated"],
  ["Ink", "bg-text-primary"],
  ["Ink 2", "bg-text-secondary"],
  ["Ink 3", "bg-text-tertiary"],
  ["Accent", "bg-accent"],
  ["Positive", "bg-positive"],
  ["Caution", "bg-caution"],
  ["Negative", "bg-negative"],
];
const cad = (v: number) => "CA$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
const cadShort = (v: number) => (v >= 1000 ? `CA$${Math.round(v / 1000)}K` : `CA$${v}`);

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="py-8 sm:py-10">
      <SectionHeader title={title} description={description} />
      {children}
    </section>
  );
}

function Kit() {
  const { resolvedTheme, setTheme } = useTheme();
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const { setting, setSetting } = useMotionPreference();
  const [period, setPeriod] = useState<"month" | "year" | "all">("month");
  const [kind, setKind] = useState<"expense" | "income" | "refund" | "transfer">("expense");
  const [chip, setChip] = useState("All");
  const [on, setOn] = useState(true);
  const [value, setValue] = useState(24572.52);
  const [scrub, setScrub] = useState<number | null>(null);
  const [overlay, setOverlay] = useState<"dialog" | "sheet" | "adaptive" | null>(null);
  const [replay, setReplay] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);

  const shown = scrub == null ? trend[trend.length - 1] : trend[scrub];
  const change = shown - trend[0];

  return (
    <div className="min-h-screen bg-bg-main text-text-primary">
      <header className="ds-material sticky top-0 z-40 border-b border-border-subtle">
        <div className="mx-auto flex max-w-[1100px] items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <p className="font-display text-headline">Money design system</p>
          <div className="flex items-center gap-1">
            <SegmentedControl
              label="Motion"
              size="sm"
              value={setting}
              onChange={(v) => setSetting(v as MotionSetting)}
              options={[
                { value: "system", label: "Match system" },
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
            />
            <IconButton label={showBalances ? "Hide balances" : "Show balances"} onClick={toggleBalances}>
              {showBalances ? <Eye /> : <EyeOff />}
            </IconButton>
            <IconButton label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
              <Sun className="hidden dark:block" />
              <Moon className="dark:hidden" />
            </IconButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1100px] px-4 pb-24 sm:px-8">
        <div className="pt-10">
          <h1 className="font-display text-large-title">Components</h1>
          <p className="mt-2 max-w-[62ch] text-body text-text-secondary">
            Every building block for the redesign, live in both themes. Use the controls above to switch theme, hide balances, and change the motion setting. Figures are sample data.
          </p>
        </div>

        <Section title="The living number" description="Drag across the chart, or focus it and use the arrow keys. The figure follows.">
          <Surface padding="lg">
            <p className="text-footnote text-text-secondary">{scrub == null ? "Net worth" : `Net worth on ${trendLabels[scrub]}`}</p>
            <Money value={shown} currency="CAD" className="mt-1 block font-display text-[clamp(2.5rem,6vw,3.5rem)] font-bold leading-[1.05] tracking-[-0.035em]" />
            <p className={change >= 0 ? "mt-1 text-subhead font-medium text-positive" : "mt-1 text-subhead font-medium text-negative"}>
              <Money value={change} currency="CAD" signed animate={false} /> since Sep 1
            </p>
            <TrendChart className="mt-5" data={trend.map((v, i) => ({ value: v, label: trendLabels[i] }))} onScrub={setScrub} height={160} label="Net worth from September 1 to today, up 23 percent" />
          </Surface>
        </Section>

        <Section title="Type">
          <Surface padding="lg" className="divide-y divide-border-subtle">
            {types.map(([name, cls, sample]) => (
              <div key={name} className="grid grid-cols-1 items-baseline gap-1 py-3 sm:grid-cols-[140px_1fr]">
                <span className="text-footnote text-text-tertiary">text-{name}</span>
                <span className={`${cls} truncate tabular-nums`}>{sample}</span>
              </div>
            ))}
          </Surface>
        </Section>

        <Section title="Color">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {tokens.map(([name, cls]) => (
              <div key={name} className="overflow-hidden rounded-tile bg-bg-secondary shadow-e1">
                <div className={`h-14 ${cls} shadow-[inset_0_-1px_0_var(--border-subtle)]`} />
                <p className="px-3 py-2 text-footnote">
                  {name}
                  <span className="block text-caption text-text-tertiary">{cls.replace("bg-", "")}</span>
                </p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex h-10 overflow-hidden rounded-tile">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="flex-1" style={{ background: chartColor(i) }} />
            ))}
          </div>
        </Section>

        <Section title="Buttons">
          <Surface padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button><Plus />Add expense</Button>
              <Button variant="accent">Save</Button>
              <Button variant="secondary">Cancel</Button>
              <Button variant="ghost">Skip</Button>
              <Button variant="destructive"><Trash2 />Delete</Button>
              <Button variant="link">View all</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <Button loading>Saving</Button>
              <Button disabled>Disabled</Button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <IconButton label="Edit"><Pencil /></IconButton>
              <IconButton label="Duplicate"><Copy /></IconButton>
              <IconButton label="Delete" size="sm"><Trash2 /></IconButton>
              <IconButton label="Add" variant="primary"><Plus /></IconButton>
            </div>
          </Surface>
        </Section>

        <Section title="Controls">
          <Surface padding="lg" className="space-y-6">
            <div className="flex flex-wrap items-center gap-4">
              <SegmentedControl label="Period" value={period} onChange={setPeriod} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }, { value: "all", label: "All time" }]} />
              <SegmentedControl
                label="Type"
                value={kind}
                onChange={setKind}
                options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }, { value: "refund", label: "Refund" }, { value: "transfer", label: "Transfer" }]}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {["All", "Food", "Transport", "Bills", "Fun"].map((c) => (
                <Chip key={c} selected={chip === c} onClick={() => setChip(c)}>
                  {c}
                </Chip>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Badge>Neutral</Badge>
              <Badge tone="accent">Monthly</Badge>
              <Badge tone="positive" dot>Paid</Badge>
              <Badge tone="caution" dot>Due in 3 days</Badge>
              <Badge tone="negative" dot>Overdue</Badge>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-tile bg-bg-elevated px-4 py-3">
              <span>
                <span className="block text-body font-medium">Include in monthly totals</span>
                <span className="block text-footnote text-text-secondary">Turn off for one-off purchases</span>
              </span>
              <Switch checked={on} onCheckedChange={setOn} aria-label="Include in monthly totals" />
            </label>
          </Surface>
        </Section>

        <Section title="Fields">
          <Surface padding="lg" className="grid gap-5 sm:grid-cols-2">
            <Field label="Amount" htmlFor="ds-amount" className="sm:col-span-2">
              <AmountInput id="ds-amount" currency="CAD" placeholder="0.00" defaultValue="42.00" />
            </Field>
            <Field label="Merchant" htmlFor="ds-merchant" hint="We remember merchants you use often">
              <Input id="ds-merchant" placeholder="Corner Cafe" />
            </Field>
            <Field label="Account" htmlFor="ds-account">
              <Select id="ds-account" defaultValue="checking">
                <option value="checking">Everyday Checking</option>
                <option value="savings">Emergency Savings</option>
              </Select>
            </Field>
            <Field label="Date" htmlFor="ds-date" error="Pick a date on or before today">
              <Input id="ds-date" type="date" aria-invalid defaultValue="2026-12-31" />
            </Field>
            <Field label="Notes" htmlFor="ds-notes" optional>
              <Textarea id="ds-notes" placeholder="Anything to remember" />
            </Field>
          </Surface>
        </Section>

        <Section title="Surfaces, lists, and figures">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile label="Available to spend" value={<Money value={74522.52} currency="CAD" />} detail="Posted CA$79,522.52" />
            <StatTile label="Spent in December" value={<Money value={561.99} currency="CAD" />} detail="66% of budget" />
            <StatTile label="Saved this month" value={<Money value={-561.99} currency="CAD" />} tone="negative" detail="Income lands Dec 15" />
          </div>
          <List className="mt-4">
            <ListRow
              leading={<span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 text-accent"><Wallet className="h-5 w-5" /></span>}
              title="Everyday Checking"
              subtitle="Checking · CAD"
              trailing={<Money value={value} currency="CAD" />}
              trailingSub="Posted"
              onClick={() => setValue((v) => Math.round((v + (Math.random() * 900 - 300)) * 100) / 100)}
            />
            <ListRow
              leading={<span className="flex h-10 w-10 items-center justify-center rounded-full bg-positive/10 text-positive"><PiggyBank className="h-5 w-5" /></span>}
              title="Emergency Savings"
              subtitle="Savings · CAD"
              trailing={<Money value={9950} currency="CAD" />}
              href="/design#lists"
            />
            <ListRow
              leading={<span className="flex h-10 w-10 items-center justify-center rounded-full bg-bg-elevated text-text-secondary"><ArrowDownUp className="h-5 w-5" /></span>}
              title="Long-Term Investing"
              subtitle="Brokerage · USD"
              trailing={<Money value={1200} currency="USD" />}
              trailingSub="Uninvested cash"
            />
          </List>
          <p className="mt-2 text-footnote text-text-tertiary">Tap the first row to change its balance and watch the digits roll.</p>
        </Section>

        <Section title="Chart kit" description="Recharts with the shared axis, grid, cursor, palette, and glass tooltip.">
          <Surface padding="lg">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthly} barGap={4}>
                <CartesianGrid {...chartGrid} />
                <XAxis dataKey="month" {...chartAxis} />
                <YAxis {...chartAxis} width={56} tickFormatter={(v) => cadShort(Number(v))} />
                <Tooltip cursor={{ fill: "var(--bg-elevated)" }} content={<ChartTooltip format={(v) => cad(v)} />} />
                <Bar dataKey="income" name="Income" fill={chartColor(3)} radius={[6, 6, 6, 6]} maxBarSize={18} />
                <Bar dataKey="spending" name="Spending" fill={chartColor(0)} radius={[6, 6, 6, 6]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </Surface>
        </Section>

        <Section title="Overlays">
          <Surface padding="lg" className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setOverlay("dialog")}>Dialog</Button>
            <Button variant="secondary" onClick={() => setOverlay("sheet")}>Sheet</Button>
            <Button variant="secondary" onClick={() => setOverlay("adaptive")}>Adaptive form</Button>
            <Menu
              trigger={<Button variant="secondary"><MoreHorizontal />Menu</Button>}
              groups={[
                [
                  { label: "Edit", icon: <Pencil />, onSelect: () => toast("Edit chosen") },
                  { label: "Duplicate", icon: <Copy />, onSelect: () => toast("Duplicated") },
                ],
                [{ label: "Delete", icon: <Trash2 />, destructive: true, onSelect: () => toast("Deleted Corner Cafe", { action: { label: "Undo", onClick: () => toast.success("Restored") } }) }],
              ]}
            />
            <Button variant="secondary" onClick={() => toast.success("Expense added", { description: "CA$42.00 at Corner Cafe" })}>Success toast</Button>
            <Button variant="secondary" onClick={() => toast.error("Could not reach your bank", { action: { label: "Retry", onClick: () => toast("Retrying") } })}>Error toast</Button>
          </Surface>
          <Dialog
            open={overlay === "dialog"}
            onOpenChange={(o) => !o && setOverlay(null)}
            title="Add expense"
            description="Bank or card purchase"
            initialFocus={amountRef}
            footer={<><Button variant="secondary" onClick={() => setOverlay(null)}>Cancel</Button><Button variant="accent" onClick={() => { setOverlay(null); toast.success("Expense added"); }}>Save</Button></>}
          >
            <div className="space-y-4">
              <Field label="Amount" htmlFor="ds-d-amount"><AmountInput ref={amountRef} id="ds-d-amount" currency="CAD" placeholder="0.00" /></Field>
              <Field label="Merchant" htmlFor="ds-d-merchant"><Input id="ds-d-merchant" placeholder="Corner Cafe" /></Field>
            </div>
          </Dialog>
          <Sheet
            open={overlay === "sheet"}
            onOpenChange={(o) => !o && setOverlay(null)}
            title="Add"
            footer={<Button variant="secondary" onClick={() => setOverlay(null)}>Close</Button>}
          >
            <div className="grid grid-cols-2 gap-3">
              {[["Expense", ArrowDownUp], ["Income", Wallet], ["Transfer", ArrowDownUp], ["Paste an alert", Inbox]].map(([t, I]) => {
                const Icon = I as typeof Wallet;
                return (
                  <button key={t as string} className="flex min-h-[96px] flex-col items-start justify-between rounded-tile bg-bg-elevated p-4 text-left transition-transform duration-press ease-out active:scale-[0.97]">
                    <Icon className="h-5 w-5" />
                    <span className="text-subhead font-semibold">{t as string}</span>
                  </button>
                );
              })}
            </div>
          </Sheet>
          <AdaptiveDialog
            open={overlay === "adaptive"}
            onOpenChange={(o) => !o && setOverlay(null)}
            title="Transfer"
            description="Between your accounts, any currency"
            footer={<><Button variant="secondary" onClick={() => setOverlay(null)}>Cancel</Button><Button variant="accent" onClick={() => setOverlay(null)}>Transfer</Button></>}
          >
            <div className="space-y-4">
              <Field label="From" htmlFor="ds-a-from"><Select id="ds-a-from"><option>Everyday Checking</option></Select></Field>
              <Field label="To" htmlFor="ds-a-to"><Select id="ds-a-to"><option>Emergency Savings</option></Select></Field>
              <Field label="Amount" htmlFor="ds-a-amount"><AmountInput id="ds-a-amount" currency="CAD" placeholder="0.00" /></Field>
            </div>
          </AdaptiveDialog>
        </Section>

        <Section title="Loading, empty, and notices">
          <div className="grid gap-4 sm:grid-cols-2">
            <Surface padding="lg" className="space-y-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-9 w-56" />
              <Skeleton className="h-3 w-44" />
              <div className="pt-2"><Skeleton className="h-24 w-full rounded-tile" /></div>
            </Surface>
            <Surface padding="none">
              <EmptyState icon={<Inbox />} title="Nothing to review" description="New bank alerts and receipts land here for a quick check." action={<Button size="sm" variant="secondary">Paste an alert</Button>} />
            </Surface>
          </div>
          <div className="mt-4 space-y-3">
            <Notice>Some market prices are unavailable. Totals update when they arrive.</Notice>
            <Notice tone="caution" icon={<TriangleAlert />}>Transport spending is 3 times your usual. CA$149 against an average of CA$50.</Notice>
          </div>
        </Section>

        <Section title="Stagger" description="First load only, 35ms apart, never on filter or sort.">
          <Button variant="secondary" size="sm" onClick={() => setReplay((r) => r + 1)}>Replay</Button>
          <Stagger key={replay} className="mt-4 grid gap-3 sm:grid-cols-4">
            {["Netflix", "Hydro One", "Spotify", "Condo"].map((t) => (
              <Surface key={t} padding="sm">
                <p className="text-subhead font-medium">{t}</p>
                <p className="text-footnote text-text-tertiary">Renews soon</p>
              </Surface>
            ))}
          </Stagger>
        </Section>
      </main>
    </div>
  );
}

export default function DesignPage() {
  return (
    <BalanceVisibilityProvider>
      <Kit />
    </BalanceVisibilityProvider>
  );
}
