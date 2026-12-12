// src/components/draftSim/SimCommunity.jsx
//
// The Draft Sim's Community tab (/draftsim/community): what everyone
// running the sim does — the community insights (compSnapshots/simInsights,
// utils/draftSim/insights.js: simulations ran and picks made, the most
// picked players (with their schools' logos) —
// or, once there's the volume for them (favoritesReady), the community's
// favorites, the players users take furthest ahead of the board — with
// the top one up top, the teams users draft as, the community's first
// round), this week or all time,
// by class — and Recent Drafts (/draftsim/recent, RecentSims.jsx) under it.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { getDocs, collection, query, where } from "firebase/firestore";
import { db } from "../../firebase";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { SIM_YEARS, SIM_YEAR } from "../../utils/draftSim/data";
import { INSIGHTS_DOC, TOP_FAVORITES, favoritesReady } from "../../utils/draftSim/insights";
import RecentSims from "./RecentSims";
import LoadingSpinner from "../LoadingSpinner";
import {
  GOLD, INK, LINE, MUTED, SOFT, BODY, BEBAS, rgba, pct, fmt, nameOf, nameSize, KIT_CSS,
  DraftButton, TeamRail, TeamStrip, Headshot, Cutout, PlayerName, Meta, Rising, PlayerList,
  SeoFresh, builtMs, updatedText,
} from "./simKit";

const WD_BLUE = "#0055a5";
const TOP_TEAMS = 10;
const chip = (on) => ({
  border: `2px solid ${on ? GOLD : "#24324d"}`, background: on ? GOLD : "#0e1626", color: on ? "#fff" : "#c9d4e5",
  borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontWeight: 900, fontSize: 11, letterSpacing: "0.05em",
});

// The sub-tabs, as the Sim Profile's: Insights and Recent Drafts.
export const COMMUNITY_VIEWS = [["insights", "Insights"], ["recent", "Recent Drafts"]];
export function SubTabs({ views, view, onView }) {
  return (
    <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
      {views.map(([k, text]) => <button key={k} role="tab" aria-selected={view === k} onClick={() => onView(k)} style={chip(view === k)}>{text.toUpperCase()}</button>)}
    </div>
  );
}

// view / onView: the sub-tab; branding / names / order: the sim's setup
// (order: this class's draft order, for the first round's teams).
export default function SimCommunity({ view, onView, branding = {}, names, nickname = names, order = [], orderYear, isMobile }) {
  return (
    <div>
      <SubTabs views={COMMUNITY_VIEWS} view={view} onView={onView} />
      {view === "recent"
        ? <RecentSims branding={branding} names={names} isMobile={isMobile} />
        : <Insights branding={branding} names={names} nickname={nickname} order={order} orderYear={orderYear} isMobile={isMobile} />}
    </div>
  );
}

