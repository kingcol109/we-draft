// src/hoops/HoopsBoard.jsx — /hoops/board/{year}/{position} and, with
// `mine`, /hoops/my-board: the players you've graded, in your own order.
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { myBoardOrder, saveMyBoard, useHoops } from "./lib/data";
import { CLASSES, GRADES, GRADE_SCALE, GROUPS, GROUP_NAMES, MAIN_CLASS, POSITIONS, heightText, matchesPosition } from "./lib/constants";
import { orderPlayers } from "./lib/board";
import { Banner, Empty, GradeBadge, HEAD, Notice, Page, PlayerLink, PosTag, PositionFilter, PotentialBadge, SchoolLogo, SortableList, useIsMobile } from "./kit";

const last = Number.MAX_SAFE_INTEGER;
const SORTS = {
  rank: (p) => p.rank, name: (p) => `${p.Last} ${p.First}`.toLowerCase(), mine: (p) => GRADE_SCALE[p.mine?.grade] ?? last,
  comm: (p) => p.com.avg ?? last, pot: (p) => p.com.pot ?? last, ht: (p) => -(p.Height || 0), wt: (p) => -(p.Weight || 0),
};

export default function HoopsBoard({ mine = false }) {
  const { year = MAIN_CLASS, pos = "" } = useParams();
  if (!CLASSES.includes(year)) return <Navigate to={mine ? "/hoops/my-board" : `/hoops/board/${MAIN_CLASS}`} replace />;
  return mine ? <MyBoard key={year} year={year} /> : <Board year={year} pos={pos.toUpperCase()} />;
}
const Years = ({ year, base }) => (
  <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 10 }}>
    {CLASSES.map((y) => <Link key={y} to={`${base}/${y}`} className={`hp-pill${y === year ? " on" : ""}`} aria-current={y === year ? "page" : undefined}>{y}</Link>)}
  </div>
);

