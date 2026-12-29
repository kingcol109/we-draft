// src/pages/PressHome.jsx
//
// The press site's front page and its two NFL lists (user, 2026-12-29: /press
// should feel like a home page and say everything it offers, not only the
// mock): /press, /press/teams (the 32, a row each) and /press/prospects
// (everyone in this week's mock). The frame is components/press/PressShell.jsx.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { db } from "../firebase";
import { NFL_TEAMS } from "../utils/coachHistory";
import { SITE, YEAR, fmt, ordinal, nick, share, windowOf, loadPressWeek, loadSimPlayers, SIM_SINCE_TEXT, trendsOf, trendQuotes, teamPicks } from "../utils/pressData";
import { usePress } from "../utils/pressCollege";
import { countText, confName } from "../utils/portalPress";
import { BLUE, INK, MUTED, useIsMobile } from "../components/MockDraftKit";
import PressShell, { NFL_SORTED, mockCite, refQuery, useBranding } from "../components/press/PressShell";
import { LINE, Loading, Logo, QuoteList, Table, UpdatedBadge, card, chip, selectStyle } from "../components/press/PressParts";

// This week's mock and its fan numbers. null while loading.
export function usePressWeek() {
  const [state, setState] = useState(null);
  useEffect(() => { let live = true; loadPressWeek(db).then((x) => { if (live) setState(x); }, () => { if (live) setState({ summary: null, week: null }); }); return () => { live = false; }; }, []);
  return state;
}
const bold = { color: INK, fontWeight: 900, textDecoration: "none" };
const more = { color: BLUE, fontWeight: 900, fontSize: 13, textDecoration: "none", whiteSpace: "nowrap" };

