// src/components/studio/FaceRecorder.jsx
//
// The EDIT studio's Record page (user, 2026-12-01: "record here and manage
// takes the way we already do for the game reviews … the record option
// should have its own page … the main screen deals with the script and
// camera, while the pop-out is the live editor").
//
//   This page   the script's parts down the left; the teleprompter (that
//               part's words big, its margin note, what's next) with the
//               camera in its corner; the Record bar (camera / mic, Live
//               Drop, REC / Pause / Stop, ↻ Redo take).
//   A take      the webcam + mic as one MP4 (the Game Review recorder —
//               the camera is the "frame", no screen share) into Live
//               Drop\{Player}\{Portal Breakdown | …}\ with its log
//               { part, partLabel }. On Stop it's in the Live Editor at once
//               (useScriptDrop), in SCRIPT ORDER, in place of that part's take.
//   Live Editor Game Review's pop-out (gameReview/LiveEditor.jsx), opened by
//               the studio: trims, splits, order, undo; ↻ Re-record there
//               brings you back here on that part, and the new take takes
//               that clip's place.
//
// The teleprompter scrolls while recording — by default it FOLLOWS THE VOICE
// (user, 2026-12-03): Chrome's speech recognition hears the last few words,
// utils/studio/followScript lines them up with the script near where he is, and
// the line he's on is brought to the top (the words already said dimmed). Off
// script it waits; back on script it picks up (a skip ahead too). Click a word
// to put it there by hand — and, between takes, that's where the NEXT take
// starts (user, 2026-12-03); after Stop the next take picks up where the last
// one left off. A part can take several takes: each new one goes in the video
// right after that part's others (scriptTakes.addPartTake); only ↻ Redo /
// Re-record replaces one. "Steady" is the old way: the read speed (150 wpm by
// default — the Script tab's estimate).
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import useSpeech from "../film/useSpeech";
import { follow, heardTail, scriptTokens } from "../../utils/studio/followScript";
import { listDevices, openCamera, recordSupport, startTake, stopStream } from "../../utils/film/recorder";
import { deleteTake } from "../../utils/film/liveDrop";
import { noteId, WPM, wordCount } from "../../utils/studio/script";

