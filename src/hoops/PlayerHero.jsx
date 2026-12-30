// src/hoops/PlayerHero.jsx — the top of a player's page, laid out like a
// starting-lineup intro: his cut-out photo standing on the stat bar, his name,
// and the community's grade. School colors throughout.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GROUP_NAMES, heightText, positionText } from "./lib/constants";
import { contrastRatio } from "../utils/teamColors";
import { GradeBadge, HEAD, PotentialBadge, deep } from "./kit";

const DARK = "#0a1424";
const small = { fontSize: 11, fontWeight: 900, letterSpacing: ".12em", textTransform: "uppercase" };
const backLink = { background: "none", border: 0, padding: "4px 0", color: "#33415a", font: "800 14px Arial, sans-serif", cursor: "pointer", textDecoration: "none" };

export default function PlayerHero({ p, ranked, group, groupSize, classSize, narrow }) {
  const navigate = useNavigate();
  const [bad, setBad] = useState(null);
  const photo = p.Headshot && bad !== p.Headshot ? p.Headshot : null;
  const logo = p.SchoolLogoDark || p.SchoolLogo;
  const base = deep(p.Color1);
  // The second color only where it stands apart from the first.
  const trim = p.Color2 && contrastRatio(p.Color2, p.Color1) >= 1.5 ? p.Color2 : "#ffffff";
  const s = p.Stats || {};
  const c = p.com;
  const letters = Math.max(5, p.Last.length) * 0.84;
  const nameSize = narrow ? `min(60px, calc((100vw - 64px) / ${letters}))` : `min(88px, calc((min(100vw, 1240px) - 690px) / ${letters}))`;
  const cells = [
    ranked && [`#${ranked.rank}`, `of ${classSize} in ${p.Eligible}`],
    ranked?.posRank && [`#${ranked.posRank}`, `of ${groupSize} ${GROUP_NAMES[group]}`],
    p.Height && [heightText(p.Height), "Height"], p.Weight && [p.Weight, "Pounds"],
    ...[["pts", "Points"], ["reb", "Rebounds"], ["ast", "Assists"]].filter(([k]) => s[k] != null).map(([k, l]) => [Number(s[k]).toFixed(1), l]),
  ].filter(Boolean);

  const art = (
    <div style={{ position: "relative", height: narrow ? 196 : "100%", minHeight: narrow ? 0 : 300 }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: narrow ? "0 -40px 0 26%" : "0 0 0 -40px", transform: "skewX(-12deg)", background: "rgba(0,0,0,.26)", borderLeft: narrow ? `10px solid ${trim}` : 0, borderRight: narrow ? 0 : `12px solid ${trim}` }} />
      {logo && (narrow || !photo) && <img src={logo} alt="" style={{ position: "absolute", objectFit: "contain", ...(photo ? { width: 84, height: 84, left: 14, top: 16 } : { width: narrow ? 160 : 230, height: narrow ? 160 : 230, top: "50%", left: narrow ? "63%" : "46%", transform: "translate(-50%, -50%)" }) }} />}
      {photo && <img src={photo} alt={`${p.First} ${p.Last}`} onError={() => setBad(p.Headshot)} style={{ position: "absolute", bottom: 0, height: narrow ? "96%" : "92%", maxWidth: "none", left: narrow ? "66%" : "46%", transform: "translateX(-50%)", filter: "drop-shadow(0 8px 18px rgba(0,0,0,.45))" }} />}
      {!photo && !logo && <span aria-hidden="true" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: narrow ? "flex-end" : "center", paddingRight: narrow ? 40 : 34, font: `900 ${narrow ? 96 : 130}px ${HEAD}`, color: "rgba(255,255,255,.9)" }}>{p.First[0]}{p.Last[0]}</span>}
    </div>
  );
  const name = (
    <div style={{ minWidth: 0, padding: narrow ? "14px 16px 0" : "26px 0" }}>
      <h1 style={{ textTransform: "uppercase", lineHeight: 0.98, whiteSpace: "nowrap" }}>
        <span style={{ display: "block", fontSize: narrow ? 20 : 28, letterSpacing: ".04em", marginBottom: narrow ? 4 : 6 }}>{p.First}</span>
        <span style={{ display: "block", fontSize: nameSize, letterSpacing: "-.02em" }}>{p.Last}</span>
      </h1>
      <div style={{ marginTop: narrow ? 12 : 18, display: "flex", flexWrap: "wrap", gap: "6px 12px", alignItems: "center", fontSize: narrow ? 14 : 17, fontWeight: 800 }}>
        <span style={{ background: "#fff", color: DARK, borderRadius: 6, padding: "4px 10px", font: `900 ${narrow ? 13 : 15}px ${HEAD}` }}>{positionText(p)}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>{logo && !narrow && <img src={logo} alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />}{p.School}</span>
        {p.Class && <span style={{ opacity: 0.85 }}>{p.Class}</span>}
        {p.Jersey && <span style={{ opacity: 0.85 }}>No. {p.Jersey}</span>}
      </div>
    </div>
  );
  const from = c.count ? `From ${c.count} ${c.count === 1 ? "evaluation" : "evaluations"}` : "No evaluations yet";
  const grade = narrow ? (
    <div style={{ padding: "14px 16px 16px", display: "flex", alignItems: "center", gap: 8 }}>
      <GradeBadge grade={c.grade} /><PotentialBadge potential={c.potential} />
      <div style={{ marginLeft: 6 }}><div style={{ ...small, letterSpacing: ".06em" }}>Grade &amp; Potential</div><div style={{ marginTop: 3, fontSize: 13, opacity: 0.85 }}>{from}</div></div>
    </div>
  ) : (
    <div style={{ paddingRight: 26 }}>
      <div style={{ display: "flex", gap: 10 }}><GradeBadge grade={c.grade} size="lg" /><PotentialBadge potential={c.potential} size="lg" /></div>
      <div style={{ ...small, marginTop: 9, display: "flex", letterSpacing: ".08em" }}><span style={{ width: 128 }}>Grade</span><span>Potential</span></div>
      <div style={{ marginTop: 3, fontSize: 13, opacity: 0.85 }}>{from}</div>
    </div>
  );
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <button type="button" style={backLink} onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(`/hoops/board/${p.Eligible}`))}>← Back</button>
        <Link to={`/hoops/admin/players?edit=${p.id}`} style={backLink}>Edit player</Link>
      </div>
      <section style={{ borderRadius: 16, overflow: "hidden", boxShadow: "0 6px 22px rgba(10,20,36,.18)" }}>
        <header style={{ position: "relative", overflow: "hidden", background: base, color: "#fff", display: "grid", gridTemplateColumns: narrow ? "minmax(0, 1fr)" : "370px minmax(0, 1fr) auto", columnGap: 38, alignItems: narrow ? "start" : "center" }}>
          {narrow ? art : <div style={{ alignSelf: "stretch" }}>{art}</div>}
          {name}{grade}
        </header>
        <dl style={{ margin: 0, background: DARK, color: "#fff", borderTop: `4px solid ${trim}`, display: "grid", gridTemplateColumns: narrow ? "repeat(12, 1fr)" : `repeat(${cells.length}, minmax(0, 1fr))`, padding: narrow ? "6px 0" : "0 8px" }}>
          {cells.map(([v, l], i) => {
            // Phones: rows of four, then whatever's left across the last one.
            const left = cells.length % 4;
            const across = narrow ? (i < cells.length - left ? 3 : 12 / left) : undefined;
            return (
              <div key={l} style={{ gridColumn: across && `span ${across}`, display: "flex", flexDirection: "column-reverse", padding: narrow ? "9px 4px" : "15px 6px", textAlign: "center", minWidth: 0 }}>
                <dt style={{ marginTop: 4, fontSize: narrow ? 10 : 12, fontWeight: 800, color: "#9fb0c8" }}>{l}</dt>
                <dd style={{ margin: 0, font: `900 ${narrow ? 18 : 25}px/1.1 ${HEAD}` }}>{v}</dd>
              </div>
            );
          })}
        </dl>
      </section>
    </div>
  );
}
