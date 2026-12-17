// src/components/simAdmin/PlayCall.jsx — the 3D view's play call (user, 2026-12-16: "open 3D sim so i can do drives
// with variance and whole playbook"): any play in the playbook, from any formation it's drawn up for, against a
// defense picked or rolled fresh every snap, with or without variance (each player's form on the day, variance.js).
import { OFFENSE_PLAYS, FORMATIONS, FRONTS, COVERAGES, coveragesFor } from "../../sim/playbook";

export const DEFAULT_CALL = { play: "smash", formation: "spreadWeak", defense: "random", front: "nickel", coverage: "tampa2", variance: true };

// a call whose formation / coverage the play / front can't run is put right
export function fixCall(c) {
  const out = { ...c };
  const P = OFFENSE_PLAYS[out.play] || OFFENSE_PLAYS.smash;
  if (!OFFENSE_PLAYS[out.play]) out.play = "smash";
  if (!P.formations.includes(out.formation)) out.formation = P.formations[0];
  if (!FRONTS[out.front]) out.front = "nickel";
  const cov = coveragesFor(out.front);
  if (!cov.includes(out.coverage)) out.coverage = cov[0];
  return out;
}

// the defense for one snap: the picked one, or a fresh roll (rand: () => 0..1)
export function defenseFor(call, rand = Math.random) {
  if (call.defense !== "random") return { front: call.front, coverage: call.coverage };
  const fronts = Object.keys(FRONTS);
  const front = fronts[Math.floor(rand() * fronts.length)];
  const cov = coveragesFor(front);
  return { front, coverage: cov[Math.floor(rand() * cov.length)] };
}
export const defenseLabel = (d) => `${FRONTS[d.front] || d.front} · ${COVERAGES[d.coverage] || d.coverage}`;

const sel = { background: "#1b2538", color: "#e8edf5", border: "1px solid #334058", borderRadius: 8, padding: "4px 8px", fontSize: 12, fontWeight: 700 };
const lab = { fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.4, color: "#9fb0c8" };

export default function PlayCall({ call, onChange, chip }) {
  const set = (patch) => onChange(fixCall({ ...call, ...patch }));
  const plays = Object.entries(OFFENSE_PLAYS);
  const runs = plays.filter(([, p]) => p.type === "run"), passes = plays.filter(([, p]) => p.type === "pass");
  const blur = (ev) => ev.currentTarget.blur(); // (Space must snap, not re-open a select)
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span style={lab}>Play</span>
      <select value={call.play} onChange={(ev) => { set({ play: ev.target.value }); blur(ev); }} style={sel}>
        <optgroup label="Runs">{runs.map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</optgroup>
        <optgroup label="Passes">{passes.map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</optgroup>
      </select>
      <select value={call.formation} onChange={(ev) => { set({ formation: ev.target.value }); blur(ev); }} style={sel}>
        {OFFENSE_PLAYS[call.play].formations.map((f) => <option key={f} value={f}>{(FORMATIONS[f] && FORMATIONS[f].label) || f}</option>)}
      </select>
      <span style={{ ...lab, marginLeft: 6 }}>Defense</span>
      <button style={chip(call.defense === "random")} onClick={(ev) => { set({ defense: "random" }); blur(ev); }}>Random each snap</button>
      <button style={chip(call.defense !== "random")} onClick={(ev) => { set({ defense: "pick" }); blur(ev); }}>Pick</button>
      {call.defense !== "random" && <>
        <select value={call.front} onChange={(ev) => { set({ front: ev.target.value }); blur(ev); }} style={sel}>
          {Object.entries(FRONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={call.coverage} onChange={(ev) => { set({ coverage: ev.target.value }); blur(ev); }} style={sel}>
          {coveragesFor(call.front).map((k) => <option key={k} value={k}>{COVERAGES[k]}</option>)}
        </select>
      </>}
      <button style={{ ...chip(call.variance), marginLeft: 6 }} onClick={(ev) => { set({ variance: !call.variance }); blur(ev); }} title="Each player's form on the day (sharp / off) — the 2D sim's variance">
        Variance {call.variance ? "on" : "off"}
      </button>
    </div>
  );
}
