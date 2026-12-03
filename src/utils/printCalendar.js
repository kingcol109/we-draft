// src/utils/printCalendar.js
//
// The printed We-Draft.com Draft Calendar (a wall calendar, sold in the
// store and printed by Lulu). Edited in Admin → Print → Calendar
// (components/AdminCalendar.jsx), drawn by components/print/CalendarPages.jsx.
//
// Lulu's calendar: US Letter landscape (11 × 8.5 in), wire-o bound along the
// 11 in edge, hung from the top. Drawn at 96 px/in with a 0.125 in bleed all
// round, so a page is 1080 × 840 px and prints at true size from
// @page { size: 11.25in 8.75in }. Nothing that matters goes in the top
// binding strip (holes + wire).
//
// Page order, as the calendar hangs open (the top page is the back of the
// sheet above, flipped up over the wire):
//   1 front cover · 2 Jan feature · 3 Jan grid · … · 24 Dec feature ·
//   25 Dec grid · 26 back cover
// Check it against Lulu's 12-month template; `rotateFeatures` turns the
// feature pages 180° in the PDF if Lulu wants the backs head-to-foot.
//
// Saved whole at config/printCalendar (admin write, public read).
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "./siteSnapshots";
import { classSnapshotRanks } from "./classRanks";
import { allEvents, eventsByDay, dayKey } from "./draftCalendar";
import { fetchEventYear, proDaySchedule } from "./events";
import { fmtHeight, fmtWeight } from "./printLayouts";

