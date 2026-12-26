// src/pages/DraftHistory.jsx
//
// Past NFL drafts as reference pages (user, 2026-12-26):
//   /draft/history  every draft since 2000, newest first (DraftHistoryHub);
//                   /draft itself is the live draft-day page (DraftPage)
//   /draft/{year}   every pick of one draft (DraftYearPage)
// Built to answer "{year} nfl draft" searches better than a Wikipedia list:
// the whole draft is on the page as plain rows (search engines read it all,
// filters start on "all"), with the quick answers on top. Click a pick and it
// takes the stage — its career, its pre-draft profile — while the rest of
// the draft stays down the side to move through (a sheet over the list on
// phones). #pick-N links open a pick on the stage. Re-drafting the year in
// the Draft Sim is one click away; fans' re-draft numbers join later
// (utils/draftSim/redraftStats.js counts them).
//
// Data: src/utils/draftHistory/{year}.json + index.json, built by
// scripts/buildDraftYears.mjs from nflverse (public) + our `historical`
// profiles. Career "value" is our own (starts, Pro Bowls, All-Pros, Hall of
// Fame) and only ranks the steals — it's never shown as a number.
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Link, useParams, useLocation, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { fetchNflBranding } from "../utils/draftProfileData";
import {
  BLUE, GOLD, INK, MUTED, CARD_SHADOW, FONT, BODY_FONT, useIsMobile, MockPageShell, MockHero, Breadcrumbs, breadcrumbLd,
  heroText, heroPill, chip, button, SectionTitle,
} from "../components/MockDraftKit";
import INDEX from "../utils/draftHistory/index.json";

const SITE = "https://we-draft.com";
export const DRAFT_HISTORY_YEARS = INDEX.map((y) => y.year); // newest first
const FIRST = Math.min(...DRAFT_HISTORY_YEARS), LAST = Math.max(...DRAFT_HISTORY_YEARS);
// Careers this young don't say much yet: no "best players" before two
// seasons, no steals before three (the build leaves those out too).
const SHOW_BEST_BY = LAST - 2;
const loadYear = (year) => import(`../utils/draftHistory/${year}.json`).then((m) => m.default || m);
const GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB", "ST"];
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const headshot = (e, w) => (e ? (w ? `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${e}.png&w=${w}&h=${Math.round(w * 0.727)}&scale=crop&cquality=60` : `https://a.espncdn.com/i/headshots/nfl/players/full/${e}.png`) : "");
const nickname = (tn) => (tn || "").split(" ").pop();
const anchor = (o) => `pick-${o}`;
const listSentence = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const whereHeld = (loc) => (loc === "Held virtually" ? "was held virtually" : loc.includes(",") ? `was held at ${loc.replace(/, ([^,]+)$/, " in $1")}` : `was held in ${loc}`);
const careerSpan = (year, p) => (p.act ? `${year}–present` : p.to ? (p.to === year ? `${year}` : `${year}–${p.to}`) : "No NFL games");

function Img({ src, alt, style, fallback = null }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return fallback;
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} style={style} />;
}

function Initials({ name, size, bg = "#e9eef5", color = BLUE }) {
  const t = (name || "").split(" ").filter(Boolean).map((w) => w[0]).slice(0, 2).join("");
  return <div aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", background: bg, color, display: "grid", placeItems: "center", fontWeight: 900, fontSize: size * 0.34, flexShrink: 0 }}>{t}</div>;
}

function Headshot({ p, size }) {
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", overflow: "hidden", background: "#eef2f7", flexShrink: 0, display: "grid", placeItems: "end center" }}>
      <Img src={headshot(p.e, size * 2)} alt="" style={{ width: "137%", height: "auto", marginBottom: -2 }} fallback={<Initials name={p.n} size={size} />} />
    </div>
  );
}

function TeamLogo({ t, branding, size, dark = false }) {
  const b = branding[t] || {};
  const src = (dark && b.LogoDark) || b.Logo1;
  return src ? <img src={src} alt="" loading="lazy" style={{ width: size, height: size, objectFit: "contain", flexShrink: 0 }} /> : <div style={{ width: size, height: size, flexShrink: 0 }} />;
}