function Insights({ branding, names, nickname, order, orderYear, isMobile }) {
  const navigate = useNavigate();
  const [doc, setDoc] = useState(undefined);
  const [year, setYear] = useState(SIM_YEAR);
  const [period, setPeriod] = useState("week");
  useEffect(() => {
    let live = true;
    getSiteSnapshot(INSIGHTS_DOC).then((d) => live && setDoc(d || null)).catch(() => live && setDoc(null));
    return () => { live = false; };
  }, []);
  // Older docs have no dark logos on their players: the schools', looked up.
  const schoolLogos = useSchoolLogos(doc?.players && !Object.values(doc.players).some((p) => p.lg) ? doc.players : null);
  const players = useMemo(() => Object.fromEntries(Object.entries(doc?.players || {}).map(([id, p]) => [id, { ...p, lg: p.lg || schoolLogos[p.s] || "" }])), [doc, schoolLogos]);

  const head = (
    <Helmet>
      <title>Mock Draft Simulator Community: What Fans Draft | We-Draft.com</title>
      <meta name="description" content="What fans draft in the We-Draft.com mock draft simulator: the community's first round, the players rising this week, the favorites taken ahead of the board and the teams fans draft as most." />
      <link rel="canonical" href="https://we-draft.com/draftsim/community" />
    </Helmet>
  );
  const fresh = doc ? <SeoFresh url="https://we-draft.com/draftsim/community" name="Mock Draft Simulator Community: What Fans Draft" ms={builtMs(doc.builtAt)}
    crumbs={[["Mock Draft Simulator", "/draftsim"], ["Community", "/draftsim/community"]]} /> : null;
  if (doc === undefined) return <>{head}<LoadingSpinner label="Loading the community" size={32} minHeight="30vh" /></>;
  const y = doc?.years?.[year]?.[period];
  const totals = doc?.totals?.[period];
  const risers = doc?.years?.[year]?.risers || [];
  const logo = (t) => branding[t]?.LogoDark || branding[t]?.Logo1 || "";
  const yearPath = year === SIM_YEAR ? "" : `/${year}`;
  const hubPath = (t) => `/draftsim${yearPath}/${t.toLowerCase()}`;
  // Who holds each first-round slot: the team the doc laid it out for, or
  // (an older doc) the setup screen's order when it's that class.
  const slotTeam = (overall) => (String(orderYear) === String(year) ? order.find((p) => p.Pick === overall) : null);
  const teamAt = (p) => { if (p.team) return p.team; const slot = slotTeam(p.overall); return slot ? slot.Traded || slot.Team : null; };
  const empty = !y || (!y.teams.length && !y.firstRound.length);
  // The favorites once there's a full list of them; the most picked until then.
  const favorites = y?.favorites || [];
  const ready = favoritesReady(favorites);
  const mostPicked = (y?.players || []).slice(0, TOP_FAVORITES);
  const list = ready ? favorites : mostPicked;
  const top = list[0];
  const topTeam = y?.teams?.[0]?.t;
  const start = () => navigate(`/draftsim${yearPath}`);
  const riserTeam = (r) => (r.t ? logo(r.t) : "");

  return (
    <div style={{ fontFamily: BODY, color: "#fff" }}>
      {head}
      {fresh}
      <style>{KIT_CSS}</style>
      <div className="tsh-layout">
        <TeamRail team={null} branding={branding} names={{ nickname }} pathFor={(t) => hubPath(t)} accent={GOLD} title="Team pages" />

        <main style={{ minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18 }}>
          <div className="tsh-narrow" style={{ margin: isMobile ? "0 -10px" : 0 }}>
            <TeamStrip team={null} branding={branding} pathFor={(t) => hubPath(t)} accent={GOLD} />
          </div>

          {/* ── Header ── */}
          <header style={{ position: "relative", overflow: "hidden", borderRadius: isMobile ? 18 : 24,
            background: `repeating-linear-gradient(135deg, rgba(255,255,255,.035) 0 2px, transparent 2px 16px), radial-gradient(700px 360px at 85% 0%, ${rgba(GOLD, 0.22)} 0%, transparent 70%), linear-gradient(125deg, ${WD_BLUE} 0%, #0a1f45 55%, #070d18 100%)`,
            border: `1px solid ${LINE}`, padding: isMobile ? "22px 16px" : "36px 42px 32px", boxShadow: `0 30px 80px ${rgba(WD_BLUE, 0.3)}` }}>
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(0,0,0,.35)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 999, padding: "6px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
                <span className="tsh-dot" />{doc?.totals?.week?.sims ? `${fmt(doc.totals.week.sims)} sims this week` : "Live mock draft simulator"}
              </span>
              <span style={{ color: GOLD, font: `900 ${isMobile ? 11 : 12}px ${BODY}`, letterSpacing: ".2em", textTransform: "uppercase" }}>{year} Mock Draft Simulator</span>
            </div>
            <h1 style={{ position: "relative", fontFamily: BEBAS, fontWeight: 400, fontSize: isMobile ? 54 : 96, lineHeight: 0.88, margin: isMobile ? "14px 0 0" : "18px 0 0", textShadow: "0 6px 30px rgba(0,0,0,.35)" }}>
              What fans draft<span style={{ display: "block", fontSize: "0.42em", color: "rgba(255,255,255,.78)", letterSpacing: ".06em", marginTop: 6 }}>The We-Draft.com community</span>
            </h1>
            <p style={{ position: "relative", maxWidth: 700, margin: isMobile ? "14px 0 0" : "18px 0 0", fontSize: isMobile ? 14.5 : 17, lineHeight: 1.5, color: "rgba(255,255,255,.86)" }}>
              Every mock draft run in the sim, added up: the community&apos;s first round, the players climbing boards this week and the ones fans take way ahead of the board. Then run your own.
            </p>
            <div style={{ position: "relative", marginTop: isMobile ? 18 : 26, display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: isMobile ? 10 : 22 }}>
              <DraftButton accent={GOLD} onClick={start} size={isMobile ? "md" : "lg"} full={isMobile} label="Start a mock draft" />
              <div style={{ color: "rgba(255,255,255,.65)", fontSize: 13, fontWeight: 700, textAlign: isMobile ? "center" : "left" }}>Free · No account needed · Any team</div>
            </div>
            <div style={{ position: "relative", display: "flex", gap: 8, marginTop: 20, flexWrap: "wrap", alignItems: "center", justifyContent: isMobile ? "center" : "flex-start" }}>
              <span className="tsh-kick" style={{ color: "rgba(255,255,255,.6)" }}>Class</span>
              {SIM_YEARS.map((c) => (
                <button key={c} type="button" onClick={() => setYear(c)} aria-pressed={year === c} style={{ cursor: "pointer", font: `900 12px ${BODY}`, letterSpacing: ".06em", padding: "6px 13px", borderRadius: 999,
                  background: c === year ? "#fff" : "rgba(255,255,255,.08)", color: c === year ? "#0b1220" : "#fff", border: "1px solid rgba(255,255,255,.18)" }}>{c}</button>
              ))}
            </div>
          </header>

          {/* ── This Week / All Time ── */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div className="tsh-seg" role="group" aria-label="Period">
              {[["week", "This Week"], ["all", "All Time"]].map(([k, t]) => (
                <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)} style={period === k ? { background: GOLD, color: "#0b1220" } : undefined}>{t}</button>
              ))}
            </div>
            <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>Every pick users made{period === "week" ? " in the last 7 days" : ""} · {updatedText(builtMs(doc?.builtAt)) || "updated every few hours"}</span>
          </div>

          {empty ? (
            <div className="tsh-card" style={{ textAlign: "center", padding: "44px 20px" }}>
              <div className="tsh-h2">{doc ? `No ${year} sims ${period === "week" ? "this week " : ""}yet` : "Insights aren't available right now"}</div>
              <p style={{ color: SOFT, fontSize: 15, margin: "10px auto 20px", maxWidth: 460, lineHeight: 1.5 }}>{doc ? "Run one and you're on the board." : "Check back soon."}</p>
              {doc && <DraftButton accent={GOLD} onClick={start} label="Start a mock draft" />}
            </div>
          ) : (
            <div key={`${year}-${period}`} className="tsh-fade" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18 }}>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", gap: isMobile ? 10 : 14 }}>
                {[[fmt(totals?.sims), "sims ran"], [fmt(totals?.picks), "picks made"]].map(([v, l], i) => (
                  <div key={l} className="tsh-card" style={{ padding: isMobile ? 14 : "18px 20px", ...(i === 0 ? { borderColor: rgba(GOLD, 0.6), background: `linear-gradient(160deg, ${rgba(GOLD, 0.16)}, ${INK} 70%)` } : {}) }}>
                    <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 36 : 48, lineHeight: 1, color: i === 0 ? GOLD : "#fff" }}>{v}</div>
                    <div className="tsh-kick" style={{ marginTop: 4, fontSize: 10.5 }}>{l}</div>
                  </div>
                ))}
                {topTeam && (
                  <Link to={hubPath(topTeam)} className="tsh-card" style={{ gridColumn: isMobile ? "1 / -1" : "span 2", padding: isMobile ? 14 : "18px 20px", textDecoration: "none", color: "#fff", display: "flex", alignItems: "center", gap: 14,
                    background: `linear-gradient(120deg, ${branding[topTeam]?.Color1 || INK}, ${INK} 75%)` }}>
                    {logo(topTeam) && <img src={logo(topTeam)} alt="" style={{ width: isMobile ? 52 : 64, height: isMobile ? 52 : 64, objectFit: "contain" }} />}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 30 : 40, lineHeight: 1 }}>{names(topTeam)}</div>
                      <div className="tsh-kick" style={{ marginTop: 4, fontSize: 10.5, color: "rgba(255,255,255,.75)" }}>Most drafted team · {fmt(y.teams[0].n)} sims →</div>
                    </div>
                  </Link>
                )}
              </div>

              {top && <Feature p={players[top.id]} ready={ready} top={top} isMobile={isMobile} />}
              {risers.length > 0 && <div className="tsh-narrow"><Rising risers={risers} players={players} sub="Climbing boards across every team" accent={GOLD} c1={WD_BLUE} teamLogo={riserTeam} /></div>}

              <section className="tsh-card">
                <div className="tsh-kick">The current order, each team&apos;s favorite</div>
                <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>The community&apos;s first round</h2>
                {y.firstRound.map((p) => {
                  const team = teamAt(p);
                  const pl = players[p.id];
                  return (
                    <div key={p.overall} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 8 : 14 }}>
                      <span style={{ width: isMobile ? 26 : 34, flexShrink: 0, fontFamily: BEBAS, fontSize: isMobile ? 24 : 30, lineHeight: 1, color: p.overall <= 10 ? GOLD : "#fff" }}>{p.overall}</span>
                      {team && (logo(team)
                        ? <Link to={hubPath(team)} title={names(team)} style={{ flexShrink: 0 }}><img src={logo(team)} alt={names(team)} style={{ width: isMobile ? 26 : 32, height: isMobile ? 26 : 32, objectFit: "contain", display: "block" }} /></Link>
                        : <span style={{ width: 32, flexShrink: 0 }} />)}
                      <Headshot pl={pl} size={isMobile ? 44 : 52} />
                      <div style={{ flex: 1, minWidth: 0 }}><PlayerName pl={pl} size={isMobile ? 14 : 15.5} /><Meta pl={pl} school={!isMobile} /></div>
                      <div style={{ textAlign: "right", flexShrink: 0 }} title={p.team ? `${p.n} of ${names(team)}'s ${p.of} first-round picks` : `${p.n} of ${p.of} picks`}>
                        <div style={{ fontWeight: 900, fontSize: 15 }}>{pct(p.n, p.of)}%</div>
                        <div style={{ color: MUTED, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>of their picks</div>
                      </div>
                    </div>
                  );
                })}
              </section>

              <PlayerList title={ready ? "Community favorites" : "Most drafted players"}
                kicker={ready ? "Taken furthest ahead of the board" : "Every team, every round"} rows={list} players={players} accent={GOLD}
                stat={(r) => (ready ? [`+${r.median}`, "spots early"] : [fmt(r.n), r.n === 1 ? "pick" : "picks"])}
                sub={(r) => (ready ? `${fmt(r.n)} picks` : `${pct(r.n, totals?.picks)}% of all picks`)} />

              <TeamBars teams={y.teams} names={names} logo={logo} hubPath={hubPath} isMobile={isMobile} />
            </div>
          )}
        </main>

        <aside className="tsh-rail">
          {risers.length > 0 && <Rising risers={risers} players={players} sub="Climbing boards across every team" accent={GOLD} c1={WD_BLUE} rail teamLogo={riserTeam} />}
        </aside>
      </div>
    </div>
  );
}

