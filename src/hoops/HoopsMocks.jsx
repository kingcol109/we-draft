// src/hoops/HoopsMocks.jsx — /hoops/mocks (the latest published weekly mock)
// and /hoops/mocks/{id} (an earlier week). Admins and
// contributors can open drafts by id.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { fetchMocks, useHoops } from "./lib/data";
import { TEAM, positionText } from "./lib/constants";
import LoadingSpinner from "../components/LoadingSpinner";
import { Banner, Empty, HEAD, Headshot, Page, PlayerLink, SchoolLogo, TeamLogo, deep, useIsMobile } from "./kit";

const day = (ms) => (ms ? new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");

export default function HoopsMocks() {
  const { id } = useParams();
  const { all, allowed } = useHoops();
  const mobile = useIsMobile();
  const [mocks, setMocks] = useState(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(1);
  useEffect(() => { fetchMocks(allowed).then(setMocks).catch(() => setFailed(true)); }, [allowed]);
  useEffect(() => { setRound(1); }, [id]);
  if (failed) return <Page><div className="hp-card"><Empty title="The weekly mock didn't load">Reload the page to try again.</Empty></div></Page>;
  if (!mocks) return <LoadingSpinner size={44} minHeight="calc(50vh / var(--pz, 1))" />;
  const published = mocks.filter((m) => m.status === "published");
  const mock = id ? mocks.find((m) => m.id === id) : published[0];
  if (!mock) return <Page><Banner title="Weekly" accent="Mock Draft" /><div className="hp-card"><Empty title={id ? "That mock isn't here" : "No weekly mock yet"}>{id ? <Link to="/hoops/mocks">See the latest one</Link> : allowed ? <Link to="/hoops/admin/mocks">Write the first one</Link> : "Check back after the first one is published."}</Empty></div></Page>;
  const byId = Object.fromEntries(all.map((p) => [p.id, p]));
  const picks = mock.picks.filter((p) => p.round === round);
  const hasSecond = mock.picks.some((p) => p.round === 2 && p.playerId);
  return (
    <Page max={900}>
      <Banner title={mock.title} sub={mock.status === "published" ? `Published ${day(mock.publishedMs)}` : "Draft. Only admins and contributors can see this."}>{mock.intro && <p style={{ margin: "14px 0 0", fontSize: 16, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{mock.intro}</p>}</Banner>
      {hasSecond && <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>{[1, 2].map((r) => <button type="button" key={r} className={`hp-pill${round === r ? " on" : ""}`} aria-pressed={round === r} onClick={() => setRound(r)}>Round {r}</button>)}</div>}
      <div style={{ display: "grid", gap: 12 }}>{picks.map((k) => <PickCard key={k.overall} k={k} p={byId[k.playerId] || k.player} live={!!byId[k.playerId]} mobile={mobile} />)}</div>
      {published.length > 1 && <section className="hp-card" style={{ marginTop: 22 }}><div className="hp-cardhead"><h2 style={{ font: "inherit" }}>Every Week</h2></div>{published.map((m) => <Link key={m.id} to={`/hoops/mocks/${m.id}`} className="hp-row" style={{ display: "block", padding: "11px 16px", fontWeight: 800, color: "#0055a5" }}>{m.title}<span style={{ color: "#5b6b84", fontWeight: 600 }}> · {day(m.publishedMs)}</span></Link>)}</section>}
    </Page>
  );
}

function PickCard({ k, p, live, mobile }) {
  const t = TEAM[k.team];
  const color = deep(t.color);
  const s = p?.Stats;
  return (
    <article id={`pick-${k.overall}`} className="hp-card" style={{ borderLeft: `6px solid ${color}`, padding: mobile ? 14 : 18, scrollMarginTop: 80 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ width: 52, height: 52, borderRadius: 10, background: color, color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontFamily: HEAD, fontWeight: 900, flexShrink: 0 }}><span style={{ fontSize: 10 }}>PICK</span><span style={{ fontSize: 21, lineHeight: 1 }}>{k.overall}</span></span>
        <TeamLogo abbr={k.team} size={44} /><span style={{ fontWeight: 800, color: "#33415a" }}>{t.full}{k.original !== k.team && <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#5b6b84" }}>from {TEAM[k.original].name}</span>}</span>
      </div>
      {p ? <div style={{ display: "flex", gap: 16, alignItems: "center", marginTop: 14 }}>
        <Headshot p={p} size={mobile ? 68 : 92} />
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: mobile ? 21 : 29, lineHeight: 1.1 }}>{live ? <PlayerLink p={p} /> : `${p.First} ${p.Last}`}</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontWeight: 800, color: "#5b6b84" }}><SchoolLogo p={p} size={22} />{positionText(p)}{p.School ? `, ${p.School}` : ""}</div>
          {s && <div style={{ display: "flex", gap: 14, marginTop: 6, fontSize: 14 }}>{[["pts", "PTS"], ["reb", "REB"], ["ast", "AST"]].map(([key, l]) => <span key={key}><b style={{ color, fontSize: 17 }}>{Number(s[key] ?? 0).toFixed(1)}</b> {l}</span>)}</div>}
        </div>
      </div> : <p style={{ margin: "12px 0 0", color: "#5b6b84" }}>No player picked.</p>}
      {k.note && <p style={{ margin: "14px 0 0", paddingTop: 14, borderTop: "1px solid #eef1f5", fontSize: 16, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{k.note}</p>}
    </article>
  );
}
