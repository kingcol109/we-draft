// src/components/draftSim/SimProfile.jsx
//
// The Sim Profile (/draftsim/profile, a tab of the Draft Sim page): the
// signed-in user's running totals for one class (2027 or 2028 — a profile
// each) over the sims they've finished on the default settings, saved or
// not (users/{uid}/simProfile/{year}, utils/draftSim/simProfile.js) — sims
// run, their daily streak, the teams they draft for, positions, the first
// pick they make, favorite schools and players, their average grade, their
// best single draft, and their best value pick and biggest reach. It's all
// there before the first sim (zeros), and signed out with a prompt to sign
// in to start tracking. SimSnapshot: a few of those numbers and the streak
// for the end of a sim (SimResults.jsx). Under the rest, the
// badges they've earned (utils/draftSim/badges.js), by rarity.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { getDoc } from "firebase/firestore";
import { useAuth } from "../../context/AuthContext";
import { simProfileRef, streakRef, liveStreak, averageGrade, profileWritten, PROFILE_PATH } from "../../utils/draftSim/simProfile";
import { SIM_YEAR, SIM_YEARS } from "../../utils/draftSim/data";
import { PANEL, action } from "./SavedSims";
import { BadgeShelf } from "./SimBadges";
import { loadBadges, loadEarned, badgesWritten } from "../../utils/draftSim/badges";
import LoadingSpinner from "../LoadingSpinner";
import { getSiteSnapshot } from "../../utils/siteSnapshots";
import { profileStatsDoc, PERCENTILE_MIN_PROFILES, topPercent, gradePoints, yourGuys, playersMissing, GRADE_MIN_SIMS } from "../../utils/draftSim/profileStats";
import { useHeadshot } from "./simHeadshots";
import { useSchoolLogos } from "./SimCommunity";
import { INK, LINE, MUTED, SOFT, BEBAS, rgba, brightOf, pct, fmt, KIT_CSS, DraftButton, Headshot, PlayerName, Meta } from "./simKit";

const GOLD = "#f6a21d";
const BODY = "Arial, sans-serif";
const WD_BLUE = "#0055a5";
const gradeColor = (l = "") => (l.startsWith("A") ? "#3fb950" : l.startsWith("B") ? "#58a6ff" : l.startsWith("C") ? GOLD : "#f85149");
const HEAD = { padding: "10px 14px", color: "#fff", fontWeight: 900, fontSize: 12, letterSpacing: "0.14em", borderBottom: "1px solid #1f2b42" };
// Past seasons (user, 2026-12-18): a tab on every profile, empty for now —
// Sim Profiles started with the 2027 class; it says each season is kept
// after its draft. No read.
export const ARCHIVE_YEARS = ["2026"];
const isArchive = (y) => ARCHIVE_YEARS.includes(String(y));
const top = (m = {}, n = Infinity) => Object.entries(m).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, n);

// The signed-in user's profile for a class, with their streak (as it
// stands today) on it as `streak` / `bestStreak`: undefined while loading,
// zeros with none yet or signed out. Read after the last finished run's
// write lands.
function useSimProfile(user, year) {
  const [prof, setProf] = useState(undefined);
  useEffect(() => {
    if (!user) { setProf({}); return undefined; }
    let live = true;
    setProf(undefined);
    const data = (s) => (s.exists() ? s.data() : {});
    // A past season: nothing on file yet — the streak still shows.
    if (isArchive(year)) {
      getDoc(streakRef(user.uid)).then((s) => live && setProf({ streak: liveStreak(data(s)), bestStreak: data(s).best || 0 }))
        .catch(() => { if (live) setProf({}); });
      return () => { live = false; };
    }
    // A tick first: the run's write starts in DraftSim's effect, which runs
    // after this one (a child's) in the same commit.
    new Promise((r) => setTimeout(r, 0)).then(profileWritten)
      .then(() => Promise.all([getDoc(simProfileRef(user.uid, year)), getDoc(streakRef(user.uid))]))
      .then(([p, s]) => live && setProf({ ...data(p), streak: liveStreak(data(s)), bestStreak: data(s).best || 0 }))
      .catch((e) => { console.error("Sim profile load error:", e); if (live) setProf({}); });
    return () => { live = false; };
  }, [user, year]);
  return prof;
}

// What the profile's measured against (profileStats.js; built weekly):
// null while loading or before the first build.
function useProfileStats(year) {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    if (isArchive(year)) { setStats(null); return undefined; }
    let live = true;
    getSiteSnapshot(profileStatsDoc(year)).then((d) => live && setStats(d || null));
    return () => { live = false; };
  }, [year]);
  return stats;
}

