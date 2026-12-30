// src/hoops/HoopsHome.jsx — /hoops.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchMocks, useHoops } from "./lib/data";
import { MAIN_CLASS } from "./lib/constants";
import { Banner, Empty, GradeBadge, HEAD, NAVY, Page, PlayerLink, PosTag, SchoolLogo } from "./kit";

export default function HoopsHome() {
  const { boardFor } = useHoops();
  const board = boardFor(MAIN_CLASS);
  const [mock, setMock] = useState(undefined);
  useEffect(() => { fetchMocks().then((m) => setMock(m[0] || null)).catch(() => setMock(null)); }, []);
  const tiles = [
    [`/hoops/board/${MAIN_CLASS}`, `${MAIN_CLASS} Board`, `${board.length} ${board.length === 1 ? "prospect" : "prospects"} ranked`],
    ["/hoops/draftsim", "Draft Sim", "Run the lottery and draft both rounds"],
    ["/hoops/mocks", "Weekly Mock", mock ? mock.title : mock === null ? "The first one is on its way" : "Loading…"],
  ];
  return (
    <Page>
      <Banner title="We-Draft" accent="Hoops" sub="Grade NBA Draft prospects, build your board and run the draft." />
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", marginBottom: 18 }}>
        {tiles.map(([to, title, sub]) => (
          <Link key={to} to={to} className="hp-card" style={{ padding: 20, textDecoration: "none" }}>
            <div style={{ font: `900 18px ${HEAD}`, color: NAVY }}>{title}</div>
            <div style={{ marginTop: 6, fontSize: 14, color: "#5b6b84" }}>{sub}</div>
          </Link>
        ))}
      </div>
      <section className="hp-card">
        <div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Top 10</h2><Link to={`/hoops/board/${MAIN_CLASS}`} style={{ color: "#fff", fontSize: 12 }}>Full board</Link></div>
        {board.length ? board.slice(0, 10).map((p) => (
          <div key={p.id} className="hp-row" style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 16px" }}>
            <span style={{ width: 26, font: `900 15px ${HEAD}`, color: "#5b6b84" }}>{p.rank}</span>
            <SchoolLogo p={p} /><span style={{ flex: 1, minWidth: 0 }}><PlayerLink p={p} style={{ fontSize: 17 }} /></span><PosTag p={p} /><GradeBadge grade={p.com.grade} size="sm" />
          </div>
        )) : <Empty title="The board is empty">Add players from <Link to="/hoops/admin/add">Admin → Add Players</Link>.</Empty>}
      </section>
    </Page>
  );
}