// Pro Bowl / All-Pro / Hall of Fame / still playing.
function Honors({ p, small }) {
  const pill = (bg, color, text) => <span style={{ background: bg, color, borderRadius: 999, padding: small ? "1px 7px" : "3px 10px", fontSize: small ? 10 : 12, fontWeight: 900, letterSpacing: "0.04em", whiteSpace: "nowrap", fontFamily: BODY_FONT }}>{text}</span>;
  const out = [];
  if (p.hof) out.push(<span key="hof">{pill("#3d2a00", GOLD, "HALL OF FAME")}</span>);
  if (p.ap) out.push(<span key="ap">{pill(GOLD, "#fff", `${p.ap}× ALL-PRO`)}</span>);
  if (p.pb) out.push(<span key="pb">{pill("#e8f0fa", BLUE, `${p.pb}× PRO BOWL`)}</span>);
  return out.length ? <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>{out}</span> : null;
}

// ── /draft/{year} ──

export function DraftYearPage() {
  const { year: yearParam } = useParams();
  const year = Number(yearParam);
  const valid = DRAFT_HISTORY_YEARS.includes(year);
  const isMobile = useIsMobile();
  const [data, setData] = useState(null);
  const [branding, setBranding] = useState({});
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  useEffect(() => {
    setData(null);
    if (valid) loadYear(year).then(setData, () => setData(false));
  }, [year, valid]);

  if (!valid) return <NotADraft year={yearParam} />;
  return (
    <MockPageShell isMobile={isMobile} adContent>
      <YearHead year={year} data={data} />
      {data ? <YearBody year={year} data={data} branding={branding} isMobile={isMobile} />
        : <YearHero year={year} isMobile={isMobile} summary={null} />}
    </MockPageShell>
  );
}

function NotADraft({ year }) {
  return (
    <div style={{ maxWidth: 640, margin: "60px auto", padding: "0 20px", textAlign: "center", fontFamily: BODY_FONT }}>
      <Helmet><title>Draft Not Found | We-Draft</title><meta name="robots" content="noindex" /></Helmet>
      <h1 style={{ fontFamily: FONT, color: INK, textTransform: "uppercase" }}>No draft here</h1>
      <p style={{ color: MUTED, lineHeight: 1.6 }}>
        We have every NFL Draft from {FIRST} to {LAST}.{Number(year) > LAST && <> For the {year} draft, see our <Link to={`/mocks/${year}`} style={{ color: BLUE, fontWeight: 800 }}>{year} mock draft</Link>.</>}
      </p>
      <Link to="/draft/history" style={button("blue", false)}>Every draft</Link>
    </div>
  );
}

const titleOf = (year) => `${year} NFL Draft: Every Pick, Results & Draft Class`;

function YearHead({ year, data }) {
  const url = `${SITE}/draft/${year}`;
  const crumbs = [{ name: "Home", href: "/" }, { name: "NFL Draft History", href: "/draft/history" }, { name: `${year} NFL Draft`, href: `/draft/${year}` }];
  const desc = data
    ? `Every pick of the ${year} NFL Draft: all ${data.picks.length} selections over ${data.summary.rounds} rounds. ${data.picks[0].tn} took ${data.picks[0].n} first overall. Career results, Pro Bowlers, steals and the QB class.`
    : `Every pick of the ${year} NFL Draft, with career results, Pro Bowlers, steals and the QB class.`;
  const ld = data && [
    breadcrumbLd(crumbs),
    {
      "@context": "https://schema.org", "@type": "ItemList", name: `${year} NFL Draft picks`, numberOfItems: data.picks.length, itemListOrder: "https://schema.org/ItemListOrderAscending",
      itemListElement: data.picks.map((p) => ({ "@type": "ListItem", position: p.o, name: `${p.n}, ${p.pos}, ${p.col} — ${p.tn}`, url: `${url}#${anchor(p.o)}` })),
    },
  ];
  return (
    <Helmet>
      <title>{`${titleOf(year)} | We-Draft`}</title>
      <meta name="description" content={desc} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={titleOf(year)} />
      <meta property="og:description" content={desc} />
      <meta property="og:url" content={url} />
      <meta property="og:site_name" content="We-Draft.com" />
      {ld && <script type="application/ld+json">{JSON.stringify(ld)}</script>}
    </Helmet>
  );
}

