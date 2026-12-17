// src/utils/universeTeams.js — the fictional universe's leagues (user, 2026-12-15): the WFL (one team for every
// NFL team) and the WCAA (one for every FBS school), for the Football Sim. Each fictional team is based on a real
// one: it starts from that team's colors and conference and gets its own name / place / abbreviation; anything
// can be tweaked in Admin → Branding → Teams → WFL / WCAA. Logos (own art, image links like the rest of the site's
// logos): Logo, LogoDark (for dark / team-color fills), LogoAlt1–3.
//
// Stored: config/universeWfl and config/universeWcaa, { teams: { [real team's doc id]: overrides }, updatedAt }.
// Only what was set is stored — colors not tweaked keep following the real team. A real team added later gets
// its counterpart automatically. Own art only: fictional teams never use the real team's logos.
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "../firebase";

export const UNIVERSE = {
  wfl: { key: "wfl", label: "WFL", long: "World Football League", basedOn: "NFL", baseCollection: "nfl", configDoc: "universeWfl" },
  wcaa: { key: "wcaa", label: "WCAA", long: "WCAA (college)", basedOn: "FBS", baseCollection: "schools", configDoc: "universeWcaa" },
};

// The editable fields of a fictional team (everything else comes from the real one)
export const LOGO_FIELDS = [
  { key: "Logo", label: "Logo", dark: false },
  { key: "LogoDark", label: "Logo (Dark)", dark: true, hint: "for dark backgrounds and team-color fills" },
  { key: "LogoAlt1", label: "Alternate Logo 1", dark: false },
  { key: "LogoAlt2", label: "Alternate Logo 2", dark: false },
  { key: "LogoAlt3", label: "Alternate Logo 3", dark: false },
];
export const UNIVERSE_FIELDS = ["Location", "Name", "Abbreviation", "Conference", "Color1", "Color2", "Color3", ...LOGO_FIELDS.map((f) => f.key)];
export const isHex = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

// a real team as the base: { id, label, location, mascot, abbr, conference, colors }
export function baseOf(league, d) {
  if (league === "wfl") {
    return {
      id: d.id, label: `${d.City || ""} ${d.Team || d.id}`.trim(), location: d.City || "", mascot: d.Team || "",
      abbr: d.Abbreviation || d.id, conference: d.Conference || "", Color1: d.Color1 || "", Color2: d.Color2 || "",
    };
  }
  return {
    id: d.id, label: [d.School || d.id, d.Mascot].filter(Boolean).join(" "), location: d.School || d.id, mascot: d.Mascot || "",
    abbr: d.Short || d.Abbreviation || "", conference: d.Conference || "", Color1: d.Color1 || "", Color2: d.Color2 || "",
  };
}
// WCAA: FBS schools only
export const inUniverse = (league, d) => league === "wfl" || (!d.FCS && (!d.Division || d.Division === "FBS"));

// base + overrides → the fictional team as the sim / graphics use it
export function resolveTeam(league, base, ov = {}) {
  const pick = (k, fallback) => (ov[k] != null && ov[k] !== "" ? ov[k] : fallback);
  const c1 = pick("Color1", isHex(base.Color1) ? base.Color1 : "#3a4a66");
  const c2 = pick("Color2", isHex(base.Color2) ? base.Color2 : "#c9a227");
  return {
    id: base.id,
    league,
    basedOn: base.label,
    location: ov.Location || "",
    name: ov.Name || "",
    abbreviation: ov.Abbreviation || "",
    conference: pick("Conference", base.conference),
    Color1: c1,
    Color2: c2,
    Color3: ov.Color3 || "#ffffff",
    Logo: ov.Logo || "",
    LogoDark: ov.LogoDark || ov.Logo || "",   // no dark version yet: the regular one
    LogoAlt1: ov.LogoAlt1 || "",
    LogoAlt2: ov.LogoAlt2 || "",
    LogoAlt3: ov.LogoAlt3 || "",
    named: !!(ov.Name && ov.Location),
    colorsChanged: ["Color1", "Color2"].some((k) => isHex(ov[k]) && ov[k].toLowerCase() !== String(base[k] || "").toLowerCase()) || isHex(ov.Color3),
  };
}
// what to call a fictional team before it has a name
export const displayName = (t) => (t.named ? `${t.location} ${t.name}` : t.name || t.location || `Unnamed (based on ${t.basedOn})`);

// The whole league: every real team's counterpart, resolved. → { teams: [...], overrides, bases }
export async function loadUniverse(league) {
  const U = UNIVERSE[league];
  const [snap, cfg] = await Promise.all([getDocs(collection(db, U.baseCollection)), getDoc(doc(db, "config", U.configDoc))]);
  const overrides = (cfg.exists() && cfg.data().teams) || {};
  const bases = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => inUniverse(league, d)).map((d) => baseOf(league, d));
  const teams = bases.map((b) => resolveTeam(league, b, overrides[b.id] || {}));
  teams.sort((a, b) => a.basedOn.localeCompare(b.basedOn));
  return { teams, overrides, bases };
}
