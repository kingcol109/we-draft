// src/components/drafthouse/MockRecorder.jsx
//
// NFL Drafthouse → ● Record Mock (user, 2026-12-03: "a screen to record the
// mock UI and face/audio at same time, similar to how recorded over film
// works now for game reviews … a live editor and let user record takes").
//
//   The sim    the real Draft Sim for the team (EmbeddedSim, pages/DraftSim.jsx)
//              in a 1600×900 window — that window is what's recorded (Chrome's
//              tab capture cut to it, recorder.js — no cursor). ⛶ makes it fill
//              the screen: on a 1080p monitor, a 1920×1080 recording.
//   A take     the sim + mic, and the face cam + mic (two files, same audio), into
//              Live Drop\{Team year}\NFL Drafthouse Mock — and the sim's moments
//              in its log: a "snapshot" at the start (the picks made so far, the
//              pick on the clock), then every pick, clock, round and trade. The
//              Edit tab places the pick he's on and his picks from them.
//   Takes      REC / Pause / Stop, ↻ Redo take; several takes of one run are fine
//              (stop between rounds — each take's snapshot knows the board).
//              The Live Editor pop-out trims / orders them (both cameras).
//   New run    a fresh sim (a new seed) — the takes already made stay.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EmbeddedSim } from "../../pages/DraftSim";
import { captureElement, listDevices, openCamera, recordSupport, startTake, stopStream } from "../../utils/film/recorder";
import { deleteTake } from "../../utils/film/liveDrop";
import { logPicks, simEvents } from "../../utils/draftSim/videoLog";

