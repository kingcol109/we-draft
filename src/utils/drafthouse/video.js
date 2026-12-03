// src/utils/drafthouse/video.js
//
// NFL Drafthouse (user, 2026-12-03): the NFL team video — Intro, Team Needs,
// Draft Targets (talked on camera from a script, like the other packages),
// then the Mock Draft (the Draft Sim recorded live with the face cam, like
// Game Review records film). Pure data, no DOM — the package
// (components/drafthouse/*) draws and records.
//
//   Talk takes  face cam + mic, one per script part (Live Drop\{Team year}\NFL Drafthouse)
//   Mock takes  the sim's window + mic, and the face cam + mic
//               (Live Drop\{Team year}\NFL Drafthouse Mock); each take's log
//               holds the sim's moments (t = ms into the take): "snapshot"
//               (the picks made before the take began, and the pick on the
//               clock), then every "pick" / "clock" / "round" / "trade".
//   The video   the talk clips (in script order), then the mock clips.
//
// Times here are seconds on the video unless said otherwise.

export const SECTIONS = [
  { key: "intro", label: "Intro", chapter: "Intro" },
  { key: "needs", label: "Team Needs", chapter: "Team Needs" },
  { key: "targets", label: "Draft Targets", chapter: "Draft Targets" },
  { key: "mock", label: "Mock Draft", chapter: "The Mock Draft" },
];
export const TALK_SECTIONS = SECTIONS.filter((s) => s.key !== "mock");
export const targetPart = (id) => `t:${id}`;
export const partTarget = (part) => (String(part || "").startsWith("t:") ? String(part).slice(2) : null);

// The script's sections: Intro, Needs, then Targets with a box per player in the video.
export function scriptSegs(targets = []) {
  return TALK_SECTIONS.map((s) => (s.key === "targets"
    ? { key: s.key, label: s.label, parts: targets.map((p) => ({ id: targetPart(p.id), label: `${p.first} ${p.last}`.trim() })) }
    : { key: s.key, label: s.label }));
}

const len = (c) => Math.max(0, (c.out || 0) - (c.in || 0));
const r2 = (x) => Math.round(x * 100) / 100;

/** The clips on the video's clock: talk then mock → [{ ...clip, kind, start, end }]. */
export function lineUp(talk = [], mock = []) {
  let t = 0;
  const put = (c, kind) => { const x = { ...c, kind, start: t, end: t + len(c) }; t = x.end; return x; };
  const a = talk.map((c) => put(c, "talk"));
  const b = mock.map((c) => put(c, "mock"));
  return { clips: [...a, ...b], talkLen: a.length ? a[a.length - 1].end : 0, duration: t };
}

/** Each section's start / end on the video. partSeg: { partId: sectionKey }. */
export function sectionSpans(lined, partSeg = {}) {
  const starts = {};
  lined.clips.forEach((c) => {
    const k = c.kind === "mock" ? "mock" : partSeg[c.part] || null;
    if (k && starts[k] == null) starts[k] = c.start;
  });
  if (starts.intro == null && lined.clips.length) starts.intro = 0;
  const keys = SECTIONS.map((s) => s.key).filter((k) => starts[k] != null).sort((a, b) => starts[a] - starts[b]);
  return keys.map((k, i) => ({ key: k, a: starts[k], b: i + 1 < keys.length ? starts[keys[i + 1]] : lined.duration }));
}
export const sectionAt = (spans, t) => spans.find((s) => t >= s.a && t < s.b) || spans[spans.length - 1] || null;

/** A mock take's log moments on the video: [{ at, take, te (s into the take), type, ... }] — only the ones in a clip. */
export function mockMoments(lined, logs = {}) {
  const out = [];
  lined.clips.filter((c) => c.kind === "mock").forEach((c) => {
    const ev = logs[c.take]?.events || [];
    ev.forEach((e) => {
      const te = (e.t || 0) / 1000;
      if (te >= c.in && te < c.out) out.push({ ...e, at: r2(c.start + (te - c.in)), take: c.take, te });
    });
  });
  return out.sort((a, b) => a.at - b.at);
}

/** Every pick made by video time t (in the mock): the take's snapshot + its picks up to that moment.
 *  → [{ o, r, n, team, pid, name, pos, school, user }] */
export function picksBy(lined, logs, t) {
  const c = lined.clips.find((x) => x.kind === "mock" && t >= x.start && t < x.end)
    || [...lined.clips].reverse().find((x) => x.kind === "mock" && x.end <= t);
  if (!c) return [];
  const te = Math.min(c.out, c.in + (t - c.start));
  const ev = logs[c.take]?.events || [];
  const snap = ev.find((e) => e.type === "snapshot");
  const by = new Map((snap?.picks || []).map((p) => [p.o, p]));
  ev.forEach((e) => { if (e.type === "pick" && (e.t || 0) / 1000 <= te) by.set(e.o, e); });
  return [...by.values()].sort((a, b) => a.o - b.o);
}

/** The pick on the clock at video time t, per the log: { o, team, user } | null. */
export function clockBy(lined, logs, t) {
  const c = lined.clips.find((x) => x.kind === "mock" && t >= x.start && t < x.end);
  if (!c) return null;
  const te = c.in + (t - c.start);
  const ev = logs[c.take]?.events || [];
  let cur = ev.find((e) => e.type === "snapshot")?.clock || null;
  ev.forEach((e) => {
    if ((e.t || 0) / 1000 > te) return;
    if (e.type === "clock") cur = { o: e.o, team: e.team, user: !!e.user };
    if (e.type === "pick" && cur && e.o === cur.o) cur = { ...cur, made: true };
  });
  return cur;
}

