---
name: Money
description: Personal finance, calm and exact. Apple-grade type, true white and true black grounds, glass only on the chrome, spring motion.
colors:
  ground-light: "#f5f5f7"
  surface-light: "#ffffff"
  fill-light: "#f2f2f4"
  ink-light: "#1d1d1f"
  ink-secondary-light: "#6e6e73"
  ink-tertiary-light: "#86868b"
  accent-light: "#0066cc"
  positive-light: "#1a7f37"
  caution-light: "#b25000"
  negative-light: "#d70015"
  ground-dark: "#000000"
  surface-dark: "#1c1c1e"
  fill-dark: "#2c2c2e"
  ink-dark: "#f5f5f7"
  ink-secondary-dark: "#a1a1a6"
  ink-tertiary-dark: "#7c7c80"
  accent-dark: "#2997ff"
  positive-dark: "#30d158"
  caution-dark: "#ff9f0a"
  negative-dark: "#ff6961"
typography:
  hero:
    fontFamily: "-apple-system, SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  large-title:
    fontFamily: "-apple-system, SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.028em"
  title-1:
    fontFamily: "-apple-system, SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.022em"
  title-2:
    fontFamily: "-apple-system, SF Pro Display, Inter, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.016em"
  headline:
    fontFamily: "-apple-system, SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.008em"
  body:
    fontFamily: "-apple-system, SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.004em"
  subhead:
    fontFamily: "-apple-system, SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
  footnote:
    fontFamily: "-apple-system, SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.002em"
  caption:
    fontFamily: "-apple-system, SF Pro Text, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.01em"
rounded:
  chip: "8px"
  input: "12px"
  tile: "16px"
  card: "22px"
  sheet: "28px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "14": "56px"
  "20": "80px"
components:
  button-primary:
    backgroundColor: "{colors.ink-light}"
    textColor: "{colors.surface-light}"
    rounded: "{rounded.full}"
    height: "44px"
    padding: "0 20px"
  card:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.card}"
    padding: "24px"
  input:
    backgroundColor: "{colors.fill-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.input}"
    height: "48px"
---

# Money design system

The source of truth for tokens is `app/globals.css` (CSS variables, light and dark) and
`tailwind.config.ts` (Tailwind names for those variables). Motion tokens live in
`lib/design/motion.ts`. The approved redesign plan this system comes from:
https://claude.ai/artifact/HjDBBvvKPjnFDQ7SWohGGK

## Overview

Calm, precise, alive. Every screen opens with the one number you came for, large and exact,
then the context. Content is solid and quiet; navigation floats over it in glass. Color means
something. Motion explains change and never delays you.

Signature move: the living number. Headline amounts roll digit by digit when they change, and
scrubbing a chart drives the big number. Hiding balances blurs digits away.

## Colors

Use the semantic Tailwind names, never raw palette classes such as `text-red-400`.

| Role | Tailwind | Use |
|---|---|---|
| Ground | `bg-bg-main` | Page background |
| Surface | `bg-bg-secondary` | Cards, tables, dialogs |
| Fill | `bg-bg-elevated` | Inputs, rows, chips inside a surface |
| Ink | `text-text-primary` | Primary text, figures |
| Ink 2 | `text-text-secondary` | Labels, supporting text |
| Ink 3 | `text-text-tertiary` | Hints, timestamps, placeholders |
| Accent | `text-accent`, `bg-accent` | Links, focus, selected state, anything you can act on |
| Positive | `text-positive`, `bg-positive/10` | Gains, paid, income landed |
| Caution | `text-caution`, `bg-caution/10` | Due soon, needs review |
| Negative | `text-negative`, `bg-negative/10` | Overdue, over budget, losses, errors, destructive actions |

Opacity modifiers (`bg-accent/10`, `border-negative/30`) work on every token and follow the theme.
`accent-blue` and `accent-purple` are legacy aliases of `accent`; prefer `accent` in new code.
Status colors appear only when there is news. A normal expense amount is ink, not red.
Green is only for gains and income, never decoration; switches and progress use the accent.

## Typography

Font stack: the system font first (SF Pro on Apple devices, with optical sizes), then Inter
Variable (loaded with `next/font`, `--font-inter`), then `system-ui`. Tailwind: `font-sans`
(text) and `font-display` (20px and up).

Scale (Tailwind `text-*`): `hero`, `large-title`, `title-1`, `title-2`, `headline`, `body`,
`subhead`, `footnote`, `caption`. Each carries its own line height and tracking: tighter as
size grows, slightly open below 14px. Nothing smaller than 12px. Money figures always use
`tabular-nums`.

