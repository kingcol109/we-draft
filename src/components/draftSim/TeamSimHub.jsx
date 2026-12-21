// src/components/draftSim/TeamSimHub.jsx
//
// A team's Draft Sim page — /draftsim/{team} and /draftsim/2028/{team}
// (user, 2026-12-11): what users draft when they sim as that team, This
// Week or All Time, and the button that starts a sim as them (?play=1 —
// DraftSim.jsx starts it straight away there). The job of the page is to
// turn a visit into a sim: the Draft button is everywhere (header, the
// bottom of the page, a bar pinned to the bottom on phones).
//   Left margin: every team (the same class). Right margin: Rising This
//   Week (team colors, heat meters). Narrower than that: a team strip on top and Rising
//   inline.
//   Middle: header · numbers · the fans' pick at its first pick · the fans'
//   mock · positions fans prioritize (with the team's needs) · most drafted
//   · reaches · value picks · its picks.
// Data: compSnapshots/simTeam_{year}_{TEAM} (utils/draftSim/insights.js
// buildSimTeams, scripts/buildSimInsights.mjs every 3 hours) and the
// team needs (_teamNeeds). Branding and the order come from the sim's setup.
// Motion: a glow on the Draft buttons and fades — nothing that slides
// (the sim's users get queasy); all of it off under prefers-reduced-motion.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { simTeamDoc, ROUND_GROUPS } from "../../utils/draftSim/insights";
import { resolveNeeds, needGroup } from "../../utils/draftSim/engine";
import { SIM_YEARS } from "../../utils/draftSim/years";
import LoadingSpinner from "../LoadingSpinner";
import {
  INK, LINE, MUTED, SOFT, BODY, BEBAS, lum, brightOf, rgba, pct, fmt, ordinal, nameOf, nameSize, KIT_CSS,
  DraftButton, TeamRail, TeamStrip, Headshot, Cutout, PlayerName, Meta, Ring, Rising, PlayerList,
  SeoFresh, builtMs, updatedText,
} from "./simKit";
import { simMeta, simHeadline } from "../../utils/draftSim/meta";

const POS_NAMES = { QB: "Quarterback", RB: "Running Back", WR: "Wide Receiver", TE: "Tight End", OL: "Offensive Line", DL: "Defensive Line", EDGE: "Edge Rusher", LB: "Linebacker", DB: "Defensive Back", Other: "Other" };
// The sim's need keys → the board's positions.
const NEED_TO_POS = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", OT: "OL", IOL: "OL", IDL: "DL", EDGE: "EDGE", LB: "LB", CB: "DB", S: "DB" };
const URGENT = ["Upgrade Needed", "Expiring Contract", "Aging Talent", "Upgrade Wanted", "Depth Needed"];

// Players whose share of the team's picks is up most this week over all time.
function risersOf(doc) {
  const week = doc?.week;
  const all = doc?.all;
  if (!week?.picks || !all?.picks) return [];
  const allShare = Object.fromEntries(all.most.map((m) => [m.id, m.n / all.picks]));
  const floor = all.most.length ? all.most[all.most.length - 1].n / all.picks : 0;
  return week.most.filter((m) => m.n >= 3).map((m) => ({ ...m, now: m.n / week.picks, before: allShare[m.id] ?? floor }))
    .map((m) => ({ ...m, delta: m.now - m.before })).filter((m) => m.delta > 0.005)
    // How clear the trend is: the jump in share, trusted more with more picks
    // behind it. The hottest lead, then the biggest jump.
    .map((m) => ({ ...m, level: m.delta >= 0.03 && m.n >= 8 ? 3 : m.delta >= 0.018 && m.n >= 5 ? 2 : 1 }))
    .sort((a, b) => b.level - a.level || b.delta - a.delta).slice(0, 4);
}

