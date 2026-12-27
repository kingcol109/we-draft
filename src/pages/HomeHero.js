// src/pages/HomeHero.js
//
// The Home page's top (shared by both designs) and its <Helmet> tags: the
// hero (logo, headline, sign-up — the Draft Sim has its own card in the
// right rail, HomeSimPulse.jsx), the
// rotating box beside it (trending prospects, the Weekly Mock, the Draft
// Sim — Featured below), then the quick-link cards. Home.js
// renders this immediately, before config/home has said which design is
// live, so the page has its header on the first paint. Only one quick link
// depends on the mode: in-season swaps We-Pick in for Watch. Until the mode
// resolves, Home.js passes its best guess. Styles: homeStyle.js (.hx-*).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import logo from "../assets/Logo2.png";
import { SIM_YEAR } from "../utils/draftSim/years";
import { wePickHref } from "../utils/wePickRoutes";
import { useAuth } from "../context/AuthContext";
import { topProspects, communityFor, gradeLabel, gradeLook } from "../utils/communityGrades";
import { loadPhotos } from "../utils/profileHub";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import { INSIGHTS_DOC } from "../utils/draftSim/insights";
import { loadWeeklyMockSummary } from "../utils/weeklyMockNews";
import { DRAFT_START } from "../utils/draftCalendar";

const SITE_TITLE = "We-Draft.com - NFL Draft Scouting Reports, Rankings & Mock Drafts";
const SITE_DESCRIPTION = "Build your NFL Draft board, read scouting reports, compare community evaluations, create mock drafts, and follow thousands of college football prospects with rankings, film links, measurable data, and the latest draft news.";
const SITE_URL = "https://we-draft.com/";

// 24px line icons for the quick links.
const I = {
  sim: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5V5" /></>,
  eval: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5V3h6v1.5M8.5 11l2 2 4-4M8.5 17h7" /></>,
  mocks: <><path d="M4 6h10M4 12h16M4 18h12" /><circle cx="18" cy="6" r="2" /></>,
  nfl: <><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z" /><path d="M9 12h6M12 9v6" /></>,
  cfb: <><path d="M2 9 12 4l10 5-10 5z" /><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v5" /></>,
  watch: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m10 9 5 3-5 3z" /></>,
  pick: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5 11 15l5-6" /></>,
};
const Icon = ({ name }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[name]}</svg>
);

function quickLinks(inSeason) {
  return [
    { label: "Draft Simulator", sub: "Make every pick, live", to: "/draftsim", icon: "sim", hot: true },
    { label: "Evaluate Players", sub: "Grade every prospect", to: "/community", icon: "eval" },
    { label: "Mock Drafts", sub: "Weekly mocks and yours", to: "/mocks", icon: "mocks" },
    { label: "NFL Teams", sub: "Rosters, needs and picks", to: "/nfl", icon: "nfl" },
    { label: "Colleges", sub: "Prospects by school", to: "/cfb", icon: "cfb" },
    inSeason
      ? { label: "We-Pick", sub: "Predict this week's games", to: wePickHref(), icon: "pick" }
      : { label: "Watch", sub: "Player film, one after another", to: "/watch", icon: "watch" },
  ];
}

// The hero's rotating box (user, 2026-12-27: "instead of just going through
// all the players i want it to show trending players … it can show weekly
// mock snapshot or draftsim copy"): this week's trending prospects —
// the Draft Sim's Rising This Week (compSnapshots/simInsights, rebuilt
// every 3 hours; current class only, checked against its class snapshots)
// — with a Weekly Mock slide (the first five picks, config/weeklyMock) and
// a Draft Sim slide (this week's numbers) between them. No trending
// prospects yet: the class board's top prospects stand in. Every read is a
// shared, once-a-session snapshot (HomeSimPulse reads simInsights too).
const ROTATE_MS = 7000;
const MAX_TRENDING = 6;
const HEAT = ["", "Heating up", "Rising", "Surging"];
const fmtN = (n) => Number(n || 0).toLocaleString("en-US");