let seq = 0;
const mid = (p) => `${p}${Date.now().toString(36)}${(seq += 1)}`;

/** The default markers from the mock takes' logs:
 *  clocks: [{ id, at, o }] — the user's pick on the clock ("the pick he's on" — the area above the mock);
 *  picks:  [{ id, at, o }] — the user's picks (the full-screen takeover). */
export function defaultMarkers(moments) {
  const clocks = [];
  const picks = [];
  moments.forEach((e) => {
    if (e.type === "clock" && e.user && !clocks.some((c) => c.o === e.o)) clocks.push({ id: mid("c"), at: e.at, o: e.o });
    if (e.type === "pick" && e.user && !picks.some((c) => c.o === e.o)) picks.push({ id: mid("p"), at: e.at, o: e.o });
  });
  return { clocks, picks };
}

/** The default focus moments: each target's first talk clip (his script box) → [{ id, at, dur, pid }]. */
export function defaultFocus(lined) {
  const out = [];
  lined.clips.forEach((c) => {
    const pid = c.kind === "talk" ? partTarget(c.part) : null;
    if (pid && !out.some((f) => f.pid === pid)) out.push({ id: mid("f"), at: r2(c.start), dur: r2(Math.max(3, c.end - c.start)), pid });
  });
  return out;
}

/** The user's picks as the logs know them: { [overall]: pick row } (the latest word on each). */
export function userPicks(logs = {}) {
  const out = {};
  Object.values(logs).forEach((log) => {
    const ev = log?.events || [];
    (ev.find((e) => e.type === "snapshot")?.picks || []).forEach((p) => { if (p.user) out[p.o] = p; });
    ev.forEach((e) => { if (e.type === "pick" && e.user) out[e.o] = e; });
  });
  return out;
}

// ── What's on screen at t ──
export const FOCUS_IN = 0.7; // the board → his graphic
export const FOCUS_OUT = 0.55;
export const MOCK_IN = 1.1; // the talk frame → the mock frame

/** The focus on at t: { f, u (0–1 in), v (0–1 out) } | null. */
export function focusAt(focus = [], t) {
  const f = [...focus].sort((a, b) => a.at - b.at).filter((x) => t >= x.at && t < x.at + x.dur).pop();
  if (!f) return null;
  const k = t - f.at;
  return { f, u: Math.min(1, k / FOCUS_IN), v: Math.max(0, Math.min(1, (k - (f.dur - FOCUS_OUT)) / FOCUS_OUT)) };
}

/** The pick takeover on at t: { m, k (seconds into it), dur } | null. */
export function takeoverAt(picks = [], t, dur = 6) {
  const m = [...picks].sort((a, b) => a.at - b.at).filter((x) => t >= x.at && t < x.at + (x.dur || dur)).pop();
  return m ? { m, k: t - m.at, dur: m.dur || dur } : null;
}

/** The pick he's on at t (the last clock marker at or before t): marker | null. */
export const clockMarkAt = (clocks = [], t) => [...clocks].sort((a, b) => a.at - b.at).filter((x) => x.at <= t).pop() || null;

// ── Chapters ──
const chClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Sections, each focused target and each of the user's picks — 10 s apart at least (YouTube's floor). */
export function chapterList(spans, { focus = [], picks = [], name = (x) => x, pickName = (x) => x } = {}) {
  const all = [
    ...spans.map((s, i) => ({ t: i === 0 ? 0 : s.a, label: SECTIONS.find((x) => x.key === s.key)?.chapter || s.key, rank: 0 })),
    ...focus.map((f) => ({ t: f.at, label: name(f.pid), rank: 1 })),
    ...picks.map((p) => ({ t: p.at, label: pickName(p.o), rank: 1 })),
  ].sort((a, b) => a.t - b.t || a.rank - b.rank);
  const out = [];
  all.forEach((c) => {
    const last = out[out.length - 1];
    if (!last) { out.push({ ...c, t: 0 }); return; }
    if (c.t - last.t >= 10) out.push(c);
    else if (c.rank < last.rank && out.length > 1) out[out.length - 1] = c;
  });
  return out;
}
export const chaptersText = (list) => list.map((c) => `${chClock(c.t)} ${c.label}`).join("\n");

// ── The progress bar (the other videos' — utils/video/progressBar.js) ──
// Its chapters are the sections after the intro (the bar is hidden in the
// intro, like the Wrap-Ups' cold open — a short intro's badge would sit on
// the next one's); the mock is the featured one unless picked.
export const BAR_ICONS = { needs: "vec:chart", targets: "vec:target", mock: "vec:football" };
export const barChapters = (spans) => spans.filter((s) => s.key !== "intro").map((s) => ({ t: s.a, id: s.key, label: SECTIONS.find((x) => x.key === s.key)?.label || s.key }));
/** bar: the stored { on, icons, featured } → what frame.js draws (st.bar), for these spans. */
export function barFor(spans, total, bar = {}, images = {}) {
  const chapters = barChapters(spans);
  const icons = Object.fromEntries(chapters.map((c) => [c.id, bar.icons?.[c.id] ?? BAR_ICONS[c.id]]).filter(([, v]) => v));
  const featured = chapters.some((c) => c.id === bar.featured) ? bar.featured : (chapters.find((c) => c.id === "mock") || chapters[chapters.length - 1])?.id || null;
  return { on: bar.on !== false, total, chapters, icons, featured, images };
}
