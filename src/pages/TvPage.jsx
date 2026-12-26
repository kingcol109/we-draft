// src/pages/TvPage.jsx
//
// We-Draft TV (user, 2026-12-26) — replaces /videos. /tv/{slug} plays one
// video big, YouTube's own player (full quality; its ads are YouTube's and
// pay the channel), with:
//   • left: the tagged player's scouting card, top to bottom — profile
//     snapshot, community grade + traits, last season's stats, the Draft
//     Sim's read, his spot on the position board, written evaluations, and
//     Add to Board. That's what YouTube can't do. (Nobody tagged: the left
//     column lists the next videos instead.)
//   • under the video: recommended videos — his others first, then the newest
//   • right: Mediavine's sidebar ad (AdSlot "tv-sidebar", 300×600 sticky —
//     Mediavine has to point a unit at .wd-ad-tv-sidebar before it fills)
// Under 1180px wide the card drops under the video, above the recommendations.
// /tv alone is the directory (components/tv/TvDirectory.jsx): newest
// uploads first, then trending players' videos and the Draft Sim's risers. Picking another is a real page change
// (its own address), so Mediavine counts a page view the normal way — no ad
// refreshes of our own. Nothing of ours plays over YouTube's player (their
// terms), and the route is wd-no-video (ads/bodyClasses.js) so Mediavine's
// floating video player doesn't play over it either.
// The videos and their addresses: utils/tvVideos.mjs. The player data:
// utils/video/holderVideo.js loadHolder (the Holder Videos' data).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { collection, documentId, getDoc, getDocs, doc, query, where } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useAdsState, homageRetired } from "../ads/adRuntime";
import AdSlot from "../ads/AdSlot";
import { BLUE, GOLD, INK, DIM, BG, CARD, LINE, thumbOf, dateText, useWidth, btn, VideoRow, VideoTile } from "../components/tv/tvKit";
import TvDirectory from "../components/tv/TvDirectory";
import { containsProfanity } from "../components/EngagementSection";
import { tvVideosFrom, upNextFor } from "../utils/tvVideos.mjs";
import { loadHolder } from "../utils/video/holderVideo";
import { gradeLook } from "../utils/gradeScale";
import { addPlayerToBoard, boardGradeOf } from "../utils/addToBoard";
import TvLogo from "../assets/WeDraftTV.png";

const NEXT_SECONDS = 8;
const SIDE = 340; // the profile column (wide screens)

// ── YouTube's player (IFrame API, so the end of a video can roll into the next) ──
let ytApi = null;
function loadYtApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") prev(); resolve(window.YT); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    });
  }
  return ytApi;
}

// One player for the page's life; a new video is loaded into it (played if
// the visitor picked it here, cued — waiting for a click — on a fresh landing,
// where browsers block sound autoplay anyway).
function TvPlayer({ video, autoplay, onEnded }) {
  const host = useRef(null);
  const player = useRef(null);
  const ready = useRef(false);
  const shown = useRef("");
  const want = useRef({ id: video.yt, autoplay });
  want.current = { id: video.yt, autoplay };
  const ended = useRef(onEnded);
  ended.current = onEnded;

  useEffect(() => {
    let dead = false;
    loadYtApi().then((YT) => {
      if (dead || !host.current) return;
      const el = document.createElement("div");
      host.current.appendChild(el);
      shown.current = want.current.id;
      player.current = new YT.Player(el, {
        videoId: want.current.id, width: "100%", height: "100%",
        playerVars: { autoplay: want.current.autoplay ? 1 : 0, rel: 0, playsinline: 1, modestbranding: 1 },
        events: {
          onReady: (e) => {
            ready.current = true;
            if (want.current.id !== shown.current) { // changed while it loaded
              shown.current = want.current.id;
              if (want.current.autoplay) e.target.loadVideoById(want.current.id); else e.target.cueVideoById(want.current.id);
            }
          },
          onStateChange: (e) => { if (e.data === 0) ended.current?.(); },
        },
      });
    });
    return () => {
      dead = true;
      try { player.current?.destroy(); } catch { /* already gone */ }
      player.current = null;
      ready.current = false;
    };
  }, []);

  useEffect(() => {
    const p = player.current;
    if (!p || !ready.current || shown.current === video.yt) return;
    shown.current = video.yt;
    if (autoplay) p.loadVideoById(video.yt); else p.cueVideoById(video.yt);
  }, [video.yt, autoplay]);

  return (
    <div ref={host} className="wd-tv-frame" style={{ position: "absolute", inset: 0, background: `#000 center/cover no-repeat url("${thumbOf(video)}")` }} />
  );
}