const UI_BLUE = "#0055a5";
const RED = "#d92d20";
const GOLD = "#f6a21d";
const PREF_KEY = "wd.facerec.prefs";
const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch { return {}; } };
const longClock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const btn = (on, color = UI_BLUE) => ({ border: `1px solid ${on ? color : "#cfd7e3"}`, background: on ? color : "#fff", color: on ? "#fff" : "#1d2433", borderRadius: 8, padding: "7px 13px", fontWeight: 800, fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" });
const mini = { border: "1px solid #cfd7e3", background: "#fff", color: "#1d2433", borderRadius: 6, padding: "2px 7px", fontWeight: 800, fontSize: 11, cursor: "pointer" };
const sel = { border: "1px solid #cfd7e3", borderRadius: 6, padding: "4px 6px", fontSize: 12, fontWeight: 700, maxWidth: 200 };
const partName = (p) => (p ? `${p.segLabel}${p.label ? ` · ${p.label}` : ""}` : "");

// The preview shows the camera as it records (user, 2026-12-03: "camera is showing reversed");
// Mirror flips it like a selfie view — the recording itself is never flipped.
function CamPreview({ stream, mirror = false }) {
  const ref = useRef(null);
  useEffect(() => { const v = ref.current; if (v) { v.srcObject = stream; v.play?.().catch(() => {}); } }, [stream]);
  return <video ref={ref} muted playsInline autoPlay style={{ width: "100%", height: "100%", objectFit: "cover", transform: mirror ? "scaleX(-1)" : "none" }} />;
}

/** props: bd, drop (useScriptDrop), access (the film folder's), onAllowFolder,
 *  parts [{ id, seg, segLabel, label }], text (part id → words), active (this page is showing),
 *  redoReq ({ part, clipId, at } from the Live Editor's ↻ Re-record), onRecording(bool),
 *  liveOpen, onOpenEditor. */
export default function FaceRecorder({ bd, drop, access, onAllowFolder, parts, text, active, redoReq, onRecording, liveOpen, onOpenEditor }) {
  const who = useMemo(() => ({ key: `wd_${bd.playerId}`, name: `${bd.first || ""} ${bd.last || ""}`.trim() || "Player" }), [bd.playerId, bd.first, bd.last]);
  const sup = useMemo(() => recordSupport(), []);
  const prefs = useMemo(readPrefs, []);
  // Each part's takes in the video (a part can have several — user, 2026-12-03).
  const usedByPart = useMemo(() => { const o = {}; (drop.edit?.clips || []).forEach((c) => { const p = c.part ?? c.playId; if (p) (o[p] = o[p] || new Set()).add(c.take); }); return o; }, [drop.edit]);
  const [partId, setPartId] = useState(() => parts.find((p) => wordCount(text?.[p.id]))?.id || parts[0]?.id || "");
  const pi = Math.max(0, parts.findIndex((p) => p.id === partId));
  const part = parts[pi];
  const [autoNext, setAutoNext] = useState(prefs.autoNext !== false);
  // Roll on (user, 2026-12-08: "keep going and not click around"): reaching the end of a part
  // while recording, the take ends and the next part's take starts on its own.
  const [autoRoll, setAutoRoll] = useState(prefs.autoRoll !== false);
  // The next part with words (else the very next one). Rolling on goes only to a part with words —
  // the ones the prompter shows coming up — and stops after the last of them.
  const nextWithWords = (p) => { const j = parts.findIndex((x) => x.id === p?.id); return parts.slice(j + 1).find((x) => wordCount(text?.[x.id])) || null; };
  const nextOf = (p) => nextWithWords(p) || parts[parts.findIndex((x) => x.id === p?.id) + 1] || null;
  const [wpm, setWpm] = useState(prefs.wpm || WPM);
  const [font, setFont] = useState(prefs.font || 44);
  // How the prompter scrolls: "voice" (follows him), "steady" (the read speed) or "off".
  const [scrollMode, setScrollMode] = useState(prefs.scrollMode || (prefs.scroll === false ? "off" : "voice"));
  const scroll = scrollMode === "steady";
  const [mirror, setMirror] = useState(prefs.mirror === true);
  const [redo, setRedo] = useState(null); // { clipId, part } — the next take replaces that Live Editor clip

  // ── Camera + mic (on while this page is open) ──
  const [cam, setCam] = useState(null);
  const camRef = useRef(null);
  camRef.current = cam;
  const [devs, setDevs] = useState({ cams: [], mics: [] });
  const [camId, setCamId] = useState(prefs.camId || "");
  const [micId, setMicId] = useState(prefs.micId || "");
  const [msg, setMsg] = useState("");
  useEffect(() => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ camId, micId, autoNext, autoRoll, wpm, font, scrollMode, mirror })); } catch { /* private window */ } }, [camId, micId, autoNext, autoRoll, wpm, font, scrollMode, mirror]);
  const startCam = async (cid = camId, mid = micId) => {
    try {
      const st = await openCamera({ camId: cid, micId: mid });
      stopStream(camRef.current);
      setCam(st);
      setDevs(await listDevices());
      setMsg("");
    } catch (e) { setMsg(`Couldn't open the camera / mic: ${e.message}`); }
  };
  useEffect(() => { if (sup.ok) startCam(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const folderOk = drop.dir && drop.write;
  const allowDrop = async () => {
    if (access !== "granted") { await onAllowFolder?.(); return null; }
    const d = await drop.open(true);
    if (!d || !drop.write) setMsg(d ? "" : "Chrome didn't allow writing to Live Drop — click Allow Live Drop and pick “Allow on every visit”.");
    return d;
  };
  const takesOf = (id) => (drop.takes || []).filter((t) => t.log?.part === id || (t.log?.events || []).some((e) => e.type === "part" && e.part === id));

  // ── Recording ──
  const takeRef = useRef(null);
  const [rec, setRec] = useState(null); // { n, on, paused, t0, el, saving, stem, part }
  const [, tick] = useState(0);
  useEffect(() => { if (!rec?.on || rec.paused) return undefined; const id = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(id); }, [rec?.on, rec?.paused]);
  useEffect(() => { onRecording?.(!!rec?.on); }, [rec?.on]); // eslint-disable-line react-hooks/exhaustive-deps
  const recMs = rec ? (rec.on && !rec.paused ? Date.now() - rec.t0 : rec.el) : 0;
  // A take starting (startTake is async): no second one meanwhile; a Stop pressed now ends it once it's up.
  const startingRef = useRef(false);
  const stopReq = useRef(false);
  async function recStart(forPart = part, replace = redo?.part === (forPart && forPart.id) ? redo.clipId : null) {
    if (takeRef.current || startingRef.current || !forPart) return;
    startingRef.current = true;
    stopReq.current = false;
    try { await beginTake(forPart, replace); } finally {
      startingRef.current = false;
      // Didn't start (no camera / folder / an error): a roll-on that was holding "recording" lets go.
      if (!takeRef.current) setRec((r) => (r?.rolling ? { ...r, on: false, rolling: false } : r));
    }
    if (stopReq.current && takeRef.current) { stopReq.current = false; recStop({ stay: true }); }
  }
  async function beginTake(forPart, replace) {
    if (!cam) { setMsg("Turn the camera + mic on first."); return; }
    const d = folderOk ? drop.dir : await allowDrop();
    if (!d) return;
    try {
      const [camTrack] = cam.getVideoTracks();
      const take = await startTake({
        dir: d, name: `${who.name} ${drop.folder}`, frameTrack: camTrack, camStream: cam, iso: false,
        meta: { player: who, mode: bd.mode || "draft", part: forPart.id, partLabel: partName(forPart), ...(replace ? { replace } : {}) },
      });
      takeRef.current = take;
      take.part = forPart;
      setRec({ n: take.n, on: true, paused: false, t0: Date.now(), el: 0, part: forPart.id, first: forPart.id });
      setRedo(null);
      setMsg("");
      finalsRef.current = ""; // (the spot stays: a new take picks up where the last left off, or where he clicked)
    } catch (e) { setMsg(`Couldn't start recording: ${e.message}`); }
  }
  const recPause = () => { const t = takeRef.current; if (!t || t.paused) return; t.pause(); setRec((r) => ({ ...r, paused: true, el: t.elapsed() })); };
  const recResume = () => { const t = takeRef.current; if (!t || !t.paused) return; t.resume(); setRec((r) => ({ ...r, paused: false, t0: Date.now() - t.elapsed() })); };
  async function recStop({ stay = false } = {}) {
    const t = takeRef.current;
    if (!t) { if (startingRef.current) stopReq.current = true; return; }
    takeRef.current = null;
    setRec((r) => ({ ...r, on: false, paused: false, el: t.elapsed(), saving: true }));
    const done = t.stop();
    drop.addPending(t.final); // in the Live Editor now; the file finishes behind it
    const forPart = t.part;
    // Following the voice: on to the next part only when he got to the end of this one's script
    // (a part takes several takes — user, 2026-12-03 — so a take that stops mid-script stays put).
    const finished = scrollMode !== "voice" || !followRef.current.n || followRef.current.pos >= followRef.current.n - 3;
    if (!stay && autoNext && finished) {
      const next = nextOf(forPart);
      if (next) setPartId(next.id);
    }
    // (A rolled-on take may be recording by now — only this take's own state is touched.)
    try {
      await done;
      setRec((r) => (r && r.n === t.n ? { ...r, saving: false, stem: t.stem } : r));
      drop.saved(t.final);
    } catch (e) {
      setMsg(`Couldn't finish the take: ${e.message}`);
      setRec((r) => (r && r.n === t.n ? { ...r, saving: false } : r));
      drop.saved(t.final, false);
    }
  }
  // On to the next part without stopping (user, 2026-12-08: a roll-on mid-sentence
  // lost the words between two files — Austin Simmons 3:14). The SAME take keeps
  // recording; the moment is logged ("part") and the edit splits the take there
  // (scriptTakes.partClips) — one file, no gap, nothing lost.
  function rollNext() {
    const t = takeRef.current;
    if (!t || t.paused || startingRef.current) return;
    const next = nextWithWords(t.part);
    if (!next) { recStop(); return; }
    if (typeof t.log === "function") {
      t.log("part", { part: next.id, partLabel: partName(next) });
      t.part = next;
      setRec((r) => ({ ...r, part: next.id }));
      finalsRef.current = ""; // the last part's words don't steer the next one
      setPartId(next.id);
      return;
    }
    // (A recorder without the log: the old way — this take ends, the next part's starts.)
    recStop({ stay: true });
    setRec((r) => ({ ...r, on: true, paused: false, saving: false, rolling: true, t0: Date.now(), el: 0, part: next.id }));
    finalsRef.current = ""; // the last part's words don't steer the next one
    setPartId(next.id);
    recStart(next, null);
  }
  // ↻ Redo: the last take is thrown away; its part is recorded again in its place.
  async function redoTake() {
    if (!rec?.stem || takeRef.current || !drop.dir) return;
    if (!window.confirm(`Throw away take ${rec.n} and record it again?`)) return;
    const t = (drop.takes || []).find((x) => x.stem === rec.stem);
    if (t) await drop.removeTake(t).catch(() => deleteTake(drop.dir, t));
    // (A rolled-on take: from its first part — the whole take goes.)
    const p = parts.find((x) => x.id === (rec.first || rec.part)) || part;
    setPartId(p.id);
    setRec(null);
    recStart(p, null);
  }
  // From the Live Editor: ↻ Re-record a clip → this part, armed to replace it.
  useEffect(() => {
    if (!redoReq?.part) return;
    setPartId(redoReq.part);
    setRedo({ part: redoReq.part, clipId: redoReq.clipId });
    setMsg("");
  }, [redoReq?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the studio: the take finishes and saves; the camera lets go.
  useEffect(() => () => { takeRef.current?.stop().catch(() => {}); stopStream(camRef.current); }, []);

  // ── The teleprompter ──
  const promptRef = useRef(null);
  const words = wordCount(text?.[part?.id]);
  useEffect(() => {
    if (!rec?.on || rec.paused || !scroll || !words) return undefined;
    let raf = 0;
    let last = performance.now();
    const secs = (words / wpm) * 60;
    const step = (now) => {
      const el = promptRef.current;
      if (el) {
        const room = el.scrollHeight - el.clientHeight;
        if (room > 0 && Date.now() - (rec.t0 || 0) > 1500) el.scrollTop += (room / Math.max(4, secs - 3)) * ((now - last) / 1000);
      }
      last = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [rec?.on, rec?.paused, scroll, words, wpm, part?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (promptRef.current && !rec?.on) promptRef.current.scrollTop = 0; }, [part?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Following the voice ──
  const bodyText = String(text?.[part?.id] || "").trim();
  const tokens = useMemo(() => scriptTokens(bodyText), [bodyText]);
  const [fpos, setFpos] = useState(0); // the next word to say
  const finalsRef = useRef("");
  function resetFollow() { finalsRef.current = ""; setFpos(0); }
  const followRef = useRef({ pos: 0, n: 0 });
  followRef.current = { pos: fpos, n: tokens.length };
  useEffect(() => { resetFollow(); }, [part?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const voiceOn = active && scrollMode === "voice" && !!rec?.on && !rec.paused && tokens.length > 0;
  const hear = (live) => {
    const h = heardTail(finalsRef.current, live);
    setFpos((p) => follow(tokens, p, h));
  };
  const { listening } = useSpeech(voiceOn, {
    onFinal: (t) => { finalsRef.current = `${finalsRef.current} ${t}`.split(/\s+/).slice(-30).join(" "); hear(""); },
    onInterim: (t) => { if (t) hear(t); },
    onBlocked: (m) => setMsg(`${m} The prompter can't follow your voice — switch Scroll to Steady.`),
  });
  // Following the voice to the end of the part: a beat later, on to the next one (still recording).
  useEffect(() => {
    if (!autoRoll || !voiceOn || rec?.rolling || !tokens.length || fpos < tokens.length - 1 || !nextWithWords(part)) return undefined;
    // Every word heard: on at once (so the next part's first words land in its own take). The last
    // word not caught (speech recognition misses some): a longer beat.
    const id = setTimeout(rollNext, fpos >= tokens.length ? 250 : 2500);
    return () => clearTimeout(id);
  }, [autoRoll, voiceOn, fpos, tokens.length, part?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The line he's on, brought to the top (eased).
  const followAnim = useRef(0);
  useEffect(() => {
    if (scrollMode !== "voice" && rec?.on) return undefined; // steady scrolls itself while recording
    const el = promptRef.current;
    if (!el || !tokens.length) return undefined;
    const w = el.querySelector(`[data-w="${Math.min(fpos, tokens.length - 1)}"]`);
    if (!w) return undefined;
    const target = Math.max(0, w.offsetTop - 70); // just under the part's name
    const from = el.scrollTop;
    if (Math.abs(target - from) < 2) return undefined;
    const t0 = performance.now();
    const dur = 450;
    cancelAnimationFrame(followAnim.current);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      el.scrollTop = from + (target - from) * (1 - (1 - k) ** 3);
      if (k < 1) followAnim.current = requestAnimationFrame(step);
    };
    followAnim.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(followAnim.current);
  }, [fpos, scrollMode, tokens, font, rec?.on]); // eslint-disable-line react-hooks/exhaustive-deps
  // The script, a span a word (data-w = its index) so the line can be found; said words dimmed; a click puts it there.
  const scriptView = useMemo(() => {
    if (!bodyText) return null;
    const paras = [];
    const re = /[\s\S]+?(?:\n{2,}|$)/g;
    let m;
    let ti = 0;
    while ((m = re.exec(bodyText)) && m[0]) {
      const ps = m.index;
      const raw = m[0].replace(/\n{2,}$/, "");
      const pe = ps + raw.length;
      const bits = [];
      let at = ps;
      while (ti < tokens.length && tokens[ti].start < pe) {
        const tk = tokens[ti];
        if (tk.start > at) bits.push({ t: bodyText.slice(at, tk.start) });
        bits.push({ t: bodyText.slice(tk.start, tk.end), i: ti });
        at = tk.end;
        ti += 1;
      }
      if (at < pe) bits.push({ t: bodyText.slice(at, pe) });
      paras.push(bits);
      if (re.lastIndex >= bodyText.length) break;
    }
    return paras;
  }, [bodyText, tokens]);

  // Keys (only while this page shows): Enter REC / Stop · Page Up / Down part (a clicker works).
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (e.key === "PageDown" && (takeRef.current || startingRef.current)) { e.preventDefault(); rollNext(); return; }
      if (e.key === "PageDown" && !takeRef.current) { e.preventDefault(); setPartId(parts[Math.min(parts.length - 1, pi + 1)]?.id); }
      if (e.key === "PageUp" && !takeRef.current) { e.preventDefault(); setPartId(parts[Math.max(0, pi - 1)]?.id); }
      if (e.key === "Enter") { e.preventDefault(); if (takeRef.current || startingRef.current) recStop(); else if (!rec?.saving) recStart(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const body = String(text?.[part?.id] || "").trim();
  const note = String(text?.[noteId(part?.id)] || "").trim();
  const recording = !!rec?.on;
  const nextPart = parts[pi + 1];
  const partTakes = part ? takesOf(part.id) : [];
  let lastSeg = null;

  return (
    <div style={{ display: "grid", gap: 10 }}>
      {/* The Record bar. */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, border: `2px solid ${recording ? (rec.paused ? "#f6c66b" : RED) : "#e3e8ef"}`, background: "#fff" }}>
        {!sup.ok ? <span style={{ fontSize: 12, fontWeight: 800, color: RED }}>This browser can&apos;t record — use Chrome on the PC.</span> : (
          <>
            {cam
              ? <button type="button" style={btn(true, "#15803d")} onClick={() => { stopStream(cam); setCam(null); }} disabled={recording}>📷 Camera + mic on</button>
              : <button type="button" style={btn(false)} onClick={() => startCam()}>📷 Camera + mic</button>}
            {cam && devs.cams.length > 1 && (
              <select value={camId} onChange={(e) => { setCamId(e.target.value); startCam(e.target.value, micId); }} disabled={recording} style={sel}>
                <option value="">Default camera</option>
                {devs.cams.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>)}
              </select>
            )}
            {cam && devs.mics.length > 1 && (
              <select value={micId} onChange={(e) => { setMicId(e.target.value); startCam(camId, e.target.value); }} disabled={recording} style={sel}>
                <option value="">Default mic</option>
                {devs.mics.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || "Mic"}</option>)}
              </select>
            )}
            {folderOk
              ? <span title={`C:\\KC Holdings\\KC Entertainment\\Live Drop\\${who.name}\\${drop.folder}`} style={{ ...btn(true, "#15803d"), cursor: "default" }}>📁 Live Drop \ {who.name} \ {drop.folder}</span>
              : <button type="button" style={btn(false, GOLD)} onClick={allowDrop} disabled={recording}
                title="The takes save straight into C:\KC Holdings\KC Entertainment\Live Drop — Chrome asks once to let the site write there">📁 {access === "granted" ? "Allow Live Drop" : "Open the film folder"}</button>}
            <button type="button" style={btn(liveOpen, "#0e7490")} onClick={onOpenEditor} title="The Live Editor pop-out — your takes land there as you record">✂ Live Editor{liveOpen ? " (open)" : ""}</button>
          </>
        )}
        <span style={{ flex: 1 }} />
        {recording && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 20, fontWeight: 900, color: rec.paused ? "#b7791f" : RED, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ width: 12, height: 12, borderRadius: 6, background: rec.paused ? "#f6c66b" : "#ff3b30" }} />{rec.paused ? "PAUSED" : "REC"} {longClock(recMs)}
          </span>
        )}
        {redo && !recording && (
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 900, color: "#b7791f" }}>
            ↻ Re-record {partName(parts.find((p) => p.id === redo.part))}
            <button type="button" style={mini} onClick={() => setRedo(null)}>✕</button>
          </span>
        )}
        {!recording && rec?.stem && !rec.saving && !redo && (
          <button type="button" style={btn(false)} onClick={redoTake} title={`Throw take ${rec.n} away and record its part again`}>↻ Redo take {rec.n}</button>
        )}
        {!recording
          ? <button type="button" style={{ ...btn(true, RED), minWidth: 130, fontSize: 16 }} onClick={() => recStart()} disabled={!sup.ok || rec?.saving || !part} title="Record this part (Enter)">● REC{redo ? " redo" : ""}</button>
          : <>
            <button type="button" style={btn(false)} onClick={rec.paused ? recResume : recPause}>{rec.paused ? "▶ Resume" : "❚❚ Pause"}</button>
            <button type="button" style={{ ...btn(true, RED), fontSize: 16, minWidth: 110 }} onClick={() => recStop()} title="Stop (Enter)">■ Stop</button>
          </>}
      </div>
      {(msg || rec) && (
        <div style={{ fontSize: 12, fontWeight: 700, color: "#5b6b84" }}>
          {rec?.saving ? `Saving take ${rec.n} — it's already in the Live Editor.` : rec?.stem ? `Take ${rec.n} saved to Live Drop — it's in the Live Editor, in its spot in the script.` : ""}
          {msg && <span style={{ color: RED }}> {msg}</span>}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "280px minmax(0, 1fr)", gap: 10, alignItems: "start" }}>
        {/* The script's parts. */}
        <div style={{ display: "grid", gap: 2, alignContent: "start", maxHeight: "calc(100vh - 230px)", overflowY: "auto", padding: 8, border: "1px solid #e3e8ef", borderRadius: 12, background: "#fff", position: "sticky", top: 8 }}>
          {parts.map((p) => {
            const n = takesOf(p.id).length;
            const used = !!usedByPart[p.id];
            const w = wordCount(text?.[p.id]);
            const on = p.id === part?.id;
            const isHead = p.seg !== lastSeg;
            lastSeg = p.seg;
            return (
              <div key={p.id} style={{ display: "grid", gap: 2 }}>
                {isHead && <div style={{ fontSize: 10, fontWeight: 900, color: "#7a8597", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 8 }}>{p.segLabel}</div>}
                <button type="button" disabled={recording} onClick={() => setPartId(p.id)}
                  style={{ display: "flex", gap: 6, alignItems: "center", textAlign: "left", border: `2px solid ${on ? UI_BLUE : "transparent"}`, background: on ? "#e6f0fa" : used ? "#effaf2" : "#f6f8fb", borderRadius: 8, padding: "6px 8px", cursor: recording ? "default" : "pointer" }}>
                  <span style={{ width: 14, fontWeight: 900, color: used ? "#15803d" : "#cfd7e3" }}>{used ? "✓" : "○"}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 800, color: w ? "#1d2433" : "#9aa5b5", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.label || "Lead-in"}</span>
                  <span style={{ fontSize: 10, fontWeight: 800, color: "#9aa5b5", fontVariantNumeric: "tabular-nums" }}>{w ? `~${Math.round((w / wpm) * 60)}s` : ""}</span>
                  {n > 0 && <span title={`${n} take${n > 1 ? "s" : ""}`} style={{ fontSize: 10, fontWeight: 900, color: "#fff", background: used ? "#15803d" : "#7a8597", borderRadius: 8, padding: "0 6px" }}>{n}</span>}
                </button>
              </div>
            );
          })}
        </div>

        <div style={{ display: "grid", gap: 10, minWidth: 0 }}>
          {/* The teleprompter, the camera in its corner. */}
          <div style={{ position: "relative", borderRadius: 12, background: "#0b1426", border: `3px solid ${recording ? (rec.paused ? "#f6c66b" : RED) : "#0b1426"}`, height: "calc(100vh - 300px)", minHeight: 420, overflow: "hidden" }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: 0, padding: "14px 22px 24px", display: "flex", gap: 10, alignItems: "baseline", background: "linear-gradient(#0b1426 60%, rgba(11,20,38,0))", zIndex: 2 }}>
              <span style={{ fontSize: 16, fontWeight: 900, color: "#9fc4ff", textTransform: "uppercase", letterSpacing: 0.6 }}>{partName(part)}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: "#7f93b3" }}>{words} words · ~{Math.round((words / wpm) * 60)} s</span>
            </div>
            <div ref={promptRef} style={{ position: "absolute", inset: 0, overflowY: "auto", padding: "64px 34% 45% 44px", boxSizing: "border-box", scrollbarWidth: "thin" }}>
              {body && scriptView ? scriptView.map((bits, i) => (
                <p key={i} style={{ margin: "0 0 0.7em", fontSize: font, lineHeight: 1.35, fontWeight: 700, color: "#f4f7fb", whiteSpace: "pre-wrap" }}>
                  {bits.map((b, j) => (b.i == null ? <Fragment key={j}>{b.t}</Fragment> : (
                    <span key={j} data-w={b.i} onClick={() => { if (!recording || scrollMode === "voice") setFpos(b.i); }}
                      title={recording ? undefined : "Start the next take here"}
                      style={{ color: b.i < fpos ? "#5d7192" : undefined, transition: "color 0.25s, background 0.25s", cursor: !recording || scrollMode === "voice" ? "pointer" : undefined,
                        ...(!recording && fpos > 0 && b.i === fpos ? { background: "rgba(246,162,29,0.28)", boxShadow: `inset 3px 0 0 ${GOLD}`, borderRadius: 4 } : {}) }}>{b.t}</span>
                  )))}
                </p>
              )) : <p style={{ fontSize: 24, fontWeight: 800, color: "#7f93b3" }}>No script for this part yet — write it in the Script tab, or just talk.</p>}
              {note && <div style={{ marginTop: 14, padding: "8px 14px", borderLeft: `4px solid ${GOLD}`, fontSize: Math.max(16, font * 0.5), fontWeight: 700, color: "#f6c66b", whiteSpace: "pre-wrap" }}>{note}</div>}
              {/* What comes after, right under it — read straight on (user, 2026-12-08). */}
              {parts.slice(pi + 1).filter((p) => wordCount(text?.[p.id])).slice(0, 4).map((p, k) => (
                <div key={p.id} style={{ marginTop: k ? 22 : 34, paddingTop: 14, borderTop: "2px dashed #2a3a58" }}>
                  <div style={{ fontSize: 15, fontWeight: 900, color: "#9fc4ff", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>{k ? "Then" : "Next"} · {partName(p)}{recording && !k ? <span style={{ color: "#7f93b3", fontWeight: 800 }}>{autoRoll && scrollMode === "voice" ? "  — rolls on as you finish the part above (take a breath)" : "  — Page Down to roll on"}</span> : null}</div>
                  {String(text[p.id]).trim().split(/\n{2,}/).map((para, i) => (
                    <p key={i} style={{ margin: "0 0 0.7em", fontSize: font, lineHeight: 1.35, fontWeight: 700, color: "#8b9bb7", whiteSpace: "pre-wrap" }}>{para}</p>
                  ))}
                </div>
              ))}
              {!parts.slice(pi + 1).some((p) => wordCount(text?.[p.id])) && nextPart && <div style={{ marginTop: 30, fontSize: 15, fontWeight: 800, color: "#5d7192", textTransform: "uppercase" }}>Next: {partName(nextPart)}</div>}
              <div style={{ height: "70vh" }} />
            </div>
            <div style={{ position: "absolute", right: 16, top: 16, width: "28%", maxWidth: 420, aspectRatio: "16 / 9", borderRadius: 10, overflow: "hidden", background: "#000", border: `2px solid ${GOLD}`, zIndex: 3 }}>
              {cam ? <CamPreview stream={cam} mirror={mirror} /> : <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#7f93b3", fontSize: 12, fontWeight: 800 }}>Camera off</div>}
            </div>
          </div>

          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: "#33415a" }}>
            <button type="button" style={mini} disabled={recording || pi === 0} onClick={() => setPartId(parts[pi - 1].id)} title="Page Up">◀ Last part</button>
            <button type="button" style={mini} disabled={recording ? rec.paused || !nextWithWords(part) : pi >= parts.length - 1} onClick={() => (recording ? rollNext() : setPartId(parts[pi + 1].id))} title={recording ? "Page Down — keep recording, on to the next part (the same take, split there in the edit)" : "Page Down"}>{recording ? "Roll on to next part ▶" : "Next part ▶"}</button>
            <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }} title="Follow my voice: the line you're on comes to the top as you read (Chrome's speech recognition; ad-libs are fine — it waits, then picks up). Click a word to put it there.">Scroll
              <select value={scrollMode} onChange={(e) => setScrollMode(e.target.value)} style={sel}>
                <option value="voice">Follow my voice</option>
                <option value="steady">Steady (speed)</option>
                <option value="off">Off</option>
              </select>
              {scrollMode === "voice" && recording && <span style={{ color: listening ? "#15803d" : "#b7791f" }}>{listening ? "● listening" : "starting…"}</span>}
            </label>
            {!recording && fpos > 0 && (
              <span style={{ display: "inline-flex", gap: 6, alignItems: "center", color: "#b7791f" }}>
                Next take starts at the highlighted word
                <button type="button" style={mini} onClick={() => setFpos(0)} title="Start the next take from the top of this part">⟲ From the top</button>
              </span>
            )}
            <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }} title="Flip the camera preview like a selfie (the recording isn't flipped)"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> Mirror</label>
            <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>Speed <input type="range" min={100} max={210} step={5} value={wpm} onChange={(e) => setWpm(Number(e.target.value))} /> {wpm} wpm</label>
            <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>Text size <input type="range" min={24} max={80} step={2} value={font} onChange={(e) => setFont(Number(e.target.value))} /></label>
            <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }}><input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /> Next part after Stop{scrollMode === "voice" ? " (once you reach its end)" : ""}</label>
            {scrollMode === "voice" && <label style={{ display: "inline-flex", gap: 5, alignItems: "center" }} title="Reading to the end of a part while recording ends that take and starts the next part's — no stopping"><input type="checkbox" checked={autoRoll} onChange={(e) => setAutoRoll(e.target.checked)} /> Roll on to the next part</label>}
            <span style={{ color: "#7a8597", fontWeight: 700 }}>Enter REC / Stop · Page Up / Down part (Down while recording rolls on)</span>
          </div>

          {/* This part's takes: which is in the video; use another; delete. */}
          {partTakes.length > 0 && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", padding: "8px 10px", border: "1px solid #e3e8ef", borderRadius: 10, background: "#fff" }}>
              <span style={{ fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.5, color: "#5b6b84" }}>This part&apos;s takes</span>
              {partTakes.slice().reverse().map((tk) => {
                const inVideo = !!usedByPart[part.id]?.has(tk.stem);
                return (
                  <span key={tk.stem} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12, fontWeight: 800, padding: "3px 8px", borderRadius: 999, background: inVideo ? "#effaf2" : "#f6f8fb", border: `1px solid ${inVideo ? "#15803d" : "#e3e8ef"}` }}>
                    Take {tk.n} · {longClock(tk.dur * 1000)}
                    {inVideo ? <b style={{ color: "#15803d" }}>✓ in the video</b>
                      : <button type="button" style={{ ...mini, background: UI_BLUE, borderColor: UI_BLUE, color: "#fff" }} onClick={() => drop.useForPart(tk)} disabled={recording} title="Put this take back in the video, after this part's other takes">+ Add</button>}
                    <button type="button" style={{ ...mini, color: RED }} onClick={() => { if (window.confirm(`Delete take ${tk.n} (its files in Live Drop)?`)) drop.removeTake(tk); }} disabled={recording} title="Delete its files">✕</button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
