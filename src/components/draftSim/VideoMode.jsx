// src/components/draftSim/VideoMode.jsx
//
// The Draft Sim's video mode (admin only, desktop — user, 2026-11-30, for
// the NFL Drafthouse video package — first called "Pre FA Draft", renamed
// 2026-12-03). It's the real sim, made ready for the camera:
//   • a 1600×900 frame scaled to fill the window (letterboxed), so type
//     reads bigger on a 1080p recording, over the user's team's colors and
//     logo. No navbar, ads or footer — it covers the page.
//   • a slim band across the top: the team's logo, "NFL DRAFTHOUSE", the year.
//   (The NFL Drafthouse package records the mock itself now — Admin → Videos →
//   Packages → NFL Drafthouse → ● Record Mock; this mode stays for OBS-style
//   screen recordings with a log.)
//   • the same sim inside, every screen and control as normal — flip
//     around and play.
//   • REC: start the screen recorder first, then REC. A 3-2-1 countdown,
//     then a gold SYNC flash = the log's zero (utils/draftSim/videoLog.js).
//     From then on the sim's picks, trades, offers, rounds, screen flips,
//     prospect cards and clicks are logged. M drops a marker (a moment to
//     keep). The controls hide while recording — move to the top-right
//     corner for Stop. The log saves itself every 30 s, on Stop and when
//     the page closes: simVideoLogs/{id} (admin-only rules), else this
//     browser (localStorage), and Download hands over the JSON either way.
//
// Creators get it too (user, 2026-12-10 — utils/creators.js): the same
// frame with their @ in the band (set on the setup screen) and a year's
// "MOCK DRAFT" instead of NFL DRAFTHOUSE; no REC / log (that's the admin's
// studio) — the controls stay out of the shot, in the top-right corner on
// hover. Everyone: a pick takeover (PickTakeover.jsx) when the user's team
// picks, on by default, switchable in the controls.
//
// It stays mounted from the draft through the results (DraftSim.jsx LiveSim
// wraps both), so the log keeps running while the user talks over the
// final haul.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";
import { VideoLogContext, logPicks, simEvents } from "../../utils/draftSim/videoLog";
import { teamNamer } from "../../utils/draftSim/data";
import { accentOf } from "../../utils/drafthouse/colors";
import PickTakeover from "./PickTakeover";
import { setStageAdFree } from "../../ads/bodyClasses";
import WdLogo from "../../assets/Logo2.png";

export const VIDEO_FRAME = { w: 1600, h: 900 };
const BAND = 46;
const GOLD = "#f6a21d";
const PREF_KEY = "wd.sim.video";
const TAKEOVER_KEY = "wd.sim.videoTakeover";
const LOCAL_KEY = "wd.sim.videoLogs";
const AUTOSAVE_MS = 30000;

// The video-mode switch, kept in this browser: "admin" (the NFL Drafthouse
// frame with REC — admins only), "creator" (Creator Sim: the frame with the
// @, no REC — creators, and admins seeing exactly what creators see) or
// "off". Creators start in Creator Sim (user, 2026-12-10) until they turn
// it off. ?video=1 / ?video=creator / ?video=0 in the URL sets it too.
// (Older saves: "1" = admin, "0" = off.)
export function readVideoMode({ admin = false, creator = false } = {}) {
  if (!admin && !creator) return "off";
  let v = null;
  try {
    const q = new URLSearchParams(window.location.search).get("video");
    if (q === "1" || q === "0" || q === "creator" || q === "admin") localStorage.setItem(PREF_KEY, q);
    v = localStorage.getItem(PREF_KEY);
  } catch { /* private window */ }
  if (v === "1") v = "admin";
  if (v === "0") v = "off";
  if (admin) return v === "admin" || v === "creator" ? v : "off";
  return v === "off" ? "off" : "creator";
}
export function writeVideoMode(mode) {
  try { localStorage.setItem(PREF_KEY, mode === "admin" || mode === "creator" ? mode : "off"); } catch { /* private window */ }
}

const readTakeover = () => { try { return localStorage.getItem(TAKEOVER_KEY) !== "0"; } catch { return true; } };