// The end of a video: the next one starts in a few seconds unless cancelled.
function UpNextOverlay({ next, onGo, onCancel }) {
  const [left, setLeft] = useState(NEXT_SECONDS);
  useEffect(() => {
    if (left <= 0) { onGo(); return undefined; }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onGo]);
  return (
    <div style={{ position: "absolute", inset: 0, background: "rgba(5,10,20,.88)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
      <div style={{ width: "min(420px, 86%)", textAlign: "center", color: INK }}>
        <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: ".14em", color: GOLD, textTransform: "uppercase" }}>Up next in {left}</div>
        <img src={thumbOf(next)} alt="" referrerPolicy="no-referrer" style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 8, margin: "12px 0 10px", border: `2px solid ${GOLD}` }} />
        <div style={{ fontWeight: 900, fontSize: 16, lineHeight: 1.25 }}>{next.title}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 14 }}>
          <button type="button" onClick={onGo} style={btn(GOLD, "#111")}>▶ Play now</button>
          <button type="button" onClick={onCancel} style={btn("transparent", INK, "rgba(255,255,255,.35)")}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── Up Next ──
// grid: tiles under the player; else the thumbnail-left list (a video with
// no player to profile puts it in the left column instead).
function UpNext({ related, latest, current, heading, compact, grid }) {
  const group = (title, list) => list.length > 0 && (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", color: GOLD, padding: "0 6px 6px" }}>{title}</div>
      {grid ? (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 150 : 230}px, 1fr))`, gap: 6 }}>
          {list.map((v) => <VideoTile key={v.id} v={v} />)}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {list.map((v) => <VideoRow key={v.id} v={v} active={v.id === current?.id} compact={compact} />)}
        </div>
      )}
    </div>
  );
  return (
    <nav aria-label="Up next">
      {group(heading, related)}
      {group(related.length ? "More from We-Draft TV" : "Up next", latest)}
    </nav>
  );
}

// ── The scouting card ──
const panelTitle = (t) => <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", color: GOLD, marginBottom: 10 }}>{t}</div>;
const panel = { background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 14, minWidth: 0 };

function GradeChip({ label, big }) {
  if (!label) return null;
  const g = gradeLook(label);
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: big ? 64 : 40, height: big ? 56 : 34, padding: "0 6px",
      borderRadius: 6, background: g.bg, border: `2px solid ${g.border}`, color: "#fff", fontWeight: 900, lineHeight: 1, flex: "none" }}>
      {g.qualifier && <span style={{ fontSize: big ? 9 : 7, letterSpacing: ".06em", opacity: 0.9 }}>{g.qualifier}</span>}
      <span style={{ fontSize: big ? 22 : 14 }}>{g.short}</span>
      <span style={{ fontSize: big ? 9 : 7, letterSpacing: ".06em", opacity: 0.85 }}>{label === "Watchlist" ? "LIST" : "ROUND"}</span>
    </span>
  );
}

// Strength / weakness bars drawn exactly as the player page draws them
// (PlayerProfile.js barPct): the share of his reports naming the trait,
// skewed by ^0.3 so the bars read fuller; no numbers; bars only once he has
// 5+ evaluations (fewer: just the traits).
const BAR_SKEW_EXPONENT = 0.3;
const subHead = (color) => ({ fontSize: 10, fontWeight: 900, letterSpacing: ".12em", textTransform: "uppercase", color, marginBottom: 5 });
const barPct = (share) => Math.pow(share, BAR_SKEW_EXPONENT) * 100;
function TraitBars({ items, color, bars }) {
  return items.map((t) => (
    <div key={t.term} style={{ marginBottom: bars ? 8 : 5 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.term}</div>
      {bars && (
        <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,.08)", marginTop: 3, overflow: "hidden" }}>
          <div style={{ width: `${barPct(t.share ?? t.pct / 100)}%`, height: "100%", borderRadius: 2, background: color }} />
        </div>
      )}
    </div>
  ));
}

function ScoutingCard({ hv, evals, boardGrade, onAdd, adding, narrow, stickyTop = 0 }) {
  const c = hv.community;
  const profile = `/player/${hv.slug || hv.id}`;
  const facts = [hv.facts.height, hv.facts.weight && `${hv.facts.weight} lbs`, hv.facts.age && `${hv.facts.age} yrs`].filter(Boolean);
  const hasTraits = c.strengths.length > 0 || c.weaknesses.length > 0;
  const cols = narrow ? "1fr" : "repeat(auto-fit, minmax(240px, 1fr))";
  return (
    <section aria-label={`${hv.first} ${hv.last} scouting card`} style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "clip", background: "#0e1729" }}>
      {/* Header: who he is + Add to Board — stays put while the card scrolls
          under it (user, 2026-12-26). stickyTop: 0 in the left column (it
          scrolls on its own), under the navbar when the page scrolls it.
          (overflow "clip" above, not "hidden": hidden would trap it.) */}
      <div style={{ position: "sticky", top: stickyTop, zIndex: 2, boxShadow: "0 6px 14px rgba(0,0,0,.35)", background: `linear-gradient(100deg, ${hv.c1} 0%, ${hv.c1} 55%, #0e1729 100%)`, padding: narrow ? 12 : "14px 18px", display: "flex", alignItems: "center", gap: narrow ? 10 : 16, flexWrap: "wrap" }}>
        <div style={{ width: narrow ? 58 : 76, height: narrow ? 58 : 76, borderRadius: "50%", overflow: "hidden", background: "rgba(255,255,255,.12)", border: `3px solid ${hv.c2}`, flex: "none" }}>
          {hv.headshot && <img src={hv.headshot} alt="" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
        </div>
        <div style={{ flex: "1 1 220px", minWidth: 0, color: "#fff" }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: ".14em", textTransform: "uppercase", opacity: 0.85 }}>Scouting card</div>
          <Link to={profile} style={{ color: "#fff", textDecoration: "none" }}>
            <div style={{ fontSize: narrow ? 22 : 28, fontWeight: 900, lineHeight: 1.05, letterSpacing: "-.01em" }}>{hv.first} {hv.last}</div>
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5, fontSize: 13, fontWeight: 800, flexWrap: "wrap" }}>
            {hv.logo && <img src={hv.logo} alt="" referrerPolicy="no-referrer" style={{ height: 20, width: 20, objectFit: "contain" }} />}
            <span>{[hv.pos, hv.school, hv.cls && `${hv.cls} class`].filter(Boolean).join(" · ")}</span>
            {facts.length > 0 && <span style={{ opacity: 0.8 }}>· {facts.join(" · ")}</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {hv.board?.cr && <RankPill label="Class" value={hv.board.cr} />}
          {hv.board?.pr && <RankPill label={hv.pos} value={hv.board.pr} />}
          {boardGrade ? (
            <Link to="/boards" style={btn("rgba(255,255,255,.14)", "#fff", "rgba(255,255,255,.4)")}>✓ On your board</Link>
          ) : (
            <button type="button" onClick={onAdd} disabled={adding || boardGrade === undefined} style={{ ...btn(GOLD, "#111"), opacity: adding ? 0.6 : 1 }}>
              {adding ? "Adding…" : "+ Add to Board"}
            </button>
          )}
        </div>
      </div>

      <div style={{ padding: narrow ? 10 : 14, display: "grid", gridTemplateColumns: cols, gap: 12 }}>
        {/* Community */}
        <div style={panel}>
          {panelTitle("Community grade")}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: hasTraits ? 12 : 0 }}>
            {c.grade ? <GradeChip label={c.grade} big /> : <span style={{ color: DIM, fontWeight: 800, fontSize: 13 }}>No grades yet</span>}
            <div style={{ color: INK, fontSize: 13, fontWeight: 800, lineHeight: 1.35 }}>
              {c.grade && <div>{c.grade}</div>}
              <div style={{ color: DIM }}>{c.count} evaluation{c.count === 1 ? "" : "s"}</div>
            </div>
          </div>
          {c.strengths.length > 0 && <><div style={subHead("#2fbf71")}>Top strengths</div><TraitBars items={c.strengths.slice(0, 3)} color="#16a34a" bars={c.count >= 5} /></>}
          {c.weaknesses.length > 0 && <><div style={{ ...subHead("#e25c5c"), marginTop: 6 }}>Top weaknesses</div><TraitBars items={c.weaknesses.slice(0, 2)} color="#dc2626" bars={c.count >= 5} /></>}
        </div>

        {/* Last season */}
        {hv.stats.length > 0 && (
          <div style={panel}>
            {panelTitle(hv.statsTitle ? hv.statsTitle.toLowerCase().replace(/^\w|\s\w/g, (m) => m.toUpperCase()) : "Stats")}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {hv.stats.map((s) => (
                <div key={s.label} style={{ background: "rgba(255,255,255,.05)", borderRadius: 8, padding: "10px 8px", textAlign: "center" }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#fff", lineHeight: 1 }}>{s.value}</div>
                  <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".1em", textTransform: "uppercase", color: DIM, marginTop: 5 }}>{s.label}</div>
                </div>
              ))}
            </div>
            <Link to={profile} style={{ display: "inline-block", marginTop: 10, color: GOLD, fontWeight: 800, fontSize: 12, textDecoration: "none" }}>Full stats on his page →</Link>
          </div>
        )}

        {/* Draft Sim */}
        {hv.sim && (
          <div style={panel}>
            {panelTitle("The Draft Sim says")}
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, color: INK }}>
              <span style={{ fontSize: 30, fontWeight: 900, color: "#fff", lineHeight: 1 }}>{Math.round(hv.sim.avg)}</span>
              <span style={{ fontSize: 12, fontWeight: 800, color: DIM }}>avg pick · {hv.sim.r1}% go in round 1</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
              {hv.sim.teams.map((t) => (
                <div key={t.abbr} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, color: INK }}>
                  <span style={{ width: 26, height: 26, borderRadius: "50%", background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                    {t.logo && <img src={t.logo} alt="" referrerPolicy="no-referrer" style={{ width: 20, height: 20, objectFit: "contain" }} />}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                  <span style={{ color: GOLD }}>{t.pct}%</span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, color: DIM, fontWeight: 700, marginTop: 8 }}>From {hv.sim.n.toLocaleString()} fan drafts</div>
            <Link to="/draftsim" style={{ ...btn(BLUE, "#fff", GOLD), marginTop: 10, justifyContent: "center", width: "100%", boxSizing: "border-box" }}>Run the Draft Sim</Link>
          </div>
        )}

        {/* Position board */}
        {hv.board && (
          <div style={panel}>
            {panelTitle(`${hv.cls} ${hv.pos} board`)}
            {hv.board.rows.map((r) => (
              <Link key={r.id} to={r.me ? profile : `/player/${r.slug || r.id}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 6px", borderRadius: 6, textDecoration: "none",
                color: r.me ? "#111" : INK, background: r.me ? GOLD : "transparent", fontSize: 13, fontWeight: 800 }}>
                <span style={{ width: 28, fontWeight: 900 }}>#{r.rank}</span>
                <span style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                  {r.logo && <img src={r.logo} alt="" referrerPolicy="no-referrer" style={{ width: 15, height: 15, objectFit: "contain" }} />}
                </span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.first} {r.last}</span>
                {r.cr && <span style={{ fontSize: 11, opacity: 0.7 }}>#{r.cr} overall</span>}
              </Link>
            ))}
            <Link to={`/community/${hv.cls}/${String(hv.pos).toLowerCase()}`} style={{ display: "inline-block", marginTop: 8, color: GOLD, fontWeight: 800, fontSize: 12, textDecoration: "none" }}>Full {hv.pos} board →</Link>
          </div>
        )}

        {/* Evaluations */}
        <div style={{ ...panel, gridColumn: narrow ? undefined : hv.board ? "span 2" : "1 / -1" }}>
          {panelTitle("What scouts are saying")}
          {evals.length === 0 ? (
            <div style={{ color: DIM, fontSize: 13, fontWeight: 700 }}>No written evaluations yet. Be the first.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10 }}>
              {evals.map((e) => (
                <div key={e.uid} style={{ background: "rgba(255,255,255,.04)", borderRadius: 8, padding: 12, display: "flex", gap: 10 }}>
                  {e.grade && <GradeChip label={e.grade} />}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 900, color: "#fff" }}>{e.name}{e.verified ? " ✓" : ""}</div>
                    <div style={{ fontSize: 13, color: INK, lineHeight: 1.45, marginTop: 4, whiteSpace: "pre-line", display: "-webkit-box", WebkitLineClamp: 5, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{e.text}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <Link to={profile} style={btn("transparent", INK, "rgba(255,255,255,.3)")}>Read all {c.count} evaluations</Link>
            <Link to={profile} style={btn(BLUE, "#fff", GOLD)}>Write your own</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function RankPill({ label, value }) {
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minWidth: 50, height: 40, borderRadius: 7,
      background: "rgba(0,0,0,.28)", border: "1px solid rgba(255,255,255,.25)", color: "#fff", lineHeight: 1 }}>
      <span style={{ fontSize: 17, fontWeight: 900 }}>#{value}</span>
      <span style={{ fontSize: 9, fontWeight: 900, letterSpacing: ".08em", textTransform: "uppercase", opacity: 0.8, marginTop: 3 }}>{label}</span>
    </span>
  );
}

// His card's data: loadHolder (grades, board, sim, stats) + the names on a
// couple of clean written evaluations.
const cardCache = new Map();
async function loadCard(p) {
  if (cardCache.has(p.id)) return cardCache.get(p.id);
  const run = (async () => {
    const hv = await loadHolder(p);
    const picks = (hv.community.written || []).filter((e) => !containsProfanity(e.text)).slice(0, 2);
    const users = await Promise.all(picks.map((e) => (e.uid ? getDoc(doc(db, "users", e.uid)).catch(() => null) : null)));
    const evals = picks.map((e, i) => {
      const u = users[i]?.exists?.() ? users[i].data() : {};
      return { ...e, name: u.username || "Anonymous Scout", verified: !!u.verified };
    });
    return { hv, evals };
  })();
  cardCache.set(p.id, run);
  run.catch(() => cardCache.delete(p.id));
  return run;
}

function PlayerCards({ playerIds, narrow, flush }) {
  const { user, login } = useAuth();
  const [players, setPlayers] = useState([]);
  const [active, setActive] = useState(null);
  const [card, setCard] = useState(null);
  const [boardGrade, setBoardGrade] = useState(undefined); // undefined = checking
  const [adding, setAdding] = useState(false);
  const key = playerIds.join(",");

  useEffect(() => {
    let dead = false;
    setPlayers([]); setActive(null); setCard(null);
    const ids = key ? key.split(",").slice(0, 10) : [];
    if (!ids.length) return undefined;
    getDocs(query(collection(db, "players"), where(documentId(), "in", ids))).then((snap) => {
      if (dead) return;
      const byId = {};
      snap.docs.forEach((d) => { byId[d.id] = { id: d.id, ...d.data() }; });
      const list = ids.map((id) => byId[id]).filter(Boolean);
      setPlayers(list);
      setActive(list[0]?.id || null);
    }).catch(() => {});
    return () => { dead = true; };
  }, [key]);

  const p = players.find((x) => x.id === active) || null;
  useEffect(() => {
    let dead = false;
    setCard(null);
    if (!p) return undefined;
    loadCard(p).then((c) => { if (!dead) setCard(c); }).catch(() => {});
    return () => { dead = true; };
  }, [p]);

  useEffect(() => {
    let dead = false;
    setBoardGrade(undefined);
    if (!p) return undefined;
    if (!user) { setBoardGrade(null); return undefined; }
    boardGradeOf(user.uid, p.id).then((g) => { if (!dead) setBoardGrade(g); });
    return () => { dead = true; };
  }, [p, user]);

  const onAdd = async () => {
    if (!user) { login(); return; }
    if (!p || adding || boardGrade) return;
    setAdding(true);
    try { setBoardGrade(await addPlayerToBoard(user, p)); }
    catch (e) { console.error("Add to board:", e); alert("Couldn't add him. Try again."); }
    finally { setAdding(false); }
  };

  if (!playerIds.length) return null;
  return (
    <div style={{ marginTop: flush ? 0 : 18 }}>
      {players.length > 1 && (
        <div role="tablist" style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          {players.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={x.id === active} onClick={() => setActive(x.id)}
              style={btn(x.id === active ? GOLD : "transparent", x.id === active ? "#111" : INK, x.id === active ? GOLD : "rgba(255,255,255,.3)")}>
              {x.First} {x.Last}
            </button>
          ))}
        </div>
      )}
      {card && card.hv.id === active ? (
        <ScoutingCard hv={card.hv} evals={card.evals} boardGrade={boardGrade} onAdd={onAdd} adding={adding} narrow={narrow} stickyTop={flush ? 0 : "var(--wd-nav-offset, 66px)"} />
      ) : (
        <div style={{ height: 180, borderRadius: 12, border: `1px solid ${LINE}`, background: "#0e1729", display: "flex", alignItems: "center", justifyContent: "center", color: DIM, fontWeight: 800, fontSize: 13 }}>
          Loading the scouting card…
        </div>
      )}
    </div>
  );
}

let videosOnce = null;
const TV_TITLE = "All-22 NFL Draft Film Breakdowns | We-Draft.com";
const TV_DESCRIPTION = "All-22 film breakdowns of the top NFL Draft prospects, with each player's scouting card, community grade and Draft Sim projection beside the film.";

export default function TvPage() {
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const width = useWidth();
  const ads = useAdsState();
  const [videos, setVideos] = useState(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    window.prerenderReady = false;
    const t = setTimeout(() => { window.prerenderReady = true; }, 8000);
    // Once a visit: /tv and /tv/{slug} are separate routes (the page mounts
    // again between them), the list doesn't need reading again.
    if (!videosOnce) videosOnce = getDocs(collection(db, "videos")).then((snap) => tvVideosFrom(snap.docs.map((d) => ({ id: d.id, data: d.data() }))));
    videosOnce.then(setVideos).catch((e) => { console.error("TV videos:", e); videosOnce = null; setVideos([]); });
    return () => clearTimeout(t);
  }, []);

  const current = useMemo(() => {
    if (!videos) return null;
    if (!slug) return null; // /tv: the directory (components/tv/TvDirectory.jsx)
    return videos.find((v) => v.slug === slug) || videos.find((v) => v.id === slug) || null;
  }, [videos, slug]);
  const { related, latest } = useMemo(() => upNextFor(current, videos || []), [current, videos]);
  const next = related[0] || latest[0] || null;
  const autoplay = !!location.state?.autoplay;

  useEffect(() => { setEnded(false); window.scrollTo(0, 0); }, [current?.id]);
  useEffect(() => { if (videos) window.prerenderReady = true; }, [videos]);

  const goNext = useCallback(() => { if (next) navigate(`/tv/${next.slug}`, { state: { autoplay: true } }); }, [next, navigate]);
  const onEnded = useCallback(() => { if (next) setEnded(true); }, [next]);

  // wide: his profile | video (recommended under it) | ad rail. Narrower:
  // the profile drops under the video, above the recommended videos.
  const wide = width >= 1180;
  const mid = width >= 900 && !wide;
  const narrow = width < 900;
  const adCol = !narrow && homageRetired() && (ads.live || ads.mount || ads.preview);
  const adColHidden = adCol && ads.hold && !ads.preview;
  const adShown = adCol && !adColHidden;

  const home = !slug;
  const cols = home ? `minmax(0, 1fr)${adShown ? " 300px" : ""}` : wide ? `${SIDE}px minmax(0, 1fr)${adShown ? " 300px" : ""}` : mid ? `minmax(0, 1fr)${adShown ? " 300px" : ""}` : "minmax(0, 1fr)";
  const canonical = `https://we-draft.com/tv${current ? `/${current.slug}` : ""}`;
  // Search (user, 2026-12-26): /tv is the page that's indexed (its title the
  // user's). A video's own page isn't — the same video is on YouTube, which
  // wins that search, and its scouting card repeats his player page — so it's
  // noindex, follow (its links still count), out of the sitemap, no video
  // schema; it keeps its share tags (title, description, thumbnail).
  const title = home ? TV_TITLE : current ? `${current.title} | We-Draft TV` : "We-Draft TV | We-Draft.com";
  const description = home ? TV_DESCRIPTION
    : current ? `Watch ${current.title} on We-Draft TV, with the scouting card beside it: community grades, the Draft Sim's read, stats and evaluations.`
      : TV_DESCRIPTION;
  const shareImage = current ? thumbOf(current) : home && videos?.[0] ? thumbOf(videos[0]) : "";

  const hasPlayers = !!current?.playerIds.length;
  // A video with nobody tagged (a ranking, a recruiting video): no profile,
  // so on wide screens the left column lists the next videos instead.
  const listLeft = wide && !hasPlayers;
  const upNext = (grid) => current && <UpNext related={related} latest={latest} current={current} heading="Related" compact={narrow} grid={grid} />;

  return (
    <div className="wd-tv-page" style={{ background: BG, minHeight: "100vh", color: INK }}>
      {/* The dark page runs right up to the navbar: .wd-main's top padding
          (index.css) is a white strip above it otherwise. */}
      <style>{`.wd-main:has(.wd-tv-page) { padding-top: 0 !important; }
.wd-tv-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.wd-tv-row:hover { background: rgba(255,255,255,.06) !important; }
.wd-tv-scroll { overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(246,162,29,.55) rgba(255,255,255,.04); }
.wd-tv-scroll::-webkit-scrollbar { width: 8px; }
.wd-tv-scroll::-webkit-scrollbar-track { background: rgba(255,255,255,.04); border-radius: 8px; }
.wd-tv-scroll::-webkit-scrollbar-thumb { background: rgba(246,162,29,.55); border-radius: 8px; }
.wd-tv-scroll::-webkit-scrollbar-thumb:hover { background: #f6a21d; }
.wd-tv-feature:hover .wd-tv-play { transform: translate(-50%,-50%) scale(1.08) !important; }`}</style>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={canonical} />
        <meta name="robots" content={home ? "index, follow" : "noindex, follow"} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={canonical} />
        <meta property="og:type" content={current ? "video.other" : "website"} />
        <meta property="og:site_name" content="We-Draft.com" />
        {shareImage && <meta property="og:image" content={shareImage} />}
        <meta name="twitter:card" content="summary_large_image" />
        {home && (
          <script type="application/ld+json">{JSON.stringify({
            "@context": "https://schema.org", "@type": "CollectionPage",
            name: TV_TITLE, description: TV_DESCRIPTION, url: "https://we-draft.com/tv",
            isPartOf: { "@type": "WebSite", name: "We-Draft.com", url: "https://we-draft.com/" },
            breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: "https://we-draft.com/" },
              { "@type": "ListItem", position: 2, name: "We-Draft TV", item: "https://we-draft.com/tv" },
            ] },
          })}</script>
        )}
      </Helmet>

      <div className="wd-content" style={{ maxWidth: adShown ? 1968 : 1648, margin: "0 auto", padding: narrow ? "10px 0 40px" : "16px 24px 60px", display: "grid", gridTemplateColumns: cols, gap: 20, alignItems: "start" }}>
        {wide && !home && (
          // Pinned under the navbar and scrolled on its own (user, 2026-12-26):
          // the wheel over it moves the card, not the page (wd-tv-scroll:
          // overscroll-behavior contain + the TV scrollbar).
          <aside className="wd-tv-scroll" style={{ minWidth: 0, position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 12px)",
            maxHeight: "calc(100vh - var(--wd-nav-offset, 66px) - var(--wd-anchor, 0px) - 24px)", overflowY: "auto", paddingRight: 6 }}>
            <Link to="/tv" aria-label="We-Draft TV" style={{ display: "block", padding: "2px 2px 14px" }}>
              <img src={TvLogo} alt="We-Draft TV" style={{ height: 34, width: "auto", maxWidth: "100%", display: "block" }} />
            </Link>
            {current && (listLeft ? upNext(false) : <PlayerCards playerIds={current.playerIds} narrow flush />)}
          </aside>
        )}

        <main style={{ minWidth: 0 }}>
          {home && videos !== null ? (
            <TvDirectory videos={videos} narrow={narrow} />
          ) : videos === null ? (
            <div style={{ aspectRatio: "16 / 9", background: "#000", borderRadius: narrow ? 0 : 12 }} />
          ) : !current ? (
            <div style={{ padding: 60, textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: "#fff" }}>{videos.length ? "That video isn't here." : "No videos yet."}</div>
              {videos.length > 0 && <Link to="/tv" style={{ ...btn(GOLD, "#111"), marginTop: 16 }}>Watch the latest</Link>}
            </div>
          ) : (
            <>
              {!wide && (
                <Link to="/tv" aria-label="We-Draft TV" style={{ display: "block", padding: narrow ? "2px 12px 10px" : "0 2px 12px" }}>
                  <img src={TvLogo} alt="We-Draft TV" style={{ height: narrow ? 24 : 30, width: "auto", display: "block" }} />
                </Link>
              )}
              <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: narrow ? 0 : 12, overflow: "hidden", boxShadow: "0 18px 50px rgba(0,0,0,.45)" }}>
                <TvPlayer video={current} autoplay={autoplay} onEnded={onEnded} />
                {ended && next && <UpNextOverlay key={current.id} next={next} onGo={goNext} onCancel={() => setEnded(false)} />}
              </div>
              <div style={{ padding: narrow ? "12px 12px 0" : "16px 2px 0" }}>
                <h1 style={{ margin: 0, fontSize: narrow ? 20 : 28, fontWeight: 900, color: "#fff", lineHeight: 1.15, letterSpacing: "-.01em" }}>{current.title}</h1>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, flexWrap: "wrap", fontSize: 12, fontWeight: 800, color: DIM }}>
                  <span>{dateText(current.date)}</span>
                  {current.tags.map((t) => <span key={t} style={{ padding: "2px 8px", borderRadius: 999, border: `1px solid ${LINE}`, color: INK }}>{t}</span>)}
                  <a href={`https://www.youtube.com/watch?v=${current.yt}`} target="_blank" rel="noopener noreferrer" style={{ marginLeft: "auto", color: DIM, textDecoration: "none" }}>Open on YouTube ↗</a>
                </div>
                {!wide && <PlayerCards playerIds={current.playerIds} narrow={narrow} />}
                {!listLeft && (
                  <div style={{ marginTop: 24 }}>
                    {upNext(true)}
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {adCol && (
          <aside style={{ alignSelf: "stretch", ...(adColHidden ? { display: "none" } : null) }}>
            <AdSlot name="tv-sidebar" size="sidebar" sticky style={{ top: "calc(var(--wd-nav-offset, 66px) + 14px)" }} />
          </aside>
        )}
      </div>
    </div>
  );
}
