// src/utils/draftSim/videoLog.js
//
// The Draft Sim's video log (user, 2026-11-30 — the NFL Drafthouse video
// package, first called "Pre FA Draft"). In video mode (components/draftSim/VideoMode.jsx) the admin
// screen-records themselves playing the sim. REC starts this log: a 3-2-1,
// then a full-frame gold SYNC flash that is the log's zero (t = 0). The
// studio lines the screen recording up on that flash. From then on, every
// screen flip, prospect card, click, pick, trade, offer and round change is
// written down with its time. The NFL Drafthouse studio uses the log to
// zoom in on the action, drop graphics on the real UI and cut the dead time
// between the user's picks. (NFL Drafthouse's ● Record Mock logs its takes
// with simEvents / logPicks too — components/drafthouse/MockRecorder.jsx.)
//
// Plain JS, no Firestore — VideoMode saves it (simVideoLogs/{id}).
//
// Log shape:
//   { v: 1, id, startedAt (ms, wall clock at the SYNC flash), endedAt,
//     frame: { w, h } (the video frame's layout size — click x / y are 0–1 of it),
//     config: { year, teams, rounds, seed, speed, cpuTrades, variance, board, mode },
//     events: [{ t (ms since SYNC), type, ...data }],
//     picks:  [{ o, r, n (pick in round), team, via?, pid, name, pos, school, user }] (at the end) }
// Event types:
//   phase   { phase }                       the sim's phase (clock, reveal, user, simming…)
//   round   { round }                       a new round's first pick is on the clock
//   clock   { o, team, user }               a pick is on the clock
//   pick    { o, r, team, pid, name, pos, school, user }
//   trade   { a, b, aGot: [overall], bGot: [overall], user }
//   offer   { team, overall, give: [overall] }   an offer to the user came in
//   tab     { tab }                         a console tab (draft, board, warroom, mypicks, roster, trades, desk)
//   card    { pid, name } / cardClose        a prospect card opened / closed
//   click   { x, y, label }                 a click in the frame (x / y 0–1)
//   mark    { label }                       a marker the user dropped (M key) — a moment to keep
//   rec     { state: "start" | "stop" }
import { createContext, useContext } from "react";

export const LOG_VERSION = 1;

export function createVideoLog({ config = {}, frame = { w: 1600, h: 900 } } = {}) {
  let startedAt = null;
  let endedAt = null;
  const events = [];
  const listeners = new Set();
  const id = `sim-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 8)}`;
  const log = {
    id,
    get recording() { return startedAt != null && endedAt == null; },
    get startedAt() { return startedAt; },
    get count() { return events.length; },
    start(now = Date.now()) {
      startedAt = now;
      endedAt = null;
      events.length = 0;
      events.push({ t: 0, type: "rec", state: "start" });
      listeners.forEach((f) => f());
    },
    stop(now = Date.now()) {
      if (startedAt == null || endedAt != null) return;
      events.push({ t: now - startedAt, type: "rec", state: "stop" });
      endedAt = now;
      listeners.forEach((f) => f());
    },
    // A no-op unless recording.
    add(type, data = {}, now = Date.now()) {
      if (startedAt == null || endedAt != null) return;
      events.push({ t: now - startedAt, type, ...data });
      listeners.forEach((f) => f());
    },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    toJSON(picks = []) {
      return { v: LOG_VERSION, id, startedAt, endedAt, frame, config, events: [...events], picks };
    },
  };
  return log;
}

// The picks as the log keeps them: every pick made, its player's basics.
export function logPicks(sim, userTeams = sim.userTeams || []) {
  return sim.picks.filter((p) => p.selection).map((p) => pickRow(sim, p, userTeams));
}
export function pickRow(sim, p, userTeams = sim.userTeams || []) {
  const pl = sim.byId[p.selection] || {};
  return {
    o: p.overall, r: p.round, n: p.inRound, team: p.owner, ...(p.via ? { via: p.via } : {}),
    pid: p.selection, name: [pl.First, pl.Last].filter(Boolean).join(" "), pos: pl.Position || "", school: pl.School || "",
    user: userTeams.includes(p.owner),
  };
}

// What changed between two sim states, as log events: picks made, trades,
// offers to the user, the pick on the clock and a new round.
export function simEvents(prev, next) {
  const out = [];
  if (!next) return out;
  const users = next.userTeams || [];
  next.picks.forEach((p, i) => {
    if (p.selection && !prev?.picks?.[i]?.selection) out.push({ type: "pick", ...pickRow(next, p, users) });
  });
  (next.trades || []).slice(prev?.trades?.length || 0).forEach((t) => {
    out.push({ type: "trade", a: t.a, b: t.b, aGot: (t.aGot || []).map((x) => x.overall), bGot: (t.bGot || []).map((x) => x.overall), user: users.includes(t.a) || users.includes(t.b) });
  });
  const had = new Set((prev?.offers || []).map(offerKey));
  (next.offers || []).filter((o) => !had.has(offerKey(o))).forEach((o) => {
    // An offer is always for the pick on the clock; give is overall numbers.
    out.push({ type: "offer", team: o.team, overall: next.picks[next.idx]?.overall ?? null, give: (o.give || []).map((x) => x.overall ?? x) });
  });
  const cur = next.picks[next.idx];
  const was = prev?.picks?.[prev.idx];
  if (cur && !next.done && (cur.overall !== was?.overall || cur.owner !== was?.owner)) {
    if (cur.round !== was?.round) out.push({ type: "round", round: cur.round });
    out.push({ type: "clock", o: cur.overall, team: cur.owner, user: users.includes(cur.owner) });
  }
  return out;
}
const offerKey = (o) => `${o.team}:${(o.give || []).map((x) => x.overall ?? x).join(",")}`;

// The log's context: the console's tabs and the prospect cards write to it
// (no-op when there's no log — every sim outside video mode).
export const VideoLogContext = createContext(null);
export const useVideoLog = () => useContext(VideoLogContext);
