// src/components/offseasonSim/useOffseasonSim.js
//
// The NFL Offseason Sim's run, for pages/OffseasonSim.jsx: loads the pool,
// starts a run, applies the user's moves (pure engine functions) and
// advances the phases — the Frenzy on a real-time clock.
import { useCallback, useEffect, useRef, useState } from "react";
import { loadOffseasonData } from "../../utils/offseasonSim/data";
import { initOffseason, endResign, endWindow } from "../../utils/offseasonSim/engine";
import { initFrenzy, tickFrenzy, finishFrenzy } from "../../utils/offseasonSim/frenzy";

export function useOffseasonSim() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [clockOn, setClockOn] = useState(false);
  const stateRef = useRef(null);
  stateRef.current = state;

  useEffect(() => {
    let live = true;
    loadOffseasonData().then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e.message || String(e)); });
    return () => { live = false; };
  }, []);

  const start = useCallback(({ team, mode, seed }) => {
    if (!data) return;
    setClockOn(false);
    setState(initOffseason(data, { user: team, mode, seed: seed || (Date.now() % 2147483647) }));
  }, [data]);
  const reset = useCallback(() => { setClockOn(false); setState(null); }, []);

  // A user move: fn(state, ...args) → state.
  const act = useCallback((fn, ...args) => setState((s) => (s ? fn(s, ...args) : s)), []);

  // The big steps take a moment — paint "Working…" first.
  const heavy = useCallback((fn) => {
    setBusy(true);
    setTimeout(() => {
      try { setState((s) => fn(s)); } finally { setBusy(false); }
    }, 30);
  }, []);
  const advance = useCallback(() => {
    const s = stateRef.current;
    if (!s || busy) return;
    if (s.phase === "resign") heavy((x) => { const n = endResign(x); return n.phase === "frenzy" ? initFrenzy(n) : n; });
    else if (s.phase === "fa") heavy(endWindow);
  }, [busy, heavy]);

  // The Frenzy clock.
  useEffect(() => {
    if (!clockOn || state?.phase !== "frenzy" || state.frenzy?.done) return undefined;
    const id = setInterval(() => setState((s) => (s?.frenzy && !s.frenzy.done ? tickFrenzy(s) : s)), state.cfg.frenzy.tickMs);
    return () => clearInterval(id);
  }, [clockOn, state?.phase, state?.frenzy?.done, state?.cfg]);
  useEffect(() => { if (state?.phase === "done") setClockOn(false); }, [state?.phase]);
  const simToEnd = useCallback(() => { setClockOn(false); heavy(finishFrenzy); }, [heavy]);

  return { data, error, state, busy, start, reset, act, advance, clockOn, setClockOn, simToEnd };
}
