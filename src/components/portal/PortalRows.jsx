// src/components/portal/PortalRows.jsx
//
// A transfer's row, shared by Portal News (pages/PortalNews.jsx) and the team
// portal pages' incoming class (components/portal/TeamIncoming.jsx) — user,
// 2026-12-27: the team pages get the WX layout the mocks have:
//   PlayerRow    he has an action shot placed: his graphic as a flip card
//                (front: PortalNewsGraphic.jsx, back: ScoutCard.jsx CardBack),
//                his route, write-up, stats and links
//   HeadshotRow  he hasn't: headshot, write-up, stats, career path
// Both take an Entry (utils/portalNews.js). The same entry draws the same
// graphic on either page. Optional extras on it, for team pages: stars
// (transfer stars), bio (his facts, when he has no players doc), statLine
// (his season as one line, when there are no stats to box).
// teamPage: the row is already on his new team's page (no link to itself).
// fans: { odds: [[slug, %]], teams } — where fans send him, his top three in
// the mock portal (utils/portalMock.js), while he's in the portal.
// more: { to, label } — "read the rest", under a shortened write-up.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { playerHref, schoolHref } from "../../utils/events";
import { FlipCard, CardBack, teamTheme } from "../ScoutCard";
import { usePortalCover } from "../PortalNewsGraphic";
import { useCareerPath, CareerStop } from "../PlayerEligibilityInfo";
import TransferStars from "../TransferStars";
import { fetchPortalTeamPage } from "../../utils/portalData";
import { portalTeamSlug } from "../../utils/portalTeams";
import { seasonsLeft } from "../../utils/eligibility";
import { OddsTiles } from "./FanBits";
import { isProjected, newsStatusOf, newsDate, statsTitleOf, eligibilityText } from "../../utils/portalNews";

const GOLD = "#f6a21d";
const NAVY = "#070d18";
const BLUE = "#0055a5";
const BODY = "Arial, sans-serif";
const HEAD = "'Arial Black', Arial, sans-serif";
export const SR_ONLY = { position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 };
export const POSITION_NAMES = {
  QB: "quarterback", RB: "running back", WR: "wide receiver", TE: "tight end", OL: "offensive lineman", OT: "offensive tackle", IOL: "interior offensive lineman",
  EDGE: "edge rusher", DL: "defensive lineman", DT: "defensive tackle", LB: "linebacker", DB: "defensive back", CB: "cornerback", S: "safety", K: "kicker", P: "punter",
};
export const nameOf = (e) => `${e.first} ${e.last}`;
export const graphicAlt = (e) => (e.status === "committed"
  ? `${nameOf(e)}, ${POSITION_NAMES[e.pos] || e.pos}, transfers from ${e.from} to ${e.to}`
  : isProjected(e) ? `${nameOf(e)}, ${POSITION_NAMES[e.pos] || e.pos} from ${e.from}, projected to enter the transfer portal`
  : `${nameOf(e)}, ${POSITION_NAMES[e.pos] || e.pos} from ${e.from}, enters the transfer portal`);
// "Pittsburgh, in the transfer portal" / "…, projected to enter the transfer portal".
export const whereOf = (e) => `${e.from}, ${isProjected(e) ? "projected to enter" : "in"} the transfer portal`;


// A school's colors for a player's row: { c1, c2, deep, mid, accent } (teamTheme).
export const themeOf = (school) => teamTheme(school ? { Color1: school.Color1, Color2: school.Color2 } : {});
// The site's own (We-Draft blue and gold): the card back of a player still in
// the portal — he has no new school's colors yet.
const SITE_THEME = { c1: BLUE, c2: GOLD, deep: NAVY, mid: "#0b2a55", accent: GOLD };
// His new school's logo, while there isn't one: a gold question mark.
const UNKNOWN_LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="80" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="84" text-anchor="middle" fill="#f6a21d">?</text></svg>')}`;


// A section's icon: the portal (entered), a check (committed).
export function StatusIcon({ status, size = 20, color = "#fff" }) {
  return status === "committed" ? (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10" fill={color} /><path d="M7 12.5 L10.5 16 L17 9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}><ellipse cx="12" cy="12" rx="9" ry="10.5" fill="none" stroke={color} strokeWidth="2.4" /><ellipse cx="12" cy="12" rx="4.5" ry="6" fill={color} /></svg>
  );
}