export default function TeamSimHub({ team, year, setup, names, isMobile, onReady }) {
  const navigate = useNavigate();
  const [doc, setDoc] = useState(undefined);
  const [needs, setNeeds] = useState({});
  const [period, setPeriod] = useState("week");
  const heroCta = useRef(null);
  const [ctaGone, setCtaGone] = useState(false);
  useEffect(() => {
    let live = true;
    setDoc(undefined);
    getSiteSnapshot(simTeamDoc(year, team)).then((d) => {
      if (!live) return;
      setDoc(d || null);
      // This week empty but all time not: start on All Time.
      if (d && !d.week?.picks && d.all?.picks) setPeriod("all");
    });
    getSiteSnapshot("_teamNeeds").then((d) => live && setNeeds(resolveNeeds(d?.needs?.[team] || {})));
    return () => { live = false; };
  }, [team, year]);
  useEffect(() => { if (doc !== undefined) onReady?.(); }, [doc, onReady]);
  // The pinned phone button shows once the header's has scrolled away.
  useEffect(() => {
    const el = heroCta.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => setCtaGone(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const b = setup.branding?.[team] || {};
  const c1 = b.Color1 || "#12305c";
  const accent = brightOf(b.Color2, b.Color1, b.Color3);
  const logo = b.LogoDark || b.Logo1 || "";
  const full = names.teamName(team);
  const nick = names.nickname(team);
  const held = useMemo(() => setup.order.filter((p) => (p.Traded || p.Team) === team).sort((a, b2) => a.Pick - b2.Pick), [setup.order, team]);
  const p = doc?.[period];
  const players = doc?.players || {};
  const risers = useMemo(() => risersOf(doc), [doc]);
  const play = () => navigate({ search: "?play=1" });
  const pathFor = (abbr, y = year) => `/draftsim${y === SIM_YEARS[0] ? "" : `/${y}`}/${abbr.toLowerCase()}`;

  // The position (board) → the team's most urgent need label there.
  const needAt = useMemo(() => {
    const out = {};
    Object.entries(needs).forEach(([key, n]) => {
      const pos = NEED_TO_POS[needGroup(key)];
      const label = (n.labels || []).find((l) => URGENT.includes(l));
      if (!pos || !label) return;
      if (!out[pos] || URGENT.indexOf(label) < URGENT.indexOf(out[pos])) out[pos] = label;
    });
    return out;
  }, [needs]);

  const weekSims = doc?.week?.sims || 0;
  const firstPick = held[0]?.Pick;

  // Search: the live numbers in the description (this week's, else all
  // time) and when they were built.
  const seo = useMemo(() => {
    if (!doc) return null;
    const ms = builtMs(doc.builtAt);
    const src = doc.week?.firstPick?.top?.length ? doc.week : doc.all;
    const fp = src?.firstPick;
    const top = fp?.top?.[0];
    const pl = top && doc.players?.[top.id];
    const day = ms ? new Date(ms).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }) : "";
    const description = pl && fp.overall
      ? `${full} fans take ${nameOf(pl)} at No. ${fp.overall} in ${pct(top.n, fp.of)}% of ${year} mock draft sims${day ? ` (updated ${day})` : ""}. See their 7-round mock and the positions they target, then draft as the ${nick} yourself.`
      : null;
    const { url, title, images } = simMeta({ team, year });
    return { ms, description, url, title, images };
  }, [doc, full, nick, team, year]);

  return (
    <div style={{ fontFamily: BODY, color: "#fff" }}>
      <style>{KIT_CSS}</style>
      {seo && <SeoFresh url={seo.url} name={seo.title} description={seo.description} ms={seo.ms} images={seo.images}
        crumbs={[["NFL Mock Draft Simulator", year === SIM_YEARS[0] ? "/draftsim" : `/draftsim/${year}`], [full, pathFor(team)]]} />}
      <div className="tsh-layout">
        {/* ── Left margin: every team ── */}
        <TeamRail team={team} branding={setup.branding} names={names} pathFor={pathFor} accent={accent} />

        <main style={{ minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18 }}>
          <div className="tsh-narrow" style={{ margin: isMobile ? "0 -10px" : 0 }}>
            <TeamStrip team={team} branding={setup.branding} pathFor={pathFor} accent={accent} />
          </div>

          {/* ── Header ── */}
          <header style={{ position: "relative", overflow: "hidden", borderRadius: isMobile ? 0 : 24, margin: isMobile ? "0 -10px" : 0,
            background: `repeating-linear-gradient(135deg, rgba(255,255,255,.035) 0 2px, transparent 2px 16px), radial-gradient(700px 360px at 82% 10%, ${rgba(accent, 0.28)} 0%, transparent 70%), radial-gradient(900px 500px at 100% 0%, ${c1} 0%, transparent 75%), linear-gradient(125deg, ${c1} 0%, #0a1426 58%, #070d18 100%)`,
            border: isMobile ? 0 : `1px solid ${LINE}`, padding: isMobile ? "22px 16px 22px" : "38px 42px 34px", boxShadow: isMobile ? "none" : `0 30px 80px ${rgba(c1, 0.35)}` }}>
            {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: isMobile ? -70 : -40, top: isMobile ? -10 : -70, width: isMobile ? 280 : 560, opacity: 0.12, pointerEvents: "none", transform: "rotate(-8deg)" }} />}
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(0,0,0,.35)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 999, padding: "6px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
                <span className="tsh-dot" />{weekSims ? `${fmt(weekSims)} ${nick} sims this week` : "Live mock draft simulator"}
              </span>
              <span style={{ color: accent, font: `900 ${isMobile ? 11 : 12}px ${BODY}`, letterSpacing: ".2em", textTransform: "uppercase" }}>{year} Mock Draft Simulator</span>
            </div>
            <div style={{ position: "relative", display: "flex", gap: isMobile ? 14 : 24, alignItems: "center", marginTop: isMobile ? 14 : 18 }}>
              {logo && <img src={logo} alt={`${full} logo`} style={{ width: isMobile ? 70 : 124, height: isMobile ? 70 : 124, objectFit: "contain", flexShrink: 0, filter: "drop-shadow(0 10px 28px rgba(0,0,0,.5))" }} />}
              <h1 style={{ fontFamily: BEBAS, fontWeight: 400, fontSize: isMobile ? 46 : 92, lineHeight: 0.88, margin: 0, letterSpacing: ".01em", textShadow: "0 6px 30px rgba(0,0,0,.35)" }}>
                {full}<span style={{ display: "block", fontSize: "0.42em", color: "rgba(255,255,255,.78)", letterSpacing: ".06em", marginTop: 6 }}>Mock Draft Simulator</span>
              </h1>
            </div>
            <p style={{ position: "relative", maxWidth: 680, margin: isMobile ? "14px 0 0" : "18px 0 0", fontSize: isMobile ? 14.5 : 17, lineHeight: 1.5, color: "rgba(255,255,255,.86)" }}>
              See who {nick} fans draft{firstPick ? ` at No. ${firstPick}` : ""}, their {year} mock, the positions they go after and the players they reach for. Then take over the war room yourself
              {/* The main sim, in words (user, 2026-12-21 SEO pass): 32 team pages
                  pointing at the page that should rank for the simulator searches. */}
              {" "}or draft for every team in the <Link to={year === SIM_YEARS[0] ? "/draftsim" : `/draftsim/${year}`} style={{ color: accent, fontWeight: 800, textDecoration: "none" }}>{simHeadline(year)}</Link>.
            </p>
            <div ref={heroCta} style={{ position: "relative", marginTop: isMobile ? 18 : 26, display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: isMobile ? 10 : 22 }}>
              <DraftButton nick={nick} accent={accent} onClick={play} size={isMobile ? "md" : "lg"} full={isMobile} />
              <div style={{ color: "rgba(255,255,255,.8)", fontSize: 13, fontWeight: 700, lineHeight: 1.6, textAlign: isMobile ? "center" : "left" }}>
                <div>{firstPick ? <>You&apos;re on the clock at <b style={{ color: "#fff" }}>No. {firstPick}</b></> : "Make every pick"}</div>
                <div style={{ color: "rgba(255,255,255,.6)" }}>Free · No account needed · Trades on</div>
              </div>
            </div>
            <div style={{ position: "relative", display: "flex", gap: 8, marginTop: 20, flexWrap: "wrap", alignItems: "center", justifyContent: isMobile ? "center" : "flex-start" }}>
              <span className="tsh-kick" style={{ color: "rgba(255,255,255,.6)" }}>Class</span>
              {SIM_YEARS.map((y) => (
                <Link key={y} to={pathFor(team, y)} replace style={{ textDecoration: "none", font: `900 12px ${BODY}`, letterSpacing: ".06em", padding: "6px 13px", borderRadius: 999,
                  background: y === year ? "#fff" : "rgba(255,255,255,.08)", color: y === year ? "#0b1220" : "#fff", border: "1px solid rgba(255,255,255,.18)" }}>{y}</Link>
              ))}
              <Link to={`/draftsim${year === SIM_YEARS[0] ? "" : `/${year}`}`} style={{ marginLeft: 6, color: "rgba(255,255,255,.75)", fontWeight: 900, fontSize: 12, textDecoration: "none" }}>Draft as several teams →</Link>
            </div>
          </header>

          {/* ── This Week / All Time ── */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div className="tsh-seg" role="group" aria-label="Period">
              {[["week", "This Week"], ["all", "All Time"]].map(([k, t]) => (
                <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)} style={period === k ? { background: accent, color: lum(accent) > 0.45 ? "#0b1220" : "#fff" } : undefined}>{t}</button>
              ))}
            </div>
            <span style={{ color: MUTED, fontSize: 12, fontWeight: 700 }}>Every {nick} pick made in the sim{period === "week" ? " in the last 7 days" : ""} · {updatedText(builtMs(doc?.builtAt)) || "updated every few hours"}</span>
          </div>

          {doc === undefined ? <LoadingSpinner label="Loading the breakdown" size={34} minHeight="30vh" />
            : !p || !p.picks ? <Empty nick={nick} period={period} onAll={doc?.all?.picks && period === "week" ? () => setPeriod("all") : null} draft={<DraftButton nick={nick} accent={accent} onClick={play} />} />
              : (
                <div key={period} className="tsh-fade" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18 }}>
                  <Stats p={p} nick={nick} held={held} accent={accent} isMobile={isMobile} period={period} />
                  <FirstPick p={p} players={players} nick={nick} accent={accent} c1={c1} isMobile={isMobile} />
                  {risers.length > 0 && <div className="tsh-narrow"><Rising risers={risers} players={players} sub={`${nick} fans are taking them more and more`} accent={accent} c1={c1} logo={logo} /></div>}
                  <FansMock p={p} players={players} nick={nick} accent={accent} isMobile={isMobile} />
                  <Positions p={p} nick={nick} accent={accent} needAt={needAt} isMobile={isMobile} />
                  <MostDrafted p={p} players={players} nick={nick} accent={accent} isMobile={isMobile} />
                  {p.reaches.length > 0 && <PlayerList title="Reaching for" kicker={`Players ${nick} fans take well ahead of the board`} rows={p.reaches} players={players} accent={accent}
                    stat={(r) => [`+${Math.round(r.median)}`, "spots early"]} sub={(r) => `${fmt(r.n)} ${r.n === 1 ? "pick" : "picks"}`} />}
                  {p.steals.length > 0 && <PlayerList title="Value picks" kicker={`Players ${nick} fans get well after their board spot`} rows={p.steals} players={players} accent={accent}
                    stat={(r) => [`${Math.round(r.median)}`, "spots late"]} sub={(r) => `${fmt(r.n)} ${r.n === 1 ? "pick" : "picks"}`} />}
                </div>
              )}

          {/* ── Their picks + one more push ── */}
          <section className="tsh-card" style={{ position: "relative", overflow: "hidden", background: `radial-gradient(600px 260px at 100% 0%, ${rgba(accent, 0.18)}, transparent 70%), linear-gradient(120deg, ${rgba(c1, 0.55)}, ${INK} 60%)` }}>
            <div className="tsh-kick">The {year} draft</div>
            <h2 className="tsh-h2" style={{ marginTop: 4, fontSize: 36 }}>Your turn: the {nick}&apos; picks</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0 20px" }}>
              {held.length ? held.map((h) => (
                <span key={h.Pick} style={{ background: "#0a1120", border: `1px solid ${LINE}`, borderRadius: 10, padding: "7px 11px", fontSize: 13, fontWeight: 900 }}>
                  <span style={{ color: MUTED, fontSize: 11 }}>R{h.Round || Math.ceil(h.Pick / 32)}</span> No. {h.Pick}
                  {h.Traded && h.Traded !== h.Team ? <span style={{ color: MUTED, fontSize: 11 }}> via {h.Team}</span> : null}
                </span>
              )) : <span style={{ color: MUTED, fontSize: 13, fontWeight: 700 }}>No picks in the order yet.</span>}
            </div>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
              <DraftButton nick={nick} accent={accent} onClick={play} full={isMobile} />
              <Link to={`/nfl/${team.toLowerCase()}`} style={{ color: SOFT, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>{nick} draft targets →</Link>
              <Link to="/draftsim/community" style={{ color: SOFT, fontWeight: 900, fontSize: 13, textDecoration: "none" }}>Every team&apos;s sims →</Link>
            </div>
          </section>
        </main>

        {/* ── Right margin: Rising ── */}
        <aside className="tsh-rail" style={{ display: undefined }}>
          <div style={{ display: "grid", gap: 14 }}>
            {risers.length > 0 && <Rising risers={risers} players={players} sub={`${nick} fans are taking them more and more`} accent={accent} c1={c1} logo={logo} rail />}
          </div>
        </aside>
      </div>

      {/* ── Phones: the button pinned to the bottom once the header's is gone ── */}
      {isMobile && (
        <div className="tsh-sticky" style={{ opacity: ctaGone ? 1 : 0, pointerEvents: ctaGone ? "auto" : "none" }} aria-hidden={!ctaGone}>
          <DraftButton nick={nick} accent={accent} onClick={play} size="md" full />
        </div>
      )}
    </div>
  );
}

