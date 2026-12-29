// src/components/prospectSim/Minigames.jsx — the workout minigames (Prospect
// Sim, user 2026-12-19: "the training mini games need a retool because they
// are all the same").
//
//   StrideGame  the 40 and speed camp: alternate LEFT / RIGHT (← →) on the
//               beat, like striding. Shows yards covered, the clock and his
//               speed; the time is the 40 he ran.
//   CutsGame    the 3-cone, the short shuttle and agility work: hit CUT
//               (space) as he reaches each cone — early cuts wide, late
//               overruns.
//   BenchGame   the bench and the weight room: tap PUSH (space) to drive the
//               bar up; it gets heavier every rep. A rep that takes too long
//               is the set.
//   TestGame    picks the one for a combine test (the jumps keep the meter).
// Each calls onDone({ exec 0–1, value (the measured number), note }).
// His ratings set the result: the same rep from a faster player is a
// faster time (drills.runTest / runTestValue).
import { useEffect, useRef, useState } from "react";
import { GOLD, LINE, MUTED, SOFT, BEBAS, H, label, GOOD, BAD, Meter, useMobile } from "./ui";
import { runTest, testById } from "../../utils/prospectSim/drills";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0);
// The run of the timing to a rep's execution: steady good timing is ~0.75.
const execOf = (qs) => clamp((mean(qs) - 0.2) / 0.7, 0, 1);

