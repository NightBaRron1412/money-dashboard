"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { SegmentedControl, Switch } from "../components/ds";
import { useMotionPreference, type MotionSetting } from "../motion-provider";
import { useBalanceVisibility } from "../balance-visibility-provider";

/**
 * Appearance: theme, motion and balance privacy. These apply on this device
 * right away, so they don't wait for "Save changes".
 */
export function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  const { setting, setSetting, hydrated } = useMotionPreference();
  const { showBalances, toggleBalances } = useBalanceVisibility();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <details id="settings-appearance" className="money-settings-group rounded-2xl border border-border-subtle bg-bg-secondary p-6" open>
      <summary>
        <h2 className="text-base font-semibold text-text-primary">Appearance</h2>
      </summary>
      <p className="-mt-1 mb-5 text-footnote text-text-secondary">Applies on this device right away.</p>
      <div className="divide-y divide-border-subtle">
        <Row title="Theme" detail="Match system follows your device's light or dark setting.">
          {mounted ? (
            <SegmentedControl
              label="Theme"
              size="sm"
              value={(theme ?? "system") as "system" | "light" | "dark"}
              onChange={setTheme}
              options={[
                { value: "system", label: "Match system" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          ) : (
            <div className="h-9 w-[15.5rem]" aria-hidden />
          )}
        </Row>
        <Row title="Motion" detail="Off keeps changes instant. Match system follows Reduce Motion on your device.">
          {hydrated ? (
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
          ) : (
            <div className="h-9 w-[15.5rem]" aria-hidden />
          )}
        </Row>
        <Row title="Show balances" detail="Turn off to hide amounts when someone can see your screen.">
          <Switch checked={showBalances} onCheckedChange={() => toggleBalances()} aria-label="Show balances" />
        </Row>
      </div>
    </details>
  );
}

function Row({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-subhead font-medium text-text-primary">{title}</p>
        <p className="mt-0.5 text-footnote text-text-secondary">{detail}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
