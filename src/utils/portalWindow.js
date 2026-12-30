// src/utils/portalWindow.js
//
// The transfer window as the /portal headers show it: whether it's open and
// what's next (utils/draftCalendar.js portal-open / portal-close — the same
// days /events shows). Plus the one height those headers share (user,
// 2026-12-30: the same size on every /portal page).
import { DRAFT_EVENTS, parseDay } from "./draftCalendar";

export const HERO_H = { desktop: 104, phone: 116 };
const DAY_MS = 86400000;

// The window as of today, or null when its days aren't set.
export function portalWindow() {
  const open = DRAFT_EVENTS.find((e) => e.id === "portal-open");
  const close = DRAFT_EVENTS.find((e) => e.id === "portal-close");
  if (!open || !close) return null;
  const opens = parseDay(open.date), closes = parseDay(close.date);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = (d) => Math.round((d - today) / DAY_MS);
  const state = today < opens ? "before" : today <= closes ? "open" : "closed";
  const status = state === "before" ? `Opens in ${days(opens)} day${days(opens) === 1 ? "" : "s"}`
    : state === "open" ? (days(closes) ? `Open now · ${days(closes)} day${days(closes) === 1 ? "" : "s"} left` : "Open now · last day")
      : "Window closed";
  return { state, status, opens, closes };
}
