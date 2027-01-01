// src/utils/playerSeoText.js
//
// The player page's search title and its one-paragraph summary under the
// hero (user, 2026-12-28: Google was writing its own snippets out of the
// measurement pills and the footer). Like playerMetaDescription.js: only
// facts the page already has, never an evaluation's text; a missing fact is
// left out.
const TITLE_LENGTH = 60;
// "NFL draft" and "draft projection" are what people search with a
// prospect's name, far more than "scouting report" (user, 2027-01-01).
// These classes lead with them; the rest keep the older wording.
const PROJECTION_YEARS = ["2027", "2028"];
const PROJECTION_TITLE_LENGTH = 65;

const NOUNS = {
  QB: "quarterback", RB: "running back", FB: "fullback", WR: "wide receiver", TE: "tight end",
  OL: "offensive lineman", OT: "offensive tackle", OG: "offensive guard", IOL: "interior offensive lineman", C: "center",
  DL: "defensive lineman", DT: "defensive tackle", EDGE: "edge rusher", LB: "linebacker",
  DB: "defensive back", CB: "cornerback", S: "safety", K: "kicker", P: "punter", LS: "long snapper",
};

const text = (v) => String(v ?? "").trim();
const yearOf = (v) => (/^\d{4}$/.test(text(v)) ? text(v) : "");
const possessive = (n) => (n.endsWith("s") ? `${n}'` : `${n}'s`);
const article = (s) => (/^[aeiou]/i.test(s) ? "an" : "a");

// "Trinidad Chambliss NFL Draft 2027: Projection & Scouting Report" for the
// PROJECTION_YEARS (a long name drops the scouting report). Other classes:
// "Jared Curtis Scouting Report: 2029 NFL Draft, Vanderbilt QB" — a long name
// or school drops the school first, then the position, to fit ~60 characters.
export function buildPlayerTitle({ name, school, position, classYear } = {}) {
  const year = yearOf(classYear);
  if (PROJECTION_YEARS.includes(year)) {
    const short = `${text(name)} NFL Draft ${year}: Projection`;
    const full = `${short} & Scouting Report`;
    return full.length <= PROJECTION_TITLE_LENGTH ? full : short;
  }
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
  if (grade && grade !== "Watchlist") {
    out.push(PROJECTION_YEARS.includes(year) && !past && !drafted
      ? `${possessive(who)} NFL Draft projection is ${grade}, based on We-Draft.com community grades.`
      : `The We-Draft.com community grade is ${grade}.`);
  }
  return out.join(" ");
}
