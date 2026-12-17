// src/sim/anim/tuning.js — every animation-wide number the Animation Tester can tune, in one list, grouped the way
// they're talked about (user, 2026-12-15: sliders for the run / steps, grouped by rating). The values live in
// LOCO (locomotion.js), GAIT (procedural.js) and STYLE (style.js); a saved tuning (library/motion-anim-tuning.json,
// GET / POST /api/motion/anim-tuning) is only what differs from the code's defaults, applied on load — by the
// tester and the 3D tab — so everybody draws the same. When a tuning is settled, Claude can bake it into the code
// defaults.
import { LOCO } from "./locomotion.js";
import { GAIT } from "./procedural.js";
import { STYLE } from "./style.js";

const ROOT = { LOCO, GAIT, STYLE };

// [path, label, min, max, step]
export const TUNE_GROUPS = [
  { key: "run", label: "Run (every player)", note: "How a man runs at a given speed, before his ratings.", sliders: [
    ["LOCO.runHip", "Hip height jogging (yd)", 0.8, 1.0, 0.005],
    ["LOCO.hipPerSpeed", "Hips lower per yd/s", 0, 0.02, 0.0005],
    ["LOCO.hipDrive", "Hips lower driving out", 0, 0.06, 0.002],
    ["LOCO.lean", "Base lean (yd)", 0, 0.15, 0.005],
    ["LOCO.leanPerSpeed", "Lean per yd/s", 0, 0.03, 0.001],
    ["LOCO.leanDrive", "Lean speeding up", 0, 0.06, 0.002],
    ["LOCO.leanBrake", "Sit back braking", 0, 0.06, 0.002],
    ["LOCO.leanMax", "Most lean", 0.15, 0.5, 0.01],
    ["LOCO.turnLean", "Lean into a turn", 0, 0.05, 0.001],
    ["LOCO.turnLeanMax", "Most turn lean", 0, 0.35, 0.01],
    ["LOCO.plantDrop", "Hips drop on a plant", 0, 0.15, 0.005],
    ["LOCO.bounce", "Bounce", 0, 0.08, 0.002],
    ["LOCO.armSwing", "Arm swing", 0.05, 0.45, 0.01],
    ["LOCO.armRise", "Hands up toward the chin", 0, 0.3, 0.01],
    ["LOCO.stepWidth.run", "Base width running", 0.05, 0.25, 0.005],
  ] },
  { key: "pedal", label: "Backpedal, shuffle, standing", note: "DBs / LBs opening up, mirror steps, a ready stance.", sliders: [
    ["LOCO.pedalHip", "Hip height backpedal", 0.72, 0.95, 0.005],
    ["LOCO.pedalLean", "Chest over the toes", 0, 0.3, 0.01],
    ["LOCO.stepWidth.pedal", "Base width backpedal", 0.08, 0.3, 0.005],
    ["LOCO.shuffleHip", "Hip height shuffle", 0.72, 0.95, 0.005],
    ["LOCO.shuffleLean", "Lean shuffling", 0, 0.3, 0.01],
    ["LOCO.stepWidth.shuffle", "Base width shuffle", 0.15, 0.45, 0.005],
    ["LOCO.standHip.def", "Hip height ready (defense)", 0.75, 0.98, 0.005],
    ["LOCO.standHip.off", "Hip height standing (offense)", 0.8, 1.0, 0.005],
    ["LOCO.standLean", "Lean standing", 0, 0.25, 0.01],
  ] },
  { key: "steps", label: "Steps", note: "Stride length and how long a foot stays down, from speed.", sliders: [
    ["GAIT.stepBase", "Step at a walk (yd)", 0.2, 0.8, 0.01],
    ["GAIT.stepPerSpeed", "Longer per yd/s", 0.05, 0.25, 0.005],
    ["GAIT.stepMax", "Longest step (yd)", 1.2, 2.2, 0.05],
    ["GAIT.contactLen", "Foot down time (× 1 / speed)", 0.4, 2, 0.05],
    ["GAIT.minContact", "Foot down, sprinting (s)", 0.03, 0.15, 0.005],
    ["GAIT.liftPerSpeed", "Foot lift per yd/s", 0, 0.06, 0.002],
    ["GAIT.liftMax", "Most foot lift", 0.1, 0.5, 0.01],
  ] },
  { key: "effort", label: "Effort (speed rating)", note: "Speed against HIS top speed: a fast man cruising looks easy where a slow man strains.", sliders: [
    ["STYLE.effort.lean", "Extra lean at full effort", 0, 0.15, 0.005],
    ["STYLE.effort.armBase", "Arm drive cruising", 0.2, 1, 0.02],
    ["STYLE.effort.arms", "Extra arm drive at full effort", 0, 1, 0.02],
    ["STYLE.effort.easyStride", "Longer strides cruising", 0, 0.5, 0.01],
    ["STYLE.size.speedStride", "Stride from the speed rating", 0, 1.5, 0.05],
  ] },
  { key: "agility", label: "Agility rating", note: "Agile men sink lower and quicker into a plant and chop into a break; stiff men stay upright.", sliders: [
    ["STYLE.agility.plant", "Plant sink from agility", 0, 4, 0.1],
    ["STYLE.agility.quick", "Posture speed from agility", 0, 4, 0.1],
    ["STYLE.agility.turnLean", "Turn lean from agility", 0, 4, 0.1],
    ["STYLE.agility.hipTurn", "Hip turn speed from agility", 0, 4, 0.1],
    ["STYLE.agility.chop", "Chop steps into a break", 0, 0.6, 0.01],
  ] },
  { key: "size", label: "Size (height, weight)", note: "Taller = longer strides; heavier = heavier steps, wider base.", sliders: [
    ["STYLE.size.stride", "Stride from height", 0, 2, 0.05],
    ["STYLE.size.bounce", "Less bounce from weight", 0, 2, 0.05],
    ["STYLE.size.width", "Wider base from weight", 0, 1.5, 0.05],
  ] },
  { key: "signature", label: "Personal signature", note: "A small fixed difference per player, so two men with the same ratings don't move as clones.", sliders: [
    ["STYLE.signature.stride", "Stride ±", 0, 0.15, 0.005],
    ["STYLE.signature.arms", "Arm swing ±", 0, 0.4, 0.01],
    ["STYLE.signature.bounce", "Bounce ±", 0, 0.6, 0.02],
    ["STYLE.signature.width", "Base width ±", 0, 0.4, 0.01],
    ["STYLE.signature.elbows", "Hands wide / tight ± (yd)", 0, 0.12, 0.005],
  ] },
];

const getAt = (path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), ROOT);
const setAt = (path, v) => { const ks = path.split("."); const last = ks.pop(); const o = ks.reduce((a, k) => a && a[k], ROOT); if (o && typeof o[last] === "number") o[last] = v; };
export const PATHS = TUNE_GROUPS.flatMap((g) => g.sliders.map((s) => s[0]));
export const DEFAULTS = Object.fromEntries(PATHS.map((p) => [p, getAt(p)]));

let version = 0;
export const tuningVersion = () => version;
export const tuneValue = (path) => getAt(path);
export function setTune(path, v) {
  if (!PATHS.includes(path) || !Number.isFinite(v)) return;
  setAt(path, v); version++;
}
// values: { path: number } (a saved tuning); everything not in it goes back to the code's default
export function applyTuning(values) {
  PATHS.forEach((p) => setAt(p, values && Number.isFinite(values[p]) ? values[p] : DEFAULTS[p]));
  version++;
}
// what differs from the code's defaults (what gets saved)
export function tuningValues() {
  const out = {};
  PATHS.forEach((p) => { const v = getAt(p); if (Math.abs(v - DEFAULTS[p]) > 1e-9) out[p] = v; });
  return out;
}