function YearHero({ year, summary, isMobile, firstPick, onPick }) {
  const i = DRAFT_HISTORY_YEARS.indexOf(year);
  const newer = DRAFT_HISTORY_YEARS[i - 1], older = DRAFT_HISTORY_YEARS[i + 1];
  return (
    <>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "NFL Draft History", href: "/draft/history" }, { name: `${year} NFL Draft`, href: `/draft/${year}` }]} />
      <MockHero isMobile={isMobile} eyebrow="NFL Draft History" title={titleOf(year)} watermark={year}
        actions={<>
          {older && <Link to={`/draft/${older}`} style={button("ghost", isMobile)}>◀ {older}</Link>}
          {newer && <Link to={`/draft/${newer}`} style={button("ghost", isMobile)}>{newer} ▶</Link>}
        </>}>
        {summary && (
          <>
            <p style={heroText(isMobile)}>
              The {year} NFL Draft {whereHeld(summary.location)}. {summary.picks} players were picked over {summary.rounds} rounds, and the{" "}
              {firstPick.tn} took <a href={`#${anchor(1)}`} onClick={(e) => { e.preventDefault(); onPick(1); }} style={{ color: "#fff", fontWeight: 900 }}>{firstPick.n}</a> first overall.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
              <span style={heroPill}>{summary.picks} picks</span>
              <span style={heroPill}>{summary.rounds} rounds</span>
              <span style={heroPill}>{summary.location}</span>
            </div>
          </>
        )}
      </MockHero>
    </>
  );
}