// A headline number's line against everyone (user, 2026-12-18: flattering
// only): "Top 8% of drafters" in the top half; under it, how many more to
// get there (counts only); nothing before PERCENTILE_MIN_PROFILES profiles.
function standing(stats, key, value) {
  if (!stats || (stats.n || 0) < PERCENTILE_MIN_PROFILES || value == null) return null;
  const cuts = stats.dist?.[key];
  const t = topPercent(cuts, value);
  if (t == null) return null;
  if (t <= 50) return { top: true, text: `Top ${t}% of drafters` };
  if ((key === "sims" || key === "picks") && cuts?.[49] != null) {
    const more = Math.max(1, Math.floor(cuts[49]) + 1 - value);
    return { top: false, text: `${fmt(more)} more to reach the top half` };
  }
  return null;
}

// The badges there are and the ones the user's earned ({ badges, earned }),
// after the last finished run's award lands; signed out, none earned.
function useBadgeShelf(user, admin) {
  const [shelf, setShelf] = useState(null);
  useEffect(() => {
    let live = true;
    new Promise((r) => setTimeout(r, 0)).then(badgesWritten)
      .then(() => Promise.all([loadBadges(admin), user ? loadEarned(user.uid) : {}]))
      .then(([badges, earned]) => live && setShelf({ badges, earned }))
      .catch((e) => { console.warn("Sim badges:", e?.code || e); if (live) setShelf(null); });
    return () => { live = false; };
  }, [user, admin]);
  return shelf;
}

const streakText = (n) => (n ? `🔥 ${n}-day streak` : "No streak going");
// Who counts, said once wherever the profile shows.
const RULE = "Only finished single-team drafts on the default settings go on your profile — speed and desk chatter don't matter. Making a pick in any sim keeps your streak going.";

// Signed out: sign in (or sign up — the same modal) to start tracking.
function SignInPrompt({ login, compact }) {
  return (
    <div style={{ ...PANEL, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: compact ? "10px 14px" : "14px 18px", borderColor: GOLD, background: "rgba(246,162,29,0.08)" }}>
      <div style={{ flex: "1 1 240px", color: "#dbe4f0", fontFamily: BODY, fontSize: 13, lineHeight: 1.5 }}>
        <strong style={{ color: "#fff", fontFamily: "inherit" }}>Track every sim you run.</strong> Sign in or create a free account and each draft you finish builds your Sim Profile — your teams, positions, favorite schools, best and worst picks.
      </div>
      <button onClick={login} style={{ ...action, background: GOLD, color: "#fff", border: "none", padding: "9px 18px" }}>SIGN IN / SIGN UP</button>
    </div>
  );
}

