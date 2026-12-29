// src/components/WeeklyFanPulse.jsx
//
// The fan side of the Weekly Mock (user, 2026-12-21 — PREVIEW, at
// /mocks-preview/{year}): the mock's pick logic now leans on what Draft Sim
// users pick, so the page shows last week's Draft Sim — a band under the
// header (sims run, drafts finished, picks made) and, on every pick, how
// users drafted that spot: his share of the fan picks there, his fan ADP,
// and the other popular picks. Data: compSnapshots/weeklyFanPulse_{weekId}
// (scripts/buildWeeklyFanPulse.js).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { BLUE, GOLD, INK, MUTED, BODY_FONT } from "./MockDraftKit";
import { teamTheme } from "./ScoutCard";
import WdOutline from "../assets/Logo2.png";

// Live on /mocks (user, 2026-12-21): weeks published from this moment on
// get the fan-powered page; the week already up (published 2026-12-15)
// and every older week keep the old look. /mocks-preview always shows it.
// Keep in step with scripts/buildWeeklyFanPulse.js FAN_LAUNCH.
export const FAN_LAUNCH_MS = Date.parse("2026-12-21T00:00:00-05:00");
const msOf = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : typeof t === "number" ? t : 0);
export const fanLive = (publishedAt) => msOf(publishedAt) >= FAN_LAUNCH_MS;