function YearBody({ year, data, branding, isMobile }) {
  const { picks, summary } = data;
  const at = useMemo(() => Object.fromEntries(picks.map((p) => [p.o, p])), [picks]);
  const [round, setRound] = useState(0);
  const [group, setGroup] = useState("");
  const [team, setTeam] = useState("");
  const shown = useMemo(() => picks.filter((p) => (!round || p.r === round) && (!group || p.g === group) && (!team || p.t === team)), [picks, round, group, team]);
  const teams = useMemo(() => [...new Set(picks.map((p) => p.t))].sort(), [picks]);

  // The pick on the stage: #pick-N in the address, so it can be linked.
  const location = useLocation();
  const navigate = useNavigate();
  const sel = (/^#pick-(\d+)$/.exec(location.hash) || [])[1];
  const stage = sel ? at[Number(sel)] : null;
  const open = useCallback((o) => navigate({ hash: o ? anchor(o) : "" }, { replace: !!stage }), [navigate, stage]);
  // From the hero, the quick facts or the sections below: open it and go
  // to the stage (on phones it's a sheet, already in view).
  const show = useCallback((o) => {
    open(o);
    if (!isMobile) requestAnimationFrame(() => document.getElementById("picks")?.scrollIntoView({ block: "start" }));
  }, [open, isMobile]);
  const close = useCallback(() => navigate({ hash: "" }, { replace: true }), [navigate]);
  const listRef = useRef(null);
  // A stage pick hidden by the filters: clear them so it's in the list.
  useEffect(() => {
    if (stage && !shown.includes(stage)) { setRound(0); setGroup(""); setTeam(""); }
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the stage pick's row in view down the side.
  useEffect(() => {
    if (!stage || isMobile) return;
    const row = listRef.current?.querySelector(`[data-o="${stage.o}"]`);
    if (!row) return;
    const r = row.getBoundingClientRect();
    if (r.top < 90 || r.bottom > window.innerHeight - 20) row.scrollIntoView({ block: "center" });
  }, [stage, isMobile]);
  const step = useCallback((d) => {
    if (!stage) return;
    const i = shown.indexOf(stage);
    const next = shown[i + d];
    if (next) open(next.o);
  }, [stage, shown, open]);
  useEffect(() => {
    if (!stage) return undefined;
    const onKey = (e) => {
      if (e.target.closest?.("input, select, textarea")) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, step, close]);

  const filters = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12, fontFamily: BODY_FONT }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {[0, ...Array.from({ length: summary.rounds }, (_, i) => i + 1)].map((r) => (
          <button key={r} onClick={() => setRound(r)} aria-pressed={round === r} style={chip(round === r, isMobile)}>{r ? `Round ${r}` : "All rounds"}</button>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        {["", ...GROUPS.filter((g) => picks.some((p) => p.g === g))].map((g) => (
          <button key={g || "all"} onClick={() => setGroup(g)} aria-pressed={group === g} style={{ ...chip(group === g, true), padding: "4px 10px" }}>{g || "All positions"}</button>
        ))}
        <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team" style={{ border: "2px solid #d8dee8", borderRadius: 999, padding: "5px 10px", fontWeight: 800, fontSize: 12, fontFamily: BODY_FONT, color: "#3a4352", background: "#fff" }}>
          <option value="">All teams</option>
          {teams.map((t) => <option key={t} value={t}>{picks.find((p) => p.t === t).tn}</option>)}
        </select>
      </div>
    </div>
  );

  const list = (
    <div ref={listRef} style={{ display: "flex", flexDirection: "column", gap: stage && !isMobile ? 4 : 6 }}>
      {shown.map((p, i) => (
        <div key={p.o}>
          {!round && (i === 0 || shown[i - 1].r !== p.r) && !(stage && !isMobile) && (
            <h3 style={{ margin: i ? "18px 2px 8px" : "0 2px 8px", fontSize: 14, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.1em" }}>Round {p.r}</h3>
          )}
          <PickRow p={p} year={year} branding={branding} compact={!!stage && !isMobile} isMobile={isMobile} on={stage === p} onOpen={() => open(p.o)} />
        </div>
      ))}
      {!shown.length && <div style={{ padding: 20, color: MUTED, fontFamily: BODY_FONT }}>No picks match those filters.</div>}
    </div>
  );

  return (
    <>
      <YearHero year={year} summary={summary} isMobile={isMobile} firstPick={picks[0]} onPick={show} />
      <QuickFacts year={year} summary={summary} at={at} isMobile={isMobile} onPick={show} branding={branding} />
      <RedraftCta year={year} isMobile={isMobile} />

      <div id="picks" style={{ scrollMarginTop: 90 }}>
        <SectionTitle isMobile={isMobile} right={<span style={{ fontSize: 12, fontWeight: 800, color: MUTED, fontFamily: BODY_FONT }}>{shown.length} of {picks.length} picks</span>}>Every pick</SectionTitle>
        {filters}
        {stage && !isMobile ? (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.45fr) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
            <div style={{ position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 12px)" }}>
              <Stage p={stage} year={year} branding={branding} summary={summary} onClose={close} onStep={step} canPrev={shown.indexOf(stage) > 0} canNext={shown.indexOf(stage) < shown.length - 1} isMobile={false} />
            </div>
            {list}
          </div>
        ) : list}
      </div>

      {stage && isMobile && (
        <div role="dialog" aria-modal="true" aria-label={`Pick ${stage.o}: ${stage.n}`} onClick={close}
          style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(5,15,30,0.55)", display: "flex", alignItems: "flex-end" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxHeight: "88vh", overflowY: "auto", background: "#fff", borderRadius: "18px 18px 0 0", boxShadow: "0 -10px 30px rgba(0,0,0,0.3)" }}>
            <Stage p={stage} year={year} branding={branding} summary={summary} onClose={close} onStep={step} canPrev={shown.indexOf(stage) > 0} canNext={shown.indexOf(stage) < shown.length - 1} isMobile />
          </div>
        </div>
      )}

      <ClassSections year={year} summary={summary} picks={picks} at={at} branding={branding} isMobile={isMobile} onPick={show} />
      <YearStrip year={year} isMobile={isMobile} />
    </>
  );
}

function PickRow({ p, year, branding, compact, isMobile, on, onOpen }) {
  const b = branding[p.t] || {};
  return (
    <a id={anchor(p.o)} data-o={p.o} href={`#${anchor(p.o)}`} onClick={(e) => { e.preventDefault(); onOpen(); }}
      style={{
        display: "flex", alignItems: "center", gap: compact ? 8 : isMobile ? 10 : 14, padding: compact ? "6px 10px" : isMobile ? "10px 10px" : "10px 14px",
        background: on ? "#fff8ea" : "#fff", borderRadius: 12, boxShadow: on ? `0 0 0 2px ${GOLD}` : CARD_SHADOW, textDecoration: "none", color: INK,
        borderLeft: `5px solid ${b.Color1 || "#d8dee8"}`, scrollMarginTop: 120, fontFamily: BODY_FONT,
      }}>
      <div style={{ width: compact ? 30 : 44, textAlign: "center", flexShrink: 0 }}>
        <div style={{ fontFamily: FONT, fontSize: compact ? 15 : 22, color: INK, lineHeight: 1 }}>{p.o}</div>
        {!compact && <div style={{ fontSize: 10, fontWeight: 800, color: MUTED, marginTop: 3 }}>R{p.r} · {p.rp}</div>}
      </div>
      <TeamLogo t={p.t} branding={branding} size={compact ? 22 : 30} />
      {!compact && <Headshot p={p} size={isMobile ? 40 : 46} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 900, fontSize: compact ? 13 : 16, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{p.n}</span>
          <span style={{ fontWeight: 800, fontSize: compact ? 11 : 12, color: MUTED }}>{p.pos}{compact ? "" : ` · ${p.col}`}</span>
        </div>
        {!compact && (
          <div style={{ fontSize: 12, color: MUTED, marginTop: 2, display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "center" }}>
            <span>{isMobile ? nickname(p.tn) : p.tn}</span>
            {(p.pb > 0 || p.ap > 0 || p.hof > 0) && <Honors p={p} small />}
            {!isMobile && p.s && <span style={{ color: "#7a8594" }}>{p.s}</span>}
            {p.act && year < LAST ? <span style={{ color: "#1a7f37", fontWeight: 800 }}>Active</span> : null}
          </div>
        )}
      </div>
    </a>
  );
}

function Stage({ p, year, branding, summary, onClose, onStep, canPrev, canNext, isMobile }) {
  const b = branding[p.t] || {};
  const c1 = b.Color1 || BLUE;
  const steal = summary.steals.includes(p.o);
  const facts = [
    ["Career", careerSpan(year, p)],
    ["Games", p.gp || "0"],
    ["Seasons as a starter", p.st || "0"],
    ["Pro Bowls", p.pb || "0"],
    ["All-Pro", p.ap || "0"],
  ];
  const prof = p.p;
  const c = prof?.c || {};
  const measure = [
    prof?.ht && ["Height", `${Math.floor(prof.ht / 12)}'${Math.round((prof.ht % 12) * 8) / 8}"`],
    prof?.wt && ["Weight", `${prof.wt} lb`],
    c["40"] && ["40-yard", `${c["40"]}s`], c.arm && ["Arm", `${c.arm}"`], c.hand && ["Hand", `${c.hand}"`],
    c.vert && ["Vertical", `${c.vert}"`], c.broad && ["Broad", `${c.broad}"`], c.bench && ["Bench", `${c.bench} reps`],
    c.cone && ["3-cone", `${c.cone}s`], c.shuttle && ["Shuttle", `${c.shuttle}s`],
  ].filter(Boolean);
  const arrow = (d, ok, label) => (
    <button onClick={() => onStep(d)} disabled={!ok} aria-label={label}
      style={{ width: 36, height: 36, borderRadius: "50%", border: "2px solid rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.12)", color: "#fff", fontWeight: 900, fontSize: 16, cursor: ok ? "pointer" : "default", opacity: ok ? 1 : 0.35 }}>{d < 0 ? "◀" : "▶"}</button>
  );
  return (
    <article style={{ borderRadius: isMobile ? "18px 18px 0 0" : 16, overflow: "hidden", background: "#fff", boxShadow: isMobile ? "none" : "0 10px 28px rgba(0,0,0,0.14), 0 0 0 1px #e6ebf2", fontFamily: BODY_FONT }}>
      <div style={{ position: "relative", background: `linear-gradient(120deg, ${c1} 0%, ${c1} 55%, ${b.Color2 || "#00305c"} 140%)`, color: "#fff", padding: isMobile ? "14px 14px 0" : "18px 20px 0", minHeight: isMobile ? 170 : 210 }}>
        <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", textTransform: "uppercase", opacity: 0.9 }}>Pick {p.o} · Round {p.r}, pick {p.rp}</span>
          <span style={{ flex: 1 }} />
          {arrow(-1, canPrev, "Previous pick")}
          {arrow(1, canNext, "Next pick")}
          <button onClick={onClose} aria-label="Close" style={{ width: 36, height: 36, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.25)", color: "#fff", fontWeight: 900, fontSize: 18, cursor: "pointer" }}>×</button>
        </div>
        <div style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "flex-end", gap: 12, marginTop: 8 }}>
          <div style={{ flex: 1, minWidth: 0, paddingBottom: 14 }}>
            <h2 style={{ margin: 0, fontFamily: FONT, fontSize: isMobile ? 26 : 34, lineHeight: 1.02, textTransform: "uppercase", overflowWrap: "anywhere" }}>{p.n}</h2>
            <div style={{ marginTop: 6, fontWeight: 800, fontSize: 14, opacity: 0.95 }}>{p.pos} · {p.col}{p.age ? ` · ${p.age} on draft day` : ""}</div>
            <Link to={`/nfl/${p.t.toLowerCase()}`} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 10, color: "#fff", fontWeight: 900, fontSize: 13, textDecoration: "none", background: "rgba(0,0,0,0.2)", borderRadius: 999, padding: "4px 12px 4px 4px" }}>
              <TeamLogo t={p.t} branding={branding} size={24} dark /> {p.tn}
            </Link>
          </div>
          <div style={{ width: isMobile ? 130 : 190, flexShrink: 0, alignSelf: "flex-end" }}>
            <Img src={headshot(p.e)} alt={p.n} style={{ width: "100%", display: "block" }} fallback={<div style={{ height: isMobile ? 95 : 138, display: "grid", placeItems: "center" }}><TeamLogo t={p.t} branding={branding} size={isMobile ? 80 : 110} dark /></div>} />
          </div>
        </div>
      </div>
      <div style={{ height: 4, background: GOLD }} />

      <div style={{ padding: isMobile ? 14 : 20 }}>
        {(steal || p.hof || p.ap || p.pb) ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12, alignItems: "center" }}>
            {steal && <span style={{ background: "#e7f6ec", color: "#1a7f37", borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 900, letterSpacing: "0.04em" }}>STEAL OF THE DRAFT</span>}
            <Honors p={p} />
          </div>
        ) : null}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${isMobile ? 3 : 5}, minmax(0, 1fr))`, gap: 8 }}>
          {facts.map(([k, v]) => (
            <div key={k} style={{ background: "#f5f7fb", borderRadius: 10, padding: "8px 10px" }}>
              <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.06em" }}>{k}</div>
              <div style={{ fontFamily: FONT, fontSize: 16, color: INK, marginTop: 2 }}>{v}</div>
            </div>
          ))}
        </div>
        {p.s && <div style={{ marginTop: 10, fontSize: 14, fontWeight: 800, color: INK }}>Career: <span style={{ fontWeight: 700, color: "#3a4352" }}>{p.s}</span></div>}
        {p.now && <div style={{ marginTop: 6, fontSize: 13, color: MUTED, fontWeight: 700 }}>Now with the {(branding[p.now]?.Team) || p.now}</div>}

        {(measure.length > 0 || prof?.sw || prof?.ww) && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 900, color: BLUE, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>Before the draft</div>
            {measure.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                {measure.map(([k, v]) => <span key={k} style={{ border: "1px solid #e3e8ef", borderRadius: 8, padding: "4px 8px", fontSize: 12 }}><b style={{ color: MUTED, fontWeight: 800 }}>{k}</b> {v}</span>)}
              </div>
            )}
            {prof?.sw && <TraitLine label="Strengths" items={prof.sw} color="#1a7f37" />}
            {prof?.ww && <TraitLine label="Weaknesses" items={prof.ww} color="#b42318" />}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
          {p.slug && <Link to={`/player/${p.slug}`} style={button("blue", isMobile)}>Scouting profile</Link>}
          <Link to={`/draftsim/${year}`} style={button("outline", isMobile)}>Re-draft {year}</Link>
        </div>
      </div>
    </article>
  );
}

function TraitLine({ label, items, color }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center", marginBottom: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 900, color, textTransform: "uppercase", letterSpacing: "0.06em", marginRight: 2 }}>{label}</span>
      {items.map((t) => <span key={t} style={{ background: "#f5f7fb", borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 700, color: "#3a4352" }}>{t}</span>)}
    </div>
  );
}

// The answers people search for, on top.
function QuickFacts({ year, summary, at, isMobile, onPick, branding }) {
  const first = at[summary.first], last = at[summary.last];
  const pickLink = (p, text = p.n) => <a href={`#${anchor(p.o)}`} onClick={(e) => { e.preventDefault(); onPick(p.o); }} style={{ color: BLUE, fontWeight: 900, textDecoration: "none" }}>{text}</a>;
  const qbs = summary.qbR1.map((o) => at[o]);
  const teamNames = summary.mostPicks.map((t) => Object.values(at).find((p) => p.t === t).tn);
  const facts = [
    ["First pick", <>{pickLink(first)}, {first.pos}, {first.col} — {first.tn}</>, first.t],
    ["Mr. Irrelevant", <>{pickLink(last)}, {last.pos}, {last.col} — pick {last.o}, {last.tn}</>, last.t],
    ["QBs in round 1", qbs.length ? <>{qbs.length}: {qbs.map((p, i) => <span key={p.o}>{i ? ", " : ""}{pickLink(p)} ({p.o})</span>)}</> : "None"],
    ["Most picks", <>{listSentence(teamNames)} ({summary.mostPicksN})</>, summary.mostPicks.length === 1 ? summary.mostPicks[0] : null],
    ["Top school", <>{listSentence(summary.topSchool)} ({summary.topSchoolN} players)</>],
    year <= SHOW_BEST_BY && ["Pro Bowlers", <>{summary.proBowlers} players{summary.allPros ? `, ${summary.allPros} All-Pros` : ""}</>],
    summary.hof.length > 0 && ["Hall of Famers", <>{summary.hof.map((o, i) => <span key={o}>{i ? ", " : ""}{pickLink(at[o])}</span>)}</>],
  ].filter(Boolean);
  return (
    <section aria-label={`${year} NFL Draft quick facts`} style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 16, fontFamily: BODY_FONT }}>
      {facts.map(([k, v, t]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "10px 12px" }}>
          {t && <TeamLogo t={t} branding={branding} size={28} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 10, fontWeight: 900, color: MUTED, textTransform: "uppercase", letterSpacing: "0.1em" }}>{k}</div>
            <div style={{ fontSize: 14, color: INK, marginTop: 2, lineHeight: 1.4 }}>{v}</div>
          </div>
        </div>
      ))}
    </section>
  );
}

