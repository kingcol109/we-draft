// src/pages/TalkPage.jsx
//
// /talk — We-Draft.com's boards (under Draft in the nav). /talk is
// everything; /talk/players every player thread (the same posts as each
// player page's Talk tab); /talk/{topic} a topic board; /talk/{abbr} an NFL
// team's board. Feeds, votes and posting: components/talk/TalkFeed.jsx;
// boards and data: utils/talk.js. Signed in to post; posts aren't indexed
// (noindex) while moderation is new.
//
// Desktop: boards on the left, the feed, and a right rail (about this board,
// guidelines, every NFL team's board by division). Phones: a board strip
// and a team logo strip above the feed.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import TalkFeed from "../components/talk/TalkFeed";
import BoardIcon from "../components/talk/BoardIcon";
import { useAvatarCatalog } from "../components/UserAvatar";
import { NFL_DIVISIONS } from "../components/NFLTeamRail";
import { TOPIC_BOARDS, ALL_BOARD, PLAYERS_BOARD, boardFromSlug } from "../utils/talk";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const INK = "#0f172a";
const MUTED = "#64748b";
const LINE = "#e6ebf2";
const card = { background: "#fff", border: `1px solid ${LINE}`, borderRadius: 16, boxShadow: "0 1px 2px rgba(15,23,42,0.04), 0 4px 14px rgba(15,23,42,0.05)" };

const PAGE_CSS = `
.wd-talk-nav a { transition: background .15s ease, color .15s ease; }
.wd-talk-nav a:hover { background: #f1f5f9; }
.wd-talk-team { transition: transform .15s ease, box-shadow .15s ease; }
.wd-talk-team:hover { transform: translateY(-2px); box-shadow: 0 6px 14px rgba(15,23,42,0.12); }
.wd-talk-strip::-webkit-scrollbar { display: none; }
`;

const MAIN_BOARDS = [
  { slug: "", icon: "all", name: "All", accent: ALL_BOARD.accent },
  { slug: "players", icon: "players", name: "Player Threads", accent: PLAYERS_BOARD.accent },
  ...TOPIC_BOARDS.map((b) => ({ slug: b.id, icon: b.id, name: b.name, accent: b.accent })),
];