function useSlides() {
  const [state, setState] = useState(undefined);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const y = String(SIM_YEAR);
        const [ins, br, summary] = await Promise.all([
          getSiteSnapshot(INSIGHTS_DOC).catch(() => null),
          getSiteSnapshot("_nflBranding").catch(() => null),
          loadWeeklyMockSummary(y).catch(() => null),
        ]);
        const teams = br?.teams || {};
        const iPlayers = ins?.players || {};
        // Trending (user, 2026-12-27: "should show guys like top guy in sim
        // like ashton hampton"): this week's most-drafted prospects and its
        // biggest risers, taking turns — the class's only (a player moved to
        // the next class since stays in the sim's counts — not here).
        const wkPlayers = (ins?.years?.[y]?.week?.players || []).filter((r) => iPlayers[r.id]);
        const risers = (ins?.years?.[y]?.risers || []).filter((r) => iPlayers[r.id]);
        const posList = [...new Set([...wkPlayers.slice(0, 20), ...risers].map((r) => iPlayers[r.id].pos).filter(Boolean))];
        const classSnaps = await Promise.all(posList.map((pos) => getSiteSnapshot(`class_${y}_${pos}`).catch(() => null)));
        const rowOf = {};
        classSnaps.forEach((c) => (c?.rows || []).forEach((r) => { rowOf[r.i] = r; }));
        const card = (id, trend) => {
          const ip = iPlayers[id];
          const row = rowOf[id];
          return { id, First: ip.F, Last: ip.L, Position: ip.pos, School: ip.s, Slug: row.sl || ip.sl, avgGrade: row.g, rank: row.cr || null, headshot: ip.h || "", trend };
        };
        const most = wkPlayers.filter((r) => rowOf[r.id]).slice(0, MAX_TRENDING / 2)
          .map((r, k) => card(r.id, { kind: "most", n: r.n || 0, place: k + 1 }));
        const mostIds = new Set(most.map((x) => x.id));
        const rise = risers.filter((r) => rowOf[r.id] && !mostIds.has(r.id)).slice(0, MAX_TRENDING / 2)
          .map((r) => card(r.id, { kind: "riser", level: r.level || 1, n: r.n || 0, team: r.t || "", mult: r.before ? r.now / r.before : null }));
        let picks = [];
        for (let k = 0; k < Math.max(most.length, rise.length); k++) { if (most[k]) picks.push(most[k]); if (rise[k]) picks.push(rise[k]); }
        if (picks.length < 3) {
          const top = (await topProspects([y]).catch(() => null)) || [];
          const have = new Set(picks.map((x) => x.id));
          picks = [...picks, ...top.map((r, i) => ({ ...r, rank: i + 1 })).filter((r) => !have.has(r.id)).slice(0, MAX_TRENDING - picks.length)];
        }
        const ids = picks.map((r) => r.id);
        const schools = [...new Set(picks.map((r) => r.School).filter(Boolean))].slice(0, 30);
        const [traits, photos, schoolRows] = await Promise.all([
          communityFor(ids).catch(() => ({})),
          loadPhotos(ids).catch(() => ({})),
          schools.length ? getDocs(query(collection(db, "schools"), where("School", "in", schools))).then((q) => q.docs.map((d) => d.data())).catch(() => []) : [],
        ]);
        const bySchool = Object.fromEntries(schoolRows.map((x) => [x.School, x]));
        const players = picks.map((r) => {
          const sc = bySchool[r.School];
          const t = traits[r.id] || {};
          return { kind: "player", ...r, strengths: t.strengths || [], weaknesses: t.weaknesses || [], headshot: photos[r.id]?.headshot || r.headshot || "", color: sc?.Color1 || "", schoolLogo: sc?.LogoDark || sc?.Logo1 || "" };
        });
        const logo = (t) => teams[t]?.LogoDark || teams[t]?.Logo1 || "";
        // The Weekly Mock's first five picks.
        let mock = null;
        if (summary?.players) {
          const name = (id, team, overall) => {
            const f = summary.teams?.[team]?.first;
            if (f?.overall === overall) return { n: f.name, pos: f.pos, s: f.school };
            const ip = iPlayers[id];
            return ip ? { n: `${ip.F} ${ip.L}`, pos: ip.pos, s: ip.s } : null;
          };
          const rows = Object.entries(summary.players).filter(([, x]) => x.overall <= 5)
            .sort((a, b) => a[1].overall - b[1].overall)
            .map(([id, x]) => ({ overall: x.overall, team: x.team, logo: logo(x.team), ...name(id, x.team, x.overall) }))
            .filter((x) => x.n);
          const at = summary.publishedAt?.toDate ? summary.publishedAt.toDate() : null;
          if (rows.length) mock = { kind: "mock", rows, year: summary.year || y, rounds: summary.rounds || 7, date: at ? at.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "" };
        }
        // The Draft Sim this week.
        const wk = ins?.totals?.week;
        const topTeams = (ins?.years?.[y]?.week?.teams || []).slice(0, 5).map((t) => ({ t: t.t, n: t.n, logo: logo(t.t) }));
        const sim = wk?.sims ? { kind: "sim", sims: wk.sims, picks: wk.picks, completed: wk.completed || 0, teams: topTeams, riser: players.find((x) => x.trend?.kind === "riser") || null } : null;
        const out = [];
        players.forEach((x, i) => {
          out.push(x);
          if (i === 0 && mock) out.push(mock);
          if (i === 2 && sim) out.push(sim);
        });
        [mock, sim].forEach((x) => { if (x && !out.includes(x)) out.push(x); });
        if (alive) setState({ slides: out.length ? out : null, teams });
      } catch {
        if (alive) setState({ slides: null, teams: {} });
      }
    })();
    return () => { alive = false; };
  }, []);
  return state;
}