// ── One player ──
export function Logo({ school, size }) {
  const src = school?.Logo1 || school?.LogoDark;
  return src ? <img loading="lazy" src={src} alt="" style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} /> : null;
}
// Where he's coming from → going to (a question mark while he's in the portal).
function Route({ e, schools, isMobile, big }) {
  const size = big ? 30 : 24;
  const font = big ? 17 : 14;
  const school = (name, strong) => (
    <Link to={schoolHref(name)} style={{ display: "inline-flex", alignItems: "center", gap: 6, color: strong ? "#1c2330" : "#5a6475", textDecoration: "none", fontWeight: strong ? 900 : 800, minWidth: 0 }}>
      <Logo school={schools[name]} size={size} /><span style={{ whiteSpace: "nowrap" }}>{name}</span>
    </Link>
  );
  return (
    <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 10, flexWrap: "wrap", fontFamily: BODY, fontSize: font }}>
      {school(e.from, false)}
      <svg width={big ? 34 : 26} height={14} viewBox="0 0 34 14" aria-hidden="true" style={{ flexShrink: 0 }}>
        {[0, 10, 20].map((x, i) => <path key={x} d={`M${x + 2} 2 L${x + 9} 7 L${x + 2} 12`} fill="none" stroke={GOLD} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity={0.45 + i * 0.27} />)}
      </svg>
      {e.status === "committed" ? school(e.to, true) : (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, border: `2px dashed ${GOLD}`, borderRadius: 8, padding: big ? "3px 10px" : "2px 8px", fontWeight: 900, color: "#9a5b00", fontSize: font - 2, letterSpacing: "0.04em", textTransform: "uppercase" }}>
          <span style={{ fontFamily: HEAD, fontSize: font + 2 }}>?</span> Undecided
        </span>
      )}
    </div>
  );
}
// Projected players (not in the portal yet) wear their own violet, dashed pill.
function StatusPill({ e }) {
  const s = newsStatusOf(e);
  const proj = isProjected(e);
  const day = proj ? "" : newsDate(e.date); // (no "entered on" day: he hasn't)
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 12px 5px 8px", borderRadius: 999, fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", background: s.tint, color: s.ink, border: proj ? `1.5px dashed ${s.c1}` : `1px solid ${s.c1}55` }}>
      <StatusIcon status={e.status} size={14} color={s.c1} />{s.short}{day && <span style={{ opacity: 0.7 }}>· {day}</span>}
    </span>
  );
}
function Bio({ e, p }) {
  // His years of eligibility left (for the season the portal feeds), not his draft class.
  const bits = p || !e.bio ? [e.pos, p?.Height, p?.Weight ? `${p.Weight} lbs` : "", eligibilityText(p, seasonsLeft)].filter(Boolean) : [e.pos, ...e.bio];
  return <div style={{ fontFamily: BODY, fontSize: 13, fontWeight: 800, color: "#7a8597", letterSpacing: "0.02em" }}>{bits.join("  ·  ")}</div>;
}
function Note({ note, color, size = 15, more = null }) {
  if (!note) return null;
  return (
    <div style={{ fontSize: size, lineHeight: 1.65, fontWeight: 600, fontFamily: BODY, color: "#3a4352", borderLeft: `3px solid ${color}`, paddingLeft: 12 }}>
      {String(note).split(/\n{2,}/).map((t, i) => <p key={i} style={{ margin: i ? "8px 0 0" : 0 }}>{t}</p>)}
      {more?.to && <Link to={more.to} style={{ display: "inline-block", marginTop: 6, fontSize: size - 1, fontWeight: 900, color, textDecoration: "none" }}>{more.label} →</Link>}
    </div>
  );
}
// An entered player's potential destinations (the admin's three), in place
// of his stats — each to its team's portal page, We-Draft.com's pick marked.
function Destinations({ e, schools, isMobile }) {
  const list = (e.destinations || []).filter(Boolean);
  return (
    <div>
      <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: list.includes(e.prediction) ? 16 : 6 }}>Potential destinations</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))`, gap: isMobile ? 6 : 8 }}>
        {list.map((name) => {
          const sc = schools[name];
          const pick = name === e.prediction;
          const c1 = /^#?[0-9a-f]{6}$/i.test(sc?.Color1 || "") ? `#${String(sc.Color1).replace("#", "")}` : "#5a6475";
          return (
            <Link key={name} to={`/portal/${portalTeamSlug(name)}`} title={`${name}'s transfer portal page`} style={{
              position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, textAlign: "center", textDecoration: "none",
              padding: isMobile ? (pick ? "18px 4px 9px" : "10px 4px 9px") : (pick ? "17px 8px 8px" : "9px 8px 8px"), borderRadius: 12,
              background: pick ? `linear-gradient(180deg, ${GOLD}1f, #fff 70%)` : "#f6f8fb",
              border: pick ? `2px solid ${GOLD}` : "1px solid #e2e7ef", boxShadow: pick ? `0 6px 16px ${GOLD}33` : "none",
            }}>
              {pick && (
                <span style={{ position: "absolute", top: -1, left: "50%", transform: "translate(-50%, -50%)", whiteSpace: "nowrap", background: GOLD, color: NAVY, borderRadius: 999, padding: isMobile ? "3px 7px" : "3px 10px", fontFamily: BODY, fontSize: isMobile ? 8 : 9, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", boxShadow: "0 2px 6px rgba(0,0,0,0.15)" }}>
                  ★ We-Draft.com Prediction
                </span>
              )}
              <span style={{ width: isMobile ? 34 : 34, height: isMobile ? 34 : 34, display: "grid", placeItems: "center" }}>
                {sc?.Logo1 || sc?.LogoDark ? <img loading="lazy" src={sc.Logo1 || sc.LogoDark} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  : <span style={{ fontFamily: HEAD, fontWeight: 900, color: c1, fontSize: 14 }}>{name.slice(0, 3).toUpperCase()}</span>}
              </span>
              <span style={{ fontFamily: HEAD, fontSize: isMobile ? 11 : 13, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.1, color: pick ? NAVY : "#3a4352" }}>{name}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
// Where fans send him: his top three in the mock portal.
function FanOdds({ e, fans, isMobile }) {
  return e.status === "entered" && !e.projected && fans?.odds?.length ? <OddsTiles odds={fans.odds} teams={fans.teams} isMobile={isMobile} /> : null;
}
// His stats on the row — or, while he's in the portal and the admin has
// named some, his potential destinations instead.
function RowFacts({ e, t, schools, isMobile }) {
  return e.status === "entered" && (e.destinations || []).some(Boolean)
    ? <Destinations e={e} schools={schools} isMobile={isMobile} />
    : <Stats e={e} t={t} isMobile={isMobile} />;
}
function Stats({ e, t, isMobile }) {
  const list = (e.stats || []).filter((s) => s?.value !== "" && s?.value != null);
  if (!list.length) {
    return e.statLine ? (
      <div>
        <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: 4 }}>{e.statSeason ? `${e.statSeason} Season` : "Season"}{e.from ? ` at ${e.from}` : ""}</div>
        <div style={{ fontFamily: HEAD, fontSize: isMobile ? 14 : 16, fontWeight: 900, color: t.c1 }}>{e.statLine}</div>
      </div>
    ) : null;
  }
  return (
    <div>
      <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: 6 }}>{statsTitleOf(e)}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))`, borderRadius: 12, overflow: "hidden", border: "1px solid #e2e7ef" }}>
        {list.map((s, i) => (
          <div key={s.key || s.label} style={{ padding: isMobile ? "8px 4px" : "10px 6px", textAlign: "center", background: i % 2 ? "#fbfcfe" : "#f4f7fb", borderLeft: i ? "1px solid #e2e7ef" : "none" }}>
            <div style={{ fontFamily: HEAD, fontSize: isMobile ? 18 : 22, fontWeight: 900, lineHeight: 1, color: t.c1, fontVariantNumeric: "tabular-nums" }}>{s.value}</div>
            <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", marginTop: 4, color: "#5a6475" }}>{s.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
// The ways on: his profile, then the sim (entered) or his new team's portal page (committed).
function Actions({ e, t, isMobile, teamPage = false }) {
  const href = playerHref(e);
  const pill = { display: "inline-flex", alignItems: "center", gap: 6, padding: isMobile ? "9px 12px" : "10px 16px", borderRadius: 999, fontFamily: BODY, fontSize: 12, fontWeight: 900, letterSpacing: "0.05em", textTransform: "uppercase", textDecoration: "none", whiteSpace: "nowrap" };
  const team = e.status === "committed" ? e.to : "";
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {teamPage ? null : e.status === "committed" ? (
        <Link to={`/portal/${portalTeamSlug(team)}`} style={{ ...pill, background: t.c1, color: "#fff", boxShadow: `0 4px 12px ${t.c1}44` }}>{team} portal moves →</Link>
      ) : (
        <Link to="/portalsim" style={{ ...pill, background: GOLD, color: NAVY, boxShadow: `0 4px 12px ${GOLD}55` }}>▶ Land him in the Portal Sim</Link>
      )}
      {href && <Link to={href} style={{ ...pill, border: "2px solid #c9d3e1", color: "#1c2330", padding: isMobile ? "7px 12px" : "8px 14px" }}>Scouting report →</Link>}
    </div>
  );
}

export function PlayerRow({ entry: e, i, photos, player, schools, isMobile, served = false, version = "", teamPage = false, more = null, fans = null }) {
  const fromDoc = schools[e.from];
  const toDoc = e.to ? schools[e.to] : null;
  // His colors: his new school's once he's committed, his old one's while he's in the portal.
  const home = e.status === "committed" ? toDoc : fromDoc;
  const t = themeOf(home);
  const g = usePortalCover({ entry: e, photos, player, from: fromDoc, to: toDoc, served, version });

  const card = <Card e={e} i={i} g={g} t={t} home={home} player={player} photos={photos} isMobile={isMobile} />;
  const heading = (
    <h3 style={{ margin: 0, fontSize: isMobile ? 26 : 40, fontWeight: 900, lineHeight: 1, color: "#1c2330", textTransform: "uppercase", letterSpacing: "-0.01em" }}>
      {playerHref(e) ? <Link to={playerHref(e)} style={{ color: "inherit", textDecoration: "none" }}>{nameOf(e)}</Link> : nameOf(e)}
      <span style={SR_ONLY}> – {e.pos}, {e.status === "committed" ? `${e.from} to ${e.to}` : whereOf(e)}</span>
    </h3>
  );
  if (isMobile) {
    return (
      <article style={{ margin: "0 -10px", background: "#fff", borderBottom: "1px solid #e2e7ef" }}>
        {card}
        <div style={{ padding: "14px 14px 18px", display: "grid", gap: 10, borderTop: `4px solid ${t.c1}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><StatusPill e={e} />{e.stars ? <TransferStars stars={e.stars} size="sm" /> : null}</div>
          {heading}
          <Bio e={e} p={player} />
          <Route e={e} schools={schools} isMobile />
          <Note note={e.note} color={t.c1} size={16} more={more} />
          <FanOdds e={e} fans={fans} isMobile />
          <RowFacts e={e} t={t} schools={schools} isMobile />
          <Actions e={e} t={t} isMobile teamPage={teamPage} />
        </div>
      </article>
    );
  }
  return (
    <article style={{ position: "relative", background: "#fff", borderRadius: 18, overflow: "hidden", border: "1px solid #e2e7ef", boxShadow: "0 6px 20px rgba(0,30,70,0.07)", padding: 14 }}>
      <div aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: `linear-gradient(180deg, ${t.c1}, ${t.c2})` }} />
      {/* A faint wash of his colors behind the words. */}
      <div aria-hidden="true" style={{ position: "absolute", right: -80, top: -80, width: 320, height: 320, borderRadius: "50%", background: `radial-gradient(circle, ${t.c1}14 0%, transparent 70%)` }} />
      <div style={{ position: "relative", display: "flex", alignItems: "stretch", gap: 22 }}>
        {card}
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10, paddingTop: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <StatusPill e={e} />{e.stars ? <TransferStars stars={e.stars} size="sm" /> : null}
          </div>
          <div style={{ display: "grid", gap: 6 }}>{heading}<Bio e={e} p={player} /></div>
          <Route e={e} schools={schools} big />
          <Note note={e.note} color={t.c1} size={15} more={more} />
          <div style={{ marginTop: "auto", display: "grid", gap: 12 }}>
            <FanOdds e={e} fans={fans} />
            <RowFacts e={e} t={t} schools={schools} />
            <Actions e={e} t={t} teamPage={teamPage} />
          </div>
        </div>
      </div>
    </article>
  );
}