function Empty({ nick, period, onAll, draft }) {
  return (
    <div className="tsh-card" style={{ textAlign: "center", padding: "44px 20px" }}>
      <div className="tsh-h2">{period === "week" ? `No ${nick} sims this week yet` : `No ${nick} sims yet`}</div>
      <p style={{ color: SOFT, fontSize: 15, margin: "10px auto 20px", maxWidth: 460, lineHeight: 1.5 }}>Be the first: every pick you make as the {nick} shows up here.</p>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap", alignItems: "center" }}>
        {draft}
        {onAll && <button type="button" onClick={onAll} style={{ border: `1px solid ${LINE}`, background: "rgba(255,255,255,.06)", color: "#fff", padding: "13px 22px", fontSize: 13, fontWeight: 900, borderRadius: 999, cursor: "pointer" }}>See all time</button>}
      </div>
    </div>
  );
}

function Stats({ p, nick, held, accent, isMobile, period }) {
  const tiles = [
    [p.rank ? ordinal(p.rank) : "–", `most drafted team${period === "week" ? " this week" : ""}`],
    [fmt(p.sims), `${nick} sims`],
    [fmt(p.picks), "picks made"],
    [held.length ? `No. ${held[0].Pick}` : "–", "first pick"],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", gap: isMobile ? 10 : 14 }}>
      {tiles.map(([v, l], i) => (
        <div key={l} className="tsh-card" style={{ padding: isMobile ? "14px 14px" : "18px 20px", ...(i === 0 ? { borderColor: rgba(accent, 0.6), background: `linear-gradient(160deg, ${rgba(accent, 0.16)}, ${INK} 70%)` } : {}) }}>
          <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 36 : 48, lineHeight: 1, color: i === 0 ? accent : "#fff" }}>{v}</div>
          <div className="tsh-kick" style={{ marginTop: 4, fontSize: 10.5 }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

function FirstPick({ p, players, nick, accent, c1, isMobile }) {
  const fp = p.firstPick;
  if (!fp?.top?.length) return null;
  const [top, ...rest] = fp.top;
  const pl = players[top.id];
  const share = pct(top.n, fp.of);
  return (
    <section style={{ position: "relative", overflow: "hidden", borderRadius: 22, border: `1px solid ${rgba(accent, 0.45)}`,
      background: `repeating-linear-gradient(135deg, rgba(255,255,255,.03) 0 2px, transparent 2px 16px), radial-gradient(520px 320px at 18% 100%, ${rgba(accent, 0.3)}, transparent 70%), linear-gradient(120deg, ${c1} 0%, #0a1426 70%)`,
      boxShadow: `0 24px 60px ${rgba(c1, 0.35)}` }}>
      {pl?.lg && <img src={pl.lg} alt="" aria-hidden style={{ position: "absolute", right: isMobile ? -40 : "34%", top: isMobile ? -30 : -40, width: isMobile ? 200 : 300, opacity: 0.08, pointerEvents: "none" }} />}
      <div style={{ position: "relative", display: "flex", flexDirection: isMobile ? "column" : "row" }}>
        <div style={{ flex: isMobile ? "none" : "1 1 62%", display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "center" : "center", gap: isMobile ? 0 : 8, padding: isMobile ? "14px 16px 0" : "14px 0 0 18px", minHeight: isMobile ? undefined : 300 }}>
          <Cutout pl={pl} height={isMobile ? 200 : 260} glow={rgba(accent, 0.55)} fill={!isMobile} />
          <div style={{ padding: isMobile ? "14px 0 18px" : "8px 10px 22px", minWidth: 0, textAlign: isMobile ? "center" : "left", flex: 1 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: accent, color: lum(accent) > 0.45 ? "#0b1220" : "#fff", borderRadius: 999, padding: "5px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
              ★ The fans&apos; pick{fp.overall ? ` · No. ${fp.overall}` : ""}
            </span>
            <div style={{ fontFamily: BEBAS, fontWeight: 400, fontSize: nameSize(pl, isMobile ? 60 : 84), lineHeight: 0.88, letterSpacing: ".01em", marginTop: 12, overflowWrap: "break-word", textShadow: "0 4px 24px rgba(0,0,0,.35)" }}>
              {pl?.sl ? <Link to={`/player/${pl.sl}`} style={{ color: "#fff", textDecoration: "none" }}>{nameOf(pl)}</Link> : nameOf(pl)}
            </div>
            <div style={{ display: "flex", justifyContent: isMobile ? "center" : "flex-start" }}><Meta pl={pl} /></div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: isMobile ? "center" : "flex-start", gap: 14, marginTop: 14 }}>
              <Ring value={share} size={isMobile ? 84 : 96} accent={accent} />
              <div style={{ textAlign: "left" }}>
                <div style={{ fontWeight: 900, fontSize: isMobile ? 15 : 17, lineHeight: 1.25 }}>of {nick} fans<br />take him{fp.overall ? ` at No. ${fp.overall}` : ""}</div>
                <div style={{ color: "rgba(255,255,255,.65)", fontSize: 12, fontWeight: 700, marginTop: 4 }}>{fmt(top.n)} of {fmt(fp.of)} picks</div>
              </div>
            </div>
          </div>
        </div>
        {rest.length > 0 && (
          <div style={{ flex: isMobile ? "none" : "1 1 38%", padding: isMobile ? "4px 12px 16px" : "22px 22px 20px", background: "rgba(5,10,20,.45)", borderLeft: isMobile ? 0 : `1px solid ${LINE}`, borderTop: isMobile ? `1px solid ${LINE}` : 0 }}>
            <div className="tsh-kick" style={{ margin: isMobile ? "12px 6px 6px" : "0 6px 8px" }}>Also in the mix</div>
            {rest.map((r) => {
              const o = players[r.id];
              return (
                <div key={r.id} className="tsh-row" title={`${nameOf(o)}: ${fmt(r.n)} of ${fmt(fp.of)} picks`} style={{ padding: "8px 6px" }}>
                  <Headshot pl={o} size={42} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><PlayerName pl={o} size={14} /><span style={{ fontWeight: 900, fontSize: 14 }}>{pct(r.n, fp.of)}%</span></div>
                    <div className="tsh-bar" style={{ marginTop: 6, height: 7 }}><i style={{ width: `${pct(r.n, fp.of)}%`, background: accent }} /></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function FansMock({ p, players, nick, accent, isMobile }) {
  if (!p.mock?.some((m) => m.id)) return null;
  return (
    <section className="tsh-card">
      <div className="tsh-kick">Every pick, the fans&apos; favorite</div>
      <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>The {nick} fans&apos; mock</h2>
      {p.mock.map((m) => {
        const pl = m.id ? players[m.id] : null;
        return (
          <div key={m.overall} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 10 : 16 }}>
            <div style={{ width: isMobile ? 46 : 64, flexShrink: 0 }}>
              <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 26 : 32, lineHeight: 1, color: m.round === 1 ? accent : "#fff" }}>{m.overall}</div>
              <div className="tsh-kick" style={{ fontSize: 9.5 }}>Round {m.round}</div>
            </div>
            {pl ? (
              <>
                <Headshot pl={pl} size={isMobile ? 46 : 54} />
                <div style={{ flex: 1, minWidth: 0 }}><PlayerName pl={pl} size={isMobile ? 14.5 : 16} /><Meta pl={pl} /></div>
                <div style={{ textAlign: "right", flexShrink: 0 }} title={`${fmt(m.n)} of ${fmt(m.of)} picks near No. ${m.overall}`}>
                  <div style={{ fontWeight: 900, fontSize: 15 }}>{pct(m.n, m.of)}%</div>
                  <div style={{ color: MUTED, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>of picks here</div>
                </div>
              </>
            ) : <div style={{ color: MUTED, fontSize: 13, fontWeight: 700, flex: 1 }}>Not enough picks here yet</div>}
          </div>
        );
      })}
    </section>
  );
}

function Positions({ p, nick, accent, needAt, isMobile }) {
  const total = Object.values(p.positions).reduce((a, b) => a + b, 0);
  const rows = Object.entries(p.positions).filter(([pos]) => pos !== "Other").sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] || 1;
  const roundTops = p.rounds.map((r) => {
    const t = Object.values(r).reduce((a, b) => a + b, 0);
    return { t, top: Object.entries(r).filter(([pos]) => pos !== "Other").sort((a, b) => b[1] - a[1]).slice(0, 3) };
  });
  return (
    <section className="tsh-card">
      <div className="tsh-kick">Where the picks go</div>
      <h2 className="tsh-h2" style={{ marginTop: 4 }}>What {nick} fans prioritize</h2>
      <div style={{ color: MUTED, fontSize: 12.5, fontWeight: 700, margin: "6px 0 14px" }}>Share of every {nick} pick, by position. Tags are the team&apos;s needs.</div>
      <div style={{ display: "grid", gap: 10 }} role="table" aria-label={`${nick} picks by position`}>
        {rows.map(([pos, n]) => (
          <div key={pos} role="row" title={`${POS_NAMES[pos] || pos}: ${fmt(n)} of ${fmt(total)} picks`} style={{ display: "grid", gridTemplateColumns: isMobile ? "42px 1fr 44px" : "150px 1fr 60px", alignItems: "center", gap: isMobile ? 8 : 12 }}>
            <div role="cell" style={{ fontWeight: 900, fontSize: 13 }}>{isMobile ? pos : POS_NAMES[pos] || pos}</div>
            <div role="cell" style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <div className="tsh-bar" style={{ flex: 1, height: 14 }}><i style={{ width: `${(100 * n) / max}%`, background: accent }} /></div>
              {needAt[pos] && <span style={{ flexShrink: 0, fontSize: isMobile ? 8.5 : 10, fontWeight: 900, letterSpacing: ".05em", textTransform: "uppercase", color: "#0b1220", background: "#e2e8f0", borderRadius: 6, padding: "3px 6px" }}>{needAt[pos]}</span>}
            </div>
            <div role="cell" style={{ fontWeight: 900, fontSize: 14, textAlign: "right" }}>{pct(n, total)}%</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 20, display: "grid", gap: 8 }}>
        <div className="tsh-kick">By round: the top three positions</div>
        {roundTops.map((r, i) => (r.t ? (
          <div key={ROUND_GROUPS[i]} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 12px", borderRadius: 12, background: "#0a1120", border: `1px solid ${LINE}` }}>
            <span style={{ width: 84, flexShrink: 0, whiteSpace: "nowrap", fontFamily: BEBAS, fontSize: 20, color: i === 0 ? accent : "#fff" }}>{ROUND_GROUPS[i]}</span>
            {r.top.map(([pos, n], k) => (
              <span key={pos} style={{ display: "inline-flex", alignItems: "baseline", gap: 6, padding: "5px 10px", borderRadius: 999, background: k === 0 ? "rgba(255,255,255,.1)" : "transparent", border: `1px solid ${LINE}` }}>
                <b style={{ fontSize: 13 }}>{pos}</b><span style={{ color: SOFT, fontSize: 12, fontWeight: 700 }}>{pct(n, r.t)}%</span>
              </span>
            ))}
          </div>
        ) : null))}
      </div>
    </section>
  );
}

function MostDrafted({ p, players, nick, accent, isMobile }) {
  if (!p.most.length) return null;
  const max = p.most[0].n;
  return (
    <section className="tsh-card">
      <div className="tsh-kick">Every round</div>
      <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Most drafted by {nick} fans</h2>
      {p.most.map((m, i) => {
        const pl = players[m.id];
        return (
          <div key={m.id} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0, gap: isMobile ? 10 : 14 }}>
            <span style={{ width: 22, flexShrink: 0, fontFamily: BEBAS, fontSize: 22, color: i < 3 ? accent : MUTED, textAlign: "center" }}>{i + 1}</span>
            <Headshot pl={pl} size={isMobile ? 46 : 52} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <PlayerName pl={pl} size={isMobile ? 14 : 15} /><Meta pl={pl} />
              <div className="tsh-bar" style={{ marginTop: 7, height: 6, maxWidth: 360 }}><i style={{ width: `${(100 * m.n) / max}%`, background: accent }} /></div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontWeight: 900, fontSize: 15 }}>{fmt(m.n)}</div>
              <div style={{ color: MUTED, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>avg pick {m.avg}</div>
              {m.board ? <div style={{ color: MUTED, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>board {m.board}</div> : null}
            </div>
          </div>
        );
      })}
    </section>
  );
}