## Layout

4pt grid; spacing tokens `--space-1` to `--space-20` (4 to 80px). Cards pad 20px on phones,
24 to 28px on desktop. Sections sit 40px apart on desktop, 28px on phones. Reading blocks cap
at 70 characters. Content max width 1400px.

On phones a table row becomes a `PhoneRow`: name and amount, one quiet line, and the whole row opens
the record. Delete and other actions live in that dialog, and `confirmAction` asks before removing.
Secondary Overview sections fold with `PhoneCollapse`. Records that are cards on desktop
(accounts) list as `RowContent` rows on phones, with details and actions in a sheet. List filters fold
behind a button (`SectionFilters`), and the toolbar takes over the page title once it scrolls away.

## Elevation & Depth

Three levels: `shadow-e1` (cards), `shadow-e2` (hover, popovers), `shadow-e3` (sheets and
dialogs, with a scrim). In dark mode elevation is a hairline ring plus a deep drop. Hover never
moves a card; it only deepens the shadow.

Materials: `--material-chrome` and `--material-thick` with `backdrop-filter: var(--material-blur)`
are for chrome only (sidebar, toolbar, phone tab bar, sheets, menus, command palette). Never
put content on glass and never stack glass on glass. Under `prefers-reduced-transparency` the
materials turn solid.

## Shapes

Concentric corners: an inner radius equals the outer radius minus the padding between them.
Tokens: `rounded-chip` 8, `rounded-input` 12, `rounded-tile` 16, `rounded-card` 22,
`rounded-sheet` 28, `rounded-full` for buttons and pills.

## Motion

Library: Motion (`motion/react`). Tokens in `lib/design/motion.ts`, CSS mirrors as
`--ease-out`, `--ease-in-out`, `--ease-sheet`, `--dur-press`, `--dur-pop`, `--dur-page`,
`--dur-sheet` (Tailwind `ease-out`, `ease-sheet`, `duration-pop`, and so on).

- Springs with `bounce: 0` by default; `spring.flick` (bounce 0.18) only after a drag release.
- Animate only transform, opacity, and filter.
- Exits run at about 70% of the enter time.
- Things grow from their origin (menus from their button, sheets from the edge). Enters start at
  scale 0.94 or higher, never 0.
- No decorative motion on keyboard actions. Lists stagger 35ms, first 8 items, first load only.
- Every animation is interruptible.
- Reduced motion: the in-app setting is Match system (default), On, or Off. The provider sets
  `data-motion="full"` or `"reduce"` on `<html>`; CSS and `MotionConfig` follow it.

## Components

The kit lives in `app/components/ds` and is exported from `app/components/ds/index.ts`.
Every component is shown live, in both themes, at `/design` (not linked from the app).

| Need | Use |
|---|---|
| Actions | `Button` (primary, accent, secondary, ghost, destructive, link; sm, md, lg; `loading`), `IconButton` (needs `label`) |
| One choice from a few | `SegmentedControl` (sliding thumb, arrow keys) |
| Filters | `Chip` (`selected`) |
| Status | `Badge` (neutral, accent, positive, caution, negative; `dot`) |
| Forms | `Field` wrapping `Input`, `Select`, `Textarea`, `AmountInput`; `Switch` |
| Cards and lists | `Surface`, `SectionHeader`, `List` + `ListRow`, `StatTile` |
| Money | `Money` (rolling digits, privacy blur, US$ and CA$ labels) |
| Overlays | `AdaptiveDialog` for forms (sheet on phones, dialog on desktop), `Dialog`, `Sheet`, `Menu` |
| Toasts | `toast` from `sonner`; the app-wide `Toaster` is styled glass. Add an Undo action after deletes. |
| Loading and empty | `Skeleton`, `EmptyState`, `Notice` |
| Charts | `TrendChart` (scrub, draw-in), and for Recharts `chartAxis`, `chartGrid`, `chartColor(i)`, `ChartTooltip` |
| Entrance | `Stagger` (first mount only) |

## Do's and Don'ts

- Do lead each screen with one large figure. Don't repeat a headline-size value.
- Do use semantic color tokens. Don't add raw palette classes or hex values in components.
- Do keep 44px touch targets and 16px inputs on phones.
- Don't nest cards inside cards; use a fill (`bg-bg-elevated`) for inner groups.
- Don't use gradients as decoration, emoji as icons, or text below 12px.
