// src/components/prospectSim/FinalScreen.jsx — the end of a run (Prospect
// Sim, user 2026-12-19: "a lot better and NFL team themed … like the draft
// sim end screen"). The whole page, dressed in the colors of the team that
// drafted him: the pick, the score, the road from his debut to draft night,
// his draft card, Save to Profile, play again, and the rest of We-Draft.com.
// No desk, profile tab or phone here.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { GOLD, LINE, MUTED, SOFT, BEBAS, BODY, H, label, GOOD, BAD, Logo, useMobile } from "./ui";
import { POSITIONS, projection } from "../../utils/prospectSim/core";
import { runScore } from "../../utils/prospectSim/draft";
import { COMBINE_TESTS } from "../../utils/prospectSim/drills";
import { profileOf } from "../../utils/prospectSim/profile";
import { saveRun } from "../../utils/prospectSim/saved";
import { useAuth } from "../../context/AuthContext";
import { StockLine } from "./Hud";
import { GradeBadge } from "./Profile";

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
const SHORT = { forty: "40", vertical: "VERT", broad: "BROAD", bench: "BENCH", cone: "3-CONE", shuttle: "SHUTTLE" };

function SaveRun({ game }) {
  const { user, login } = useAuth() || {};
  const [state, setState] = useState("idle"); // idle | waiting | saving | saved | error
  const save = async (uid) => {
    setState("saving");
    try { await saveRun(uid, game); setState("saved"); } catch (e) { console.error("Prospect Sim save error:", e); setState("error"); }
  };
  useEffect(() => { if (state === "waiting" && user) save(user.uid); }, [state, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const click = () => {
    if (state === "saving" || state === "saved") return;
    if (user) save(user.uid);
    else { setState("waiting"); login?.(); }
  };
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <button onClick={click} disabled={state === "saving"} style={btn(state === "saved" ? "#163a24" : "#0b1426", state === "saved" ? "#7ee2a0" : "#fff", state === "saved" ? "#2f7a4c" : GOLD)}>
        {state === "saving" ? "SAVING…" : state === "saved" ? "SAVED ✓" : state === "error" ? "SAVE FAILED — RETRY" : "SAVE TO PROFILE"}
      </button>
      {state === "waiting" && <span style={{ color: SOFT, fontSize: 11, fontWeight: 700 }}>Sign in or create a free account — it saves as soon as you're in.</span>}
    </div>
  );
}
const btn = (bg, color, border) => ({
  minHeight: 50, padding: "0 22px", borderRadius: 999, cursor: "pointer", border: `1px solid ${border || bg}`, background: bg, color,
  fontFamily: BEBAS, fontSize: 20, letterSpacing: "0.06em", width: "100%",
});

export function FinalScreen({ game, data, onAgain, onSame }) {
  const m = useMobile();
  const landed = game.draft?.landed || null;
  const team = landed?.team;
  const b = (team && data?.branding?.[team]) || {};
  const c1 = b.Color1 || "#13233f";
  const c2 = b.Color2 || GOLD;
  const logo = b.LogoDark || b.Logo1 || "";
  const teamName = b.Team ? `${b.City || ""} ${b.Team}`.trim() : team || "";
  const score = runScore(game, landed);
  const pf = profileOf(game);
  const p = game.player;
  const pr = projection(game.stock.start);
  const moved = game.stock.start - game.stock.rank;
  const value = landed ? game.stock.rank - landed.pick : null;
  const combine = game.results?.combine || {};
  const tested = COMBINE_TESTS.filter((t) => combine[t.id]);
  // The road: his five biggest moves.
  const moments = game.stock.history.filter((h) => h.delta).sort((a, b2) => Math.abs(b2.delta) - Math.abs(a.delta)).slice(0, 5);
  const verdict = !landed ? "He'll have to prove them all wrong as an undrafted free agent."
    : value >= 15 ? `A steal. Users had him at No. ${game.stock.rank}.`
      : value <= -15 ? `A reach — and the ${b.Team || "team"} don't care. They wanted him.`
        : "Right about where We-Draft.com users had him.";
  const card = { background: "rgba(10,18,34,.82)", border: "1px solid rgba(255,255,255,.12)", borderRadius: 18, padding: m ? 16 : 20 };
  const more = [
    { to: "/draftsim", title: "Draft Sim", sub: landed ? `Run the 2027 draft as the ${b.Team || team} — or any team.` : "Run the 2027 draft as any team." },
    ...(team ? [{ to: `/nfl/${team}`, title: `${teamName}`, sub: "Their needs, targets and draft history." }] : []),
    { to: "/mocks", title: "Mock Drafts", sub: "We-Draft.com's weekly 2027 mocks." },
    { to: "/portalsim", title: "Transfer Portal Sim", sub: "Build a college roster out of the portal." },
  ];
  return (
    <div className="ps-pop" style={{ position: "relative", borderRadius: m ? 18 : 26, overflow: "hidden", background: `radial-gradient(1100px 600px at 10% -10%, ${c1} 0%, transparent 70%), radial-gradient(800px 600px at 110% 110%, ${c2}55 0%, transparent 70%), #070d18`, border: `1px solid ${c2}55`, fontFamily: BODY }}>
      {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: m ? -80 : -60, top: m ? -40 : -80, width: m ? 300 : 560, height: m ? 300 : 560, objectFit: "contain", opacity: 0.08, pointerEvents: "none" }} />}
      <div style={{ position: "relative", maxWidth: 940, margin: "0 auto", padding: m ? "22px 14px 28px" : "40px 28px 44px", display: "grid", gap: m ? 14 : 18 }}>
        {/* The pick */}
        <div style={{ textAlign: "center" }}>
          <div style={{ ...label, color: GOLD, fontSize: m ? 11 : 13 }}>{landed ? `WITH THE ${ordinal(landed.pick).toUpperCase()} PICK IN THE ${data?.year || 2027} NFL DRAFT` : `THE ${data?.year || 2027} NFL DRAFT`}</div>
          {logo && <div style={{ display: "flex", justifyContent: "center", margin: "12px 0 6px" }}><Logo src={logo} size={m ? 96 : 130} /></div>}
          <div style={{ ...H, fontSize: m ? 28 : 44, lineHeight: 1 }}>{landed ? `THE ${teamName.toUpperCase()} SELECT` : "UNDRAFTED"}</div>
          <div style={{ ...H, fontSize: m ? 40 : 68, lineHeight: 1, color: GOLD, marginTop: 6 }}>{p.first.toUpperCase()} {p.last.toUpperCase()}</div>
          <div style={{ color: SOFT, fontWeight: 800, fontSize: m ? 14 : 16, marginTop: 6 }}>{POSITIONS[p.pos].label} · {p.school}{landed ? ` · Round ${landed.round}${landed.inRound ? `, pick ${landed.inRound}` : ""}` : ""}</div>
          <div style={{ color: "#fff", fontWeight: 800, fontSize: m ? 14 : 15, marginTop: 10 }}>{verdict}</div>
        </div>
        {/* The score */}
        <div style={{ ...card, display: "grid", gridTemplateColumns: m ? "1fr" : "auto 1fr", gap: m ? 10 : 24, alignItems: "center" }}>
          <div style={{ textAlign: "center" }}>
            <div style={label}>FINAL SCORE</div>
            <div style={{ ...H, fontSize: m ? 64 : 84, color: GOLD, lineHeight: 0.95 }}>{score.total}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8 }}>
            {[["DRAFT SLOT", score.parts.slot, GOLD], ["VS. WHERE HE STARTED", `${score.parts.beat >= 0 ? "+" : ""}${score.parts.beat}`, score.parts.beat >= 0 ? GOOD : BAD], ["INTERVIEWS", score.parts.process, "#9fc3ff"]].map(([k, v, c]) => (
              <div key={k} style={{ background: "rgba(255,255,255,.05)", border: `1px solid ${LINE}`, borderRadius: 12, padding: "8px 10px", minWidth: 0 }}>
                <div style={{ ...label, fontSize: 9 }}>{k}</div>
                <div style={{ fontFamily: BEBAS, fontSize: m ? 26 : 32, color: c, lineHeight: 1.05 }}>{v}</div>
              </div>
            ))}
          </div>
        </div>
        {/* Save, play again */}
        <div style={{ display: "grid", gridTemplateColumns: m ? "1fr" : "repeat(3, minmax(0,1fr))", gap: 10 }}>
          <SaveRun game={game} />
          <button onClick={onAgain} style={btn(`linear-gradient(180deg, #ffb53d, ${GOLD})`, "#111", GOLD)}>NEW PROSPECT</button>
          <button onClick={onSame} style={btn("transparent", "#fff", "rgba(255,255,255,.3)")}>PLAY THIS STORY AGAIN</button>
        </div>
        {/* The road */}
        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <div style={{ ...label, color: GOLD }}>THE ROAD TO DRAFT NIGHT</div>
            <div style={{ ...label, fontSize: 10 }}>DEBUTED NO. {game.stock.start} ({pr.round ? `RD ${pr.round}` : "UDFA"}) · FINISHED NO. {game.stock.rank} <span style={{ color: moved > 0 ? GOOD : moved < 0 ? BAD : MUTED }}>{moved ? `${moved > 0 ? "▲" : "▼"}${Math.abs(moved)}` : ""}</span></div>
          </div>
          <div style={{ margin: "10px 0 6px" }}><StockLine game={game} height={m ? 56 : 70} /></div>
          {moments.map((h, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "7px 0", borderTop: `1px solid ${LINE}`, fontSize: 13, fontWeight: 800 }}>
              <span style={{ minWidth: 0, lineHeight: 1.35, color: SOFT }}>{h.why}</span>
              <span style={{ flexShrink: 0, color: h.delta > 0 ? GOOD : BAD, whiteSpace: "nowrap" }}>{h.delta > 0 ? "▲" : "▼"}{Math.abs(h.delta)}</span>
            </div>
          ))}
        </div>
        {/* His draft card */}
        <div style={card}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <GradeBadge grade={pf.grade.label} size={m ? 50 : 60} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ ...label, color: GOLD }}>WE-DRAFT.COM USER GRADE</div>
              <div style={{ ...H, fontSize: m ? 24 : 30, lineHeight: 1.05 }}>{String(pf.grade.label).toUpperCase()}</div>
              <div style={{ color: SOFT, fontSize: 13, fontWeight: 700 }}>{pf.ovr} OVR{game.comp ? ` · NFL comp: ${game.comp.name}` : ""}</div>
            </div>
          </div>
          {tested.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${m ? 3 : 6}, minmax(0,1fr))`, gap: 6, marginTop: 12 }}>
              {tested.map((t) => (
                <div key={t.id} style={{ background: "rgba(255,255,255,.05)", border: `1px solid ${LINE}`, borderRadius: 10, padding: "6px 8px" }}>
                  <div style={{ ...label, fontSize: 9 }}>{SHORT[t.id]}</div>
                  <div style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1.05 }}>{combine[t.id]}</div>
                </div>
              ))}
            </div>
          )}
          {pf.strengths.length > 0 && <div style={{ color: SOFT, fontSize: 13, fontWeight: 700, marginTop: 10 }}><span style={{ color: GOOD }}>Strengths:</span> {pf.strengths.map((r) => r.label).join(", ")}</div>}
          {pf.weaknesses.length > 0 && <div style={{ color: SOFT, fontSize: 13, fontWeight: 700, marginTop: 4 }}><span style={{ color: BAD }}>Weaknesses:</span> {pf.weaknesses.map((r) => r.label).join(", ")}</div>}
        </div>
        {/* The rest of the site */}
        <div style={card}>
          <div style={{ ...label, color: GOLD, marginBottom: 6 }}>KEEP GOING ON WE-DRAFT.COM</div>
          {more.map((x) => (
            <Link key={x.to} to={x.to} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderTop: `1px solid ${LINE}`, textDecoration: "none", color: "#fff" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: BEBAS, fontSize: 22, lineHeight: 1.05 }}>{x.title}</div>
                <div style={{ color: SOFT, fontSize: 13, fontWeight: 700 }}>{x.sub}</div>
              </div>
              <span style={{ fontFamily: BEBAS, fontSize: 22, color: GOLD }}>→</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