// A prospect: dark glass, his school's color glowing behind his headshot,
// a badge for why he's here (No. 1 most drafted / Surging), name, position,
// school logo and grade, a strip of his numbers this week, then the
// community's strengths and weaknesses.
const FLAME = <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c1 3.5-1.5 5.2-1.5 8 0 1.4 1 2.5 2.3 2.5 1.6 0 2.4-1.4 2.2-3.2 2.3 1.7 3.5 4.3 3.5 6.7A6.5 6.5 0 0 1 12 22.5 6.5 6.5 0 0 1 5.5 16c0-5.3 5.2-7.5 6.5-14z" /></svg>;
const CROWN = <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8zm2.6 12.5h12.8v1.5H5.6z" /></svg>;
function PlayerSlide({ p, teams, on, badImg, onBadImg }) {
  const grade = gradeLabel(p.avgGrade);
  const look = grade ? gradeLook(grade) : null;
  const t = p.trend;
  const fit = t?.team ? teams[t.team] : null;
  const fitLogo = fit?.LogoDark || fit?.Logo1 || "";
  const stats = !t ? [] : t.kind === "most"
    ? [[fmtN(t.n), "Sim picks this week"], [`No. ${t.place}`, "Most drafted"], p.rank ? [`No. ${p.rank}`, "Community board"] : null]
    : [t.mult ? [`${t.mult.toFixed(1)}×`, "Picks vs. last week"] : null, [fmtN(t.n), "Sim picks this week"], fitLogo ? [<img key="fit" src={fitLogo} alt={t.team} />, "Fans' favorite fit"] : p.rank ? [`No. ${p.rank}`, "Community board"] : null];
  return (
    <Link to={`/player/${p.Slug}`} className={`hx-feature hx-player${t ? ` ${t.kind}` : ""}${on ? " on" : ""}`} tabIndex={on ? 0 : -1} aria-hidden={!on} style={{ "--fc": p.color || "#f6a21d" }}
      aria-label={t ? `${p.First} ${p.Last}, ${t.kind === "most" ? `No. ${t.place} most drafted` : "trending"} in the Draft Sim this week` : `${p.First} ${p.Last}, No. ${p.rank} on the ${SIM_YEAR} community board`}>
      <div className="hx-feature-top">
        {p.headshot && !badImg && <img className="hx-feature-img" src={p.headshot} alt="" onError={onBadImg} />}
        <div className="hx-feature-body">
          {!t && <span className="hx-feature-tag"><b>#{p.rank}</b>{SIM_YEAR} Community Big Board</span>}
          {t?.kind === "most" && <span className="hx-feature-tag"><b className="hx-badge gold">{CROWN}{t.place === 1 ? "Most drafted" : `No. ${t.place} most drafted`}</b>This week</span>}
          {t?.kind === "riser" && <span className="hx-feature-tag"><b className={`hx-badge hot h${t.level}`}>{FLAME}{HEAT[t.level] || "Trending"}</b>Trending this week</span>}
          <span className="hx-feature-first">{p.First}</span>
          <span className="hx-feature-name" style={{ "--len": Math.max(5, String(p.Last || "").length) }}>{p.Last}</span>
          <span className="hx-feature-meta">
            {p.Position && <span className="hx-feature-pos">{p.Position}</span>}
            {p.schoolLogo ? <img src={p.schoolLogo} alt={p.School} title={p.School} className="hx-feature-logo" /> : <span>{p.School}</span>}
            {look && <span className="hx-feature-grade" style={{ background: look.bg, borderColor: look.border }}>{grade}</span>}
          </span>
        </div>
      </div>
      {stats.filter(Boolean).length > 0 && (
        <div className="hx-fstats">
          {stats.filter(Boolean).map(([v, k]) => <div key={k}><b>{v}</b><small>{k}</small></div>)}
        </div>
      )}
      <div className="hx-feature-traits">
        {/* Both rows always, one line each, so every card is the same height. */}
        {[["s", "Strengths", p.strengths.slice(0, 3)], ["w", "Weaknesses", (p.weaknesses || []).slice(0, 3)]].map(([k, label, tags]) => (
          <div key={k} className="hx-ft-row">
            <span className={`hx-ft-label ${k}`}>{label}</span>
            <span className="hx-ft-chips">
              {tags.length ? tags.map((x) => <span key={x} className={`hx-ft-chip ${k}`}>{x}</span>) : <span className="hx-ft-none">None tagged yet</span>}
            </span>
          </div>
        ))}
        <span className="hx-feature-cta">See his evaluations →</span>
      </div>
    </Link>
  );
}

// This week's Weekly Mock: the first five picks.
function MockSlide({ m, on }) {
  return (
    <Link to={`/mocks/${m.year}`} className={`hx-feature hx-slide${on ? " on" : ""}`} tabIndex={on ? 0 : -1} aria-hidden={!on} style={{ "--fc": "#0055a5" }} aria-label={`This week's ${m.year} mock draft`}>
      <div className="hx-slide-body">
        <span className="hx-feature-tag"><b>Weekly Mock</b>{m.year} NFL Draft{m.date ? ` · ${m.date}` : ""}</span>
        <span className="hx-slide-title">This week&apos;s first five picks</span>
        <ol className="hx-mk">
          {m.rows.map((r) => (
            <li key={r.overall}>
              <span className="hx-mk-no">{r.overall}</span>
              {r.logo ? <img src={r.logo} alt={r.team} className="hx-mk-logo" /> : <span className="hx-mk-logo">{r.team}</span>}
              <span className="hx-mk-name">{r.n}</span>
              <span className="hx-mk-meta">{r.pos}{r.s ? ` · ${r.s}` : ""}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="hx-slide-foot">
        <span>Built from fans&apos; Draft Sim picks, every week.</span>
        <span className="hx-feature-cta">See all {m.rounds} rounds →</span>
      </div>
    </Link>
  );
}

// The Draft Sim this week.
function SimSlide({ x, on }) {
  return (
    <Link to="/draftsim" className={`hx-feature hx-slide${on ? " on" : ""}`} tabIndex={on ? 0 : -1} aria-hidden={!on} style={{ "--fc": "#f6a21d" }} aria-label="The Draft Sim this week">
      <div className="hx-slide-body">
        <span className="hx-feature-tag"><b className="hx-live">Live</b>Draft Simulator · this week</span>
        <span className="hx-slide-title">Fans ran {fmtN(x.sims)} mock drafts this week</span>
        <div className="hx-sim-stats">
          <div><b>{fmtN(x.picks)}</b><small>Picks made</small></div>
          <div><b>{fmtN(x.completed)}</b><small>Full drafts</small></div>
          {x.riser && <div><b className="hx-sim-name">{x.riser.Last}</b><small>Rising fastest</small></div>}
        </div>
        {x.teams.length > 0 && (
          <div className="hx-sim-teams">
            <small>Most-simmed teams</small>
            <div>{x.teams.map((t) => <span key={t.t}>{t.logo ? <img src={t.logo} alt={t.t} /> : <b>{t.t}</b>}<em>{fmtN(t.n)}</em></span>)}</div>
          </div>
        )}
      </div>
      <div className="hx-slide-foot">
        <span>Make every pick for your team, live against the clock.</span>
        <span className="hx-feature-cta">Run your mock draft →</span>
      </div>
    </Link>
  );
}

// The box: every slide stacked in one spot (the tallest sets the height, so
// nothing jumps), one showing; changes every few seconds (paused while
// hovered); the arrows step through.
function Featured() {
  const state = useSlides();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [badImg, setBadImg] = useState({});
  const list = state?.slides;
  const n = list?.length || 0;
  useEffect(() => {
    if (n < 2 || paused) return undefined;
    const t = setInterval(() => setI((v) => (v + 1) % n), ROTATE_MS);
    return () => clearInterval(t);
  }, [n, paused]);
  if (state === undefined) return <div className="hx-feature-skel" aria-hidden="true" />;
  if (!list) return null;
  const cur = i % n;
  return (
    <div className="hx-feature-wrap" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="hx-feature-stack">
        {list.map((s, k) => (s.kind === "mock" ? <MockSlide key="mock" m={s} on={k === cur} />
          : s.kind === "sim" ? <SimSlide key="sim" x={s} on={k === cur} />
          : <PlayerSlide key={s.id} p={s} teams={state.teams} on={k === cur} badImg={badImg[s.id]} onBadImg={() => setBadImg((b) => ({ ...b, [s.id]: true }))} />))}
      </div>
      {n > 1 && (
        <div className="hx-feature-nav">
          <button type="button" aria-label="Previous" onClick={() => setI((v) => (v - 1 + n) % n)}>‹</button>
          <span className="hx-feature-count"><b>{cur + 1}</b> / {n}</span>
          <span className="hx-feature-bar"><span style={{ width: `${((cur + 1) / n) * 100}%` }} /></span>
          <button type="button" aria-label="Next" onClick={() => setI((v) => (v + 1) % n)}>›</button>
        </div>
      )}
    </div>
  );
}

// Days until the draft's first night (the pill over the headline).
function draftCountdown(now = Date.now()) {
  const days = Math.ceil((DRAFT_START.getTime() - now) / 86400000);
  if (days > 1) return `${days} days away`;
  if (days === 1) return "Tomorrow";
  if (days > -3) return "Happening now";
  return "";
}

// The Draft Sim's running totals under the buttons (the same snapshot the
// box reads — no extra read).
function HeroStats() {
  const [t, setT] = useState(null);
  useEffect(() => {
    let alive = true;
    getSiteSnapshot(INSIGHTS_DOC).then((d) => { if (alive) setT(d?.totals || null); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!t?.all?.sims) return <div className="hx-stats" aria-hidden="true" />;
  return (
    <Link to="/draftsim" className="hx-stats" aria-label="Draft Sim numbers">
      <div><b>{fmtN(t.all.sims)}</b><small>Mock drafts run</small></div>
      <div><b>{fmtN(t.all.picks)}</b><small>Picks made</small></div>
      <div><b><span className="hx-stats-dot" />{fmtN(t.week?.sims)}</b><small>This week</small></div>
    </Link>
  );
}

export default function HomeHero({ mode }) {
  const inSeason = mode === "inseason";
  const { user, login } = useAuth();

  return (
    <>
      <Helmet>
        <title>{SITE_TITLE}</title>
        <meta name="description" content={SITE_DESCRIPTION} />
        <link rel="canonical" href={SITE_URL} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={SITE_TITLE} />
        <meta property="og:description" content={SITE_DESCRIPTION} />
        <meta property="og:url" content={SITE_URL} />
        <meta property="og:site_name" content="We-Draft.com" />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={SITE_TITLE} />
        <meta name="twitter:description" content={SITE_DESCRIPTION} />
      </Helmet>

      <section className="hx-hero">
        <div>
          <img src={logo} alt="We-Draft.com" className="hx-logo" />
          {draftCountdown() && <div className="hx-eyebrow hx-countdown"><b>{SIM_YEAR} NFL Draft</b>{draftCountdown()}</div>}
          <h1 className="hx-h1">Football. <span>Your way.</span></h1>
          <p className="hx-lede">
            Grade every prospect, build your own big board, and see how your rankings stack up against the We-Draft.com community.
          </p>
          <div className="hx-ctas">
            <Link to="/community" className="hx-btn hx-btn-gold">Evaluate Players</Link>
            {user
              ? <Link to="/boards" className="hx-btn hx-btn-ghost">My Boards</Link>
              : <button type="button" onClick={login} className="hx-btn hx-btn-ghost">Join free</button>}
          </div>
          <div className="hx-fine">
            {user
              ? <>Welcome back. Pick up where you left off on the <Link to="/community">Community Board</Link>.</>
              : "Free with Google or email. No spam."}
          </div>
          <HeroStats />
        </div>
        <Featured />
      </section>

      <nav className="hx-quick" aria-label="Explore We-Draft">
        {quickLinks(inSeason).map((q) => (
          <Link key={q.label} to={q.to} className={`hx-ql${q.hot ? " hot" : ""}`}>
            <span className="hx-ql-icon"><Icon name={q.icon} /></span>
            <span className="hx-ql-title">{q.label}{q.hot && <span className="hx-new">NEW</span>}</span>
            <span className="hx-ql-sub">{q.sub}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
