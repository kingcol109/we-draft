// src/components/portalSim/usePortalSim.js
//
// Runs one Portal Sim for pages/PortalSim.jsx — the engine state
// (utils/portalSim/engine.js) and the flow around it, like
// components/draftSim/useDraftSim.js does for the Draft Sim. Phases:
//   ready    team picked, nothing run yet — waits for start()
//   window   the user's turn, right away: retention offers (stage "nfl" /
//            "retain", the two opening windows — own team only) or portal
//            offers. `recap` holds what changed in the window before it (the
//            page shows it above the console while the user works)
//   simming  everyone else decides
//   done     the last window's closed
// stage = the engine's phase: ready | nfl | retain | window | done.
// feed: the analyst desk's posts (utils/portalSim/desk.js), newest first —
// built from what each step adds to the engine's log.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { wirePosts } from "../../utils/portalSim/wire";
import { countPortalSim } from "../../utils/portalSim/usage";
import {
  initPortalSim, openNflWindow, endNflWindow, endRetainWindow, endWindow,
  userOffer, retractOffer, userRetain, clearRetain, teamView, portalPlayers,
  toggleEval, boardCount, boardLimit, isEvalWindow, userRelease, openLivePortal, assignCoach, repeatStaff, moveOnBoard, boardInOrder, endMarket, staffSuggestions,
} from "../../utils/portalSim/engine";

// The feed is the Wire now (user, 2026-12-16: top activity around the
// country, utils/portalSim/wire.js) — the analyst desk (desk.js) stays off.
const DESK_LIVE = true;

