// src/components/drafthouse/ui.js — NFL Drafthouse's admin controls' styles.
export const UI_BLUE = "#0055a5";
export const btn = (primary) => ({ border: `1px solid ${primary ? UI_BLUE : "#cfd7e3"}`, background: primary ? UI_BLUE : "#fff", color: primary ? "#fff" : "#1d2433", borderRadius: 8, padding: "6px 12px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
export const mini = { ...btn(false), padding: "2px 8px", fontSize: 12 };
export const head = { fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" };
export const box = { display: "grid", gap: 8, padding: 12, border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" };
