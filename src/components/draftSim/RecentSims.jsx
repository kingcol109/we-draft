// src/components/draftSim/RecentSims.jsx
//
// /draftsim/recent — User Drafts, a tab of its own beside Community: every
// finished one-team Draft Sim, newest first (publicDraftSims,
// utils/draftSim/publicSims.js) — anonymous unless the drafter chose to
// show their name. Laid out like Community: the team list down the left
// (a team filters the feed — ?team=NYJ, so it can be linked), a strip of
// logos on narrow screens, the feed in the middle, and the feed's grades
// and a Run your own beside it. Each draft is one full-width row: the team
// and its grade on the left, the picks filling columns top to bottom.
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { NFL_TEAMS } from "../../utils/coachHistory";
import { SIM_YEARS } from "../../utils/draftSim/data";
import { loadRecentSims, RECENT_PATH } from "../../utils/draftSim/publicSims";
import { textOn } from "../../utils/teamColors";
import { useSchoolLogos } from "./SimCommunity";
import { GOLD, INK, LINE, MUTED, SOFT, BODY, BEBAS, rgba, KIT_CSS, TeamRail, TeamStrip, DraftButton } from "./simKit";
import LoadingSpinner from "../LoadingSpinner";

const WD_BLUE = "#0055a5";
const PAGE = 30;
const gradeColor = (l = "") => (l.startsWith("A") ? "#3fb950" : l.startsWith("B") ? "#58a6ff" : l.startsWith("C") ? GOLD : "#f85149");
const ago = (t) => {
  const ms = t?.toMillis ? t.toMillis() : 0;
  if (!ms) return "";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d}d ago` : new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
// Text that came from a post, kept short (anyone can post).
const clip = (s, n = 40) => String(s || "").slice(0, n);

// branding: the sim's setup branding; names: abbr → "New York Jets";
// nickname: abbr → "Jets".
export default function RecentSims({ branding = {}, names, nickname = names, isMobile }) {
  const location = useLocation();
  const navigate = useNavigate();
  const q = new URLSearchParams(location.search);
  const team = NFL_TEAMS[(q.get("team") || "").toUpperCase()] ? q.get("team").toUpperCase() : "";
  const [year, setYear] = useState("");
  const [sims, setSims] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    setSims(null);
    setError(false);
    loadRecentSims({ team, max: PAGE }).then((r) => { if (live) { setSims(r.sims); setCursor(r.cursor); } })
      .catch((e) => { console.error("User drafts load error:", e); if (live) { setError(true); setSims([]); } });
    return () => { live = false; };
  }, [team]);
  const loadMore = async () => {
    if (!cursor || more) return;
    setMore(true);
    try {
      const r = await loadRecentSims({ team, max: PAGE, after: cursor });
      setSims((list) => [...list, ...r.sims.filter((s) => !list.some((x) => x.id === s.id))]);
      setCursor(r.cursor);
    } catch (e) {
      console.error("User drafts load error:", e);
    } finally {
      setMore(false);
    }
  };

  // A double mock (2027 + 2028) shows under each of its years, with just
  // that year's picks; a draft shows only with MIN_PICKS or more picks in
  // what's shown.
  const shown = useMemo(() => (sims || [])
    .filter((s) => !year || s.year === year || s.next?.year === year)
    .filter((s) => legsOf(s, year).reduce((n, l) => n + l.picks.length, 0) >= MIN_PICKS), [sims, year]);
  // School logos for every pick in the feed (by school name).
  const schools = useMemo(() => Object.fromEntries((sims || []).flatMap((s) => [...(s.picks || []), ...(s.next?.picks || [])]).map((p) => [p.school, { s: p.school }]).filter(([k]) => k)), [sims]);
  const logos = useSchoolLogos(schools);
  const grades = useMemo(() => {
    const out = { A: 0, B: 0, C: 0, D: 0 };
    shown.forEach((s) => legsOf(s, year).forEach((l) => { const k = (l.grade || "")[0]; if (k in out) out[k] += 1; else if (k === "F") out.D += 1; }));
    return out;
  }, [shown, year]);

  const pathFor = (t) => `${RECENT_PATH}${t === team ? "" : `?team=${t}`}`;
  const brand = team ? branding[team] || {} : {};
  const accent = team ? brand.Color1 || GOLD : GOLD;
  const start = () => navigate(team ? `/draftsim/${team.toLowerCase()}?play=1` : "/draftsim");
  const title = team ? `${names(team)} User Mock Drafts` : "User Mock Drafts";

  return (
    <div style={{ fontFamily: BODY, color: "#fff" }}>
      <Helmet>
        <title>{`${title} | We-Draft.com Draft Sim`}</title>
        <meta name="description" content={`The latest NFL mock drafts fans finished in the We-Draft.com Draft Simulator${team ? ` as the ${names(team)}` : ""} — every pick and grade.`} />
        <link rel="canonical" href={`https://we-draft.com${RECENT_PATH}${team ? `?team=${team}` : ""}`} />
      </Helmet>
      <style>{KIT_CSS}</style>
      <div className="tsh-layout">
        <TeamRail team={team || null} branding={branding} names={{ nickname }} pathFor={pathFor} accent={GOLD} title="Filter by team" />

        <main style={{ minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: isMobile ? 12 : 16 }}>
          <div className="tsh-narrow" style={{ margin: isMobile ? "0 -10px" : 0 }}>
            <TeamStrip team={team || null} branding={branding} pathFor={pathFor} accent={GOLD} />
          </div>

          {/* ── Header ── */}
          <header style={{ position: "relative", overflow: "hidden", borderRadius: isMobile ? 18 : 22, border: `1px solid ${LINE}`, padding: isMobile ? "18px 16px" : "26px 32px",
            background: team
              ? `radial-gradient(600px 300px at 90% 0%, ${rgba(brand.Color2 || GOLD, 0.35)} 0%, transparent 70%), linear-gradient(125deg, ${brand.Color1 || WD_BLUE} 0%, #0a1426 80%)`
              : `radial-gradient(600px 300px at 90% 0%, ${rgba(GOLD, 0.2)} 0%, transparent 70%), linear-gradient(125deg, ${WD_BLUE} 0%, #0a1f45 55%, #070d18 100%)` }}>
            {team && (brand.LogoDark || brand.Logo1) && <img src={brand.LogoDark || brand.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", right: isMobile ? -30 : 24, top: "50%", transform: "translateY(-50%)", height: isMobile ? 130 : 180, opacity: 0.22, pointerEvents: "none" }} />}
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "rgba(0,0,0,.35)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 999, padding: "5px 12px", font: `900 11px ${BODY}`, letterSpacing: ".14em", textTransform: "uppercase" }}>
                <span className="tsh-dot" />Live feed
              </span>
              {team && <Link to={RECENT_PATH} style={{ color: "#fff", opacity: 0.8, font: `900 11px ${BODY}`, letterSpacing: ".12em", textDecoration: "none" }}>ALL TEAMS ✕</Link>}
            </div>
            <h1 style={{ position: "relative", fontFamily: BEBAS, fontWeight: 400, fontSize: isMobile ? 46 : 72, lineHeight: 0.9, margin: "12px 0 0" }}>
              {team ? `${nickname(team)} user drafts` : "User drafts"}
            </h1>
            <p style={{ position: "relative", margin: "8px 0 0", maxWidth: 620, color: "rgba(255,255,255,.82)", fontSize: isMobile ? 13 : 14.5, lineHeight: 1.5 }}>
              Every mock fans finish in the Draft Sim, newest first — posted anonymously unless the drafter shows their name.
            </p>
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
              {SIM_YEARS.length > 1 && (
                <div className="tsh-seg" role="tablist" aria-label="Class">
                  {["", ...SIM_YEARS].map((y) => (
                    <button key={y || "all"} role="tab" aria-selected={year === y} onClick={() => setYear(y)}
                      style={year === y ? { background: "#fff", color: "#0b1220" } : undefined}>{y || "All"}</button>
                  ))}
                </div>
              )}
              {!isMobile && <span style={{ marginLeft: "auto" }}><DraftButton nick={team ? nickname(team) : null} accent={team ? accent : GOLD} onClick={start} label={team ? null : "Start a mock draft"} /></span>}
            </div>
          </header>

          {!sims ? <LoadingSpinner label="Loading drafts" size={32} minHeight="30vh" /> : shown.length === 0 ? (
            <div className="tsh-card" style={{ textAlign: "center", color: SOFT, fontSize: 14, lineHeight: 1.6, padding: 32 }}>
              {error ? "Couldn't load drafts — try again." : <>No drafts{team ? ` as the ${nickname(team)}` : ""}{year ? ` for ${year}` : ""} yet. <Link to={team ? `/draftsim/${team.toLowerCase()}?play=1` : "/draftsim"} style={{ color: GOLD, fontWeight: 900 }}>Run one</Link> — it shows up here when you finish.</>}
            </div>
          ) : (
            <div style={{ display: "grid", gap: isMobile ? 10 : 12 }}>
              {shown.map((s) => <DraftRow key={s.id} s={s} year={year} branding={branding} names={names} logos={logos} isMobile={isMobile} />)}
              {cursor && (
                <button onClick={loadMore} disabled={more} style={{ justifySelf: "center", border: `1px solid ${LINE}`, background: INK, color: "#fff", borderRadius: 999, padding: "10px 22px", cursor: "pointer", font: `900 12px ${BODY}`, letterSpacing: ".1em" }}>
                  {more ? "LOADING…" : "LOAD MORE DRAFTS"}
                </button>
              )}
            </div>
          )}
        </main>

        {/* ── Beside the feed: its grades, and a run of your own ── */}
        {!isMobile && (
          <aside style={{ display: "grid", gap: 16, alignContent: "start" }} className="tsh-side">
            <div className="tsh-card">
              <div className="tsh-kick">Grades in this feed</div>
              <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
                {Object.entries(grades).map(([k, n]) => {
                  const total = Math.max(1, shown.length);
                  return (
                    <div key={k} style={{ display: "grid", gridTemplateColumns: "22px 1fr 34px", alignItems: "center", gap: 10 }}>
                      <span style={{ fontWeight: 900, color: gradeColor(k), fontSize: 15 }}>{k}</span>
                      <span className="tsh-bar"><i style={{ width: `${(100 * n) / total}%`, background: gradeColor(k) }} /></span>
                      <span style={{ color: MUTED, fontSize: 12, fontWeight: 800, textAlign: "right" }}>{n}</span>
                    </div>
                  );
                })}
              </div>
              <div style={{ color: MUTED, fontSize: 11.5, marginTop: 12 }}>{k(shown.length)} loaded{team ? ` · ${nickname(team)}` : ""}</div>
            </div>
            <div className="tsh-card" style={{ background: `linear-gradient(160deg, ${rgba(WD_BLUE, 0.35)}, ${INK})` }}>
              <div style={{ fontFamily: BEBAS, fontSize: 30, lineHeight: 1 }}>Run your own</div>
              <p style={{ color: SOFT, fontSize: 13, lineHeight: 1.5, margin: "8px 0 14px" }}>Take a war room, draft live against 31 front offices, and get graded. Yours lands here when you finish.</p>
              <DraftButton nick={team ? nickname(team) : null} accent={team ? accent : GOLD} onClick={start} full label={team ? null : "Start a mock draft"} />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
const k = (n) => `${n} draft${n === 1 ? "" : "s"}`;

// Fewer picks than this and a draft isn't listed (a pick or two isn't a mock).
const MIN_PICKS = 3;

// A draft's classes ("legs"): its own, and a double mock's second, each with
// its grade and picks. year: only that class's leg.
function legsOf(s, year = "") {
  const legs = [{ year: s.year, grade: s.grade, picks: s.picks || [] }, ...(s.next ? [{ year: s.next.year, grade: s.next.grade, picks: s.next.picks || [] }] : [])];
  return year ? legs.filter((l) => l.year === year) : legs;
}

// One draft, full width: the team, its grade and who drafted it on the
// left; the picks filling columns top to bottom on the right.
function DraftRow({ s, year = "", branding, names, logos, isMobile }) {
  const [all, setAll] = useState(false);
  const b = branding[s.team] || {};
  const c1 = b.Color1 || WD_BLUE;
  const c2 = b.Color2 || GOLD;
  const ink = textOn(c1, c2);
  const who = clip(s.username) || "Anonymous";
  const meta = [s.next ? `${s.year} + ${s.next.year}` : s.year, s.rounds ? `${s.rounds} rd${s.rounds === 1 ? "" : "s"}` : "", ago(s.createdAt)].filter(Boolean).join(" · ");
  const legs = legsOf(s, year);
  const cap = isMobile ? 5 : 12;
  const total = legs.reduce((n, l) => n + l.picks.length, 0);
  // One column count for the whole draft (both classes line up), from the
  // most picks any class shows; a short class spreads across the row
  // instead of stacking down one column.
  const showing = legs.map((l, li) => (all ? l.picks : l.picks.slice(0, Math.max(0, cap - (li ? legs[0].picks.length : 0)))));
  const most = Math.max(0, ...showing.map((x) => x.length));
  const cols = isMobile ? 1 : most > 6 || legs.length > 1 ? 3 : most > 3 ? 2 : Math.max(1, most);
  return (
    <article className="tsh-fade" style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "230px minmax(0, 1fr)", borderRadius: 16, overflow: "hidden", border: `1px solid ${LINE}`, background: INK }}>
      <div style={{ position: "relative", overflow: "hidden", padding: isMobile ? "12px 14px" : "16px 18px", background: `linear-gradient(140deg, ${c1} 0%, ${c1} 55%, ${c2} 160%)`, color: ink, display: "flex", flexDirection: isMobile ? "row" : "column", alignItems: isMobile ? "center" : "flex-start", gap: isMobile ? 12 : 10 }}>
        {(b.LogoDark || b.Logo1) && <img loading="lazy" src={b.LogoDark || b.Logo1} alt="" aria-hidden="true" style={{ position: "absolute", right: -26, bottom: -26, width: 130, height: 130, objectFit: "contain", opacity: 0.16, pointerEvents: "none" }} />}
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: isMobile ? 1 : "none" }}>
          {(b.LogoDark || b.Logo1) && <img loading="lazy" src={b.LogoDark || b.Logo1} alt="" style={{ width: isMobile ? 34 : 40, height: isMobile ? 34 : 40, objectFit: "contain", flexShrink: 0 }} />}
          <div style={{ minWidth: 0 }}>
            <Link to={`/draftsim/${s.team.toLowerCase()}`} style={{ display: "block", color: "inherit", textDecoration: "none", fontFamily: BEBAS, fontSize: isMobile ? 22 : names(s.team).length > 17 ? 21 : 26, lineHeight: 0.95, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{names(s.team)}</Link>
            <div style={{ fontSize: 11, fontWeight: 800, opacity: 0.85, marginTop: 3 }}>{meta}</div>
          </div>
        </div>
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, marginTop: isMobile ? 0 : "auto" }}>
          {legs.map((l) => (
            <span key={l.year} title={`${l.year} grade`} style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", background: "rgba(8,12,22,0.55)", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 12, padding: "4px 12px", color: "#fff" }}>
              {legs.length > 1 && <span style={{ fontSize: 8.5, fontWeight: 900, letterSpacing: ".12em", opacity: 0.7 }}>{l.year}</span>}
              <span style={{ fontWeight: 900, fontSize: isMobile ? 20 : 26, lineHeight: 1.05, color: gradeColor(l.grade) }}>{clip(l.grade, 3) || "—"}</span>
            </span>
          ))}
        </div>
        {!isMobile && (
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 800, opacity: 0.9 }}>
            <span style={{ width: 18, height: 18, borderRadius: "50%", background: "rgba(8,12,22,0.5)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10 }}>{s.username ? who[0].toUpperCase() : "?"}</span>
            {who}
          </div>
        )}
      </div>

      <div style={{ padding: isMobile ? "8px 10px 10px" : "12px 14px", minWidth: 0 }}>
        {isMobile && <div style={{ color: MUTED, fontSize: 11, fontWeight: 800, padding: "0 4px 6px" }}>by {who}</div>}
        {legs.map((l, li) => {
          const picks = showing[li];
          if (!picks.length) return null;
          return (
            <div key={l.year}>
              {legs.length > 1 && <div style={{ color: GOLD, font: `900 10px ${BODY}`, letterSpacing: ".16em", padding: li ? "10px 4px 4px" : "0 4px 4px" }}>{l.year} DRAFT</div>}
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(picks.length / cols)}, auto)`, gridAutoFlow: "column", columnGap: 12 }}>
                {picks.map((p) => <PickLine key={`${l.year}-${p.overall}`} p={p} logo={logos[p.school]} />)}
              </div>
            </div>
          );
        })}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 4px 0" }}>
          {total > cap && <button onClick={() => setAll((v) => !v)} style={{ border: "none", background: "none", color: GOLD, cursor: "pointer", padding: 0, font: `900 11px ${BODY}`, letterSpacing: ".08em" }}>{all ? "SHOW FEWER ▴" : `ALL ${total} PICKS ▾`}</button>}
        </div>
      </div>
    </article>
  );
}

// A pick: round · overall, his school's logo, his name and position, his grade.
function PickLine({ p, logo }) {
  const name = `${clip(p.first, 24)} ${clip(p.last, 30)}`.trim();
  const slug = /^[a-z0-9-]{3,80}$/.test(p.slug || "") ? p.slug : "";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", borderBottom: `1px solid ${rgba("#ffffff", 0.05)}`, minWidth: 0 }}>
      <span style={{ width: 42, flexShrink: 0, color: MUTED, fontSize: 10.5, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>R{p.round}·{p.overall}</span>
      {logo ? <img loading="lazy" src={logo} alt={clip(p.school)} title={clip(p.school)} style={{ width: 20, height: 20, objectFit: "contain", flexShrink: 0 }} /> : <span style={{ width: 20, flexShrink: 0 }} />}
      <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {slug
          ? <Link to={`/player/${slug}`} style={{ color: "#fff", fontWeight: 900, fontSize: 12.5, textDecoration: "none" }}>{name}</Link>
          : <span style={{ color: "#fff", fontWeight: 900, fontSize: 12.5 }}>{name}</span>}
        <span style={{ color: MUTED, fontSize: 11, fontWeight: 800, marginLeft: 6 }}>{clip(p.pos, 5)}</span>
      </span>
      <span style={{ width: 22, textAlign: "right", fontWeight: 900, fontSize: 12.5, color: gradeColor(p.grade || "") }}>{clip(p.grade, 3)}</span>
    </div>
  );
}
