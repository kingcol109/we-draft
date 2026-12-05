// src/components/print/printTheme.js — the colors of the print screens
// (My Binder, its board lists, the layout editor). Light everywhere they've
// always been (Profile → My Binder, Admin → Print); dark inside We-Draft+
// (the terminal's Print tab and print pop-up, components/terminal/
// PrintMenu.jsx) so they match it (user, 2026-12-05). The printed pages
// themselves never change.
import { createContext, useContext } from "react";

export const PRINT_LIGHT = {
  dark: false,
  accent: "#0055a5", accentInk: "#fff", // buttons, selected segments
  ink: "#0f1b2d", ink2: "#0b1a2e", // headings / names
  sub: "#667", sub2: "#556", faint: "#889", label: "#6b7686", muted: "#9aa3af",
  surface: "#fff", border: "#e6ebf2", border2: "#e3e8ef", soft: "#f6f8fb", softOn: "#f2f7fd", off: "#f7f8fa",
  inputBorder: "#d8e0ea", inputBg: "#fff", inputInk: "#0f1b2d", mini: "#c9d1dc",
  ok: "#15803d", bad: "#c0392b", shadow: "0 4px 16px rgba(15,27,45,.08)", font: "Arial, sans-serif",
};

// The Scouting Terminal's palette (components/terminal/theme.js T).
export const PRINT_DARK = {
  dark: true,
  accent: "#f6a21d", accentInk: "#111",
  ink: "#f2f4f8", ink2: "#f2f4f8",
  sub: "#9aa3b5", sub2: "#9aa3b5", faint: "#646d80", label: "#646d80", muted: "#646d80",
  surface: "#10141e", border: "rgba(255,255,255,0.07)", border2: "rgba(255,255,255,0.1)", soft: "#151a26", softOn: "rgba(246,162,29,0.12)", off: "#0d1119",
  inputBorder: "rgba(255,255,255,0.12)", inputBg: "#0a0d14", inputInk: "#f2f4f8", mini: "rgba(255,255,255,0.16)",
  ok: "#34c27a", bad: "#ef5350", shadow: "none", font: "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
};

export const PrintThemeContext = createContext(PRINT_LIGHT);
export const usePrintTheme = () => useContext(PrintThemeContext);
