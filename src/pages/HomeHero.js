// src/pages/HomeHero.js
//
// The Home page's top (shared by both designs) and its <Helmet> tags: the
// hero (logo, headline, sign-up — the Draft Sim has its own card in the
// right rail, HomeSimPulse.jsx), the
// community's No. 1 prospect beside it, then the quick-link cards. Home.js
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

// The rotating featured prospects: the whole sim-class Community Big Board
// in rank order (No. 1 first), then the EXTRA picks from the next class at
// the end, with their community strengths and weaknesses, headshot and
// school color/logo.
const EXTRA = ["row_698"]; // Kamario Taylor (2028)
const ROTATE_MS = 7000;

function useFeatured() {
  const [list, setList] = useState(undefined);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const years = [String(SIM_YEAR), String(Number(SIM_YEAR) + 1)];
        const classes = await Promise.all(years.map((y) => topProspects([y]).catch(() => null)));
        const ranked = classes.map((rows, k) => (rows || []).map((r, i) => ({ ...r, rank: i + 1, year: years[k] })));
        const picks = [...ranked[0], ...EXTRA.map((id) => ranked.flat().find((r) => r.id === id)).filter((r) => r && r.year !== years[0])];
        if (!picks.length) { if (alive) setList(null); return; }
        const ids = picks.map((r) => r.id);
        const schools = [...new Set(picks.map((r) => r.School).filter(Boolean))].slice(0, 30);
        const [traits, photos, schoolRows] = await Promise.all([
          communityFor(ids).catch(() => ({})),
          loadPhotos(ids).catch(() => ({})),
          schools.length ? getDocs(query(collection(db, "schools"), where("School", "in", schools))).then((q) => q.docs.map((d) => d.data())).catch(() => []) : [],
        ]);
        const bySchool = Object.fromEntries(schoolRows.map((x) => [x.School, x]));
        const out = picks.map((r) => {
          const sc = bySchool[r.School];
          const t = traits[r.id] || {};
          return { ...r, strengths: t.strengths || [], weaknesses: t.weaknesses || [], headshot: photos[r.id]?.headshot || "", color: sc?.Color1 || "", schoolLogo: sc?.LogoDark || sc?.Logo1 || "" };
        });
        if (alive) setList(out.length ? out : null);
      } catch {
        if (alive) setList(null);
      }
    })();
    return () => { alive = false; };
  }, []);
  return list;
}

// The featured prospect: dark glass, his school's color glowing behind his
// headshot, his class rank, name, position, school logo and grade, then the
// community's strengths and weaknesses. Changes every few seconds (paused
// while hovered); the arrows step through.
function Featured() {
  const list = useFeatured();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [badImg, setBadImg] = useState({});
  const n = list?.length || 0;
  useEffect(() => {
    if (n < 2 || paused) return undefined;
    const t = setInterval(() => setI((v) => (v + 1) % n), ROTATE_MS);
    return () => clearInterval(t);
  }, [n, paused]);
  if (list === undefined) return <div className="hx-feature-skel" aria-hidden="true" />;
  if (!list) return null;
  const p = list[i % n];
  const grade = gradeLabel(p.avgGrade);
  const look = grade ? gradeLook(grade) : null;
  return (
    <div className="hx-feature-wrap" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <Link key={p.id} to={`/player/${p.Slug}`} className="hx-feature" style={{ "--fc": p.color || "#f6a21d" }} aria-label={`${p.First} ${p.Last}, No. ${p.rank} on the ${p.year} community board`}>
        <div className="hx-feature-top">
          {p.headshot && !badImg[p.id] && <img className="hx-feature-img" src={p.headshot} alt="" onError={() => setBadImg((b) => ({ ...b, [p.id]: true }))} />}
          <div className="hx-feature-body">
            <span className="hx-feature-tag"><b>#{p.rank}</b>{p.year} Community Big Board</span>
            <span className="hx-feature-first">{p.First}</span>
            <span className="hx-feature-name" style={{ "--len": Math.max(5, String(p.Last || "").length) }}>{p.Last}</span>
            <span className="hx-feature-meta">
              {p.Position && <span className="hx-feature-pos">{p.Position}</span>}
              {p.schoolLogo ? <img src={p.schoolLogo} alt={p.School} title={p.School} className="hx-feature-logo" /> : <span>{p.School}</span>}
              {look && <span className="hx-feature-grade" style={{ background: look.bg, borderColor: look.border }}>{grade}</span>}
            </span>
          </div>
        </div>
        <div className="hx-feature-traits">
          {/* Both rows always, one line each, so every card is the same height. */}
          {[["s", "Strengths", p.strengths.slice(0, 3)], ["w", "Weaknesses", (p.weaknesses || []).slice(0, 3)]].map(([k, label, tags]) => (
            <div key={k} className="hx-ft-row">
              <span className={`hx-ft-label ${k}`}>{label}</span>
              <span className="hx-ft-chips">
                {tags.length ? tags.map((t) => <span key={t} className={`hx-ft-chip ${k}`}>{t}</span>) : <span className="hx-ft-none">None tagged yet</span>}
              </span>
            </div>
          ))}
          <span className="hx-feature-cta">See his evaluations →</span>
        </div>
      </Link>
      {n > 1 && (
        <div className="hx-feature-nav">
          <button type="button" aria-label="Previous prospect" onClick={() => setI((v) => (v - 1 + n) % n)}>‹</button>
          <span className="hx-feature-count"><b>{(i % n) + 1}</b> / {n}</span>
          <span className="hx-feature-bar"><span style={{ width: `${(((i % n) + 1) / n) * 100}%` }} /></span>
          <button type="button" aria-label="Next prospect" onClick={() => setI((v) => (v + 1) % n)}>›</button>
        </div>
      )}
    </div>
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