const SIM_W = 1600;
const SIM_H = 900;
const UI_BLUE = "#0055a5";
const PREF_KEY = "wd.drafthouse.mockrec";
const btn = (bg, fg = "#fff", border = bg) => ({ border: `1px solid ${border}`, background: bg, color: fg, borderRadius: 8, padding: "7px 13px", fontWeight: 900, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" });
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch { return {}; } };

// The window's scale for the sim (fits the space it has, or the screen when full).
function useScale(ref, full) {
  const [z, setZ] = useState(0.6);
  useLayoutEffect(() => {
    const read = () => {
      if (full) { setZ(Math.min(window.innerWidth / SIM_W, window.innerHeight / SIM_H)); return; }
      const w = ref.current?.clientWidth || 960;
      setZ(Math.min(1, w / SIM_W));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [ref, full]);
  return z;
}

/** props: team, year, who, drop (useScriptDrop — the mock's folder), access, onAllowFolder,
 *  active (this tab's showing), redoReq, onRecording(on), onOpenEditor */
export default function MockRecorder({ team, year, who, drop, access, onAllowFolder, active, redoReq, onRecording, onOpenEditor }) {
  const sup = useMemo(() => recordSupport(), []);
  const prefs = useMemo(readPrefs, []);
  const [runKey, setRunKey] = useState(0);
  const simRef = useRef(null); // { s, data } — the sim now
  const prevRef = useRef(null); // the sim at the last logged moment
  const onSim = (s, data) => {
    simRef.current = { s, data };
    const tk = takeRef.current;
    if (tk && !tk.paused) simEvents(prevRef.current, s.sim).forEach(({ type, ...e }) => tk.log(type, e));
    prevRef.current = s.sim;
  };

  // ── Camera + mic ──
  const [cam, setCam] = useState(null);
  const camRef = useRef(null);
  camRef.current = cam;
  const [devs, setDevs] = useState({ cams: [], mics: [] });
  const [camId, setCamId] = useState(prefs.camId || "");
  const [micId, setMicId] = useState(prefs.micId || "");
  const [msg, setMsg] = useState("");
  useEffect(() => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ camId, micId })); } catch { /* private window */ } }, [camId, micId]);
  const startCam = async (cid = camId, mid = micId) => {
    try {
      const st = await openCamera({ camId: cid, micId: mid });
      stopStream(camRef.current);
      setCam(st);
      setDevs(await listDevices());
    } catch (e) { setMsg(`Couldn't open the camera / mic: ${e.message}`); }
  };
  useEffect(() => { if (sup.ok && active && !cam) startCam(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const camVid = useRef(null);
  useEffect(() => { if (camVid.current && cam) camVid.current.srcObject = cam; }, [cam]);

  // ── The sim's window: armed once (Chrome asks to share this tab) ──
  const boxRef = useRef(null);
  const wrapRef = useRef(null);
  const [full, setFull] = useState(false);
  const z = useScale(wrapRef, full);
  const trackRef = useRef(null);
  const [armed, setArmed] = useState(false);
  const arm = async () => {
    try {
      const tr = await captureElement(boxRef.current);
      trackRef.current = tr;
      tr.addEventListener("ended", () => { trackRef.current = null; setArmed(false); });
      setArmed(true);
      setMsg("");
      return tr;
    } catch (e) { setMsg(`Couldn't share the tab: ${e.message}`); return null; }
  };
  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  const goFull = () => (document.fullscreenElement ? document.exitFullscreen() : wrapRef.current?.requestFullscreen?.()).catch?.(() => {});

  // ── Recording ──
  const folderOk = drop.dir && drop.write;
  const allowDrop = async () => {
    if (access !== "granted") { await onAllowFolder?.(); return null; }
    const d = await drop.open(true);
    if (!d) setMsg("Chrome didn't allow writing to Live Drop — click Allow Live Drop.");
    return d;
  };
  const takeRef = useRef(null);
  const [rec, setRec] = useState(null); // { n, on, paused, t0, el, saving, stem }
  const [redo, setRedo] = useState(null); // { clipId } — the next take replaces that Live Editor clip
  useEffect(() => { if (redoReq?.clipId) { setRedo({ clipId: redoReq.clipId }); setMsg("The next take replaces that clip in the Live Editor."); } }, [redoReq?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, tick] = useState(0);
  useEffect(() => { if (!rec?.on || rec.paused) return undefined; const id = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(id); }, [rec?.on, rec?.paused]);
  useEffect(() => { onRecording?.(!!rec?.on); }, [rec?.on]); // eslint-disable-line react-hooks/exhaustive-deps
  const recMs = rec ? (rec.on && !rec.paused ? Date.now() - rec.t0 : rec.el) : 0;

  async function recStart(replace = redo?.clipId || null) {
    if (takeRef.current) return;
    if (!cam) { setMsg("Turn the camera + mic on first."); return; }
    const d = folderOk ? drop.dir : await allowDrop();
    if (!d) return;
    const tr = trackRef.current || await arm();
    if (!tr) return;
    try {
      const take = await startTake({
        dir: d, name: `${who.name} ${drop.folder}`, frameTrack: tr, camStream: cam, iso: true,
        meta: { player: who, mode: "drafthousemock", part: "mock", partLabel: "Mock Draft", keepFace: true, team, year, ...(replace ? { replace } : {}) },
      });
      takeRef.current = take;
      // Where the draft stands as the take starts.
      const sim = simRef.current?.s?.sim;
      if (sim) {
        const cur = sim.picks[sim.idx];
        take.log("snapshot", { picks: logPicks(sim), clock: cur && !sim.done ? { o: cur.overall, team: cur.owner, user: (sim.userTeams || []).includes(cur.owner) } : null });
        prevRef.current = sim;
      }
      setRec({ n: take.n, on: true, paused: false, t0: Date.now(), el: 0 });
      setRedo(null);
      setMsg("");
    } catch (e) { setMsg(`Couldn't start recording: ${e.message}`); }
  }
  const recPause = () => { const t = takeRef.current; if (!t || t.paused) return; t.pause(); setRec((r) => ({ ...r, paused: true, el: t.elapsed() })); };
  const recResume = () => { const t = takeRef.current; if (!t || !t.paused) return; t.resume(); prevRef.current = simRef.current?.s?.sim || prevRef.current; setRec((r) => ({ ...r, paused: false, t0: Date.now() - t.elapsed() })); };
  async function recStop() {
    const t = takeRef.current;
    if (!t) return;
    takeRef.current = null;
    setRec((r) => ({ ...r, on: false, paused: false, el: t.elapsed(), saving: true }));
    const done = t.stop();
    drop.addPending(t.final);
    try {
      await done;
      setRec((r) => ({ ...r, saving: false, stem: t.stem }));
      drop.saved(t.final);
    } catch (e) {
      setMsg(`Couldn't finish the take: ${e.message}`);
      setRec((r) => ({ ...r, saving: false }));
      drop.saved(t.final, false);
    }
  }
  async function redoTake() {
    if (!rec?.stem || takeRef.current || !drop.dir) return;
    if (!window.confirm(`Throw away take ${rec.n} and record again?`)) return;
    const t = (drop.takes || []).find((x) => x.stem === rec.stem);
    if (t) await drop.removeTake(t).catch(() => deleteTake(drop.dir, t));
    setRec(null);
    recStart(null);
  }
  useEffect(() => () => { takeRef.current?.stop().catch(() => {}); stopStream(camRef.current); trackRef.current?.stop(); }, []);
  // Keys while this page is up: R rec / stop, P pause.
  useEffect(() => {
    if (!active) return undefined;
    const k = (e) => {
      const tg = e.target;
      if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || tg.isContentEditable)) return;
      if (!e.altKey) return; // Alt+R / Alt+P — plain keys belong to the sim
      if (e.key === "r" || e.key === "R") { e.preventDefault(); if (takeRef.current) recStop(); else recStart(); }
      if (e.key === "p" || e.key === "P") { e.preventDefault(); if (takeRef.current?.paused) recResume(); else recPause(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const newRun = () => {
    if (takeRef.current) { setMsg("Stop the take first."); return; }
    if (!window.confirm("Start a fresh draft? (The takes already recorded stay.)")) return;
    setRunKey((k) => k + 1);
  };

  const takes = drop.takes || [];
  const sel = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "4px 6px", fontSize: 12, maxWidth: 220 };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {/* The record bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: 10, background: "#0b1220", borderRadius: 12, color: "#c9d4e5" }}>
        {rec?.on ? (
          <>
            <span style={{ width: 12, height: 12, borderRadius: 99, background: rec.paused ? "#f6a21d" : "#e5383b", boxShadow: rec.paused ? "none" : "0 0 10px #e5383b" }} />
            <span style={{ fontWeight: 900, color: "#fff", fontSize: 16 }}>Take {rec.n} · {clock(recMs)}{rec.paused ? " · paused" : ""}</span>
            {rec.paused ? <button onClick={recResume} style={btn("#1f2b42")}>▶ Resume</button> : <button onClick={recPause} style={btn("#1f2b42")}>❚❚ Pause</button>}
            <button onClick={recStop} style={btn("#e5383b")}>■ Stop</button>
          </>
        ) : (
          <>
            <button onClick={() => recStart()} disabled={!sup.ok} style={btn("#e5383b")}>● REC{redo ? " (replaces the clip)" : ""}</button>
            {rec?.stem && !rec.saving && <button onClick={redoTake} style={btn("#1f2b42")}>↻ Redo take {rec.n}</button>}
            {rec?.saving && <span>Saving take {rec.n}…</span>}
            <button onClick={arm} style={btn(armed ? "#1f6f43" : "#1f2b42")}>{armed ? "✓ Tab shared" : "Share this tab (once)"}</button>
          </>
        )}
        <button onClick={goFull} style={btn("#1f2b42")}>⛶ {full ? "Exit full screen" : "Full screen"}</button>
        <button onClick={onOpenEditor} style={btn(UI_BLUE)}>✂ Live Editor</button>
        <button onClick={newRun} style={btn("transparent", "#8b9bb4", "#24324d")}>New run</button>
        <span style={{ marginLeft: "auto", fontSize: 12 }}>Alt+R rec / stop · Alt+P pause</span>
      </div>
      {!sup.ok && <div style={{ color: "#a52a1e", fontSize: 13 }}>Recording needs Chrome.</div>}
      {(access !== "granted" || !folderOk) && (
        <div style={{ fontSize: 13 }}>
          Takes go to Live Drop\{who.name}\NFL Drafthouse Mock. <button onClick={allowDrop} style={btn(UI_BLUE)}>{access !== "granted" ? "Pick the film folder" : "Allow Live Drop"}</button>
        </div>
      )}
      {(msg || drop.msg) && <div style={{ fontSize: 13, color: "#1d2433", background: "#fff8e6", border: "1px solid #f3d38a", borderRadius: 8, padding: "6px 10px" }}>{msg || drop.msg}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 300px", gap: 12, alignItems: "start" }}>
        {/* The sim's window — what's recorded. */}
        <div ref={wrapRef} style={{ background: "#050a14", borderRadius: full ? 0 : 12, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", ...(full ? { width: "100vw", height: "100vh" } : {}) }}>
          <div style={{ width: SIM_W * z, height: SIM_H * z }}>
            <div ref={boxRef} style={{ width: SIM_W, height: SIM_H, zoom: z, padding: 10, boxSizing: "border-box", background: "#050a14", position: "relative" }}>
              {active || runKey ? <EmbeddedSim key={runKey} team={team} year={year} runKey={runKey} onSim={onSim} /> : null}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ background: "#0b1220", borderRadius: 12, overflow: "hidden", aspectRatio: "16 / 9" }}>
            {cam ? <video ref={camVid} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }} />
              : <div style={{ color: "#8b9bb4", padding: 14, fontSize: 13 }}>Camera off</div>}
          </div>
          <div style={{ display: "grid", gap: 6, fontSize: 12 }}>
            <select value={camId} onChange={(e) => { setCamId(e.target.value); startCam(e.target.value, micId); }} style={sel}>
              <option value="">Default camera</option>
              {devs.cams.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>)}
            </select>
            <select value={micId} onChange={(e) => { setMicId(e.target.value); startCam(camId, e.target.value); }} style={sel}>
              <option value="">Default mic</option>
              {devs.mics.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Mic"}</option>)}
            </select>
          </div>
          <div style={{ fontSize: 12, color: "#46526a", lineHeight: 1.45 }}>
            Share this tab once, then REC. The sim&apos;s window and your face cam record together, with your mic on both. Stop between rounds if you like. Every take keeps where the draft was, so the Edit tab still knows the board.
          </div>
          <div style={{ display: "grid", gap: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 900, color: "#5b6b84", textTransform: "uppercase" }}>Takes</div>
            {!takes.length && <div style={{ fontSize: 12, color: "#8b9bb4" }}>None yet.</div>}
            {takes.map((t) => {
              const inEdit = (drop.edit?.clips || []).some((c) => c.take === t.stem);
              const picks = (t.log?.events || []).filter((e) => e.type === "pick" && e.user).length;
              return (
                <div key={t.stem} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "4px 6px", borderRadius: 6, background: inEdit ? "#eef6ee" : "#f8fafc" }}>
                  <b>Take {t.n}</b><span>{clock((t.dur || 0) * 1000)}</span><span style={{ color: "#5b6b84" }}>{picks} pick{picks === 1 ? "" : "s"} of yours</span>
                  {!inEdit && <button onClick={() => drop.useForPart(t)} style={{ ...btn("#fff", "#1d2433", "#cfd7e3"), padding: "1px 6px", fontSize: 11 }}>Use</button>}
                  <button onClick={() => window.confirm(`Delete take ${t.n}?`) && drop.removeTake(t)} style={{ marginLeft: "auto", ...btn("#fff", "#a52a1e", "#cfd7e3"), padding: "1px 6px", fontSize: 11 }}>✕</button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
