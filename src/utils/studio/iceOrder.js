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
// line go last ("Other"). Inside a group: Great → Good → Okay → Neutral (and
// unlabeled) → Bad → Very bad, then by date. Each group is a YouTube chapter.
import { LABELS } from "../film/data";

const norm = (x) => String(x || "").trim().toLowerCase();
export const OTHER = "Other";

// A line can start with a time — "0:00 Contact Balance", "1:39 Test" (user,
// 2026-11-29): a SECTION of the video from then on, on the timeline and in
// the chapters as written. Lines without one are trait groups only.
const TIME = /^\s*(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\s+/;

// The text → [{ label ("Vision & Patience"), traits: [normalized], at (seconds | null) }].
export function parseOrder(text) {
  return String(text || "").split(/\r?\n/).map((raw) => {
    const m = raw.match(TIME);
    const at = m ? (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
    const line = m ? raw.slice(m[0].length) : raw;
    const traits = line.split(/[+,&/]/).map(norm).filter(Boolean);
    if (!traits.length) return null;
    const label = line.split(/[+,&/]/).map((x) => x.trim()).filter(Boolean).join(" & ");
    return { label, traits, at };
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

// Plays → [{ key, label, plays }] in the video's order. manual: { groupKey: [ids] }
// — the admin's nudges inside a group (ids there go first, in that order).
export function groupPlays(plays, groups, manual = {}) {
  const out = groups.map((g, i) => ({ key: `g${i}:${g.traits.join("+")}`, label: g.label, plays: [] }));
  const other = { key: "other", label: OTHER, plays: [] };
  plays.forEach((p) => {
    const ts = (p.traits || []).map(norm);
    const i = groups.findIndex((g) => g.traits.some((t) => ts.includes(t)));
    (i >= 0 ? out[i] : other).plays.push(p);
  });
  const all = [...out, other].filter((g) => g.plays.length);
  all.forEach((g) => {
    const pos = Object.fromEntries((manual[g.key] || []).map((id, i) => [id, i]));
    g.plays.sort((a, b) => (pos[a.id] ?? 1e6) - (pos[b.id] ?? 1e6)
      || levelRank(a.label) - levelRank(b.label)
      || String(a.date).localeCompare(String(b.date)) || a.in - b.in);
  });
  return all;
}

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
