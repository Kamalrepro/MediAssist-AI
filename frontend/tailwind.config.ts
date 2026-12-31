import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}", "./demo/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#eef5ff", 100: "#d9e8ff", 200: "#b3d0ff", 300: "#8bb8ff", 500: "#2f6fe4", 600: "#1f5bd0", 700: "#1a4bb0", 800: "#173f92", 900: "#142f6b", 950: "#0d1f47" },
        ink: { DEFAULT: "#111c33", soft: "#4a5670", faint: "#78849c" },
        line: "#dde5f2",
        sky: { 50: "#f4f8ff" },
        emergency: { DEFAULT: "#b3141f", bg: "#fdecee" },
        urgent: { DEFAULT: "#a24a00", bg: "#fff3e6" },
        routine: { DEFAULT: "#1a4bb0", bg: "#eaf1ff" },
        info: { DEFAULT: "#3d5a80", bg: "#eef2f8" },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ["Literata", "Georgia", "serif"],
      },
      borderRadius: { xl: "14px", "2xl": "20px" },
      boxShadow: { card: "0 1px 2px rgba(17,28,60,.05), 0 6px 24px -8px rgba(17,28,60,.10)", lift: "0 2px 4px rgba(17,28,60,.06), 0 18px 40px -12px rgba(26,75,176,.28)" },
    },
  },
  plugins: [],
} satisfies Config;
