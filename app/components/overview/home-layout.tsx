"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  TrendingUp,
  CircleDollarSign,
  Eye,
  EyeOff,
  Landmark,
  ListOrdered,
  PieChart,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Target,
} from "lucide-react";
import { toast } from "sonner";
import { Modal } from "../money-ui";
import { Button } from "../ds";

const sections = {
  activity: ["Expenses & categories", ListOrdered],
  insights: ["Insights", Sparkles],
  accounts: ["Accounts", Landmark],
  budget: ["Monthly budget", PieChart],
  goals: ["Goals", Target],
  portfolio: ["Investments", TrendingUp],
  forecast: ["90-day forecast", CircleDollarSign],
  recurring: ["Recurring transactions", Repeat],
  charts: ["Charts and trends", BarChart3],
} as const;
type Id = keyof typeof sections;
type Layout = { order: Id[]; hidden: Id[] };
const defaults: Layout = { order: Object.keys(sections) as Id[], hidden: [] };

function readLayout(key: string): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (!Array.isArray(saved?.order) || !Array.isArray(saved.hidden)) return defaults;
    const order = new Set<Id>(saved.order.filter((id: Id) => defaults.order.includes(id)));
    defaults.order.forEach((id) => order.add(id));
    return { order: [...order], hidden: defaults.order.filter((id) => saved.hidden.includes(id)) };
  } catch {
    return defaults;
  }
}

export function useHomeLayout(demo: boolean) {
  const key = demo ? "demo-overview-layout" : "money-overview-layout";
  const [layout, setLayout] = useState(defaults);
  const [draft, setDraft] = useState<Layout | null>(null);
  useEffect(() => {
    setLayout(readLayout(key));
  }, [key]);

  function save() {
    if (!draft) return;
    try {
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {
      toast("Layout applied for this visit. Browser storage is unavailable.");
    }
    setLayout(draft);
    setDraft(null);
  }

  const list = useRef<HTMLOListElement>(null);
  const positions = useRef(new Map<Element, number>());
  useLayoutEffect(() => {
    for (const [row, before] of positions.current) {
      const shift = before - row.getBoundingClientRect().top;
      if (shift)
        row.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], {
          duration: 210,
          easing: "cubic-bezier(.2,.75,.25,1)",
        });
    }
    positions.current.clear();
  }, [draft]);

  function move(index: number, delta: number) {
    if (!draft) return;
    if (list.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const row of Array.from(list.current.children)) {
        positions.current.set(row, row.getBoundingClientRect().top);
        row.getAnimations().forEach((animation) => animation.cancel());
      }
    }
    const order = [...draft.order];
    const [item] = order.splice(index, 1);
    order.splice(index + delta, 0, item);
    setDraft({ ...draft, order });
  }

  const editor = (
    <>
      <button
        type="button"
        className="home-customize"
        aria-label="Customize overview"
        aria-haspopup="dialog"
        onClick={() => setDraft(layout)}
      >
        <SlidersHorizontal size={17} aria-hidden />
        <span>Customize</span>
      </button>
      <Modal open={!!draft} title="Customize overview" onClose={() => setDraft(null)}>
        {draft && (
          <>
            <p className="mb-3 text-sm text-text-secondary">
              Move or hide sections below your summary and alerts. Sections appear when they have
              data. Saved on this device.
            </p>
            <ol ref={list} className="home-order">
              {draft.order.map((id, i) => {
                const [name, Icon] = sections[id];
                const hidden = draft.hidden.includes(id);
                return (
                  <li key={id} data-hidden={hidden}>
                    <Icon size={17} aria-hidden />
                    <span>{name}</span>
                    <button
                      type="button"
                      aria-label={`Move ${name} up`}
                      disabled={!i}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${name} down`}
                      disabled={i === draft.order.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={`${hidden ? "Show" : "Hide"} ${name}`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          hidden: hidden
                            ? draft.hidden.filter((value) => value !== id)
                            : [...draft.hidden, id],
                        })
                      }
                    >
                      {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="home-save">
              <Button variant="ghost" onClick={() => setDraft(defaults)}>
                Reset
              </Button>
              <Button variant="accent" onClick={save}>
                Save layout
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );

  return {
    editor,
    render: (items: Record<Id, () => ReactNode>) =>
      layout.order.map((id) =>
        layout.hidden.includes(id) ? null : <Fragment key={id}>{items[id]()}</Fragment>
      ),
  };
}