// The community's #1: the favorite (furthest ahead of the board) or, until
// there's the volume, the most picked.
function Feature({ p, ready, top, isMobile }) {
  return (
    <section style={{ position: "relative", overflow: "hidden", borderRadius: 22, border: `1px solid ${rgba(GOLD, 0.45)}`,
      background: `repeating-linear-gradient(135deg, rgba(255,255,255,.03) 0 2px, transparent 2px 16px), radial-gradient(520px 320px at 18% 100%, ${rgba(GOLD, 0.28)}, transparent 70%), linear-gradient(120deg, ${WD_BLUE} 0%, #0a1426 70%)`,
      boxShadow: `0 24px 60px ${rgba(WD_BLUE, 0.3)}` }}>
      {p?.lg && <img src={p.lg} alt="" aria-hidden style={{ position: "absolute", right: isMobile ? -40 : 40, top: isMobile ? -30 : -40, width: isMobile ? 200 : 300, opacity: 0.08, pointerEvents: "none" }} />}
      <div style={{ position: "relative", display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: "center", gap: isMobile ? 0 : 10, padding: isMobile ? "14px 16px 0" : "14px 28px 0 18px", minHeight: isMobile ? undefined : 290 }}>
        <Cutout pl={p} height={isMobile ? 200 : 260} glow={rgba(GOLD, 0.55)} fill={!isMobile} />
        <div style={{ padding: isMobile ? "14px 0 20px" : "8px 10px 22px", minWidth: 0, textAlign: isMobile ? "center" : "left", flex: 1 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: GOLD, color: "#0b1220", borderRadius: 999, padding: "5px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
            ★ {ready ? "The community's favorite" : "The community's most drafted"}
          </span>
          <div style={{ fontFamily: BEBAS, fontSize: nameSize(p, isMobile ? 60 : 84), lineHeight: 0.88, marginTop: 12, overflowWrap: "break-word", textShadow: "0 4px 24px rgba(0,0,0,.35)" }}>
            {p?.sl ? <Link to={`/player/${p.sl}`} style={{ color: "#fff", textDecoration: "none" }}>{nameOf(p)}</Link> : nameOf(p)}
          </div>
          <div style={{ display: "flex", justifyContent: isMobile ? "center" : "flex-start" }}><Meta pl={p} /></div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: isMobile ? "center" : "flex-start", gap: 10, marginTop: 12 }}>
            <span style={{ fontFamily: BEBAS, fontSize: isMobile ? 56 : 72, lineHeight: 1, color: GOLD }}>{ready ? `+${top.median}` : fmt(top.n)}</span>
            <span style={{ fontWeight: 900, fontSize: isMobile ? 15 : 17, lineHeight: 1.25, textAlign: "left" }}>{ready ? <>spots ahead of<br />his board spot</> : <>times drafted<br />by fans</>}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

// The insights doc's players' schools → { [School]: dark logo } (LogoBlack,
// else LogoDark, else Logo1 — as the sim's), 30 names per query.
export function useSchoolLogos(players) {
  const [logos, setLogos] = useState({});
  const key = [...new Set(Object.values(players || {}).map((p) => p.s).filter(Boolean))].sort().join("|");
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const names = key.split("|");
    const chunks = [];
    for (let i = 0; i < names.length; i += 30) chunks.push(names.slice(i, i + 30));
    Promise.all(chunks.map((c) => getDocs(query(collection(db, "schools"), where("School", "in", c))).catch(() => null)))
      .then((snaps) => {
        if (!live) return;
        const out = {};
        snaps.forEach((snap) => snap?.docs.forEach((d) => { const s = d.data(); out[s.School] = s.LogoBlack || s.LogoDark || s.Logo1 || ""; }));
        setLogos(out);
      });
    return () => { live = false; };
  }, [key]);
  return logos;
}