// ── CFBD fallbacks (a player new to We-Draft — added from the CFB Universe —
// has no headshot, career stops or high school of ours yet), the way the
// Portal Sim fills them: ESPN's headshot by his CFBD id (CFBD = ESPN ids),
// his college stops and high school from his school's portal team page
// (compSnapshots/_portal_{slug} roster row: cp, hs, rs, rr). ──
const espnHeadshot = (id) => (id ? `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png` : "");
const espnIdOf = (e, photos) => String(photos?.headshot?.espnId || e.cfbdId || "");
// → his players doc with CFBD's career filled in where ours is empty
// (undefined while his doc loads).
function useCfbdProfile(e, player, photos) {
  const espnId = espnIdOf(e, photos);
  const needs = player !== undefined && !(player?.CareerStops || []).length && !!espnId && !!e.from;
  const [row, setRow] = useState(null);
  useEffect(() => {
    if (!needs) { setRow(null); return undefined; }
    let live = true;
    fetchPortalTeamPage(portalTeamSlug(e.from))
      .then((d) => { if (live) setRow((d?.roster || []).find((r) => String(r.id) === espnId) || null); })
      .catch(() => { if (live) setRow(null); });
    return () => { live = false; };
  }, [needs, e.from, espnId]);
  return useMemo(() => {
    if (player === undefined || !row) return player;
    const cp = row.cp || [];
    return {
      ...(player || {}),
      CareerStops: cp.map(([From, To, School]) => ({ School, From, To })),
      HighSchool: player?.HighSchool || row.hs?.[0] || "", State: player?.State || row.hs?.[2] || "",
      RecruitStars: player?.RecruitStars ?? row.rs, RecruitRank: player?.RecruitRank ?? row.rr,
      RecruitYear: player?.RecruitYear || (cp[0]?.[0] ? String(cp[0][0]) : ""),
    };
  }, [player, row]);
}
// His career path, moved along: his new school on top once he's committed,
// the portal while he's in it (not a projected player: he isn't).
function useNewsCareer(e, profile, espnId) {
  const moved = useMemo(() => (profile === undefined ? null : {
    ...(profile || {}), id: e.id, School: e.status === "committed" ? e.to : e.from, InPortal: e.status === "entered" && !e.projected,
  }), [profile, e.id, e.status, e.projected, e.to, e.from]);
  const { rows } = useCareerPath(moved, espnId, null);
  return rows.map((r, k) => (k === 0 && e.status === "committed" && r.name === e.to && !/\d/.test(r.span || "") ? { ...r, span: "Committed", current: true } : r));
}

