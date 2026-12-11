import type { Config } from "tailwindcss";
import animatePlugin from "tailwindcss-animate";

/**
 * Design tokens live as CSS variables in app/globals.css (light and dark).
 * Every color here reads one of those variables, and opacity modifiers such as
 * `bg-negative/10` mix the variable with transparent, so they follow the theme.
 */
const token = (name: string) => ({ opacityValue }: { opacityValue?: string }) =>
  opacityValue === undefined || opacityValue === "1"
    ? `var(${name})`
    : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`;

const config: Config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./data/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        bg: {
          main: token("--bg-main"),
          secondary: token("--bg-secondary"),
          elevated: token("--bg-elevated")
        },
        text: {
          primary: token("--text-primary"),
          secondary: token("--text-secondary"),
          tertiary: token("--text-tertiary"),
          "on-accent": token("--text-on-accent")
        },
        border: {
          subtle: token("--border-subtle")
        },
        accent: {
          DEFAULT: token("--accent"),
          fill: token("--accent-fill"),
          blue: token("--accent-blue"),
          purple: token("--accent-purple"),
          pink: token("--accent-pink")
        },
        positive: {
          DEFAULT: token("--status-positive"),
          fill: token("--status-positive-fill"),
          soft: token("--status-positive-soft")
        },
        negative: {
          DEFAULT: token("--status-negative"),
          soft: token("--status-negative-soft")
        },
        chart: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [String(i), token(`--chart-${i}`)])),
        caution: {
          DEFAULT: token("--status-warning"),
          soft: token("--status-warning-soft")
        }
      } as never,
      fontFamily: {
        sans: ["var(--font-text)"],
        display: ["var(--font-display)"]
      },
      fontSize: {
        hero: ["3.5rem", { lineHeight: "1.05", letterSpacing: "-0.035em", fontWeight: "700" }],
        "large-title": ["2.125rem", { lineHeight: "1.1", letterSpacing: "-0.028em", fontWeight: "700" }],
        "title-1": ["1.75rem", { lineHeight: "1.15", letterSpacing: "-0.022em", fontWeight: "600" }],
        "title-2": ["1.375rem", { lineHeight: "1.2", letterSpacing: "-0.016em", fontWeight: "600" }],
        headline: ["1.0625rem", { lineHeight: "1.3", letterSpacing: "-0.008em", fontWeight: "600" }],
        body: ["1rem", { lineHeight: "1.5", letterSpacing: "-0.004em" }],
        subhead: ["0.9375rem", { lineHeight: "1.4" }],
        footnote: ["0.8125rem", { lineHeight: "1.4", letterSpacing: "0.002em" }],
        caption: ["0.75rem", { lineHeight: "1.3", letterSpacing: "0.01em" }]
      },
      boxShadow: {
        glow: "0 1px 2px rgba(0,0,0,0.05)", // neutral: no colored glow
        soft: "var(--card-shadow)",
        card: "var(--card-shadow)",
        e1: "var(--elevation-1)",
        e2: "var(--elevation-2)",
        e3: "var(--elevation-3)"
      },
      borderRadius: {
        xl: "1rem",
        "2xl": "1.25rem",
        chip: "var(--radius-chip)",
        input: "var(--radius-input)",
        tile: "var(--radius-tile)",
        card: "var(--radius-card)",
        sheet: "var(--radius-sheet)"
      },
      transitionTimingFunction: {
        out: "var(--ease-out)",
        "in-out": "var(--ease-in-out)",
        sheet: "var(--ease-sheet)"
      },
      transitionDuration: {
        press: "var(--dur-press)",
        pop: "var(--dur-pop)",
        page: "var(--dur-page)",
        sheet: "var(--dur-sheet)"
      },
      keyframes: {
        gradient: {
          "0%, 100%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" }
        },
        shimmer: {
          from: { backgroundPosition: "0% 0%" },
          to: { backgroundPosition: "-200% 0%" }
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" }
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" }
        },
        shake: {
          "0%, 100%": { transform: "translateX(0)" },
          "20%": { transform: "translateX(-8px)" },
          "40%": { transform: "translateX(8px)" },
          "60%": { transform: "translateX(-6px)" },
          "80%": { transform: "translateX(6px)" }
        },
        glitch: {
          "0%": { transform: "translate(0)" },
          "20%": { transform: "translate(-3px, 3px)" },
          "40%": { transform: "translate(-3px, -3px)" },
          "60%": { transform: "translate(3px, 3px)" },
          "80%": { transform: "translate(3px, -3px)" },
          "100%": { transform: "translate(0)" }
        },
        "shimmer-line": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(400%)" }
        }
      },
      animation: {
        gradient: "gradient 12s ease infinite",
        shimmer: "shimmer-line 2s ease-in-out infinite",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shake: "shake 0.4s ease-in-out",
        glitch: "glitch 0.2s ease-in-out"
      }
    }
  },
  plugins: [animatePlugin]
};

export default config;
