// src/hoops/lib/suggestions.js — the Suggestions button's words
// (Suggest.jsx, admin/AdminSuggestions.jsx).
export const SUGGESTION_KINDS = { layout: "Layout", content: "Content" };
export const SUGGESTION_MAX = 2000; // firestore.rules checks it too

const ADMIN_TABS = { todo: "To Do", players: "Players", add: "Add Players", board: "Board Order", mocks: "Weekly Mock", upkeep: "Upkeep", order: "Draft Order", contributors: "Contributors", suggestions: "Suggestions" };
// "/hoops/player/aj-dybantsa" → "AJ Dybantsa".
export function pageName(path, players = []) {
  const [, , section, arg, pos] = String(path || "").split(/[?#]/)[0].split("/");
  if (!section) return "Hoops home";
  if (section === "board") return [arg, pos, "Board"].filter(Boolean).join(" ");
  if (section === "my-board") return [arg, "My Board"].filter(Boolean).join(" ");
  if (section === "draftsim") return "Draft Sim";
  if (section === "mocks") return "Weekly Mock";
  if (section === "admin") return `Admin: ${ADMIN_TABS[arg] || "To Do"}`;
  if (section === "player") { const p = players.find((x) => x.Slug === arg); return p ? `${p.First} ${p.Last}` : arg || "Player"; }
  return path;
}