// branding / names: the sim's setup (names: abbr → "New York Jets").
// The look is the team pages' (simKit.jsx; user, 2026-12-11: "fits this
// energy"): a header in their most-drafted team's colors with the streak, a
// generic Draft button, Bebas numbers, headshots.
export default function SimProfile({ branding = {}, names, isMobile }) {
  const navigate = useNavigate();
  const { user, login, profile } = useAuth();
  const [year, setYear] = useState(SIM_YEAR);
  const prof = useSimProfile(user, year);
  const stats = useProfileStats(year);
  const shelf = useBadgeShelf(user, profile?.role === "admin");
  // Your guys (user, 2026-12-18): who they're higher on than other
  // drafters — most drafted only before the weekly stats exist — and the
  // players drafters like them take that they don't.
  const { guys, missing } = useMemo(() => {
    const g = yourGuys(prof, stats, 5);
    return { guys: g, missing: g.mode === "count" ? [] : playersMissing(prof, stats, yourGuys(prof, stats, 8).list, 3) };
  }, [prof, stats]);
  // Every school on the page: theirs, and the missing players'.
  const schoolNames = useMemo(() => Object.fromEntries([...Object.keys(prof?.schools || {}), ...missing.map((p) => p.school)].filter(Boolean).map((s) => [s, { s }])), [prof, missing]);
  const schoolLogos = useSchoolLogos(schoolNames);
  const head = (
    <Helmet>
      <title>My Sim Profile | We-Draft Draft Simulator</title>
      <meta name="robots" content="noindex" />
    </Helmet>
  );
  if (prof === undefined) return <>{head}<style>{KIT_CSS}</style><LoadingSpinner label="Loading your profile" size={32} minHeight="30vh" /></>;

  const teams = top(prof.teams);
  const positions = top(prof.positions);
  const firsts = top(prof.firsts, 3);
  const schools = top(prof.schools, 5);
  const info = prof.playerInfo || {};
  const players = guys.list;
  const gradePts = (prof.sims || 0) >= GRADE_MIN_SIMS ? gradePoints(prof.grades) : null;
  // best / worst before they carried an id: found by slug.
  const idOf = (p) => p?.id || Object.keys(info).find((id) => p?.slug && info[id].slug === p.slug) || null;
  const avg = averageGrade(prof.grades);
  const fav = teams[0]?.[0];
  const favB = fav ? branding[fav] || {} : {};
  const c1 = favB.Color1 || WD_BLUE;
  const accent = fav ? brightOf(favB.Color2, favB.Color1, favB.Color3) : GOLD;
  const favLogo = favB.LogoDark || favB.Logo1 || "";
  const totalPicks = positions.reduce((t, [, n]) => t + n, 0) || 1;
  const yearPath = year === SIM_YEAR || isArchive(year) ? "" : `/${year}`;
  // Generic (user, 2026-12-14): drafting as a team most doesn't make
  // them its fan — the header's themed in its colors, the button isn't theirs.
  const play = () => navigate(`/draftsim${yearPath}`);
  const nick = fav ? (favB.Team || names(fav).split(" ").pop()) : "";
  const who = profile?.username || user?.displayName || "";

  return (
    <div style={{ fontFamily: BODY, color: "#fff", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 14 : 18 }}>
      {head}
      <style>{KIT_CSS}</style>

      {/* ── Header, in their favorite team's colors ── */}
      <header style={{ position: "relative", overflow: "hidden", borderRadius: isMobile ? 18 : 24,
        background: `repeating-linear-gradient(135deg, rgba(255,255,255,.035) 0 2px, transparent 2px 16px), radial-gradient(700px 360px at 85% 0%, ${rgba(accent, 0.24)} 0%, transparent 70%), linear-gradient(125deg, ${c1} 0%, #0a1426 58%, #070d18 100%)`,
        border: `1px solid ${LINE}`, padding: isMobile ? "22px 16px" : "34px 40px 30px", boxShadow: `0 30px 80px ${rgba(c1, 0.32)}` }}>
        {favLogo && <img src={favLogo} alt="" aria-hidden style={{ position: "absolute", right: isMobile ? -70 : -40, top: isMobile ? -10 : -60, width: isMobile ? 260 : 480, opacity: 0.12, transform: "rotate(-8deg)", pointerEvents: "none" }} />}
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: prof.streak ? rgba(accent, 0.22) : "rgba(0,0,0,.35)", border: `1px solid ${prof.streak ? rgba(accent, 0.6) : "rgba(255,255,255,.14)"}`, borderRadius: 999, padding: "6px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
            {prof.streak ? <><span className="tsh-flame" aria-hidden>🔥</span>{prof.streak}-day streak</> : <>No streak yet · make a pick today</>}
          </span>
          <span style={{ color: accent, font: `900 ${isMobile ? 11 : 12}px ${BODY}`, letterSpacing: ".2em", textTransform: "uppercase" }}>{year} Sim Profile</span>
        </div>
        <h1 style={{ position: "relative", fontFamily: BEBAS, fontWeight: 400, fontSize: isMobile ? 52 : 88, lineHeight: 0.88, margin: isMobile ? "14px 0 0" : "16px 0 0", textShadow: "0 6px 30px rgba(0,0,0,.35)", overflowWrap: "anywhere" }}>
          {who || "Your war room"}
          <span style={{ display: "block", fontSize: "0.42em", color: "rgba(255,255,255,.78)", letterSpacing: ".06em", marginTop: 6 }}>
            {fav ? `Most drafted as the ${nick} · ${teams[0][1]} ${teams[0][1] === 1 ? "sim" : "sims"}` : "Your draft history, all in one place"}
          </span>
        </h1>
        <div style={{ position: "relative", marginTop: isMobile ? 18 : 24, display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", gap: isMobile ? 10 : 18 }}>
          <DraftButton accent={accent} onClick={play} size={isMobile ? "md" : "lg"} full={isMobile} label="Start a mock draft" />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: isMobile ? "center" : "flex-start" }}>
            <span className="tsh-kick" style={{ color: "rgba(255,255,255,.6)" }}>Class</span>
            {[...ARCHIVE_YEARS, ...SIM_YEARS].map((y) => (
              <button key={y} type="button" onClick={() => setYear(y)} aria-pressed={year === y} style={{ cursor: "pointer", font: `900 12px ${BODY}`, letterSpacing: ".06em", padding: "6px 13px", borderRadius: 999,
                background: y === year ? "#fff" : "rgba(255,255,255,.08)", color: y === year ? "#0b1220" : "#fff", border: "1px solid rgba(255,255,255,.18)" }}>{y}</button>
            ))}
          </div>
        </div>
      </header>

      {!user && <SignInPrompt login={login} />}
      {isArchive(year) ? <ArchiveSeason year={year} /> : <>
      {user && !prof.sims && <div style={{ color: SOFT, fontSize: 13, fontWeight: 700 }}>Your {year} profile fills in as you draft: finish a {year} sim, saved or not, and it starts counting.</div>}

      {/* ── The headline numbers ── */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, 1fr)", gap: isMobile ? 10 : 14 }}>
        {[
          [fmt(prof.sims || 0), "sims finished", accent, prof.sims ? standing(stats, "sims", prof.sims) : null],
          [avg || "–", "average grade", avg ? gradeColor(avg) : "#fff", gradePts != null ? standing(stats, "grade", gradePts) : null],
          [prof.streak ? `${prof.streak}` : "0", `day streak · best ${prof.bestStreak || 0}`, prof.streak ? accent : "#fff", prof.bestStreak ? standing(stats, "streak", prof.bestStreak) : null],
          [fmt(prof.picks || 0), "picks made", "#fff", prof.picks ? standing(stats, "picks", prof.picks) : null],
        ].map(([v, l, col, st], i) => (
          <div key={l} className="tsh-card" style={{ padding: isMobile ? 14 : "18px 20px", ...(i === 0 ? { borderColor: rgba(accent, 0.6), background: `linear-gradient(160deg, ${rgba(accent, 0.16)}, ${INK} 70%)` } : {}) }}>
            <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 38 : 50, lineHeight: 1, color: col }}>{i === 2 && prof.streak ? <span className="tsh-flame" style={{ fontSize: ".7em", marginRight: 4 }} aria-hidden>🔥</span> : null}{v}</div>
            <div className="tsh-kick" style={{ marginTop: 4, fontSize: 10.5 }}>{l}</div>
            {st && <div style={{ marginTop: 6, fontSize: 11.5, fontWeight: 900, color: st.top ? "#4ade80" : SOFT }}>{st.top ? "▲ " : ""}{st.text}{i === 2 && st.top ? " (best)" : ""}</div>}
          </div>
        ))}
      </div>

      {/* ── Best draft · best value · biggest reach ── */}
      {(prof.bestDraft || prof.best || (prof.worst && prof.worst.value < 0)) && (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? 10 : 14 }}>
          {prof.bestDraft && <BestDraft d={prof.bestDraft} b={branding[prof.bestDraft.team] || {}} names={names} />}
          {prof.best && <PickTile title="Best value pick" id={idOf(prof.best)} p={prof.best} color="#4ade80" big={prof.best.value > 0 ? `+${prof.best.value}` : "On"} note={prof.best.value > 0 ? "spots after his board rank" : "his board rank"} names={names} />}
          {prof.worst && prof.worst.value < 0 && <PickTile title="Biggest reach" id={idOf(prof.worst)} p={prof.worst} color="#ff8a9a" big={`${-prof.worst.value}`} note="spots before his board rank" names={names} />}
        </div>
      )}

      {/* ── Your guys ── */}
      <section className="tsh-card">
        <div className="tsh-kick">{guys.mode === "count" ? "Drafted most" : "Higher on them than everyone"}</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Your guys</h2>
        {!players.length && <Empty text="No players yet. Finish a sim and they show up here." />}
        {players.map((p, i) => (
          <div key={p.id} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0 }}>
            <span style={{ width: 22, flexShrink: 0, fontFamily: BEBAS, fontSize: 22, color: i < 3 ? accent : MUTED, textAlign: "center" }}>{i + 1}</span>
            <ProfileHead id={p.id} size={isMobile ? 46 : 52} logo={schoolLogos[p.school]} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <PlayerName pl={{ F: p.name || "", L: "", sl: p.slug }} size={isMobile ? 14 : 15} />
              <Meta pl={{ pos: p.pos, s: p.school, lg: schoolLogos[p.school] }} />
            </div>
            <GuyStat p={p} mode={guys.mode} accent={accent} />
          </div>
        ))}
      </section>

      {/* ── Players you're missing ── */}
      {missing.length > 0 && (
        <section className="tsh-card">
          <div className="tsh-kick">Drafters like you take them</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Players you&apos;re missing</h2>
          {missing.map((p) => (
            <div key={p.id} className="tsh-row" style={{ borderTop: `1px solid ${LINE}`, borderRadius: 0 }}>
              <ProfileHead id={p.id} size={isMobile ? 46 : 52} logo={schoolLogos[p.school]} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <PlayerName pl={{ F: p.name || "", L: "", sl: p.slug }} size={isMobile ? 14 : 15} />
                <Meta pl={{ pos: p.pos, s: p.school, lg: schoolLogos[p.school] }} />
                <div style={{ color: SOFT, fontSize: 12, fontWeight: 700, marginTop: 3 }}>
                  Drafters who love {p.viaName || "your guys"} take him too{p.passes >= 2 ? ` — you've passed on him ${p.passes} times` : ""}.
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 1fr) minmax(0, 1fr)", gap: isMobile ? 14 : 18, alignItems: "start" }}>
        {/* ── Positions ── */}
        <section className="tsh-card">
          <div className="tsh-kick">Where your picks go</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 12 }}>Your positions</h2>
          {!positions.length && <Empty text="No picks yet." />}
          <div style={{ display: "grid", gap: 9 }}>
            {positions.map(([pos, n]) => (
              <div key={pos} title={`${n} picks`} style={{ display: "grid", gridTemplateColumns: "46px 1fr 44px", alignItems: "center", gap: 10 }}>
                <span style={{ fontWeight: 900, fontSize: 13 }}>{pos}</span>
                <div className="tsh-bar" style={{ height: 12 }}><i style={{ width: `${(100 * n) / positions[0][1]}%`, background: accent }} /></div>
                <span style={{ fontWeight: 900, fontSize: 13, textAlign: "right" }}>{pct(n, totalPicks)}%</span>
              </div>
            ))}
          </div>
          {firsts.length > 0 && (
            <div style={{ marginTop: 14, padding: "10px 12px", borderRadius: 12, background: "#0a1120", border: `1px solid ${LINE}`, fontSize: 13, color: SOFT, fontWeight: 700 }}>
              Your first pick is usually a <b style={{ color: "#fff" }}>{firsts[0][0]}</b>{firsts.length > 1 ? `, then ${firsts.slice(1).map(([p]) => p).join(", ")}` : ""}.
            </div>
          )}
        </section>

        {/* ── Teams ── */}
        <section className="tsh-card">
          <div className="tsh-kick">Your war rooms</div>
          <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Teams you draft for</h2>
          {!teams.length && <Empty text="No teams yet." />}
          {teams.slice(0, 8).map(([t, n], i) => {
            const b = branding[t] || {};
            return (
              <Link key={t} to={`/draftsim${yearPath}/${t.toLowerCase()}`} className="tsh-row" style={{ padding: "7px 8px", gap: 12 }}>
                {(b.LogoDark || b.Logo1) ? <img src={b.LogoDark || b.Logo1} alt="" style={{ width: 30, height: 30, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 30 }} />}
                <span style={{ width: isMobile ? 84 : 110, flexShrink: 0, fontWeight: 900, fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{b.Team || names(t)}</span>
                <div className="tsh-bar" style={{ flex: 1, height: 10 }}><i style={{ width: `${(100 * n) / teams[0][1]}%`, background: i === 0 ? accent : "#41506d" }} /></div>
                <span style={{ width: 34, textAlign: "right", fontWeight: 900, fontSize: 13 }}>{n}</span>
              </Link>
            );
          })}
        </section>
      </div>

      {/* ── Schools ── */}
      <section className="tsh-card">
        <div className="tsh-kick">Where your guys come from</div>
        <h2 className="tsh-h2" style={{ marginTop: 4, marginBottom: 10 }}>Favorite schools</h2>
        {!schools.length && <Empty text="No schools yet." />}
        {schools.map(([sc, n], i) => (
          <div key={sc} className="tsh-row" style={{ borderTop: i ? `1px solid ${LINE}` : 0, borderRadius: 0, gap: 12 }}>
            <span style={{ width: 22, flexShrink: 0, fontFamily: BEBAS, fontSize: 22, color: i < 3 ? accent : MUTED, textAlign: "center" }}>{i + 1}</span>
            {schoolLogos[sc] ? <img src={schoolLogos[sc]} alt="" style={{ width: 34, height: 34, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 34 }} />}
            <span style={{ flex: 1, minWidth: 0, fontWeight: 900, fontSize: 15 }}>{sc}</span>
            <span style={{ fontFamily: BEBAS, fontSize: 24, color: "#fff" }}>{n}<span style={{ color: MUTED, fontFamily: BODY, fontSize: 11, fontWeight: 700 }}> pick{n === 1 ? "" : "s"}</span></span>
          </div>
        ))}
      </section>

      </>}
      {user && shelf && <BadgeShelf badges={shelf.badges} earned={shelf.earned} panel={PANEL} head={HEAD} />}
      <div style={{ color: MUTED, fontSize: 11.5, fontFamily: BODY, textAlign: "center", fontWeight: 700 }}>{RULE}</div>
    </div>
  );
}

// A past season's tab: nothing on file yet — what it'll hold.
function ArchiveSeason({ year }) {
  return (
    <section className="tsh-card" style={{ textAlign: "center", padding: "34px 20px" }}>
      <div className="tsh-kick">Past seasons</div>
      <h2 className="tsh-h2" style={{ marginTop: 6, marginBottom: 10 }}>Your {year} season</h2>
      <div style={{ color: SOFT, fontSize: 14, fontWeight: 700, lineHeight: 1.55, maxWidth: 560, margin: "0 auto" }}>
        Sim Profiles started with the {Number(year) + 1} class, so there&apos;s nothing from {year} on file.
        Every season you sim stays on your profile after its draft — come draft night, your {Number(year) + 1} season is kept for good.
      </div>
    </section>
  );
}

// A guy's number: how far above everyone they are on him.
function GuyStat({ p, mode, accent }) {
  const [big, small] = mode === "beats" && p.beats != null ? [`${Math.min(99, Math.floor(100 * p.beats))}%`, `of drafters lower on him · ${p.n}× drafted`]
    : mode === "lift" && p.lift != null ? [`${p.lift >= 10 ? Math.round(p.lift) : p.lift.toFixed(1)}×`, `the community's rate · ${p.n}× drafted`]
      : [`${p.n}×`, "drafted"];
  return (
    <div style={{ textAlign: "right", flexShrink: 0, maxWidth: 150 }}>
      <div style={{ fontFamily: BEBAS, fontSize: 28, lineHeight: 1, color: accent }}>{big}</div>
      <div style={{ color: MUTED, fontSize: 10.5, fontWeight: 700 }}>{small}</div>
    </div>
  );
}

const Empty = ({ text }) => <div style={{ color: MUTED, fontSize: 13, fontWeight: 700, padding: "6px 0" }}>{text}</div>;

// A profile player's headshot (playerPhotos, one read each, cached) — his
// school's logo while there's none.
function ProfileHead({ id, size, logo }) {
  const h = useHeadshot(id);
  return <Headshot pl={{ h, lg: logo }} size={size} />;
}

// The team they draft for most: its sim count up by the label, and its
// logo big and centered on its colors — the name's in the logo. A wide
// wordmark runs the tile's width (up to logoSize × 2.6), logoSize tall.
function FavoriteTeam({ fav, b, sims, names, style, label, big, logoSize = 64 }) {
  const logo = b.LogoDark || b.Logo1;
  return (
    <div style={{ ...style, display: "flex", flexDirection: "column", ...(fav && b.Color1 ? { background: b.Color1, borderColor: b.Color2 || "#1f2b42" } : {}) }}>
      <div style={{ ...label, color: fav ? "rgba(255,255,255,0.8)" : label.color }}>
        MOST DRAFTED AS{fav ? <span style={{ color: "#fff" }}> · {sims} SIM{sims === 1 ? "" : "S"}</span> : null}
      </div>
      {fav ? (
        <Link to={`/nfl/${fav.toLowerCase()}`} title={names(fav)} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "6px 0 2px", color: "#fff", textDecoration: "none" }}>
          {logo ? <img src={logo} alt={names(fav)} style={{ width: "100%", maxWidth: logoSize * 2.6, height: logoSize, objectFit: "contain" }} /> : <span style={{ fontWeight: 900, fontSize: 24 }}>{fav}</span>}
        </Link>
      ) : <div style={big}>—</div>}
    </div>
  );
}