export default function usePortalSim({ data, team, seed, live = false, frequency = "default", windows = 7 }) {
  const [state, setState] = useState(() => initPortalSim(data.pool, { config: data.config, tiers: data.tiers, factors: data.factors, targets: data.targets, interest: data.interest, userTeams: [team], seed, live, frequency, windows }));
  const [phase, setPhase] = useState("ready");
  const [recap, setRecap] = useState(null);
  const [error, setError] = useState("");
  const [feed, setFeed] = useState([]);
  const [cycle, setCycle] = useState(0); // the Wire's cycles so far (one ad each)
  const desk = useRef({ team, records: data.records, last: { id: null }, seq: 0 });
  // The Wire drips in (user, 2026-12-16: "make the wire feel like it is
  // scrolling"): a cycle's posts queue up and land one at a time on top,
  // oldest first, so the list scrolls down under them like a live feed. The
  // queue speeds up when it's long so it never falls far behind. A cycle
  // counts (its ad moves under its posts) once its first post lands.
  // It runs on its own: the next window never waits for it.
  const queue = useRef([]);
  const timer = useRef(null);
  const land = (list) => {
    if (!list.length) return;
    setFeed((f) => [...[...list].reverse(), ...f]);
    setCycle((c) => Math.max(c, ...list.map((p) => p.overall || 0)));
  };
  const drip = useCallback(() => {
    const next = queue.current.shift();
    if (!next) { timer.current = null; return; }
    land([next]);
    const wait = queue.current.length > 10 ? 220 : queue.current.length > 4 ? 380 : 550;
    timer.current = setTimeout(drip, wait);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const post = useCallback((s, events) => {
    if (!DESK_LIVE) return;
    const posts = wirePosts(s, events, desk.current);
    if (!posts.length) return;
    queue.current.push(...[...posts].reverse()); // display order is newest first
    // The cycle's ad lands last, on top, like one more post on the Wire
    // (user, 2026-12-16: part of the wire, not plastered on).
    const c = posts[0].overall;
    queue.current.push({ id: `wire-ad-${c}`, ad: c, overall: c });
    if (!timer.current) timer.current = setTimeout(drip, 300);
  }, [drip]);

  // Start: opening window 1 opens and the user can negotiate right away.
  // The real portal (user, 2026-11-18) skips both opening windows — the
  // real decisions are made — and opens on a recap of who left and why.
  const start = useCallback(() => {
    countPortalSim("started", team); // Admin → Portal Sim Stats (utils/portalSim/usage.js)
    if (live) {
      const r = openLivePortal(state);
      post(r.state, r.summary.events);
      setState(r.state);
      setRecap(r.summary);
      setPhase("window");
      return;
    }
    const next = openNflWindow(state);
    setState(next);
    post(next, next.log.slice(state.log.length));
    setRecap(null);
    setPhase("window");
  }, [state, post, live, team]);
  const apply = useCallback((r) => {
    if (r.error) { setError(r.error); return false; }
    setError("");
    if (r.committed) post(r.state, r.state.log.slice(state.log.length));
    setState(r.state);
    // "committed": the offer landed on the spot (engine userOffer).
    return r.committed ? "committed" : true;
  }, [state, post]);
  const offer = useCallback((pid, terms) => apply(userOffer(state, team, pid, terms)), [state, team, apply]);
  const retract = useCallback((pid) => setState((s) => retractOffer(s, team, pid)), [team]);
  // Your board (user, 2026-11-15): Contact — up to board.sizes[window] portal players
  // you're evaluating (engine toggleEval); interest builds from the day
  // they're on it. Kept on players after they sign, for Results.
  const toggleStar = useCallback((pid) => apply(toggleEval(state, team, pid)), [state, team, apply]);
  const starred = useMemo(() => new Set(Object.values(state.players).filter((p) => p.evals?.[team] != null).map((p) => p.id)), [state.players, team]);
  const board = useMemo(() => {
    // Signed board players keep their spot (engine boardCount).
    const count = boardCount(state, team);
    const max = boardLimit(state);
    return { count, limit: max, full: count >= max, evalPeriod: isEvalWindow(state) };
  }, [state, team]);
  const retain = useCallback((pid, terms) => apply(userRetain(state, team, pid, terms)), [state, team, apply]);
  // Your coaches (user, 2026-11-18): put one on a board player (null: off
  // him) — engine assignCoach. staff: { role: pid }; recs: your staff's
  // recommendations { pid: rec }.
  const assign = useCallback((role, pid) => apply(assignCoach(state, team, role, pid)), [state, team, apply]);
  const staff = state.teams[team]?.staff || {};
  const lastStaff = state.teams[team]?.lastStaff || null;
  const recs = state.recs?.[team] || {};
  // Coaches come home every window; this puts them back on last window's
  // players (still on your board).
  const repeat = useCallback(() => setState((s) => repeatStaff(s, team)), [team]);
  // Your board, in your order (a new contact goes last); move(pid, index).
  const boardList = useMemo(() => boardInOrder(state, team), [state, team]);
  const move = useCallback((pid, to) => setState((s) => moveOnBoard(s, team, pid, to)), [team]);
  // Where you stood with each board player as you ended the last window.
  const rankWas = state.rankWas?.[team] || {};
  // Your staff's full list: a few names at every position, always (engine
  // staffSuggestions) — { pos: [pid] }.
  const suggestions = useMemo(() => staffSuggestions(state, team), [state, team]);
  // Recommendations you passed on (the pick stays with him — just moved
  // to the bottom).
  const [passed, setPassed] = useState(() => new Set());
  const pass = useCallback((pid) => setPassed((prev) => { const n = new Set(prev); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; }), []);
  // Release one of yours into the portal (engine userRelease).
  const release = useCallback((pid) => apply(userRelease(state, team, pid)), [state, team, apply]);
  const unretain = useCallback((pid) => setState((s) => clearRetain(s, team, pid)), [team]);
  // End the window: "Simming" for a beat, then straight into the next window
  // with what changed in this one.
  const end = useCallback(() => {
    setPhase("simming");
    setTimeout(() => {
      const run = state.phase === "nfl" ? endNflWindow : state.phase === "retain" ? endRetainWindow : state.phase === "market" ? endMarket : endWindow;
      const r = run(state);
      const events = r.state.log.slice(state.log.length);
      if (run === endWindow) {
        events.push({ kind: "wrap", w: state.window, n: r.summary.commits.length, u: r.summary.unsigned.length, last: r.state.phase === "done" });
      }
      // The next window opens right away (user, 2026-12-16: "start next
      // session asap even if wire hasnt updated yet") — the Wire keeps
      // scrolling in behind it.
      post(r.state, events);
      setState(r.state);
      setRecap(r.summary);
      setPhase(r.state.phase === "done" ? "done" : "window");
    }, 500);
  }, [state, post]);
  const dismissRecap = useCallback(() => setRecap(null), []);
  // The player card (components/portalSim/PlayerCard.jsx) — which player's open.
  const [card, setCard] = useState(null);
  const openCard = useCallback((pid) => { setError(""); setCard(pid); }, []);
  const closeCard = useCallback(() => setCard(null), []);

  const view = useMemo(() => teamView(state, team), [state, team]);
  const portal = useMemo(() => portalPlayers(state), [state]);
  return { state, stage: state.phase, phase, recap, error, view, portal, feed, cycle, start, offer, retract, retain, unretain, release, assign, staff, lastStaff, repeat, recs, suggestions, passed, pass, boardList, move, rankWas, end, dismissRecap, starred, toggleStar, board, card, openCard, closeCard, clearError: () => setError("") };
}