function RedraftCta({ year, isMobile }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", background: "linear-gradient(120deg, #fff8ea, #fff)", border: `2px solid ${GOLD}`, borderRadius: 14, padding: isMobile ? "12px 14px" : "14px 18px", marginBottom: 22, fontFamily: BODY_FONT }}>
      <div style={{ flex: "1 1 260px", minWidth: 0 }}>
        <div style={{ fontFamily: FONT, fontSize: isMobile ? 16 : 18, color: INK, textTransform: "uppercase" }}>Re-draft {year} with hindsight</div>
        <div style={{ fontSize: 13, color: "#3a4352", marginTop: 3, lineHeight: 1.5 }}>Take any team back to the {year} draft and pick knowing how every career turned out. The other 31 teams draft too.</div>
      </div>
      <Link to={`/draftsim/${year}`} style={button("gold", isMobile)}>Re-draft {year} ▶</Link>
    </div>
  );
}

// Best players, steals, the QB class — after the list.
function ClassSections({ year, summary, picks, at, branding, isMobile, onPick }) {
  const card = (p, note) => (
    <a key={p.o} href={`#${anchor(p.o)}`} onClick={(e) => { e.preventDefault(); onPick(p.o); }}
      style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 12, boxShadow: CARD_SHADOW, padding: "10px 12px", textDecoration: "none", color: INK, fontFamily: BODY_FONT }}>
      <Headshot p={p} size={44} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: 15 }}>{p.n} <span style={{ color: MUTED, fontWeight: 800, fontSize: 12 }}>{p.pos} · {p.col}</span></div>
        <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{note}</div>
      </div>
      <TeamLogo t={p.t} branding={branding} size={28} />
    </a>
  );
  const qbs = picks.filter((p) => p.g === "QB");
  const section = (id, title, intro, items) => (
    <section id={id} style={{ marginTop: 28, scrollMarginTop: 90 }}>
      <SectionTitle isMobile={isMobile}>{title}</SectionTitle>
      {intro && <p style={{ margin: "0 2px 10px", fontSize: 14, color: "#3a4352", lineHeight: 1.6, fontFamily: BODY_FONT }}>{intro}</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{items}</div>
    </section>
  );
  const best = summary.best.map((o) => at[o]);
  const steals = summary.steals.map((o) => at[o]);
  return (
    <>
      {year <= SHOW_BEST_BY && best.length > 0 && section("best", `Best players from the ${year} draft`,
        `${listSentence(best.slice(0, 3).map((p) => p.n))} lead the ${year} class, ranked by seasons as a starter, Pro Bowls, All-Pro teams and the Hall of Fame.`,
        best.map((p) => card(p, <>Pick {p.o}, {p.tn} · {[p.pb && `${p.pb}× Pro Bowl`, p.ap && `${p.ap}× All-Pro`, p.st && `${p.st} seasons as a starter`].filter(Boolean).join(" · ")}</>)))}
      {steals.length > 0 && section("steals", `Biggest steals of the ${year} draft`,
        "Picked on day two or three, these players' careers beat what their draft slot usually produces by the widest margin.",
        steals.map((p) => card(p, <>{ordinal(p.o)} pick, round {p.r}, {p.tn} · {[p.pb && `${p.pb}× Pro Bowl`, p.ap && `${p.ap}× All-Pro`, p.st && `${p.st} seasons as a starter`].filter(Boolean).join(" · ")}</>)))}
      {qbs.length > 0 && section("qb-class", `${year} QB draft class`,
        `${qbs.length} quarterbacks were drafted in ${year}${qbs[0] ? `, starting with ${qbs[0].n} at pick ${qbs[0].o}` : ""}.`,
        qbs.map((p) => card(p, <>Pick {p.o}, {p.tn}{p.s ? ` · ${p.s}` : ""}</>)))}
    </>
  );
}