// The end of a sim: a few of the profile's numbers and a way to the rest —
// signed out, the prompt to sign in and start tracking. Two columns, to sit
// beside the report card.
// year: the sim's class (its profile); counted: whether this run counted.
export function SimSnapshot({ branding = {}, names, year = SIM_YEAR, counted = true }) {
  const { user, login } = useAuth();
  const prof = useSimProfile(user, year);
  if (!user) return <SignInPrompt login={login} compact />;
  if (!prof) return null;
  const fav = top(prof.teams, 1)[0];
  const pos = top(prof.positions, 1)[0];
  const school = top(prof.schools, 1)[0];
  const avg = averageGrade(prof.grades);
  const favB = fav ? branding[fav[0]] || {} : {};
  const cell = { minWidth: 0, padding: "10px 14px", borderBottom: "1px solid #1f2b42" };
  const label = { color: "#8b9bb4", fontSize: 9, fontWeight: 900, letterSpacing: "0.14em" };
  const val = { color: "#fff", fontSize: 20, fontWeight: 900, lineHeight: 1.2, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  return (
    <div style={PANEL}>
      <div style={{ ...HEAD, display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1 }}>YOUR {year} SIM PROFILE</span>
        <Link to={PROFILE_PATH} style={{ color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textDecoration: "none" }}>VIEW FULL PROFILE →</Link>
      </div>
      {/* The streak — or why this one didn't count. */}
      <div style={{ padding: "8px 14px", borderBottom: "1px solid #1f2b42", fontSize: 12, fontFamily: BODY, ...(counted && prof.streak ? { background: "rgba(246,162,29,0.1)", color: "#fff", fontWeight: 800 } : { color: "#9fb0c8" }) }}>
        {counted
          ? <>{streakText(prof.streak)}{prof.streak ? <span style={{ color: "#9fb0c8", fontWeight: 400 }}> · best {prof.bestStreak}</span> : null}<span style={{ color: "#9fb0c8", fontWeight: 400 }}> — make a pick each day to keep it going.</span></>
          : <>{streakText(prof.streak)} — this draft doesn&apos;t go on your profile (only single-team drafts on the default settings do), but your picks keep your streak going.</>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
        <div style={{ ...cell, borderRight: "1px solid #1f2b42" }}><div style={label}>SIMS</div><div style={val}>{prof.sims || 0}</div></div>
        <div style={cell}><div style={label}>AVG GRADE</div><div style={{ ...val, color: avg ? gradeColor(avg) : "#fff" }}>{avg || "—"}</div></div>
        <div style={{ gridColumn: "1 / -1" }}>
          <FavoriteTeam fav={fav?.[0]} b={favB} sims={fav?.[1]} names={names} logoSize={56} label={label} big={val}
            style={{ ...cell, borderRadius: 0 }} />
        </div>
        <div style={{ ...cell, borderBottom: "none", borderRight: "1px solid #1f2b42" }}><div style={label}>TOP POSITION</div><div style={val}>{pos ? pos[0] : "—"}</div></div>
        <div style={{ ...cell, borderBottom: "none" }}><div style={label}>TOP SCHOOL</div><div style={val}>{school ? school[0] : "—"}</div></div>
      </div>
    </div>
  );
}

// The Sim Profile as a tile (user, 2026-12-16): one of three side by side
// on the finished-draft screen (SimResults ActionTiles) — a graphic, not a
// table: the average grade huge, sims + streak under it, the favorite team's
// logo behind. null while it loads / signed out (the sign-up panel covers that).
// wide: it's alone in the row (desktop) — WideProfileTile's layout.
export function SimProfileTile({ branding = {}, year = SIM_YEAR, counted = true, wide = false, names = (t) => t, style, children }) {
  const { user } = useAuth();
  const prof = useSimProfile(user, year);
  if (!user || (!prof && !children)) return null;
  const fav = prof ? top(prof.teams, 1)[0] : null;
  const favB = fav ? branding[fav[0]] || {} : {};
  const logo = favB.LogoDark || favB.Logo1;
  const avg = prof ? averageGrade(prof.grades) : null;
  const c1 = favB.Color1 || "#0e1626";
  if (wide) return <WideProfileTile {...{ prof, fav, favB, logo, avg, c1, year, counted, names, style }}>{children}</WideProfileTile>;
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${favB.Color2 || "#1f2b42"}`, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10,
      background: `linear-gradient(135deg, ${c1}, #0a1426 85%)`, ...style }}>
      {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: -24, bottom: -30, width: 150, opacity: 0.14, pointerEvents: "none" }} />}
      <div style={{ position: "relative", color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em" }}>YOUR {year} SIM PROFILE</div>
      {prof && <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: 16 }}>
        <div>
          <div style={{ fontSize: 64, fontWeight: 900, lineHeight: 0.85, color: avg ? gradeColor(avg) : "#fff" }}>{avg || "—"}</div>
          <div style={{ color: "#9fb0c8", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", marginTop: 6 }}>AVG GRADE</div>
        </div>
        <div>
          <div style={{ fontSize: 34, fontWeight: 900, lineHeight: 0.9, color: "#fff" }}>{prof.sims || 0}</div>
          <div style={{ color: "#9fb0c8", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em", marginTop: 6 }}>SIMS</div>
        </div>
      </div>}
      {prof && <div style={{ position: "relative", color: "#fff", fontSize: 13, fontWeight: 800, fontFamily: BODY }}>
        {counted ? streakText(prof.streak) : "Not counted — streak kept"}
      </div>}
      {/* This draft's badges (SimResults passes TileBadges), when any. */}
      {children && <div style={{ position: "relative" }}>{children}</div>}
      <Link to={PROFILE_PATH} style={{ position: "relative", marginTop: "auto", alignSelf: "flex-start", border: "none", borderRadius: 999, padding: "11px 18px", fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", background: "#fff", color: "#0a1426", textDecoration: "none" }}>
        VIEW PROFILE →
      </Link>
    </div>
  );
}

// The Sim Profile tile with the row to itself (user, 2026-12-20: nothing
// else to promote once the UDFA and carry-over are done): one wide band —
// the average grade and sims big on the left, then most drafted as / top
// position / top school, this draft's badges, and the button on the right.
function WideProfileTile({ prof, fav, favB, logo, avg, c1, year, counted, names, style, children }) {
  const pos = prof ? top(prof.positions, 1)[0] : null;
  const school = prof ? top(prof.schools, 1)[0] : null;
  const label = { color: "#9fb0c8", fontSize: 10, fontWeight: 900, letterSpacing: "0.14em" };
  const val = { color: "#fff", fontSize: 22, fontWeight: 900, lineHeight: 1.1, marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  const stat = { minWidth: 0, padding: "0 18px", borderLeft: "1px solid rgba(255,255,255,0.12)" };
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${favB.Color2 || "#1f2b42"}`, padding: "18px 22px",
      background: `linear-gradient(115deg, ${c1}, #0a1426 70%)`, ...style }}>
      {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: 150, top: "50%", transform: "translateY(-50%)", height: "150%", opacity: 0.08, pointerEvents: "none" }} />}
      <div style={{ position: "relative", color: GOLD, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", marginBottom: 12 }}>YOUR {year} SIM PROFILE</div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 0, flexWrap: "wrap", rowGap: 14 }}>
        {prof && <div style={{ display: "flex", alignItems: "flex-end", gap: 18, paddingRight: 22 }}>
          <div>
            <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 0.85, color: avg ? gradeColor(avg) : "#fff" }}>{avg || "—"}</div>
            <div style={{ ...label, marginTop: 6 }}>AVG GRADE</div>
          </div>
          <div>
            <div style={{ fontSize: 38, fontWeight: 900, lineHeight: 0.9, color: "#fff" }}>{prof.sims || 0}</div>
            <div style={{ ...label, marginTop: 6 }}>SIMS</div>
          </div>
          <div style={{ color: "#fff", fontSize: 13, fontWeight: 800, fontFamily: BODY, paddingBottom: 2, maxWidth: 170 }}>
            {counted ? streakText(prof.streak) : "Not counted — streak kept"}
          </div>
        </div>}
        {prof && <div style={{ ...stat, display: "flex", alignItems: "center", gap: 10 }}>
          {logo && <img src={logo} alt="" style={{ width: 44, height: 44, objectFit: "contain", flexShrink: 0 }} />}
          <div style={{ minWidth: 0 }}>
            <div style={label}>MOST DRAFTED AS</div>
            <div style={{ ...val, fontSize: 16 }}>{fav ? `${names(fav[0])} · ${fav[1]}` : "—"}</div>
          </div>
        </div>}
        {prof && <div style={stat}><div style={label}>TOP POSITION</div><div style={val}>{pos ? pos[0] : "—"}</div></div>}
        {prof && <div style={{ ...stat, maxWidth: 220 }}><div style={label}>TOP SCHOOL</div><div style={val}>{school ? school[0] : "—"}</div></div>}
        {/* This draft's badges, when any. */}
        {children && <div style={{ ...stat, flex: 1, minWidth: 160 }}>{children}</div>}
        <Link to={PROFILE_PATH} style={{ marginLeft: "auto", flexShrink: 0, border: "none", borderRadius: 999, padding: "12px 20px", fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", background: "#fff", color: "#0a1426", textDecoration: "none" }}>
          VIEW PROFILE →
        </Link>
      </div>
    </div>
  );
}

// Their highest-graded team: the grade huge, on the team's colors.
function BestDraft({ d, b, names }) {
  const date = d.day ? new Date(`${d.day}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  const logo = b.LogoDark || b.Logo1;
  const c1 = b.Color1 || WD_BLUE;
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 18, border: `1px solid ${rgba(brightOf(b.Color2, b.Color1), 0.5)}`, padding: "18px 20px", display: "flex", alignItems: "center", gap: 14,
      background: `repeating-linear-gradient(135deg, rgba(255,255,255,.03) 0 2px, transparent 2px 14px), linear-gradient(135deg, ${c1}, #0a1426 80%)` }}>
      {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: -30, bottom: -40, width: 170, opacity: 0.12 }} />}
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <div className="tsh-kick" style={{ color: "rgba(255,255,255,.8)" }}>★ Best draft</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
          {logo && <img src={logo} alt="" style={{ width: 40, height: 40, objectFit: "contain" }} />}
          <span style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 0.95 }}>{names(d.team)}</span>
        </div>
        <div style={{ color: "rgba(255,255,255,.7)", fontSize: 12, fontWeight: 700, marginTop: 6 }}>{[`${d.year} class`, date].filter(Boolean).join(" · ")}</div>
      </div>
      <div style={{ position: "relative", fontFamily: BEBAS, fontSize: 84, lineHeight: 0.85, color: gradeColor(d.letter), textShadow: "0 6px 26px rgba(0,0,0,.45)" }}>{d.letter}</div>
    </div>
  );
}

function PickTile({ title, id, p, color, big, note, names }) {
  const h = useHeadshot(id);
  return (
    <div className="tsh-card" style={{ padding: "16px 18px", borderColor: rgba(color, 0.45), background: `radial-gradient(320px 160px at 100% 0%, ${rgba(color, 0.14)}, transparent 70%), ${INK}` }}>
      <div className="tsh-kick" style={{ color }}>{title}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
        <Headshot pl={{ h }} size={54} ring={color} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <PlayerName pl={{ F: p.name || "", L: "", sl: p.slug }} size={15} />
          <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, marginTop: 2 }}>{p.pos} · No. {p.overall} for the {names(p.team).split(" ").pop()}</div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontFamily: BEBAS, fontSize: 40, lineHeight: 0.9, color }}>{big}</div>
          <div style={{ color: MUTED, fontSize: 10, fontWeight: 700, maxWidth: 90 }}>{note}</div>
        </div>
      </div>
    </div>
  );
}
