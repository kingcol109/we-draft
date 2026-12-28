// src/utils/playerSeoText.js
//
// The player page's search title and its one-paragraph summary under the
// hero (user, 2026-12-28: Google was writing its own snippets out of the
// measurement pills and the footer). Like playerMetaDescription.js: only
// facts the page already has, never an evaluation's text; a missing fact is
// left out.
const TITLE_LENGTH = 60;

const NOUNS = {
  QB: "quarterback", RB: "running back", FB: "fullback", WR: "wide receiver", TE: "tight end",
  OL: "offensive lineman", OT: "offensive tackle", OG: "offensive guard", IOL: "interior offensive lineman", C: "center",
  DL: "defensive lineman", DT: "defensive tackle", EDGE: "edge rusher", LB: "linebacker",
  DB: "defensive back", CB: "cornerback", S: "safety", K: "kicker", P: "punter", LS: "long snapper",
};

const text = (v) => String(v ?? "").trim();
const yearOf = (v) => (/^\d{4}$/.test(text(v)) ? text(v) : "");
const article = (s) => (/^[aeiou]/i.test(s) ? "an" : "a");

// "Julian Armella Scouting Report: 2027 NFL Draft, UCLA OL" — a long name
// or school drops the school first, then the position, to fit ~60 characters.
export function buildPlayerTitle({ name, school, position, classYear } = {}) {
  const year = yearOf(classYear);
  const lead = `${text(name)} Scouting Report: ${year ? `${year} ` : ""}NFL Draft`.trim();
  const tails = [[text(school), text(position)].filter(Boolean).join(" "), text(position)].filter(Boolean);
  return tails.map((t) => `${lead}, ${t}`).find((t) => t.length <= TITLE_LENGTH) || lead;
}

/**
 * "Jared Curtis is a 6'3", 230-pound quarterback at Vanderbilt in the 2029
 * NFL Draft class. We-Draft.com's latest weekly mock has him going No. 6 …"
 * mock: { overall, teamName } · drafted: { round, pick, teamName } ·
 * past: his draft has happened · inPortal: he has left `school`.
 * No pronouns beyond the site's own ("him"). "" without a name and position.
 */
export function buildPlayerSummary({ name, school, position, classYear, height, weight, communityGrade, mock, drafted, past, inPortal } = {}) {
  const who = text(name), pos = text(position), sch = text(school), year = yearOf(classYear);
  if (!who || !pos) return "";
  const size = [text(height), /^\d+(\.\d+)?$/.test(text(weight)) ? `${text(weight)}-pound` : ""].filter(Boolean).join(", ");
  const what = [size, NOUNS[pos.toUpperCase()] || pos].filter(Boolean).join(" ");
  const from = !sch ? "" : drafted || past ? ` from ${sch}` : inPortal ? `, in the transfer portal from ${sch}` : ` at ${sch}`;
  const inClass = !year || drafted ? "" : past ? ` who was in the ${year} NFL Draft class` : ` in the ${year} NFL Draft class`;
  const where = inPortal && !past && !drafted ? `${inClass}${from}` : `${from}${inClass}`;
  const out = [`${who} is ${article(what)} ${what}${where}.`];
  if (drafted) out.push(`The ${drafted.teamName} took him in round ${drafted.round}, No. ${drafted.pick} overall${year ? `, in the ${year} NFL Draft` : ""}.`);
  else if (mock && !past) out.push(`We-Draft.com's latest weekly mock has him going No. ${mock.overall} to the ${mock.teamName}.`);
  const grade = text(communityGrade);
  if (grade && grade !== "Watchlist") out.push(`The We-Draft.com community grade is ${grade}.`);
  return out.join(" ");
}
