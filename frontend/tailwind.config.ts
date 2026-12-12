import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--bg-rgb) / <alpha-value>)",
        surface: "rgb(var(--surface-rgb) / <alpha-value>)",
        "surface-2": "rgb(var(--surface-2-rgb) / <alpha-value>)",
        ink: { DEFAULT: "rgb(var(--ink-rgb) / <alpha-value>)", 2: "rgb(var(--ink-2-rgb) / <alpha-value>)", 3: "rgb(var(--ink-3-rgb) / <alpha-value>)" },
        line: "rgb(var(--line-rgb) / <alpha-value>)",
        primary: { DEFAULT: "rgb(var(--primary-rgb) / <alpha-value>)", soft: "rgb(var(--primary-soft-rgb) / <alpha-value>)", ink: "rgb(var(--primary-ink-rgb) / <alpha-value>)" },
        accent: { DEFAULT: "rgb(var(--accent-rgb) / <alpha-value>)", soft: "rgb(var(--accent-soft-rgb) / <alpha-value>)" },
        data: "rgb(var(--data-rgb) / <alpha-value>)",
        good: { DEFAULT: "rgb(var(--good-rgb) / <alpha-value>)", ink: "rgb(var(--good-ink-rgb) / <alpha-value>)", soft: "rgb(var(--good-soft-rgb) / <alpha-value>)" },
        warn: { DEFAULT: "rgb(var(--warn-rgb) / <alpha-value>)", ink: "rgb(var(--warn-ink-rgb) / <alpha-value>)", soft: "rgb(var(--warn-soft-rgb) / <alpha-value>)" },
        bad: { DEFAULT: "rgb(var(--bad-rgb) / <alpha-value>)", ink: "rgb(var(--bad-ink-rgb) / <alpha-value>)", soft: "rgb(var(--bad-soft-rgb) / <alpha-value>)" },
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
        display: ["'Fraunces Variable'", "Georgia", "serif"],
      },
      fontSize: {
        "fluid-sm": "var(--fs-sm)",
        "fluid-base": "var(--fs-base)",
        "fluid-lg": "var(--fs-lg)",
        "fluid-xl": "var(--fs-xl)",
        "fluid-2xl": "var(--fs-2xl)",
        "fluid-3xl": "var(--fs-3xl)",
      },
      boxShadow: {
        e1: "0 1px 2px rgba(23,23,28,.06), 0 1px 1px rgba(23,23,28,.04)",
        e2: "0 6px 16px -6px rgba(23,23,28,.12), 0 2px 4px rgba(23,23,28,.05)",
        e3: "0 18px 40px -12px rgba(23,23,28,.22)",
      },
      borderRadius: { xl: "14px", "2xl": "20px" },
    },
  },
  plugins: [],
} satisfies Config;
