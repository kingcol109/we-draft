// src/hoops/lib/traits.js — the strengths and weaknesses evaluators pick from.
// Admins and contributors edit them in Admin → Upkeep (hoopsConfig/traits);
// until the first edit, the list is DEFAULTS (the user's, 2026-12-30, less the
// near-repeats that would split votes: Leaping Ability beside Vertical Jump).
//
// A trait is { id, name } and evaluations store the id, so a rename shows up
// everywhere at once. A deleted one disappears from every evaluation; adding
// the same name again gives it the same id, which brings those picks back.
import { slugify } from "./constants";

const DEFAULTS = {
  Offense: ["Three-Point Shooting", "Mid-Range Shooting", "Free Throw Shooting", "Finishing", "Driving", "Ball Handling", "Shot Creation", "Passing", "Playmaking", "Basketball IQ", "Off-Ball Movement", "Post Scoring", "Pick-and-Roll Offense", "Offensive Rebounding", "Ball Security", "Footwork", "Clutch Scoring"],
  Defense: ["Perimeter Defense", "Help Defense", "Defensive IQ", "Lateral Quickness", "Rim Protection", "Steals", "Defensive Rebounding", "Closeouts", "Pick-and-Roll Defense", "Post Defense", "Defensive Versatility", "Screen Navigation", "Transition Defense", "Defensive Discipline", "Physicality"],
  "Athletic / Physical": ["Speed", "Vertical Jump", "Quickness", "Strength", "Length", "Height", "Frame", "Body Control", "Explosiveness", "Endurance", "Durability", "Flexibility", "Motor"],
};
const DEFAULT_GROUPS = Object.entries(DEFAULTS).map(([name, list]) => ({ name, traits: list.map((t) => ({ id: slugify(t), name: t })) }));
export const traitGroups = (saved) => (saved?.length ? saved : DEFAULT_GROUPS);
export const traitNames = (groups) => Object.fromEntries(groups.flatMap((g) => g.traits.map((t) => [t.id, t.name])));
// An evaluation with its trait ids turned into today's names.
export const withTraitNames = (e, names) => ({ ...e, ...Object.fromEntries(["strengths", "weaknesses"].map((k) => [k, (e?.[k] || []).map((id) => names[id]).filter(Boolean)])) });

// ── Edits ── each takes the groups and returns new ones, or throws a message to show.
const MAX = 40;
function checked(groups, raw, self) {
  const name = String(raw || "").trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Type a name first.");
  if (name.length > MAX) throw new Error(`Keep it to ${MAX} characters.`);
  const g = groups.find((x) => x.traits.some((t) => t.id !== self && t.name.toLowerCase() === name.toLowerCase()));
  if (g) throw new Error(`${name} is already in ${g.name}.`);
  return name;
}
const inGroup = (groups, group, fn) => groups.map((g) => (g.name === group ? { ...g, traits: fn(g.traits) } : g));
export function addTrait(groups, group, raw) {
  const name = checked(groups, raw);
  const taken = traitNames(groups);
  const base = slugify(name) || "trait";
  let id = base;
  for (let n = 2; taken[id]; n++) id = `${base}-${n}`;
  return inGroup(groups, group, (list) => [...list, { id, name }]);
}
export function renameTrait(groups, group, id, raw) {
  const name = checked(groups, raw, id);
  if (!groups.some((g) => g.name === group && g.traits.some((t) => t.id === id))) throw new Error("That trait was already deleted.");
  return inGroup(groups, group, (list) => list.map((t) => (t.id === id ? { ...t, name } : t)));
}
export const deleteTrait = (groups, group, id) => inGroup(groups, group, (list) => list.filter((t) => t.id !== id));