export function useFanPulse(weekId, on = true) {
  const [pulse, setPulse] = useState(undefined);
  useEffect(() => {
    if (!on || !weekId) { setPulse(null); return undefined; }
    let live = true;
    getDoc(doc(db, "compSnapshots", `weeklyFanPulse_${weekId}`)).then((s) => live && setPulse(s.exists() ? s.data() : null)).catch(() => live && setPulse(null));
    return () => { live = false; };
  }, [weekId, on]);
  return pulse;
}

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// The weekly intro's first sentence leads with the page's search phrase
// ("This week's New York Jets 2027 mock draft…" — user, 2026-12-22), so it
// is the meta description when it names the class's year and fits (≤160);
// otherwise the page's standard one. Splits only before a capital, so
// "No. 4" and "Jr." don't end it.
export function introLead(intro, year, fallback) {
  const m = String(intro || "").trim().match(/^(.+?[.!?])(?=\s+["A-Z]|$)/);
  const lead = m ? m[1] : "";
  if (!(lead && lead.length <= 160 && lead.includes(String(year)))) return fallback;
  // A short lead takes the next sentence too while the whole stays within
  // 160 characters (search results show about that much).
  const rest = String(intro).trim().slice(lead.length).trim();
  const n = rest.match(/^(.+?[.!?])(?=\s+["A-Z]|$)/);
  return n && lead.length < 110 && lead.length + 1 + n[1].length <= 160 ? `${lead} ${n[1]}` : lead;
}
// The whole intro for link previews (Reddit, X…), cut at a word near 300.
export function introPreview(intro, fallback) {
  const t = String(intro || "").trim();
  if (!t) return fallback;
  return t.length <= 300 ? t : `${t.slice(0, 297).replace(/\s+\S*$/, "")}…`;
}

// The header's dek, in place of the usual one.
export const fanDek = (year, rounds) =>
  `The latest We-Draft.com ${year} NFL mock draft: ${rounds === 1 ? "the first round" : `all ${rounds} rounds`}, made by the Draft Sim from community player grades, team needs and each staff's draft history — and now from your picks. Every team leans toward the players its own fans take in the Draft Sim, so the more you draft, the more this mock sounds like you.`;

// Under the header: last week in the Draft Sim, as a graphic (user,
// 2026-12-21) — the site's colors on the full mock, the team's on its own
// page, numbers in white, labels in the accent. The full mock: the league's
// user sims, finished drafts and picks. A team's page (team, brand): its own
// — user sims run as it (and where that ranks of 32), picks made for it,
// and its fans' most-drafted player.
export function FanPulseBand({ pulse, year, isMobile, team = "", brand = null, c1 = "", c2 = "", nick = "" }) {
  if (!pulse) return null;
  const t = pulse.totals || {};
  const theme = brand ? teamTheme(brand) : null;
  // Always dark behind the white numbers: the team's color darkened (a
  // gold or silver team's own color would wash them out).
  const deep = theme ? theme.deep : "#001a33";
  const dark = theme ? theme.mid : c1 || "#00305c";
  const accent = theme ? theme.accent : GOLD;
  const logo = brand ? brand.LogoDark || brand.Logo1 || "" : WdOutline;
  const mine = team ? pulse.teams?.[team] : null;
  const rankOf = mine ? 1 + Object.values(pulse.teams || {}).filter((x) => x.sims > mine.sims).length : 0;
  const top = mine?.top ? pulse.players?.[mine.top[0]] : null;
  const name = nick || team;
  const tiles = mine
    ? [
      [fmt(mine.sims), `User sims as the ${name}`, rankOf ? `No. ${rankOf} of 32 teams` : ""],
      [fmt(mine.picks), `User picks for the ${name}`, ""],
      ...(top ? [[top.name, `${name} fans' top pick`, `${fmt(mine.top[1])} times`, true]] : []),
    ]
    : [
      [fmt(t.sims), "User sims run", ""],
      [fmt(t.completed), "User drafts finished", ""],
      [fmt(t.classPicks), `User ${year} picks made`, ""],
    ];
  const href = team ? `/draftsim/${team.toLowerCase()}?play=1` : "/draftsim";
  return (
    <section aria-label="Last week in the Draft Sim" style={{
      position: "relative", overflow: "hidden", borderRadius: 16, marginBottom: 14, padding: isMobile ? "16px 14px 16px" : "22px 26px",
      background: `linear-gradient(125deg, ${deep} 0%, ${dark} 70%, ${theme ? theme.c1 : c2 || BLUE} 160%)`, color: "#fff", fontFamily: BODY_FONT,
      boxShadow: "0 10px 28px rgba(0,0,0,0.22)", borderBottom: `5px solid ${accent}`,
    }}>
      {logo && <img src={logo} alt="" aria-hidden="true" style={{ position: "absolute", right: isMobile ? -30 : -10, top: "50%", transform: "translateY(-50%)", height: isMobile ? 150 : 230, maxWidth: "50%", objectFit: "contain", opacity: 0.09, pointerEvents: "none" }} />}
      <div style={{ position: "relative", display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", color: accent, textTransform: "uppercase" }}>Powered by your picks</div>
          <h2 style={{ margin: "4px 0 0", fontFamily: "'Arial Black', Arial, sans-serif", fontSize: isMobile ? 20 : 28, fontWeight: 900, lineHeight: 1.1, textTransform: "uppercase", letterSpacing: "0.01em" }}>
            {mine ? `The ${name} in the Draft Sim` : "Last week in the Draft Sim"}
          </h2>
          <span style={{ display: "inline-block", marginTop: 8, borderRadius: 6, padding: "3px 9px", background: accent, color: deep, fontSize: 11, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {mine ? "Last week · " : ""}{shortDay(pulse.from)} – {shortDay(pulse.to)}
          </span>
        </div>
        <Link to={href} style={{
          borderRadius: 999, padding: "9px 18px", background: "#fff", color: deep, fontSize: 12, fontWeight: 900, letterSpacing: "0.06em",
          textTransform: "uppercase", textDecoration: "none", whiteSpace: "nowrap", boxShadow: "0 3px 10px rgba(0,0,0,0.25)",
        }}>{mine ? `Draft as the ${name} →` : "Make your picks →"}</Link>
      </div>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${tiles.length}, 1fr)`, gap: isMobile ? 6 : 12, marginTop: isMobile ? 14 : 18 }}>
        {tiles.map(([value, label, sub, text]) => (
          <div key={label} style={{ borderRadius: 12, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.14)", padding: isMobile ? "12px 6px" : "16px 14px", textAlign: "center", minWidth: 0 }}>
            <div style={{
              fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, lineHeight: 1.05, color: "#fff", fontVariantNumeric: "tabular-nums",
              fontSize: text ? (isMobile ? 14 : 22) : isMobile ? 24 : 40, textTransform: text ? "uppercase" : "none", overflowWrap: "anywhere",
              minHeight: text ? (isMobile ? 29 : 40) : undefined, display: text ? "flex" : "block", alignItems: "center", justifyContent: "center",
            }}>{value}</div>
            <div style={{ marginTop: 7, fontSize: isMobile ? 9 : 11, fontWeight: 900, color: accent, letterSpacing: "0.1em", textTransform: "uppercase", lineHeight: 1.3 }}>{label}</div>
            {sub && <div style={{ marginTop: 3, fontSize: isMobile ? 10 : 12, fontWeight: 700, color: "rgba(255,255,255,0.7)" }}>{sub}</div>}
          </div>
        ))}
      </div>
      <p style={{ position: "relative", margin: isMobile ? "12px 0 0" : "14px 0 0", fontSize: isMobile ? 12 : 13, lineHeight: 1.5, color: "rgba(255,255,255,0.82)" }}>
        Each pick below shows where Draft Sim users take the player (his fan ADP), how the team&apos;s own fans drafted him, and the other players fans take around that pick.
      </p>
    </section>
  );
}

// The same numbers inside the page's header (ArticleHero footer) — user,
// 2026-12-22: "combine the two headers since they tell the same story".
// A label row (Draft Sim dates + the sim link), then the tiles; colors come
// from the header (ink on its fill, labels in its accent).
export function FanPulseStats({ pulse, year, isMobile, team = "", nick = "", accent = GOLD, ink = "#fff" }) {
  if (!pulse) return null;
  const t = pulse.totals || {};
  const mine = team ? pulse.teams?.[team] : null;
  const rankOf = mine ? 1 + Object.values(pulse.teams || {}).filter((x) => x.sims > mine.sims).length : 0;
  const top = mine?.top ? pulse.players?.[mine.top[0]] : null;
  const name = nick || team;
  const tiles = mine
    ? [
      [fmt(mine.sims), `Sims as the ${name}`, rankOf ? `No. ${rankOf} of 32` : ""],
      [fmt(mine.picks), `Picks for the ${name}`, ""],
      ...(top ? [[top.name, "Fans' top pick", `${fmt(mine.top[1])} times`, true]] : []),
    ]
    : [
      [fmt(t.sims), "Sims run", ""],
      [fmt(t.completed), "Drafts finished", ""],
      [fmt(t.classPicks), `${year} picks made`, ""],
    ];
  const href = team ? `/draftsim/${team.toLowerCase()}?play=1` : "/draftsim";
  return (
    <section aria-label="Last week in the Draft Sim" style={{ borderTop: "1px solid rgba(255,255,255,0.18)", paddingTop: isMobile ? 12 : 14, fontFamily: BODY_FONT, color: ink }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", color: accent }}>
          Powered by your picks · Draft Sim {shortDay(pulse.from)} – {shortDay(pulse.to)}
        </span>
        <Link to={href} style={{ fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", color: ink, textDecoration: "none", whiteSpace: "nowrap" }}>
          {mine ? `Draft as the ${name} →` : "Make your picks →"}
        </Link>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, 1fr)`, gap: isMobile ? 6 : 10, marginTop: 10 }}>
        {tiles.map(([value, label, sub, text]) => (
          <div key={label} style={{ borderRadius: 10, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.16)", padding: isMobile ? "8px 4px" : "10px 12px", textAlign: "center", minWidth: 0 }}>
            <div style={{
              fontFamily: "'Arial Black', Arial, sans-serif", fontWeight: 900, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere",
              fontSize: text ? (isMobile ? 12 : 16) : isMobile ? 18 : 26, textTransform: text ? "uppercase" : "none",
              minHeight: text ? (isMobile ? 19 : 27) : undefined, display: text ? "flex" : "block", alignItems: "center", justifyContent: "center",
            }}>{value}</div>
            <div style={{ marginTop: 5, fontSize: isMobile ? 9 : 10, fontWeight: 900, color: accent, letterSpacing: "0.08em", textTransform: "uppercase", lineHeight: 1.25 }}>
              {label}
              {/* Its own line (user, 2026-12-29): beside the label it always wrapped mid-phrase. */}
              {sub ? <span style={{ display: "block", marginTop: 2, color: ink, opacity: 0.7, letterSpacing: "0.04em", whiteSpace: "nowrap" }}>{sub}</span> : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// On a pick (user, 2026-12-21): nothing by pick number — the draft order
// changes week to week. His fan ADP and how often users drafted him; how
// his team's fans drafted him in that round ("{Team} fans' top Round 1
// pick" when he led); and the other popular picks around this pick, by
// fan ADP. Nothing at all to say: no panel. part (desktop first-round
// cards, CardPickRow): "stats" — his fan ADP and times drafted as two tiles
// under the graphic; "rest" — the panel beside it without them.
export function FanPickPanel({ pulse, pick, nick = "", color = BLUE, isMobile, part = "" }) {
  const sel = pick.selection;
  const m = pulse?.mock?.[pick.pickNumber];
  if (!sel || !m) return null;
  const players = pulse.players || {};
  const me = players[sel.id] || {};
  // The other popular picks, in fan ADP order (no ADP shown — user, 2026-12-21).
  const adpKey = (id) => players[id]?.adp ?? 999;
  const others = (m.near || []).slice(0, 3).sort((a, b) => adpKey(a[0]) - adpKey(b[0]));
  const team = m.tn > 0 && m.tOf > 0;
  if (!me.n && !team && !others.length) return null;
  const share = team ? pct(m.tn, m.tOf) : 0;
  const fans = nick ? `${nick} fans` : "Team fans";
  if (part === "stats") {
    if (!me.n) return null;
    const tile = (value, label) => (
      <div style={{ flex: 1, borderRadius: 12, background: "#f6f8fb", border: "1px solid #e3e9f2", borderTop: `4px solid ${color}`, padding: "10px 8px", textAlign: "center" }}>
        <div style={{ fontSize: 26, fontWeight: 900, color: INK, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{value}</div>
        <div style={{ marginTop: 5, fontSize: 10, fontWeight: 900, letterSpacing: "0.1em", color: "#7a8597", textTransform: "uppercase" }}>{label}</div>
      </div>
    );
    return (
      <div style={{ fontFamily: BODY_FONT }} title="Draft Sim fans, last week">
        <div style={{ display: "flex", gap: 8 }}>
          {tile(me.adp.toFixed(1), "Fan ADP")}
          {tile(fmt(me.n), "Times drafted")}
        </div>
      </div>
    );
  }
  const showAdp = part !== "rest";
  if (part === "rest" && !team && !others.length) return null;
  const last = sel.Last || "";
  return (
    <div style={{ position: "relative", marginTop: isMobile ? 10 : 12, paddingTop: isMobile ? 10 : 12, borderTop: "1px solid #edf0f5", fontFamily: BODY_FONT }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", color: "#7a8597", textTransform: "uppercase" }}>Draft Sim fans · last week</span>
        {m.tRank === 1 && (
          <span style={{ fontSize: 9, fontWeight: 900, color: "#7a4b00", background: "#fff1d6", border: `1px solid ${GOLD}`, borderRadius: 999, padding: "2px 8px", letterSpacing: "0.06em", textTransform: "uppercase" }}>★ {fans}&apos; top Round {m.round} pick</span>
        )}
      </div>
      {showAdp && me.adp != null && (
        <div style={{ marginTop: 6, fontSize: isMobile ? 13 : 14, fontWeight: 700, color: MUTED }}>
          Fan ADP <strong style={{ color: INK }}>{me.adp.toFixed(1)}</strong> · drafted {fmt(me.n)} time{me.n === 1 ? "" : "s"}
        </div>
      )}
      {team && (
        <>
          <div style={{ marginTop: 6, fontSize: isMobile ? 13 : 14, fontWeight: 800, color: INK, lineHeight: 1.4 }}>
            {fans} took {last} with {share}% of their Round {m.round} picks
          </div>
          <div aria-hidden="true" style={{ marginTop: 6, height: 8, borderRadius: 999, background: "#edf0f5", overflow: "hidden" }}>
            <div style={{ width: `${Math.max(2, share)}%`, height: "100%", background: color, borderRadius: 999 }} />
          </div>
        </>
      )}
      {others.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color: "#7a8597", textTransform: "uppercase", marginBottom: 5 }}>Other popular picks here</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {others.map(([id]) => {
              const p = players[id] || { name: id };
              const body = (
                <>
                  <span style={{ fontWeight: 900, color: BLUE }}>{p.name}</span>
                  {p.pos && <span style={{ color: MUTED, fontWeight: 800 }}>{p.pos}</span>}
                </>
              );
              const style = { display: "inline-flex", alignItems: "baseline", gap: 6, padding: "4px 10px", borderRadius: 999, background: "#f3f7fc", border: "1px solid #dfe6f0", fontSize: isMobile ? 12 : 13, textDecoration: "none" };
              return p.slug
                ? <Link key={id} to={`/player/${p.slug}`} title={`${p.name}${p.school ? `, ${p.school}` : ""}`} style={style}>{body}</Link>
                : <span key={id} style={style}>{body}</span>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