// ── /press ──
export function PressIndex() {
  const isMobile = useIsMobile();
  const { search } = useLocation();
  const navigate = useNavigate();
  const ref = refQuery(search);
  const branding = useBranding();
  const state = usePressWeek();
  const college = usePress();
  const quotes = useMemo(() => (state?.week && state.pulse ? trendQuotes(state, trendsOf(state)).filter(([kind]) => kind !== "volume").slice(0, 3) : []), [state]);
  const top = (state?.week?.picks || []).filter((p) => p.player?.Slug).sort((a, b) => a.overall - b.overall).slice(0, 5);
  const losses = college?.press ? Object.entries(college.ranks.of.all.out).sort((a, b) => a[1].nat - b[1].nat || a[0].localeCompare(b[0])).slice(0, 5).map(([slug]) => slug) : [];
  const schools = useMemo(() => {
    const by = {};
    Object.entries(college?.teams || {}).forEach(([slug, t]) => { const c = confName(t.Conference) || "Independents"; (by[c] = by[c] || []).push([slug, t.School]); });
    return Object.entries(by).sort((a, b) => a[0].localeCompare(b[0]));
  }, [college]);
  const panel = { ...card, padding: "14px 16px", minWidth: 0 };
  const title = (text, to, label) => (
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}><Link to={to} style={{ color: INK, textDecoration: "none" }}>{text}</Link></h2>
      {label && <Link to={to} style={more}>{label} ›</Link>}
    </div>
  );
  const what = { margin: "0 0 10px", fontSize: 13, color: "#3a4352", lineHeight: 1.5 };
  const row = (key, to, left, main, sub, right) => (
    <Link key={key} to={to} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderTop: "1px solid #eaeef4", textDecoration: "none", color: INK, fontSize: 14 }}>
      {left}<span style={{ flex: 1, minWidth: 0, fontWeight: 800 }}>{main} {sub && <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{sub}</span>}</span>
      <span style={{ fontWeight: 800, fontSize: 13, whiteSpace: "nowrap" }}>{right}</span>
    </Link>
  );
  const data = [
    [`${YEAR} NFL mock draft`, "Seven rounds, new every Tuesday, driven by fan picks", "/mocks/2027"],
    ["Community big board", "Prospects ranked by fans' scouting grades", `/community/${YEAR}`],
    ["Combine results", "Every drill since 2000, by position", "/events/combine"],
    ["Draft history", "Every draft class, by year and team", "/draft/history"],
    ["Transfer portal tracker", "Every move, updated daily", "/portal"],
  ];
  return (
    <PressShell page="home" title="Press: Football Data for Writers | We-Draft.com" canonical={`${SITE}/press`} updated={<UpdatedBadge at={state?.week?.publishedAt} />} cite={mockCite(state?.week)}
      head={{ title: "Football data you can quote", sub: "NFL draft picks, fan trends, prospect grades and college roster counts. Quotes come ready to paste. Free with credit to We-Draft.com." }}>
      {() => (
        <>
          <section style={{ ...panel, marginBottom: 14 }}>
            {title("NFL teams", `/press/teams${ref}`, "All 32 in a table")}
            <p style={what}>Each team&apos;s picks in this week&apos;s mock, who its fans are drafting, quotes and graphics.</p>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 6 : 16}, minmax(0, 1fr))`, gap: 4 }}>
              {NFL_SORTED.map((t) => (
                <Link key={t} to={`/press/${t.toLowerCase()}${ref}`} title={NFL_TEAMS[t]} aria-label={NFL_TEAMS[t]} style={{ display: "grid", placeItems: "center", gap: 2, padding: "5px 0", borderRadius: 7, textDecoration: "none", color: INK, border: `1px solid ${LINE}` }}>
                  {branding[t]?.Logo1 ? <Logo src={branding[t].Logo1} size={34} /> : <span style={{ height: 34 }} />}<span style={{ fontSize: 12, fontWeight: 800 }}>{t}</span>
                </Link>
              ))}
            </div>
          </section>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))", gap: 14 }}>
            <section style={panel}>
              {title("Draft trends", `/press/trends${ref}`, "All trends")}
              <p style={what}>What fans did in our Draft Sim{state?.pulse ? `, ${windowOf(state.pulse)}` : " this week"}, and who moved in the mock.</p>
              {quotes.length ? <QuoteList quotes={quotes} team="home" kindPrefix="trend" note={false} flat /> : <span style={{ color: MUTED, fontSize: 14 }}>{state ? "This week's trends aren't up yet." : "Loading…"}</span>}
            </section>
            <section style={panel}>
              {title("College rosters", `/press/portal${ref}`, "All FBS teams")}
              <p style={what}>Who&apos;s back, who left and who&apos;s coming at every school, beside its conference and the country.</p>
              <select aria-label="Pick a college" value="" onChange={(e) => navigate(`/press/portal/${e.target.value}${ref}`)} style={{ ...selectStyle, width: "100%", marginBottom: 10 }}>
                <option value="" disabled>Pick a college…</option>
                {schools.map(([c, list]) => <optgroup key={c} label={c}>{list.sort((a, b) => a[1].localeCompare(b[1])).map(([slug, s]) => <option key={slug} value={slug}>{s}</option>)}</optgroup>)}
              </select>
              {losses.length > 0 && <div style={{ fontSize: 12, fontWeight: 900, color: MUTED, padding: "2px 0 4px" }}>Most players lost to the portal</div>}
              {losses.map((s) => row(s, `/press/portal/${s}${ref}`, <Logo src={college.teams[s]?.Logo1} />, college.press.teams[s].s, confName(college.conf[s]), `${college.press.teams[s].out} out`))}
            </section>
            <section style={panel}>
              {title("Draft prospects", `/press/prospects${ref}`, "All prospects")}
              <p style={what}>Grades, rankings and where fans draft them, this week and since {SIM_SINCE_TEXT}.</p>
              {top.map((p) => row(p.slot, `/press/player/${p.player.Slug}${ref}`, <Logo src={p.player.logo} />, `${p.player.First} ${p.player.Last}`, `${p.player.Position} · ${p.player.School}`, `No. ${p.overall}, ${nick(p.owner)}`))}
            </section>
            <section style={panel}>
              <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 900 }}>More on We-Draft.com</h2>
              <p style={what}>Public pages you can cite and link to.</p>
              {data.map(([name, sub, to]) => row(to, to, null, name, <span style={{ display: "block" }}>{sub}</span>, <span style={{ color: BLUE }}>›</span>))}
            </section>
          </div>
        </>
      )}
    </PressShell>
  );
}

// ── /press/teams ──
export function PressTeams() {
  const { search } = useLocation();
  const ref = refQuery(search);
  const branding = useBranding();
  const state = usePressWeek();
  const [by, setBy] = useState("team");
  const rows = NFL_SORTED.map((t) => {
    const first = teamPicks(state?.week, t)[0];
    const p = state?.pulse?.teams?.[t];
    const fav = p?.top && state.pulse.players?.[p.top[0]];
    const link = (slug, name) => (slug ? <Link to={`/press/player/${slug}${ref}`} style={{ color: INK, fontWeight: 800 }}>{name}</Link> : <b>{name}</b>);
    return { key: t, first: first?.overall || 999, sims: p?.sims || 0, cells: {
      team: <Link to={`/press/${t.toLowerCase()}${ref}`} style={{ ...bold, display: "inline-flex", alignItems: "center", gap: 10 }}><Logo src={branding[t]?.Logo1} size={28} />{NFL_TEAMS[t]}</Link>,
      first: first ? <>No. {first.overall}: {link(first.player.Slug, `${first.player.First} ${first.player.Last}`)} <span style={{ color: MUTED, fontSize: 12 }}>{first.player.Position} · {first.player.School}</span></> : "—",
      fav: fav ? <>{link(fav.slug, fav.name)} <span style={{ color: MUTED, fontSize: 12 }}>{fav.pos} · in {share(p.top[1], p.sims)} of their mocks</span></> : "—",
      sims: p ? `${fmt(p.sims)}${p.rank ? ` (${ordinal(p.rank)})` : ""}` : "—",
    } };
  });
  if (by === "first") rows.sort((a, b) => a.first - b.first);
  if (by === "sims") rows.sort((a, b) => b.sims - a.sims);
  return (
    <PressShell page="teams" title="NFL Teams: Draft Data for Writers | We-Draft.com" canonical={`${SITE}/press/teams`} updated={<UpdatedBadge at={state?.week?.publishedAt} />} cite={mockCite(state?.week)}
      head={{ title: "NFL teams", sub: "This week's first pick and fan favorite for all 32. Open a team for every pick, quotes and graphics." }}>
      {() => (!state ? <Loading /> : (
        <>
          <div role="group" aria-label="Sort" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>{[["team", "A to Z"], ["first", "Draft order"], ["sims", "Most fan mocks"]].map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)} style={chip(by === k)}>{l}</button>)}</div>
          <Table rows={rows} cols={[{ k: "team", label: "Team", nowrap: true }, { k: "first", label: "First pick in this week's mock" }, { k: "fav", label: "Fans' most-drafted player" }, { k: "sims", label: "Fan mocks this week", num: true }]} />
        </>
      ))}
    </PressShell>
  );
}

// ── /press/prospects ──
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "EDGE", "DL", "LB", "DB"];
const SHOWN = 64;
export function PressProspects() {
  const { search } = useLocation();
  const ref = refQuery(search);
  const state = usePressWeek();
  const [sim, setSim] = useState(null);
  const [pos, setPos] = useState("");
  const [sort, setSort] = useState({ by: "pick", desc: false });
  const [all, setAll] = useState(false);
  useEffect(() => { let live = true; loadSimPlayers(db, YEAR).then((x) => { if (live) setSim(x); }); return () => { live = false; }; }, []);
  const list = useMemo(() => {
    const rows = (state?.week?.picks || []).filter((p) => p.player?.Slug && (!pos || p.player.Position === pos)).map((p) => {
      const w = state.pulse?.players?.[p.player.id], a = sim?.players?.[p.player.id];
      return { p, pick: p.overall, wn: w?.n || 0, wa: w?.adp ?? null, an: a?.n || 0, aa: a?.avg ?? null };
    });
    const v = (r) => r[sort.by];
    return rows.sort((a, b) => (v(a) == null) - (v(b) == null) || (sort.desc ? v(b) - v(a) : v(a) - v(b)) || a.pick - b.pick);
  }, [state, sim, pos, sort]);
  const shown = all || pos ? list : list.slice(0, SHOWN);
  const set = (k) => setSort((s) => ({ by: k, desc: s.by === k ? !s.desc : k === "wn" || k === "an" }));
  const avg = (v) => (v == null ? "—" : Math.round(v));
  return (
    <PressShell page="prospects" title={`${YEAR} NFL Draft Prospects for Writers | We-Draft.com`} canonical={`${SITE}/press/prospects`} updated={<UpdatedBadge at={state?.week?.publishedAt} />} cite={mockCite(state?.week)}
      head={{ title: `${YEAR} draft prospects`, sub: "Everyone in this week's mock. Open one for his grade, his numbers, quotes and a graphic." }}>
      {() => (!state ? <Loading /> : (
        <>
          <div role="group" aria-label="Position" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>{["", ...POSITIONS].map((p) => <button key={p} type="button" aria-pressed={pos === p} onClick={() => setPos(p)} style={chip(pos === p)}>{p || "All"}</button>)}</div>
          <p style={{ margin: "0 0 10px", fontSize: 13, color: "#3a4352" }}>Fan numbers are from our Draft Sim. This week: {windowOf(state.pulse) || "not in yet"}. All time: since {SIM_SINCE_TEXT}. Looking for someone who isn&apos;t in the mock? Search for him at the top.</p>
          <Table sort={{ ...sort, set }} empty="Nobody at this position is in this week's mock."
            cols={[{ k: "pick", label: "Mock pick", num: true }, { k: "name", label: "Prospect", sort: false }, { k: "team", label: "Goes to", sort: false }, { k: "wn", label: "Drafted this week", num: true }, { k: "wa", label: "Avg. pick this week", num: true }, { k: "an", label: "Drafted, all time", num: true }, { k: "aa", label: "Avg. pick, all time", num: true }]}
            rows={shown.map((r) => ({ key: r.p.slot, cells: {
              pick: <b>{r.pick}</b>,
              name: <Link to={`/press/player/${r.p.player.Slug}${ref}`} style={{ ...bold, display: "inline-flex", alignItems: "center", gap: 10 }}><Logo src={r.p.player.logo} /><span>{r.p.player.First} {r.p.player.Last} <span style={{ fontWeight: 700, fontSize: 12, color: MUTED }}>{r.p.player.Position} · {r.p.player.School}</span></span></Link>,
              team: <Link to={`/press/${r.p.owner.toLowerCase()}${ref}`} style={{ color: INK, fontWeight: 700 }}>{nick(r.p.owner)}</Link>,
              wn: r.wn ? fmt(r.wn) : "—", wa: avg(r.wa), an: r.an ? fmt(r.an) : "—", aa: avg(r.aa),
            } }))} />
          {shown.length < list.length && <button type="button" onClick={() => setAll(true)} style={{ ...chip(false), marginTop: 10 }}>Show all {countText("now", list.length)}</button>}
        </>
      ))}
    </PressShell>
  );
}
