// src/utils/studio/iceOrder.js
//
// The Ice Cold Cut-Up's play order (components/studio/IceStudio.jsx; user,
// 2026-11-29): by trait, then by level. The admin writes the order down, one
// group a line — traits that go together on one line ("Vision + Patience"):
//
//   Vision + Patience
//   Contact balance
//   Pass pro
//
// A play goes in the first line any of its traits is on; plays matching no
// line go last ("Other"). Only Great / Good / Okay plays go by trait; Neutral,
// then Bad and Very bad, always go to Other (see groupPlays). Inside a
// group: Great → Good → Okay, then by date. Each group is a YouTube chapter.
import { LABELS } from "../film/data";

const norm = (x) => String(x || "").trim().toLowerCase();
export const OTHER = "Other";

// A line can start with a time — "0:00 Contact Balance", "1:39 Test" (user,
// 2026-11-29): a SECTION of the video from then on, on the timeline and in
// the chapters as written. Lines without one are trait groups only.
const TIME = /^\s*(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\s+/;

// A group can have its own name (user, 2026-12-01): "Big Plays = Vision +
// Patience". A name with nothing after the = is a bucket only plays moved by
// hand go in ("Highlights =").
function splitLine(raw) {
  const m = raw.match(TIME);
  const at = m ? (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
  let line = m ? raw.slice(m[0].length) : raw;
  const eq = line.indexOf("=");
  const name = eq >= 0 ? line.slice(0, eq).trim() : "";
  if (eq >= 0) line = line.slice(eq + 1);
  const traits = line.split(/[+,&/]/).map((x) => x.trim()).filter(Boolean);
  return { m, at, name, traits };
}

// The text → [{ label ("Vision & Patience" | its name), traits: [normalized], at (seconds | null), name }].
export function parseOrder(text) {
  return String(text || "").split(/\r?\n/).map((raw) => {
    const { at, name, traits } = splitLine(raw);
    if (!traits.length && !name) return null;
    return { label: name || traits.join(" & "), traits: traits.map(norm), at, name };
  }).filter(Boolean);
}

// The written sections (lines with a time), in time order: [{ label, start }]
// — the first from 0:00, ones past the end left off.
export function timedSections(parsed, duration = Infinity) {
  const t = parsed.filter((x) => x.at != null).sort((a, b) => a.at - b.at);
  return t.map((x, i) => ({ label: x.label, start: i === 0 ? 0 : x.at })).filter((x, i) => i === 0 || x.start < duration);
}

// The default: his traits, the ones on the most plays first (ties A–Z).
export function defaultOrder(plays) {
  const count = new Map();
  plays.forEach((p) => (p.traits || []).forEach((tr) => {
    const k = norm(tr);
    if (!k) return;
    const c = count.get(k) || { name: String(tr).trim(), n: 0 };
    c.n += 1;
    count.set(k, c);
  }));
  return [...count.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((c) => c.name).join("\n");
}

const levelRank = (label) => {
  const i = LABELS.indexOf(label);
  if (i >= 0) return i;
  return LABELS.indexOf("Neutral") + 0.5; // no level: with the neutral ones
};

// The levels (user, 2026-12-01): Great → Good → Okay make the video, in their
// trait groups. "Other" goes at the end, whatever the play's traits: every
// Neutral play, then every Bad / Very bad one (user, 2026-12-13). A play with
// no level, or a good play in no group, isn't shown. Other is a group like the
// rest: always listed (empty too), plays moved in/out/reordered by hand.
const HIDE = new Set([""]);
const TO_OTHER = new Set(["Neutral", "Bad", "Very bad"]);
export const HIDDEN = "Not shown";
// Keyed by its traits (a rename keeps its moved plays); a bucket by its name.
export const groupKey = (g) => (g.traits.length ? `t:${g.traits.join("+")}` : `n:${norm(g.name || g.label)}`);

// Plays → [{ key, label, plays, hidden? }] in the video's order (the hidden
// group last, not in the video). manual: { groupKey: [ids] } — the admin's
// order inside a group (ids there go first, in that order). assign:
// { playId: groupKey | "other" | "hidden" } — plays the admin moved by hand
// (a key no longer in the order falls back to the rules).
export function groupPlays(plays, groups, manual = {}, assign = {}) {
  const out = groups.map((g) => ({ key: groupKey(g), label: g.label, plays: [] }));
  const other = { key: "other", label: OTHER, plays: [] };
  const hidden = { key: "hidden", label: HIDDEN, plays: [], hidden: true };
  const byKey = Object.fromEntries([...out, other, hidden].map((g) => [g.key, g]));
  plays.forEach((p) => {
    const moved = byKey[assign[p.id]];
    if (moved) { moved.plays.push(p); return; }
    const lv = p.label || "";
    if (HIDE.has(lv)) { hidden.plays.push(p); return; }
    if (TO_OTHER.has(lv)) { other.plays.push(p); return; }
    const ts = (p.traits || []).map(norm);
    const i = groups.findIndex((g) => g.traits.some((t) => ts.includes(t)));
    // A good play in no group: not shown (Other is the Neutral + bad plays by default).
    (i >= 0 ? out[i] : hidden).plays.push(p);
  });
  // Other stays even when empty — somewhere to drop plays.
  const all = [...out, other, hidden].filter((g) => g === other || g.plays.length);
  all.forEach((g) => {
    const pos = Object.fromEntries((manual[g.key] || []).map((id, i) => [id, i]));
    g.plays.sort((a, b) => (pos[a.id] ?? 1e6) - (pos[b.id] ?? 1e6)
      || levelRank(a.label) - levelRank(b.label)
      || String(a.date).localeCompare(String(b.date)) || a.in - b.in);
  });
  return all;
}

// The order box as lines to edit by hand (combine, split, move traits, rename):
// [{ time: "1:39 " | "", name: "" | "Big Plays", traits: ["Vision", "Patience"] }] and back.
export function orderLines(text) {
  return String(text || "").split(/\r?\n/).map((raw) => {
    const { m, name, traits } = splitLine(raw);
    return { time: m ? `${m[0].trim()} ` : "", name, traits };
  }).filter((l) => l.traits.length || l.name);
}
export const writeLines = (lines) => lines.filter((l) => l.traits.length || l.name)
  .map((l) => `${l.time || ""}${l.name ? `${l.name} = ` : ""}${l.traits.join(" + ")}`.trimEnd()).join("\n");

// YouTube chapters: [{ label, start }] → "0:00 Vision & Patience\n…".
export function chaptersText(list) {
  const ts = (s) => {
    const x = Math.max(0, Math.floor(s));
    const h = Math.floor(x / 3600);
    const m = Math.floor((x % 3600) / 60);
    const sec = String(x % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  };
  return list.map((c, i) => `${ts(i === 0 ? 0 : c.start)} ${c.label}`).join("\n");
}