// Firestore won't take undefined — JSON drops it.
const clean = (x) => JSON.parse(JSON.stringify(x));
export async function saveVideoLog(json) {
  const body = clean(json);
  try {
    await setDoc(doc(db, "simVideoLogs", body.id), { ...body, savedAt: Date.now() });
    return "cloud";
  } catch (e) {
    console.error("Video log save error:", e);
    try {
      const all = JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}");
      all[body.id] = body;
      localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
      return "local";
    } catch { return "failed"; }
  }
}
function download(json) {
  const blob = new Blob([JSON.stringify(clean(json), null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${json.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const typing = (t) => t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

// The window's scale for the frame (it fills the window, letterboxed).
function useFit() {
  const [z, setZ] = useState(1);
  useLayoutEffect(() => {
    const read = () => setZ(Math.min(window.innerWidth / VIDEO_FRAME.w, window.innerHeight / VIDEO_FRAME.h));
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return z;
}

// log: the run's video log (createVideoLog, made by LiveSim); s / data: the
// sim (useDraftSim) and its data; team: the team the video's about.
// creator: Creator Sim (a creator, or an admin seeing it as one) — no REC, their @ in the band.
export default function VideoStage({ log, s, data, team, year, onExit, creator = false, username = "", children }) {
  const z = useFit();
  // No ads over a recording, Creator Sim included (user, 2026-12-23).
  useEffect(() => { setStageAdFree(true); return () => setStageAdFree(false); }, []);
  const brand = data.branding?.[team] || {};
  const c1 = brand.Color1 || "#0b2a55";
  const c2 = accentOf({ c1, c2: brand.Color2 || GOLD }); // readable on the dark frame (utils/drafthouse/colors.js)
  const logo = brand.LogoDark || brand.Logo1 || "";
  const name = teamNamer(data.branding || {}).teamName(team) || team || "";
  const boxRef = useRef(null);

  // Re-render on log changes (the controls' count / time).
  const [, bump] = useState(0);
  useEffect(() => log.subscribe(() => bump((n) => n + 1)), [log]);

  // The creator's We-Draft username, in the band and on takeovers (user, 2026-12-10 — not a social @).
  const handle = String(username || "").trim();
  // Pick takeovers: the user's team's pick fills the frame (PickTakeover.jsx).
  const [takeOn, setTakeOn] = useState(readTakeover);
  const [take, setTake] = useState(null);
  const takeOnRef = useRef(takeOn);
  takeOnRef.current = takeOn;

  // The sim → log: picks, trades, offers, the clock, rounds, the phase.
  const prevSim = useRef(s.sim);
  useEffect(() => {
    const events = simEvents(prevSim.current, s.sim);
    events.forEach(({ type, ...e }) => log.add(type, e));
    // The newest of the user's picks just made → its takeover.
    // Only a pick made on its own: a sim-ahead (Skip To: round / end) drops
    // many picks at once and shows none of them (user, 2026-12-10).
    const picks = events.filter((e) => e.type === "pick");
    const mine = picks.length === 1 && picks[0].user ? picks[0] : null;
    if (mine && takeOnRef.current) {
      const pl = s.sim.byId?.[mine.pid] || {};
      setTake({ id: pl.id || mine.pid, first: pl.First || "", last: pl.Last || "", pos: pl.Position || mine.pos, school: pl.School || mine.school, logo: pl.logoDark || pl.logo, pick: mine.o, round: mine.r, team: mine.team, year, rank: pl.rank, height: pl.height, weight: pl.weight });
    }
    prevSim.current = s.sim;
  }, [s.sim, log]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { log.add("phase", { phase: s.phase }); }, [s.phase, log]);

  // Clicks in the frame: where (0–1 of the frame) and on what.
  const onClickCapture = (e) => {
    if (!log.recording || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const el = e.target.closest?.("button, a, [role=tab], [role=button], input, select") || e.target;
    const label = (el.getAttribute?.("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 48);
    log.add("click", { x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4), label });
  };

  // REC: 3-2-1, then the SYNC flash (the log's zero).
  const [count, setCount] = useState(null);
  const [flash, setFlash] = useState(false);
  const [saved, setSaved] = useState("");
  const timers = useRef([]);
  const after = (ms, f) => timers.current.push(setTimeout(f, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const rec = () => {
    setCount(3);
    after(1000, () => setCount(2));
    after(2000, () => setCount(1));
    after(3000, () => { setCount(null); setFlash(true); log.start(); after(400, () => setFlash(false)); });
  };
  // The latest sim (autosave and the way out run from old closures).
  const simRef = useRef(s.sim);
  simRef.current = s.sim;
  const json = () => log.toJSON(logPicks(simRef.current));
  const save = async () => { const where = await saveVideoLog(json()); setSaved(where === "cloud" ? "Saved" : where === "local" ? "Saved in this browser (cloud refused)" : "Couldn't save — Download it"); };
  const stop = async () => { log.stop(); await save(); };

  // Autosave while recording; stop + save on the way out (page closing too).
  useEffect(() => {
    const t = setInterval(() => { if (log.recording) saveVideoLog(json()); }, AUTOSAVE_MS);
    const bye = () => { if (log.recording) { log.stop(); saveVideoLog(json()); } };
    window.addEventListener("beforeunload", bye);
    return () => { clearInterval(t); window.removeEventListener("beforeunload", bye); bye(); };
  }, [log]); // eslint-disable-line react-hooks/exhaustive-deps

  // M: a marker.
  const [marks, setMarks] = useState(0);
  useEffect(() => {
    const k = (e) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === "m" || e.key === "M") && log.recording) { log.add("mark", { label: `Mark ${marks + 1}` }); setMarks((n) => n + 1); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [log, marks]);

  // The elapsed time, ticking while recording.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!log.recording) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [log.recording]); // eslint-disable-line react-hooks/exhaustive-deps

  const recording = log.recording;
  const done = log.startedAt != null && !recording;
  const [hover, setHover] = useState(false);
  // Creators: the controls show for a few seconds, then only on hover (top right) — out of the shot.
  const [intro, setIntro] = useState(true);
  useEffect(() => { const t = setTimeout(() => setIntro(false), 6000); return () => clearTimeout(t); }, []);
  const showControls = creator ? hover || intro : !recording || hover;
  const toggleTake = () => { const v = !takeOn; setTakeOn(v); try { localStorage.setItem(TAKEOVER_KEY, v ? "1" : "0"); } catch { /* private */ } };
  const btn = (bg, fg = "#fff") => ({ border: "none", borderRadius: 999, padding: "8px 14px", background: bg, color: fg, fontFamily: "'Arial Black', Arial, sans-serif", fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", cursor: "pointer", whiteSpace: "nowrap" });

  return (
    <VideoLogContext.Provider value={log}>
      <div style={{
        position: "fixed", inset: 0, zIndex: 15000, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
        background: `radial-gradient(1400px 800px at 20% 0%, ${c1} 0%, #050a14 70%), #050a14`,
      }}>
        {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: "-6vw", bottom: "-10vh", width: "62vh", height: "62vh", objectFit: "contain", opacity: 0.07, pointerEvents: "none" }} />}
        <div ref={boxRef} onClickCapture={onClickCapture} style={{ zoom: z, width: VIDEO_FRAME.w, height: VIDEO_FRAME.h, position: "relative", display: "flex", flexDirection: "column", fontFamily: "'Arial Black', Arial, sans-serif" }}>
          {/* The band */}
          <div style={{ height: BAND, flexShrink: 0, display: "flex", alignItems: "center", gap: 12, padding: "0 18px", background: `linear-gradient(90deg, ${c1} 0%, ${c1} 55%, ${c2} 140%)`, borderBottom: `3px solid ${c2}`, color: "#fff" }}>
            <img src={WdLogo} alt="We-Draft.com" style={{ height: 24, width: "auto", marginRight: 6 }} />
            <span style={{ width: 1, height: 26, background: "rgba(255,255,255,0.35)", marginRight: 4 }} />
            {logo && <img src={logo} alt="" style={{ width: 32, height: 32, objectFit: "contain" }} />}
            <span style={{ fontSize: 20, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase" }}>{name}</span>
            <span style={{ fontSize: 13, fontWeight: 900, letterSpacing: "0.22em", color: "#fff", background: "rgba(0,0,0,0.3)", border: `1px solid ${c2}`, padding: "3px 10px", borderRadius: 6 }}>{creator ? `${year} MOCK DRAFT` : `NFL DRAFTHOUSE · ${year}`}</span>
            {handle && <span style={{ marginLeft: "auto", fontSize: 18, fontWeight: 900, letterSpacing: "0.04em", color: "#fff" }}>{handle}</span>}
            {!handle && <span style={{ marginLeft: "auto", fontSize: 13, fontWeight: 900, letterSpacing: "0.08em", opacity: 0.9 }}>We-Draft.com/draftsim</span>}
          </div>
          <div style={{ flex: 1, minHeight: 0, padding: 12, background: "rgba(5,10,20,0.55)" }}>{children}</div>
          {take && <PickTakeover key={`${take.pick}-${take.id}`} frame={VIDEO_FRAME} card={take} brand={data.branding?.[take.team] || {}} c2={accentOf({ c1: data.branding?.[take.team]?.Color1 || c1, c2: data.branding?.[take.team]?.Color2 || GOLD })} username={handle} onDone={() => setTake(null)} />}
        </div>

        {/* Controls: before REC, and on hover in the top-right corner while recording. */}
        <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
          style={{ position: "fixed", top: 0, right: 0, zIndex: 30000, padding: 10, minWidth: 140, minHeight: 60, display: "flex", justifyContent: "flex-end" }}>
          {showControls && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "rgba(5,10,20,0.92)", border: "1px solid #24324d", borderRadius: 14, padding: "8px 10px", color: "#c9d4e5", fontFamily: "Arial, sans-serif", fontSize: 12, fontWeight: 700, boxShadow: "0 8px 24px rgba(0,0,0,0.4)" }}>
              {creator ? (
                <>
                  <span style={{ maxWidth: 300, lineHeight: 1.3 }}>🎬 Video mode — F11 for full screen, then start OBS or your recorder. These controls hide; hover this corner to bring them back.</span>
                  <button onClick={toggleTake} style={btn(takeOn ? GOLD : "#1f2b42", takeOn ? "#111" : "#fff")}>{takeOn ? "Pick takeover: On" : "Pick takeover: Off"}</button>
                  <button onClick={onExit} style={btn("transparent", "#8b9bb4")}>Exit</button>
                </>
              ) : recording ? (
                <>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: "#e5383b", boxShadow: "0 0 8px #e5383b" }} />
                  <span style={{ fontWeight: 900, color: "#fff" }}>{clock(Date.now() - log.startedAt)}</span>
                  <span>{log.count} events · {marks} marks (M)</span>
                  <button onClick={stop} style={btn("#e5383b")}>■ STOP & SAVE</button>
                </>
              ) : (
                <>
                  <span style={{ maxWidth: 300, lineHeight: 1.3 }}>{done ? (saved || "Stopped.") : "🎬 Video mode — F11 for full screen, start your screen recorder, then REC."}</span>
                  {done && <button onClick={() => download(json())} style={btn("#1f2b42")}>Download log</button>}
                  <button onClick={toggleTake} style={btn(takeOn ? GOLD : "#1f2b42", takeOn ? "#111" : "#fff")}>{takeOn ? "Takeover: On" : "Takeover: Off"}</button>
                  <button onClick={rec} disabled={count != null} style={btn("#e5383b")}>● {done ? "REC AGAIN" : "REC"}</button>
                  <button onClick={onExit} style={btn("transparent", "#8b9bb4")}>Exit</button>
                </>
              )}
            </div>
          )}
        </div>

        {count != null && (
          <div style={{ position: "fixed", inset: 0, zIndex: 29000, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.55)", color: "#fff", fontFamily: "'Arial Black', Arial, sans-serif", fontSize: "30vh", fontWeight: 900, pointerEvents: "none" }}>{count}</div>
        )}
        {flash && (
          <div style={{ position: "fixed", inset: 0, zIndex: 29000, background: GOLD, display: "flex", alignItems: "center", justifyContent: "center", color: "#111", fontFamily: "'Arial Black', Arial, sans-serif", fontSize: "18vh", fontWeight: 900, letterSpacing: "0.1em", pointerEvents: "none" }}>SYNC</div>
        )}
      </div>
    </VideoLogContext.Provider>
  );
}