function useIsMobile() {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.innerWidth < 1000);
  useEffect(() => {
    const h = () => setM(window.innerWidth < 1000);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return m;
}

const GUIDELINES = [
  "Argue the take, not the person.",
  "No slurs, harassment or spam — it gets removed.",
  "See something bad? Hit Report and we'll look.",
];

export default function TalkPage() {
  const { board: slug } = useParams();
  const isMobile = useIsMobile();
  const cat = useAvatarCatalog(true);
  const nflName = (a) => { const t = cat?.nfl?.[a]; return t ? `${t.City || ""} ${t.Team || ""}`.trim() : a; };
  const board = boardFromSlug(slug, nflName);
  const [sort, setSort] = useState("hot");
  const [compose, setCompose] = useState(0);
  useEffect(() => { window.scrollTo(0, 0); }, [slug]);
  const src = useMemo(() => (board ? { kind: board.kind, id: board.id, name: board.name } : null), [board?.kind, board?.id, board?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const team = board?.kind === "nfl" ? cat?.nfl?.[board.abbr] : null;
  const accent = team?.Color1 || board?.accent || BLUE;
  const cur = slug ? String(slug).toLowerCase() : "";
  const canPost = board && board.kind !== "players";

  // ── Header ──
  const headIcon = team ? (
    <img src={team.LogoDark || team.Logo1} alt="" style={{ width: "78%", height: "78%", objectFit: "contain" }} />
  ) : <BoardIcon name={board ? (board.kind === "players" ? "players" : board.kind === "all" ? "all" : board.id) : "general"} size={isMobile ? 26 : 34} strokeWidth={2.2} />;
  const header = (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, color: "#fff", padding: isMobile ? "18px 16px" : "26px 28px",
      background: team ? `linear-gradient(115deg, ${team.Color1} 0%, ${team.Color1} 52%, ${team.Color2 || "#0b1220"} 140%)`
        : `radial-gradient(120% 140% at 100% 0%, ${accent}cc 0%, transparent 55%), linear-gradient(120deg, #061a36 0%, #0a2b57 55%, #0055a5 100%)`,
      boxShadow: "0 14px 34px rgba(6,26,54,0.22)" }}>
      {/* soft diagonal texture */}
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, opacity: 0.07, backgroundImage: "repeating-linear-gradient(135deg, #fff 0 2px, transparent 2px 14px)" }} />
      <div aria-hidden="true" style={{ position: "absolute", right: isMobile ? -14 : 10, bottom: isMobile ? -22 : -34, fontSize: isMobile ? 84 : 150, fontWeight: 900, fontStyle: "italic",
        letterSpacing: "-0.04em", color: "rgba(255,255,255,0.07)", lineHeight: 1, pointerEvents: "none" }}>TALK</div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: isMobile ? 12 : 18 }}>
        <div style={{ width: isMobile ? 52 : 72, height: isMobile ? 52 : 72, borderRadius: isMobile ? 16 : 20, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
          background: team ? "rgba(255,255,255,0.12)" : accent, border: "2px solid rgba(255,255,255,0.35)", boxShadow: "0 6px 18px rgba(0,0,0,0.25)" }}>
          {headIcon}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: GOLD, fontWeight: 900, fontSize: isMobile ? 10.5 : 11.5, letterSpacing: "0.2em" }}>WE-DRAFT.COM TALK</div>
          <h1 style={{ margin: "2px 0 0", fontWeight: 900, fontSize: isMobile ? 25 : 36, lineHeight: 1.05, textTransform: "uppercase", letterSpacing: "-0.01em" }}>
            {board ? board.name : "Board not found"}
          </h1>
          <div style={{ fontFamily: "Arial, sans-serif", fontWeight: 700, fontSize: isMobile ? 13 : 14.5, color: "rgba(255,255,255,0.82)", marginTop: 5, maxWidth: 560 }}>
            {!board ? "" : board.kind === "nfl" ? `${board.name} fans, draft talk and what they should do next.` : board.blurb}
          </div>
        </div>
        {!isMobile && canPost && (
          <button type="button" onClick={() => setCompose((n) => n + 1)}
            style={{ display: "inline-flex", alignItems: "center", gap: 8, background: GOLD, color: "#0b2545", border: "none", borderRadius: 999, padding: "12px 20px",
              fontWeight: 900, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit", boxShadow: "0 6px 16px rgba(0,0,0,0.25)" }}>
            <BoardIcon name="pen" size={16} strokeWidth={2.4} /> New Post
          </button>
        )}
      </div>
    </div>
  );

  // ── Boards (left on desktop, a strip on phones) ──
  const boardLink = (b) => {
    const on = cur === b.slug;
    return (
      <Link key={b.slug || "all"} to={b.slug ? `/talk/${b.slug}` : "/talk"} aria-current={on ? "page" : undefined}
        style={isMobile ? {
          display: "inline-flex", alignItems: "center", gap: 7, flexShrink: 0, textDecoration: "none", whiteSpace: "nowrap", padding: "7px 13px 7px 8px", borderRadius: 999,
          fontWeight: 900, fontSize: 12.5, background: on ? b.accent : "#fff", color: on ? "#fff" : INK, border: `1px solid ${on ? b.accent : LINE}`,
        } : {
          display: "flex", alignItems: "center", gap: 10, textDecoration: "none", padding: "8px 10px", borderRadius: 12, fontWeight: 900, fontSize: 13.5,
          color: on ? INK : "#334155", background: on ? `${b.accent}14` : "transparent", boxShadow: on ? `inset 3px 0 0 ${b.accent}` : "none",
        }}>
        <span style={{ width: isMobile ? 22 : 30, height: isMobile ? 22 : 30, borderRadius: isMobile ? "50%" : 9, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
          background: on && isMobile ? "rgba(255,255,255,0.22)" : `${b.accent}${on ? "" : "18"}`, color: on ? "#fff" : b.accent }}>
          <BoardIcon name={b.icon} size={isMobile ? 13 : 16} strokeWidth={2.3} />
        </span>
        {b.name}
      </Link>
    );
  };

  // ── NFL teams ──
  const teamTile = (a, size = 40) => {
    const t = cat?.nfl?.[a];
    const on = cur === a.toLowerCase();
    return (
      <Link key={a} to={`/talk/${a.toLowerCase()}`} title={nflName(a)} className="wd-talk-team"
        style={{ width: size, height: size, borderRadius: size < 32 ? 9 : 12, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          background: on ? t?.Color1 || BLUE : "#f8fafc", border: `1.5px solid ${on ? t?.Color1 || BLUE : LINE}` }}>
        {t && <img src={on ? t.LogoDark || t.Logo1 : t.Logo1} alt={nflName(a)} style={{ width: "70%", height: "70%", objectFit: "contain" }} />}
      </Link>
    );
  };
  const teamsCard = (
    <div style={{ ...card, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ color: BLUE }}><BoardIcon name="nfl" size={16} /></span>
        <div style={{ fontWeight: 900, fontSize: 13, color: INK, letterSpacing: "0.04em", textTransform: "uppercase" }}>NFL Team Boards</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 12px" }}>
        {NFL_DIVISIONS.map(([div, abbrs]) => (
          <div key={div}>
            <div style={{ fontSize: 10, fontWeight: 900, color: "#94a3b8", letterSpacing: "0.12em", marginBottom: 5 }}>{div.toUpperCase()}</div>
            <div style={{ display: "flex", gap: 4 }}>{abbrs.map((a) => teamTile(a, 27))}</div>
          </div>
        ))}
      </div>
    </div>
  );

  const aboutCard = board && (
    <div style={{ ...card, overflow: "hidden" }}>
      <div style={{ height: 6, background: team ? `linear-gradient(90deg, ${team.Color1}, ${team.Color2 || team.Color1})` : `linear-gradient(90deg, ${accent}, ${GOLD})` }} />
      <div style={{ padding: 14 }}>
        <div style={{ fontWeight: 900, fontSize: 13, color: INK, letterSpacing: "0.04em", textTransform: "uppercase" }}>About {board.kind === "all" ? "Talk" : "this board"}</div>
        <div style={{ fontFamily: "Arial, sans-serif", fontSize: 13.5, color: "#334155", lineHeight: 1.5, marginTop: 6 }}>
          {board.kind === "nfl" ? `Talk ${board.name} — needs, targets, mocks and the draft.` : board.blurb}
        </div>
        {board.kind === "nfl" && (
          <Link to={`/nfl/${board.abbr.toLowerCase()}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 10, fontWeight: 900, fontSize: 12.5, color: accent, textDecoration: "none" }}>
            {board.name} team page →
          </Link>
        )}
        {canPost && (
          <button type="button" onClick={() => { setCompose((n) => n + 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            style={{ width: "100%", marginTop: 12, background: accent, color: "#fff", border: "none", borderRadius: 999, padding: "10px", fontWeight: 900, fontSize: 12.5,
              letterSpacing: "0.06em", textTransform: "uppercase", cursor: "pointer", fontFamily: "inherit" }}>
            Create a Post
          </button>
        )}
      </div>
    </div>
  );
  const rulesCard = (
    <div style={{ ...card, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ color: "#15803d" }}><BoardIcon name="shield" size={16} /></span>
        <div style={{ fontWeight: 900, fontSize: 13, color: INK, letterSpacing: "0.04em", textTransform: "uppercase" }}>Keep it clean</div>
      </div>
      <ol style={{ margin: "8px 0 0", paddingLeft: 18, fontFamily: "Arial, sans-serif", fontSize: 13, color: "#334155", lineHeight: 1.55 }}>
        {GUIDELINES.map((g) => <li key={g}>{g}</li>)}
      </ol>
    </div>
  );

  const title = board ? (board.kind === "all" ? "Talk — We-Draft.com" : `${board.name} — Talk — We-Draft.com`) : "Talk — We-Draft.com";
  const feed = board ? (
    <TalkFeed key={`${board.kind}:${board.id}`} src={src} color={accent} isMobile={isMobile} sort={sort} onSort={setSort} composeSignal={compose}
      emptyText={board.kind === "players" ? "No player posts yet — head to any prospect's Talk tab." : "Be the first to post on this board."} />
  ) : (
    <div style={{ ...card, padding: 28, textAlign: "center", fontWeight: 800, color: MUTED }}>
      That board doesn&apos;t exist. <Link to="/talk" style={{ color: BLUE }}>Back to Talk</Link>
    </div>
  );

  return (
    <div style={{ background: "linear-gradient(180deg, #eef3f9 0%, #f6f8fb 320px)", minHeight: "70vh" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: isMobile ? "12px 12px 70px" : "24px 20px 70px", fontFamily: "'Arial Black', Arial, sans-serif" }}>
        <Helmet>
          <title>{title}</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <style>{PAGE_CSS}</style>
        {header}
        {isMobile ? (
          <>
            <div className="wd-talk-strip" style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", margin: "12px -12px 0", padding: "0 12px 2px" }}>
              {MAIN_BOARDS.map(boardLink)}
            </div>
            <div className="wd-talk-strip" style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", margin: "8px -12px 12px", padding: "2px 12px 4px" }}>
              {NFL_DIVISIONS.flatMap(([, abbrs]) => abbrs).map((a) => teamTile(a, 38))}
            </div>
            {feed}
          </>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "220px minmax(0, 1fr) 290px", gap: 20, marginTop: 20, alignItems: "start" }}>
            <nav aria-label="Boards" className="wd-talk-nav" style={{ ...card, position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)", padding: 8 }}>
              <div style={{ fontSize: 10.5, fontWeight: 900, color: "#94a3b8", letterSpacing: "0.16em", padding: "6px 10px 6px" }}>BOARDS</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>{MAIN_BOARDS.map(boardLink)}</div>
            </nav>
            <main style={{ minWidth: 0 }}>{feed}</main>
            <aside style={{ display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: "calc(var(--wd-nav-offset, 66px) + 14px)" }}>
              {aboutCard}
              {teamsCard}
              {rulesCard}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