function Board({ year, pos }) {
  const { boardFor, evalsByPlayer, uid, boards } = useHoops();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("");
  const [origin, setOrigin] = useState("");
  const [sort, setSort] = useState("rank");
  const filter = GROUPS.includes(pos) || POSITIONS.includes(pos) ? pos : "";
  const board = useMemo(() => boardFor(year).map((p) => ({ ...p, mine: (evalsByPlayer[p.id] || []).find((e) => e.uid === uid) })), [boardFor, year, evalsByPlayer, uid]);
  const inPosition = board.filter((p) => matchesPosition(p, filter));
  const rows = inPosition.map((p, i) => ({ ...p, filterRank: i + 1 }))
    .filter((p) => (!q || `${p.First} ${p.Last} ${p.School || ""}`.toLowerCase().includes(q.toLowerCase())) && (!grade || p.com.grade === grade) && (!origin || (origin === "intl") === !!p.International))
    .sort((a, b) => { const [x, y] = [SORTS[sort](a), SORTS[sort](b)]; return x < y ? -1 : x > y ? 1 : a.rank - b.rank; });
  const handOrdered = !!boards[year]?.order?.length;
  const head = (key, label, width, align = "center") => (
    <button type="button" key={key} onClick={() => setSort(key)} aria-pressed={sort === key} style={{ width, flexShrink: 0, textAlign: align, background: "none", border: 0, cursor: "pointer", padding: 0, font: `900 11px ${HEAD}`, letterSpacing: ".08em", color: sort === key ? "#c24e0f" : "#5b6b84" }}>{label}</button>
  );
  return (
    <Page>
      <Banner title={`${year} NBA Draft`} accent={filter ? GROUP_NAMES[filter] || `${filter}s` : "Prospects"} sub={handOrdered ? "Ranked by We-Draft Hoops, with community grades" : "Ranked by community grade"} />
      <Years year={year} base="/hoops/board" />
      <PositionFilter value={filter} onChange={(v) => navigate(`/hoops/board/${year}${v ? `/${v.toLowerCase()}` : ""}`, { replace: true })} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", margin: "12px 0" }}>
        <input className="hp-input" style={{ maxWidth: 260 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or school" aria-label="Search player or school" />
        <select className="hp-input" style={{ width: "auto" }} value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Community grade"><option value="">Any grade</option>{[...GRADES, "Watchlist"].map((g) => <option key={g}>{g}</option>)}</select>
        <select className="hp-input" style={{ width: "auto" }} value={origin} onChange={(e) => setOrigin(e.target.value)} aria-label="College or international"><option value="">Everyone</option><option value="college">College</option><option value="intl">International</option></select>
        {mobile && <select className="hp-input" style={{ width: "auto" }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by"><option value="rank">Sort: rank</option><option value="comm">Sort: grade</option><option value="pot">Sort: potential</option><option value="mine">Sort: my grade</option><option value="ht">Sort: height</option><option value="name">Sort: name</option></select>}
      </div>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{year} Draft Class</h2><span style={{ fontSize: 12 }}>{rows.length} {rows.length === 1 ? "player" : "players"}</span></div>
        {!!rows.length && !mobile && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", background: "var(--soft)", borderBottom: "1px solid var(--line)" }}>
            {head("rank", "Rank", 88, "left")}<span style={{ width: 60 }} /><span style={{ width: 34 }} />{head("name", "Player", "auto", "left")}<span style={{ flex: 1 }} />
            {head("mine", "My grade", 76)}{head("comm", "Comm grade", 90)}{head("pot", "Potential", 80)}{head("ht", "Ht", 58)}{head("wt", "Wt", 44)}
          </div>
        )}
        {rows.map((p) => (
          <div key={p.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: mobile ? 8 : 12, padding: mobile ? "10px 12px" : "9px 16px" }}>
            <Ranks p={p} filter={filter} mobile={mobile} />
            {!mobile && <span style={{ width: 60, textAlign: "center" }}><PosTag p={p} /></span>}
            <SchoolLogo p={p} size={mobile ? 28 : 34} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <PlayerLink p={p} style={{ fontSize: mobile ? 15 : 20, lineHeight: 1.2 }} />
              <span style={{ display: "block", fontSize: 12, color: "#5b6b84", marginTop: 2 }}>{mobile ? `${p.Positions?.join("/") || p.PosGroup || ""} · ${heightText(p.Height)} · ` : ""}{p.School}{p.International && p.Country ? ` · ${p.Country}` : ""}</span>
            </span>
            {!mobile && <span style={{ width: 76, textAlign: "center" }}>{p.mine?.grade ? <GradeBadge grade={p.mine.grade} /> : <Link to={`/hoops/player/${p.Slug}#evaluate`} aria-label={`Grade ${p.First} ${p.Last}`} style={{ display: "inline-flex", width: 66, height: 50, boxSizing: "border-box", alignItems: "center", justifyContent: "center", border: "1px solid var(--line)", borderRadius: 10, color: "#0055a5", font: `900 18px ${HEAD}`, textDecoration: "none" }}>+</Link>}</span>}
            <span style={{ width: mobile ? "auto" : 90, textAlign: "center" }}><GradeBadge grade={p.com.grade} size={mobile ? "sm" : "md"} /></span>
            <span style={{ width: mobile ? "auto" : 80, textAlign: "center" }}><PotentialBadge potential={p.com.potential} size={mobile ? "sm" : "md"} /></span>
            {!mobile && <><b style={{ width: 58, textAlign: "center" }}>{heightText(p.Height)}</b><b style={{ width: 44, textAlign: "center" }}>{p.Weight || "—"}</b></>}
          </div>
        ))}
        {!rows.length && (board.length ? <Empty title="No players match">Try a different position, grade or search.</Empty>
          : <Empty title={`No ${year} players yet`}>Add them from <Link to="/hoops/admin/add">Admin → Add Players</Link>.</Empty>)}
      </section>
    </Page>
  );
}
const chip = { display: "inline-flex", alignItems: "center", justifyContent: "center", height: 24, borderRadius: 5, font: "900 12px Arial, sans-serif" };
const Ranks = ({ p, filter, mobile }) => (
  <span style={{ display: "flex", gap: 6, width: mobile ? "auto" : 88, flexShrink: 0 }}>
    <span title="Class rank" style={{ ...chip, width: mobile ? 34 : 40, background: "#0055a5", color: "#fff" }}>#{p.rank}</span>
    {!mobile && (filter || p.posRank) && <span title={filter ? `Rank among ${GROUP_NAMES[filter] || `${filter}s`}` : "Position group rank"} style={{ ...chip, width: 40, background: "#fff1e8", color: "#9a3d0a", border: "1.5px solid #ff7e00", boxSizing: "border-box" }}>#{filter ? p.filterRank : p.posRank}</span>}
  </span>
);

function MyBoard({ year }) {
  const { boardFor, evalsByPlayer, uid } = useHoops();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { myBoardOrder(uid, year).then(setOrder).catch(() => { setOrder([]); setError("Your saved order didn't load. Reload before reordering."); }); }, [uid, year]);
  const list = useMemo(() => {
    const graded = boardFor(year).map((p) => ({ ...p, mine: (evalsByPlayer[p.id] || []).find((e) => e.uid === uid) })).filter((p) => p.mine);
    // Same ordering rules as the class board, on your own grades.
    return orderPlayers(graded.map((p) => ({ ...p, official: p.com, com: { avg: GRADE_SCALE[p.mine.grade] ?? null, pot: null } })), order);
  }, [boardFor, year, evalsByPlayer, uid, order]);
  const save = (ids) => {
    const before = order;
    setOrder(ids); setError("");
    saveMyBoard(uid, year, ids).catch(() => { setOrder(before); setError("That move didn't save. Try again."); });
  };
  return (
    <Page max={860}>
      <Banner title="My" accent="Board" sub="Everyone you've graded, best grade first. Drag a player or type a number to set your own order." />
      <Years year={year} base="/hoops/my-board" />
      <Notice>{error}</Notice>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>{year} Draft Class</h2>{!!order?.length && <button type="button" onClick={() => save([])} style={{ background: "none", border: 0, color: "#fff", textDecoration: "underline", cursor: "pointer", fontWeight: 700 }}>Back to grade order</button>}</div>
        {list.length ? <SortableList items={list} onOrder={save} label="player" render={(p) => (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <SchoolLogo p={p} size={28} /><span style={{ flex: 1, minWidth: 0 }}><PlayerLink p={p} style={{ fontSize: 16 }} /><span style={{ display: "block", fontSize: 12, color: "#5b6b84" }}>{p.Positions?.join("/") || p.PosGroup} · {p.School}</span></span>
            <GradeBadge grade={p.mine.grade} size="sm" /><PotentialBadge potential={p.mine.potential} size="sm" />
          </div>
        )} /> : <Empty title="Nobody graded yet">Open a player from the <Link to={`/hoops/board/${year}`}>{year} board</Link> and save an evaluation.</Empty>}
      </section>
    </Page>
  );
}