function YearStrip({ year, isMobile }) {
  return (
    <nav aria-label="Every NFL Draft" style={{ marginTop: 32 }}>
      <SectionTitle isMobile={isMobile} right={<Link to="/draft/history" style={{ fontSize: 12, fontWeight: 900, color: BLUE, fontFamily: BODY_FONT }}>All drafts ›</Link>}>More NFL drafts</SectionTitle>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {DRAFT_HISTORY_YEARS.map((y) => (
          <Link key={y} to={`/draft/${y}`} aria-current={y === year ? "page" : undefined} style={{ ...chip(y === year, true), textDecoration: "none", padding: "5px 11px" }}>{y}</Link>
        ))}
      </div>
    </nav>
  );
}

// ── /draft ──

export function DraftHistoryHub() {
  const isMobile = useIsMobile();
  const [branding, setBranding] = useState({});
  useEffect(() => { fetchNflBranding().then(setBranding, () => {}); }, []);
  const url = `${SITE}/draft/history`;
  const title = `NFL Draft History: Every Draft Since ${FIRST}`;
  const desc = `Every NFL Draft from ${FIRST} to ${LAST}: every pick, the first overall picks, the best players and steals of each class, and a re-draft simulator for each year.`;
  const crumbs = [{ name: "Home", href: "/" }, { name: "NFL Draft History", href: "/draft/history" }];
  return (
    <MockPageShell isMobile={isMobile} adContent>
      <Helmet>
        <title>{`${title} | We-Draft`}</title>
        <meta name="description" content={desc} />
        <link rel="canonical" href={url} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={desc} />
        <meta property="og:url" content={url} />
        <script type="application/ld+json">{JSON.stringify(breadcrumbLd(crumbs))}</script>
      </Helmet>
      <Breadcrumbs items={crumbs} />
      <MockHero isMobile={isMobile} eyebrow="We-Draft.com" title={title} watermark="DRAFT">
        <p style={heroText(isMobile)}>Every pick of every NFL Draft since {FIRST}, with how each career turned out. Open a year for every pick, its best players and steals, and to re-draft it with hindsight.</p>
      </MockHero>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {INDEX.map((y) => (
          <Link key={y.year} to={`/draft/${y.year}`} style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 16, background: "#fff", borderRadius: 14, boxShadow: CARD_SHADOW, padding: isMobile ? "10px 12px" : "12px 18px", textDecoration: "none", color: INK, fontFamily: BODY_FONT }}>
            <div style={{ fontFamily: FONT, fontSize: isMobile ? 22 : 30, color: BLUE, width: isMobile ? 60 : 84, flexShrink: 0 }}>{y.year}</div>
            <Headshot p={{ e: y.first.e, n: y.first.n }} size={isMobile ? 40 : 48} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: isMobile ? 14 : 16 }}>{y.year} NFL Draft</div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>No. 1: {y.first.n}, {y.first.pos}, {y.first.col}{!isMobile && ` · ${y.location} · ${y.picks} picks`}</div>
              {!isMobile && y.year <= SHOW_BEST_BY && y.best.length > 0 && <div style={{ fontSize: 12, color: "#7a8594", marginTop: 2 }}>Best of the class: {listSentence(y.best)}</div>}
            </div>
            <TeamLogo t={y.first.t} branding={branding} size={isMobile ? 28 : 34} />
          </Link>
        ))}
      </div>
    </MockPageShell>
  );
}