// The headshot view — no graphic: a projected player past his position's top
// 3 (utils/portalNews.js projectedGraphicIds), or anyone with no action shot
// placed. His headshot (ours, else ESPN's, else his school's logo), his name,
// note, stats and career path.
export function HeadshotRow({ entry: e, photos, player, schools, isMobile, teamPage = false, more = null, fans = null }) {
  const committed = e.status === "committed";
  const home = committed ? schools[e.to] : schools[e.from];
  const t = themeOf(home);
  const espnId = espnIdOf(e, photos);
  const profile = useCfbdProfile(e, player, photos);
  const career = useNewsCareer(e, profile, espnId);
  const [espnOk, setEspnOk] = useState(true);
  const head = photos?.headshot?.url || (espnOk ? espnHeadshot(espnId) : "");
  const logo = home?.Logo1 || home?.LogoDark || "";
  const size = isMobile ? 76 : 112;
  const heading = (
    <h3 style={{ margin: 0, fontSize: isMobile ? 22 : 30, fontWeight: 900, lineHeight: 1, color: "#1c2330", textTransform: "uppercase", letterSpacing: "-0.01em" }}>
      {playerHref(e) ? <Link to={playerHref(e)} style={{ color: "inherit", textDecoration: "none" }}>{nameOf(e)}</Link> : nameOf(e)}
      <span style={SR_ONLY}> – {e.pos}, {committed ? `${e.from} to ${e.to}` : whereOf(e)}</span>
    </h3>
  );
  const shot = (
    <div style={{ width: size, height: size, flexShrink: 0, borderRadius: "50%", overflow: "hidden", background: `radial-gradient(circle at 50% 38%, ${t.c1} 0%, ${t.deep} 100%)`, border: `3px solid ${t.c1}`, display: "grid", placeItems: "center" }}>
      {head ? <img src={head} alt={`${nameOf(e)} headshot`} loading="lazy" decoding="async" onError={() => setEspnOk(false)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
        : logo ? <img loading="lazy" src={logo} alt="" style={{ width: "62%", height: "62%", objectFit: "contain" }} /> : null}
    </div>
  );
  return (
    <article style={isMobile
      ? { margin: "0 -10px", background: "#fff", borderBottom: "1px solid #e2e7ef", borderLeft: `4px solid ${t.c1}`, padding: "14px 14px 16px" }
      : { position: "relative", background: "#fff", borderRadius: 18, overflow: "hidden", border: "1px solid #e2e7ef", boxShadow: "0 6px 20px rgba(0,30,70,0.07)", padding: "16px 18px 16px 22px" }}>
      {!isMobile && <div aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: `linear-gradient(180deg, ${t.c1}, ${t.c2})` }} />}
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 12 : 18 }}>
        {shot}
        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><StatusPill e={e} />{e.stars ? <TransferStars stars={e.stars} size="sm" /> : null}</div>
          {heading}
          <Bio e={e} p={player} />
        </div>
      </div>
      <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
        <Route e={e} schools={schools} isMobile={isMobile} />
        <Note note={e.note} color={t.c1} size={isMobile ? 15 : 14} more={more} />
        <FanOdds e={e} fans={fans} isMobile={isMobile} />
        <Stats e={e} t={t} isMobile={isMobile} />
        {career.length > 0 && (
          <div>
            <div style={{ fontFamily: BODY, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a8597", marginBottom: 6 }}>Career Path</div>
            <div>{career.map(({ key, ...x }, k) => <CareerStop key={key} {...x} to={undefined} isMobile={isMobile} last={k === career.length - 1} />)}</div>
          </div>
        )}
        <Actions e={e} t={t} isMobile={isMobile} teamPage={teamPage} />
      </div>
    </article>
  );
}