export const PX = 96;
export const CAL_BLEED = 0.125 * PX; // 12
export const CAL_TRIM_W = 11 * PX; // 1056
export const CAL_TRIM_H = 8.5 * PX; // 816
export const CAL_W = CAL_TRIM_W + CAL_BLEED * 2; // 1080
export const CAL_H = CAL_TRIM_H + CAL_BLEED * 2; // 840
export const CAL_PAGE = "11.25in 8.75in";
// Safe area inside the trim: the top holds the wire-o holes.
export const CAL_SAFE = { top: 0.6 * PX, side: 0.375 * PX, bottom: 0.375 * PX };

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Per-day notes the admin adds (the draft events come from
// utils/draftCalendar.js and the pro days from Admin → Events).
export const NOTE_COLORS = {
  season: { label: "College season", color: "#6d4bc4" },
  nfl: { label: "NFL", color: "#00305c" },
  recruiting: { label: "Recruiting", color: "#1e8449" },
  we: { label: "We-Draft.com", color: "#f6a21d" },
};

export const LULU_CALENDAR = "1100X0850.FC.PRE.WO.100CW200.GXX";

export const DEFAULT_CALENDAR = {
  year: 2027,
  title: "Draft Calendar",
  subtitle: "Twelve months of the 2027 draft class",
  months: MONTH_NAMES.map(() => ({ playerId: "", caption: "" })),
  notes: [], // [{ id, date: "YYYY-MM-DD", label, kind }]
  rotateFeatures: false,
  // Lulu's one calendar product (Lulu's spec sheet, lulu-print-api-spec-sheet.xlsx):
  // 11 × 8.5 in, full color premium, wire-o, 100# coated, gloss; 2–48 pages.
  luluPackage: LULU_CALENDAR,
};

export function normalizeCalendar(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const months = MONTH_NAMES.map((_, i) => ({
    playerId: String(r.months?.[i]?.playerId || ""),
    caption: String(r.months?.[i]?.caption || ""),
  }));
  const notes = (Array.isArray(r.notes) ? r.notes : [])
    .filter((n) => n && /^\d{4}-\d{2}-\d{2}$/.test(n.date) && String(n.label || "").trim())
    .map((n, i) => ({ id: String(n.id || `n${i}`), date: n.date, label: String(n.label).trim(), kind: NOTE_COLORS[n.kind] ? n.kind : "season" }));
  return {
    ...DEFAULT_CALENDAR,
    year: Number(r.year) || DEFAULT_CALENDAR.year,
    title: typeof r.title === "string" ? r.title : DEFAULT_CALENDAR.title,
    subtitle: typeof r.subtitle === "string" ? r.subtitle : DEFAULT_CALENDAR.subtitle,
    months,
    notes,
    rotateFeatures: !!r.rotateFeatures,
    luluPackage: String(r.luluPackage || LULU_CALENDAR),
  };
}

export async function loadCalendar() {
  const s = await getDoc(doc(db, "config", "printCalendar"));
  return normalizeCalendar(s.exists() ? s.data() : null);
}
export async function saveCalendar(cal) {
  const clean = JSON.parse(JSON.stringify(normalizeCalendar(cal)));
  await setDoc(doc(db, "config", "printCalendar"), { ...clean, updatedAt: new Date().toISOString() });
}

// The pages in print order.
export function calendarPages(cal) {
  const out = [{ key: "cover", kind: "cover", label: "Front cover" }];
  MONTH_NAMES.forEach((m, i) => {
    out.push({ key: `f${i}`, kind: "feature", month: i, label: `${m.slice(0, 3)} feature` });
    out.push({ key: `g${i}`, kind: "grid", month: i, label: `${m.slice(0, 3)} grid` });
  });
  out.push({ key: "back", kind: "back", label: "Back cover" });
  return out.map((p, i) => ({ ...p, n: i + 1 }));
}

// Weeks of a month: arrays of 7 Dates or nulls (Sunday first).
export function monthWeeks(year, month) {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const cells = Array(first.getDay()).fill(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Everything on the grid pages: draft events, the year's pro days (Admin →
// Events) and the admin's notes, as dayKey → [{ label, color, logo }].
export async function loadCalendarEvents(cal) {
  const data = await fetchEventYear(cal.year).catch(() => null);
  const pro = data ? proDaySchedule(data) : undefined;
  const byDay = eventsByDay(allEvents(pro));
  const TYPE_COLOR = {
    championship: "#b8860b", allstar: "#c0392b", practice: "#d35400", combine: "#0055a5",
    workout: "#0055a5", proday: "#1e8449", draft: "#00305c",
  };
  const LEGEND = {
    championship: "College football", allstar: "All-Star games", practice: "All-Star practices", combine: "Combine",
    workout: "Combine", proday: "Pro days", draft: "NFL Draft",
  };
  const out = {};
  Object.entries(byDay).forEach(([k, evs]) => {
    const pros = evs.filter((e) => e.type === "proday" && !e.generic);
    const rest = evs.filter((e) => !(e.type === "proday" && !e.generic));
    const items = rest.map((e) => ({ label: e.short || e.title, color: TYPE_COLOR[e.type] || "#0055a5", legend: LEGEND[e.type] || "", logo: e.logo || "", strong: e.type === "draft" }));
    if (pros.length === 1) items.push({ label: `${pros[0].school} Pro Day`, color: TYPE_COLOR.proday, legend: LEGEND.proday });
    else if (pros.length > 1) items.push({ label: `${pros.length} Pro Days`, color: TYPE_COLOR.proday, legend: LEGEND.proday, more: pros.map((e) => e.school) });
    out[k] = items;
  });
  cal.notes.forEach((n) => {
    (out[n.date] = out[n.date] || []).push({ label: n.label, color: NOTE_COLORS[n.kind]?.color || "#0055a5", legend: NOTE_COLORS[n.kind]?.label || "" });
  });
  return out;
}
export { dayKey };

// A featured prospect, lighter than the evaluation page's loader: photo,
// school colors/logo, and class ranks.
export async function loadCalendarPlayer(p) {
  const [photoSnap, schoolSnap, classSnap] = await Promise.all([
    getDoc(doc(db, "playerPhotos", p.id)).catch(() => null),
    p.School ? getDocs(query(collection(db, "schools"), where("School", "==", p.School))).catch(() => null) : null,
    p.Eligible && p.Position ? getSiteSnapshot(`class_${p.Eligible}_${p.Position}`).catch(() => null) : null,
  ]);
  const photo = photoSnap?.exists() ? photoSnap.data() : {};
  const s = schoolSnap && !schoolSnap.empty ? schoolSnap.docs[0].data() : {};
  const ranks = classSnap ? classSnapshotRanks(classSnap)[p.id] || null : null;
  return {
    id: p.id,
    first: p.First || "",
    last: p.Last || "",
    position: p.Position || "",
    school: p.School || "",
    mascot: s.Mascot || "",
    eligible: p.Eligible || "",
    headshot: photo.headshot?.url || "",
    jersey: photo.jersey != null ? String(photo.jersey).trim() : "",
    color1: s.Color1 || "#0055a5",
    color2: s.Color2 || "#f6a21d",
    logo: s.Logo1 || s.LogoDark || "",
    logoDark: s.LogoDark || s.Logo1 || "",
    height: fmtHeight(p.Height),
    weight: fmtWeight(p.Weight),
    hometown: p.Hometown || "",
    classRank: ranks?.classRank || null,
    positionRank: ranks?.positionRank || null,
  };
}