// A ~60fps loop while `on` (setInterval, so it pauses in hidden tabs and
// fake timers drive it in tests). fn(dt seconds).
function useLoop(fn, on) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    let last = Date.now();
    // At least one frame's worth a tick, so frozen clocks (tests) still move.
    const id = setInterval(() => { const now = Date.now(); const dt = clamp((now - last) / 1000, 0.016, 0.05); last = now; ref.current(dt); }, 16);
    return () => clearInterval(id);
  }, [on]);
}
// Keys while `on`.
function useKeys(map, on) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!on) return undefined;
    const h = (e) => { const f = ref.current[e.key] || ref.current[e.code]; if (f && !e.repeat) { e.preventDefault(); f(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [on]);
}
// A pad that reacts on touch-down (no 300ms wait) and on click (keyboard).
function Pad({ children, onPress, glow, color = GOLD, style, aria }) {
  const touched = useRef(0);
  return (
    <button type="button" aria-label={aria}
      onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button !== 0) return; touched.current = Date.now(); onPress(); }}
      onClick={() => { if (Date.now() - touched.current > 400) onPress(); }}
      style={{
        border: `2px solid ${glow ? color : LINE}`, background: glow ? `${color}26` : "#0b1426", color: "#fff", borderRadius: 18,
        fontFamily: BEBAS, fontSize: 26, letterSpacing: "0.06em", cursor: "pointer", touchAction: "manipulation", userSelect: "none", WebkitUserSelect: "none",
        boxShadow: glow ? `0 0 22px ${color}55` : "none", transition: "border-color .08s, background .08s", minHeight: 72, ...style,
      }}>{children}</button>
  );
}
function Readout({ items }) {
  const m = useMobile();
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))`, gap: 8 }}>
      {items.map(([k, v, c]) => (
        <div key={k} style={{ background: "rgba(255,255,255,.05)", border: `1px solid ${LINE}`, borderRadius: 12, padding: m ? "6px 8px" : "8px 12px" }}>
          <div style={{ ...label, fontSize: 9 }}>{k}</div>
          <div style={{ fontFamily: BEBAS, fontSize: m ? 26 : 30, lineHeight: 1.05, color: c || "#fff" }}>{v}</div>
        </div>
      ))}
    </div>
  );
}
function Flash({ text, tone }) {
  return <div style={{ ...H, fontSize: 22, height: 26, textAlign: "center", color: tone === "good" ? GOOD : tone === "bad" ? BAD : GOLD }}>{text || ""}</div>;
}

// ── The stride: 40 yards on the beat.
export const STRIDE_BEAT = 0.5; // seconds a stride (slow motion)
const STRIDE_YDS = 2.35; // a perfect stride
const DASH = 40;
// Share of the time gone at a share of the distance (he's accelerating).
const timeShare = (x) => 0.35 * Math.sqrt(clamp(x, 0, 1)) + 0.65 * clamp(x, 0, 1);
export function StrideGame({ game, onDone, cta = "40-YARD DASH" }) {
  const m = useMobile();
  const test = testById("forty");
  const st = useRef({ t: 0, beat: 0, dist: 0, next: "L", pressed: false, qs: [], started: false, done: false });
  const [, setFrame] = useState(0);
  const [flash, setFlash] = useState(null);
  const [out, setOut] = useState(null);
  const s = st.current;
  const finish = () => {
    s.done = true;
    const exec = execOf(s.qs);
    const res = runTest(game, test, exec);
    const mph = (DASH / res.value) * 1.2 * 2.045;
    const r = { exec, value: res.value, mph, split: res.value * timeShare(0.25), note: `40 yards in ${res.value.toFixed(2)} · top speed ${mph.toFixed(1)} mph` };
    setOut(r);
    setTimeout(() => onDone(r), 1100);
  };
  const stride = (q, word, tone) => {
    s.dist += STRIDE_YDS * q.yd;
    s.qs.push(q.q);
    setFlash({ text: word, tone });
    if (s.dist >= DASH) { s.dist = DASH; finish(); }
  };
  const press = (foot) => {
    if (s.done) return;
    if (!s.started) { s.started = true; s.t = STRIDE_BEAT / 2; s.beat = 0; }
    if (s.pressed) return;
    s.pressed = true;
    if (foot !== s.next) return stride({ yd: 0.35, q: 0 }, "STUMBLE", "bad");
    s.next = foot === "L" ? "R" : "L";
    const phase = (s.t % STRIDE_BEAT) / STRIDE_BEAT;
    const q = clamp(1 - Math.abs(phase - 0.5) * 2.2, 0, 1);
    return stride({ yd: 0.55 + 0.45 * q, q }, q > 0.8 ? "PERFECT" : q > 0.45 ? "GOOD" : phase < 0.5 ? "EARLY" : "LATE", q > 0.45 ? "good" : "flat");
  };
  useLoop((dt) => {
    if (!s.started || s.done) return;
    s.t += dt;
    const beat = Math.floor(s.t / STRIDE_BEAT);
    if (beat > s.beat) {
      if (!s.pressed) stride({ yd: 0.3, q: 0 }, "MISSED", "bad");
      s.beat = beat;
      s.pressed = false;
    }
    setFrame((f) => f + 1);
  }, !out);
  useKeys({ ArrowLeft: () => press("L"), ArrowRight: () => press("R"), a: () => press("L"), d: () => press("R") }, !out);
  const phase = s.started ? (s.t % STRIDE_BEAT) / STRIDE_BEAT : 0.5;
  const est = runTest(game, test, s.qs.length ? execOf(s.qs) : 0.5).value;
  const x = s.dist / DASH;
  const clock = out ? out.value : s.started ? est * timeShare(x) : 0;
  const speed = out ? out.mph : s.started ? (DASH / est) * 2.045 * (0.55 + 0.65 * Math.min(1, x * 2.2)) * (0.75 + 0.25 * (s.qs.slice(-1)[0] ?? 1)) : 0;
  const ring = 1 - Math.abs(phase - 0.5) * 2;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ color: SOFT, fontWeight: 700, fontSize: 14 }}>{s.started ? "Keep alternating on the beat." : `${cta}: alternate ${m ? "LEFT and RIGHT" : "← and →"} every time the ring lights up. Your first step starts the clock.`}</div>
      <Readout items={[["YARDS", `${Math.floor(s.dist)}`], ["CLOCK", clock.toFixed(2)], ["SPEED", `${speed.toFixed(1)} MPH`, out ? GOLD : undefined]]} />
      {/* The lane: yard lines every 10, him, his trail. */}
      <div style={{ position: "relative", height: 46, borderRadius: 12, background: "linear-gradient(180deg,#1d4a2c,#163a23)", border: `1px solid ${LINE}`, overflow: "hidden" }}>
        {[0, 10, 20, 30, 40].map((y) => (
          <div key={y} style={{ position: "absolute", left: `calc(${(y / DASH) * 94 + 3}% - 1px)`, top: 0, bottom: 0, width: 2, background: y === 40 ? GOLD : "rgba(255,255,255,.35)" }}>
            <span style={{ position: "absolute", top: 2, left: 4, fontSize: 9, fontWeight: 900, color: "rgba(255,255,255,.7)" }}>{y}</span>
          </div>
        ))}
        <div style={{ position: "absolute", left: "3%", width: `${x * 94}%`, top: 26, height: 4, borderRadius: 2, background: `${GOLD}aa` }} />
        <div style={{ position: "absolute", left: `calc(${x * 94 + 3}% - 9px)`, top: 19, width: 18, height: 18, borderRadius: 9, background: GOLD, boxShadow: `0 0 12px ${GOLD}` }} />
      </div>
      <Flash text={out ? out.note.toUpperCase() : flash?.text} tone={out ? "good" : flash?.tone} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 88px 1fr", gap: 10, alignItems: "center" }}>
        <Pad aria="Left foot" glow={!out && s.next === "L"} onPress={() => press("L")}>◀ LEFT</Pad>
        <div aria-hidden style={{ position: "relative", height: 88, display: "grid", placeItems: "center" }}>
          <div style={{ position: "absolute", width: 64, height: 64, borderRadius: 32, border: `3px solid ${ring > 0.6 ? GOOD : "rgba(255,255,255,.25)"}` }} />
          <div style={{ width: 20 + ring * 44, height: 20 + ring * 44, borderRadius: 40, background: ring > 0.6 ? `${GOOD}55` : "rgba(255,255,255,.12)" }} />
        </div>
        <Pad aria="Right foot" glow={!out && s.next === "R"} onPress={() => press("R")}>RIGHT ▶</Pad>
      </div>
    </div>
  );
}

// ── The cuts: each cone, on time.
// Courses in yards: points to run through; every point after the first and
// before the last is a cut.
export const COURSES = {
  cone: { test: "cone", pts: [[0, 5], [5, 5], [0, 5], [5, 5], [5, 0], [5, 5], [0, 5]], view: [-1.5, -1.5, 8, 8] },
  shuttle: { test: "shuttle", pts: [[5, 2], [10, 2], [0, 2], [5, 2]], view: [-1.5, 0, 13, 4] },
};
const CUT_SPEED = 6.2; // yards a second (slow motion)
const WINDOW = 1.6; // yards before the cone the cut can start
export function CutsGame({ game, course = "cone", onDone }) {
  const m = useMobile();
  const c = COURSES[course];
  const test = testById(c.test);
  const lens = c.pts.slice(1).map((p, i) => Math.hypot(p[0] - c.pts[i][0], p[1] - c.pts[i][1]));
  const total = lens.reduce((t, x) => t + x, 0);
  const cuts = c.pts.length - 2;
  const st = useRef({ seg: 0, s: 0, qs: [], started: false, done: false, trail: [c.pts[0]], v: CUT_SPEED });
  const [, setFrame] = useState(0);
  const [flash, setFlash] = useState(null);
  const [out, setOut] = useState(null);
  const s = st.current;
  const finish = () => {
    s.done = true;
    const exec = execOf(s.qs.length ? s.qs : [0.5]);
    const res = runTest(game, test, exec);
    const r = { exec, value: res.value, note: `${test.label}: ${res.value.toFixed(2)}` };
    setOut(r);
    setTimeout(() => onDone(r), 1100);
  };
  const cutNow = (q, word, tone) => {
    s.qs.push(q);
    s.trail.push(c.pts[s.seg + 1]);
    s.seg += 1;
    s.s = 0;
    s.v = CUT_SPEED * (0.8 + 0.35 * q);
    setFlash({ text: word, tone });
  };
  const press = () => {
    if (s.done) return;
    if (!s.started) { s.started = true; setFlash({ text: "GO", tone: "good" }); return; }
    if (s.seg >= cuts) return; // the finish
    const left = lens[s.seg] - s.s;
    if (left > WINDOW) { s.qs.push(0); setFlash({ text: "TOO EARLY — WIDE TURN", tone: "bad" }); s.s = Math.max(0, s.s - 0.8); return; }
    const q = clamp(1 - Math.abs(left - 0.15) / 1.3, 0, 1);
    cutNow(q, q > 0.8 ? "SHARP CUT" : q > 0.45 ? "GOOD CUT" : "ROUNDED IT", q > 0.45 ? "good" : "flat");
  };
  useLoop((dt) => {
    if (!s.started || s.done) return;
    s.s += s.v * dt;
    s.v = Math.min(CUT_SPEED * 1.15, s.v + 4 * dt);
    if (s.seg >= cuts) {
      if (s.s >= lens[s.seg]) { s.trail.push(c.pts[s.seg + 1]); s.seg += 1; finish(); }
    } else if (s.s > lens[s.seg] + 1.2) cutNow(0, "OVERRAN THE CONE", "bad");
    setFrame((f) => f + 1);
  }, !out);
  useKeys({ " ": press, Space: press, Enter: press, ArrowDown: press }, !out);
  // Where he is.
  const seg = Math.min(s.seg, lens.length - 1);
  const a = c.pts[seg];
  const b = c.pts[seg + 1];
  const f = s.seg >= lens.length ? 1 : clamp(s.s / lens[seg], 0, 1.3);
  const pos = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const traveled = lens.slice(0, s.seg).reduce((t, x) => t + x, 0) + (s.seg < lens.length ? Math.min(s.s, lens[s.seg]) : 0);
  const est = runTest(game, test, s.qs.length ? execOf(s.qs) : 0.5).value;
  const clock = out ? out.value : s.started ? est * (traveled / total) : 0;
  const left = s.seg < cuts ? lens[s.seg] - s.s : 99;
  const hot = s.started && !out && left <= WINDOW && left > -1.2;
  const target = s.seg < cuts ? c.pts[s.seg + 1] : null;
  const [vx, vy, vw, vh] = c.view;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ color: SOFT, fontWeight: 700, fontSize: 14 }}>{s.started ? "Cut as you reach the glowing cone." : `${cuts} cuts. Hit CUT${m ? "" : " (space)"} as you get to each cone: early and you cut wide, late and you overrun it. CUT to start.`}</div>
      <Readout items={[["CUTS", `${Math.min(s.qs.length, cuts)} / ${cuts}`], ["CLOCK", clock.toFixed(2), out ? GOLD : undefined]]} />
      <svg viewBox={`${vx} ${vy} ${vw} ${vh}`} style={{ width: "100%", maxHeight: 220, background: "linear-gradient(180deg,#1d4a2c,#163a23)", borderRadius: 12, border: `1px solid ${LINE}` }} aria-hidden>
        <polyline points={[...s.trail, pos].map((p) => p.join(",")).join(" ")} fill="none" stroke={`${GOLD}aa`} strokeWidth="0.18" strokeLinejoin="round" />
        {[...new Set(c.pts.map((p) => p.join(",")))].map((k) => {
          const [x, y] = k.split(",").map(Number);
          const on = target && target[0] === x && target[1] === y;
          return (
            <g key={k}>
              {on && <circle cx={x} cy={y} r={hot ? 0.9 : 1.2} fill="none" stroke={hot ? GOOD : "rgba(255,255,255,.5)"} strokeWidth="0.12" />}
              <polygon points={`${x - 0.3},${y + 0.3} ${x + 0.3},${y + 0.3} ${x},${y - 0.4}`} fill="#ff8a2a" />
            </g>
          );
        })}
        <circle cx={pos[0]} cy={pos[1]} r="0.42" fill={GOLD} stroke="#fff" strokeWidth="0.08" />
      </svg>
      <Flash text={out ? out.note.toUpperCase() : flash?.text} tone={out ? "good" : flash?.tone} />
      <Pad aria="Cut" glow={hot || !s.started} color={hot ? GOOD : GOLD} onPress={press} style={{ width: "100%" }}>{s.started ? "CUT" : "CUT — START"}</Pad>
    </div>
  );
}

// ── The bench: drive the bar, rep after rep.
const PUSH = 0.34; // bar height a tap
const FAIL_S = 3.5; // a rep that takes longer is the set
export function BenchGame({ game, onDone }) {
  const m = useMobile();
  const test = testById("bench");
  const cap = Math.max(4, runTest(game, test, 0.55).value);
  const st = useRef({ h: 0, reps: 0, repT: 0, started: false, done: false });
  const [, setFrame] = useState(0);
  const [flash, setFlash] = useState(null);
  const [out, setOut] = useState(null);
  const s = st.current;
  const gravity = (k) => 1.9 * Math.pow((k + 1) / cap, 1.4);
  const finish = (why) => {
    s.done = true;
    const reps = s.reps;
    const exec = clamp(0.5 + ((reps - cap) / cap) * 1.2, 0, 1);
    const r = { exec, value: reps, note: `${reps} reps at 225`, why };
    setOut(r);
    setTimeout(() => onDone(r), 1200);
  };
  const press = () => {
    if (s.done) return;
    s.started = true;
    s.h += PUSH;
    if (s.h >= 1) {
      s.reps += 1;
      s.h = 0;
      s.repT = 0;
      setFlash({ text: `${s.reps}`, tone: "good" });
    }
    setFrame((f) => f + 1);
  };
  useLoop((dt) => {
    if (!s.started || s.done) return;
    s.h = Math.max(0, s.h - gravity(s.reps) * dt);
    s.repT += dt;
    if (s.repT > FAIL_S) finish("Couldn't finish the rep — racked.");
    setFrame((f) => f + 1);
  }, !out);
  useKeys({ " ": press, Space: press, Enter: press, ArrowUp: press }, !out);
  const load = clamp(gravity(s.reps) / (PUSH * 6), 0, 1);
  const strain = s.started && !out ? clamp(s.repT / FAIL_S, 0, 1) : 0;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ color: SOFT, fontWeight: 700, fontSize: 14 }}>{s.started ? "Drive it. It gets heavier every rep." : `225 pounds. Tap PUSH${m ? "" : " (space)"} fast to drive the bar to lockout. It gets heavier every rep — take more than ${FAIL_S} seconds on one and the set's over.`}</div>
      <Readout items={[["REPS", `${s.reps}`, GOLD], ["FATIGUE", `${Math.round(load * 100)}%`, load > 0.8 ? BAD : undefined]]} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 22px", gap: 10, alignItems: "stretch" }}>
        <div aria-hidden style={{ position: "relative", height: 150, borderRadius: 12, background: "#0b1426", border: `1px solid ${LINE}`, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: 14, borderTop: `2px dashed ${GOOD}88` }} />
          <div style={{ position: "absolute", left: 8, top: 0, fontSize: 9, fontWeight: 900, color: GOOD }}>LOCKOUT</div>
          <div style={{ position: "absolute", left: "8%", right: "8%", bottom: `${10 + s.h * 112}px`, height: 6, borderRadius: 3, background: "#cfd6e2", transition: "bottom .05s linear" }}>
            {[-1, 1].map((d) => <div key={d} style={{ position: "absolute", [d < 0 ? "left" : "right"]: -6, top: -17, width: 14, height: 40, borderRadius: 4, background: "#2b3a57", border: "2px solid #6c7a95" }} />)}
          </div>
        </div>
        <div aria-hidden style={{ position: "relative", borderRadius: 11, background: "#0b1426", border: `1px solid ${LINE}`, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${strain * 100}%`, background: strain > 0.7 ? BAD : GOLD }} />
        </div>
      </div>
      <Flash text={out ? `${out.note.toUpperCase()}` : flash?.text} tone={out ? "good" : flash?.tone} />
      <Pad aria="Push" glow={!out} onPress={press} style={{ width: "100%" }}>PUSH</Pad>
      <div style={{ color: MUTED, fontSize: 11, fontWeight: 800, textAlign: "center" }}>STRAIN ON THIS REP: THE BAR ON THE RIGHT</div>
    </div>
  );
}

// ── A combine test's game: the 40 strides, the cone and shuttle cut, the
// bench pushes, the jumps keep the meter.
export function TestGame({ game, test, onDone, speed = 1.2 }) {
  if (test.id === "forty") return <StrideGame game={game} onDone={onDone} />;
  if (test.id === "cone" || test.id === "shuttle") return <CutsGame game={game} course={test.id} onDone={onDone} />;
  if (test.id === "bench") return <BenchGame game={game} onDone={onDone} />;
  return <Meter key={test.id} speed={speed} onStop={(exec) => onDone({ exec })} />;
}
// A training week's game by the activity's `game`.
export function TrainingGame({ game, activity, onDone }) {
  if (activity.game === "stride") return <StrideGame game={game} cta="Speed camp" onDone={onDone} />;
  if (activity.game === "cuts") return <CutsGame game={game} course={activity.course || "cone"} onDone={onDone} />;
  if (activity.game === "bench") return <BenchGame game={game} onDone={onDone} />;
  return <Meter speed={1.3} onStop={(exec) => setTimeout(() => onDone({ exec }), 600)} />;
}