// The teams users draft as most, each a bar in its colors and a link to
// its team page (that's where its fans' mock is now).
function TeamBars({ teams, names, logo, hubPath, isMobile }) {
  const top = teams.slice(0, TOP_TEAMS);
  const max = Math.max(1, ...top.map((t) => t.n));
  return (
    <section className="tsh-card">
      <div className="tsh-kick">Who fans draft as</div>
      <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 12 }}>Most popular teams</h2>
      <div style={{ display: "grid", gap: 8 }}>
        {top.map((t, i) => (
          <Link key={t.t} to={hubPath(t.t)} className="tsh-row" title={`${names(t.t)}: ${fmt(t.n)} sims — see what their fans draft`} style={{ padding: "6px 8px", gap: 12 }}>
            <span style={{ width: 20, flexShrink: 0, fontFamily: BEBAS, fontSize: 22, color: i < 3 ? GOLD : MUTED, textAlign: "center" }}>{i + 1}</span>
            {logo(t.t) ? <img src={logo(t.t)} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30, flexShrink: 0 }} />}
            <span style={{ width: isMobile ? 92 : 170, flexShrink: 0, fontWeight: 900, fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{names(t.t)}</span>
            <div className="tsh-bar" style={{ flex: 1, height: 12 }}><i style={{ width: `${(100 * t.n) / max}%`, background: GOLD }} /></div>
            <span style={{ width: 46, textAlign: "right", fontWeight: 900, fontSize: 13 }}>{fmt(t.n)}</span>
          </Link>
        ))}
      </div>
      <div style={{ color: MUTED, fontSize: 11.5, fontWeight: 700, marginTop: 10 }}>Sims started as each team. Tap one for what its fans draft.</div>
    </section>
  );
}
