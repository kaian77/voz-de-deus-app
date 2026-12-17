import type { Config } from "tailwindcss";

// Tema só do app Passeios para Cães (/passeios), ligado por @config em src/dogwalk/index.css
export default {
  content: ["./passeios.html", "./src/dogwalk/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        sol: { DEFAULT: "#F4B942", claro: "#FDEFC9", escuro: "#B9850F" },
        teal: { DEFAULT: "#16697A", claro: "#DCEDF0", escuro: "#0D4550" },
        creme: "#FAF7F0",
        folha: { DEFAULT: "#4E9A2F", claro: "#E3F1DA" },
        tinta: "#1E2B2F",
      },
      fontFamily: {
        titulo: ['"Baloo 2"', "system-ui", "sans-serif"],
        corpo: ["Nunito", "system-ui", "sans-serif"],
      },
      boxShadow: { card: "0 2px 12px rgba(22,105,122,.08), 0 1px 2px rgba(30,43,47,.05)" },
    },
  },
  plugins: [],
} satisfies Config;