// His card: the front his graphic (a placeholder in his colors with his
// school's logo until it's drawn), the back his profile, season and
// career path (moved along to his new school, or the portal).
function Card({ e, i, g, t, home, player, photos, isMobile }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => setLoaded(false), [g.src]);
  const logo = home?.LogoDark || home?.Logo1;
  const s = newsStatusOf(e);
  // His career path (CFBD's where ours is empty), moved along.
  const espnId = espnIdOf(e, photos);
  const profile = useCfbdProfile(e, player, photos);
  const career = useNewsCareer(e, profile, espnId);
  return (
    <FlipCard width={isMobile ? "100%" : 330} radius={isMobile ? 0 : 12} label={`${nameOf(e)}: flip his card`}
      frontBg={`radial-gradient(circle at 50% 38%, ${t.c1} 0%, ${t.mid} 55%, ${t.deep} 100%)`}
      front={(
        <>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", opacity: loaded ? 0 : 1, transition: "opacity 0.3s" }}>
            {logo && <img loading="lazy" src={logo} alt="" style={{ width: "58%", height: "58%", objectFit: "contain", opacity: g.failed ? 1 : 0.85 }} />}
            {!g.failed && <span style={{ position: "absolute", bottom: "8%", fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", color: "rgba(255,255,255,0.7)" }}>LOADING GRAPHIC…</span>}
          </div>
          {g.src && (
            <picture>
            {g.webpSrcSet && <source type="image/webp" srcSet={g.webpSrcSet} sizes={isMobile ? "100vw" : "330px"} />}
            <img src={g.src} srcSet={g.srcSet || undefined} sizes={isMobile ? "100vw" : "330px"} onError={g.onError}
              width={1080} height={1350} alt={graphicAlt(e)} onLoad={() => setLoaded(true)} decoding="async" loading={i < 2 ? "eager" : "lazy"} fetchpriority={i === 0 ? "high" : undefined}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block", objectFit: "cover", opacity: loaded ? 1 : 0, transition: "opacity 0.3s" }} />
            </picture>
          )}
        </>
      )}
      back={(
        <CardBack theme={e.status === "committed" ? t : SITE_THEME} name={nameOf(e)} pos={e.pos} school={e.status === "committed" ? e.to : e.from} logo={e.status === "committed" ? logo : UNKNOWN_LOGO}
          photo={photos?.headshot?.url || espnHeadshot(espnId)} logoCircle profile={profile} stats={e.stats} statsTitle={statsTitleOf(e)} career={career} year={player?.Eligible || ""}
          chip={<><StatusIcon status={e.status} size={11} color="#fff" />{s.label}</>} footer="We-Draft.com · Portal News" />
      )} />
  );
}
