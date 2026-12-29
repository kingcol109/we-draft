// src/components/prospectSim/Build.jsx — the build draft (Prospect Sim).
//
// Left: the player as he's being built — school colors, frame (height,
// weight, arms, hands), OVR and every rating, each change flashing as it
// lands. Right: the draft — five rolls, pick the trait and the dice say how
// much, the big round first (core.js buildCards / rollCard).
// Phone: the player card on top (compact), the draft under it.
import { useEffect, useMemo, useRef, useState } from "react";
import { GOLD, LINE, MUTED, SOFT, BODY, BEBAS, H, label, GOOD, Panel, Logo, Tag, useMobile } from "./ui";
import { POSITIONS, STORYLINES, ATHLETIC, ATTR_LABELS, ATTR_SHORT, BUILD_ROUNDS, ROUND_BUMP, rollRange, rollCard, buildCards, applyCard, finishBuild, ovrOf } from "../../utils/prospectSim/core";
import { heightText, inchesText, frameNote } from "../../utils/prospectSim/measurables";

// Ratings that just changed: { key: +n } for a moment after each pick.
function useChanges(ratings, player) {
  const prev = useRef({ ratings, player });
  const [changes, setChanges] = useState({});
  useEffect(() => {
    const out = {};
    Object.entries(ratings).forEach(([k, v]) => { const d = v - (prev.current.ratings[k] ?? v); if (d) out[k] = d; });
    ["height", "weight", "arm", "hand"].forEach((k) => { const d = (player[k] || 0) - (prev.current.player[k] || 0); if (Math.abs(d) > 0.01) out[k] = Math.round(d * 1000) / 1000; });
    prev.current = { ratings, player };
    if (!Object.keys(out).length) return undefined;
    setChanges(out);
    const t = setTimeout(() => setChanges({}), 1600);
    return () => clearTimeout(t);
  }, [ratings, player]);
  return changes;
}

function Flash({ d, unit = "" }) {
  if (!d) return null;
  return <span className="ps-pop" style={{ color: d > 0 ? GOOD : "#ff8a7a", fontFamily: BEBAS, fontSize: 15, marginLeft: 6 }}>{d > 0 ? "+" : ""}{unit === "in" ? inchesText(Math.abs(d)).replace(/^0/, "") : d}{unit === "lbs" ? " LBS" : ""}</span>;
}

export function PlayerBuildCard({ game, school }) {
  const m = useMobile();
  const p = game.player;
  const changes = useChanges(game.ratings, p);
  const c1 = school?.Color1 || "#1b3156";
  const logo = school?.LogoDark || school?.Logo1 || "";
  const keys = Object.keys(game.ratings);
  const groups = [["ATHLETIC", keys.filter((k) => ATHLETIC.includes(k))], ["FOOTBALL", keys.filter((k) => !ATHLETIC.includes(k))]];
  const ovr = ovrOf(game);
  const frame = [
    ["HEIGHT", heightText(p.height), changes.height, "in"],
    ["WEIGHT", `${p.weight}`, changes.weight, "lbs"],
    ["ARM", inchesText(p.arm), changes.arm, "in"],
    ["HAND", inchesText(p.hand), changes.hand, "in"],
  ];
  return (
    <div style={{ borderRadius: m ? 18 : 22, overflow: "hidden", border: "1px solid rgba(255,255,255,.1)", background: "#0b1426", boxShadow: "0 18px 44px rgba(0,0,0,.4)", minWidth: 0 }}>
      <div style={{ position: "relative", overflow: "hidden", background: `linear-gradient(125deg, ${c1} 0%, ${c1}cc 35%, #101b31 85%)`, padding: m ? "16px 14px" : "22px 22px 18px" }}>
        {logo && <img src={logo} alt="" aria-hidden style={{ position: "absolute", right: -24, top: -10, width: m ? 150 : 210, height: m ? 150 : 210, objectFit: "contain", opacity: 0.1, pointerEvents: "none" }} />}
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: m ? 56 : 72, height: m ? 56 : 72, borderRadius: 16, background: "rgba(0,0,0,.32)", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid rgba(255,255,255,.16)", flexShrink: 0 }}>
            {logo ? <Logo src={logo} size={m ? 40 : 52} /> : <span style={{ ...H, fontSize: 22 }}>{p.pos}</span>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ ...label, fontSize: 10, color: "rgba(255,255,255,.75)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{POSITIONS[p.pos].label.toUpperCase()} · {p.school.toUpperCase()}</div>
            <div style={{ ...H, fontSize: m ? 28 : 38, lineHeight: 0.95, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.first} {p.last}</div>
            <div style={{ marginTop: 7 }}><Tag color={GOLD}>{STORYLINES[game.storyline].label.toUpperCase()}</Tag></div>
          </div>
          <div style={{ textAlign: "center", flexShrink: 0 }}>
            <div key={ovr} className="ps-pop" style={{ width: m ? 56 : 70, height: m ? 56 : 70, borderRadius: 999, border: `3px solid ${GOLD}`, background: "rgba(0,0,0,.35)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: BEBAS, fontSize: m ? 28 : 34, lineHeight: 1 }}>{ovr}</div>
            <div style={{ ...label, fontSize: 9, marginTop: 4 }}>OVR</div>
          </div>
        </div>
        <div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(4, minmax(0,1fr))", gap: 6, marginTop: 14 }}>
          {frame.map(([k, v, d, unit]) => (
            <div key={k} style={{ background: d ? "rgba(95,211,154,.16)" : "rgba(0,0,0,.3)", border: `1px solid ${d ? GOOD : "rgba(255,255,255,.12)"}`, borderRadius: 10, padding: "6px 8px", transition: "background .4s, border-color .4s", minWidth: 0 }}>
              <div style={{ ...label, fontSize: 9, color: "rgba(255,255,255,.65)" }}>{k}</div>
              <div style={{ fontFamily: BEBAS, fontSize: m ? 18 : 21, lineHeight: 1.1, whiteSpace: "nowrap" }}>{v}{k === "WEIGHT" ? <span style={{ fontSize: 12, color: "rgba(255,255,255,.6)" }}> LBS</span> : null}<Flash d={d} unit={unit} /></div>
            </div>
          ))}
        </div>
        {frameNote(p) && <div style={{ position: "relative", fontSize: 11, fontWeight: 800, color: "rgba(255,255,255,.7)", marginTop: 6 }}>{frameNote(p)}</div>}
      </div>
      <div style={{ padding: m ? "12px 14px 14px" : "16px 22px 20px", display: "grid", gap: 14 }}>
        {groups.map(([name, ks]) => (
          <div key={name}>
            <div style={{ ...label, fontSize: 10 }}>{name}</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", columnGap: m ? 12 : 18, rowGap: 7, marginTop: 7 }}>
              {ks.map((k) => {
                const v = game.ratings[k];
                const d = changes[k];
                return (
                  <div key={k} title={ATTR_LABELS[k]} style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 12, fontWeight: 800 }}>
                      <span style={{ color: d ? "#fff" : SOFT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ATTR_LABELS[k] || ATTR_SHORT[k]}</span>
                      <span style={{ fontFamily: BEBAS, fontSize: 17, color: v >= 85 ? GOLD : "#fff", flexShrink: 0 }}>{v}<Flash d={d} /></span>
                    </div>
                    <div style={{ height: 6, borderRadius: 99, background: "#0a1222", border: `1px solid ${LINE}`, overflow: "hidden", marginTop: 3 }}>
                      <div style={{ width: `${v}%`, height: "100%", background: d ? GOOD : v >= 85 ? GOLD : "#4b8bd6", borderRadius: 99, transition: "width .6s cubic-bezier(.2,.8,.2,1), background .4s" }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// The draft: the rounds track (each round's average), three cards, the
// roll. Pick a card and the dice spin; the result lands on the player.
const LUCK_WORDS = [[0.6, "HUGE ROLL", GOOD], [0.2, "ABOVE AVERAGE", GOOD], [-0.2, "RIGHT ON AVERAGE", GOLD], [-0.6, "BELOW AVERAGE", "#ff8a7a"], [-Infinity, "ROUGH ROLL", "#ff8a7a"]];
export function Build({ game, setGame, onDone, school }) {
  const m = useMobile();
  const [round, setRound] = useState(0);
  const [rolling, setRolling] = useState(null); // { card, rolled, at }
  const [spin, setSpin] = useState(0);
  const [after, setAfter] = useState(null); // the run with this round's roll on it
  const cards = useMemo(() => buildCards(game, round), [game.seed, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const avg = ROUND_BUMP[round] ?? 2;
  const [lo, hi] = rollRange(avg);
  // The dice spin, then land.
  useEffect(() => {
    if (!rolling || after) return undefined;
    const id = setInterval(() => setSpin((x) => x + 1), 60);
    const t = setTimeout(() => {
      clearInterval(id);
      const r = applyCard(game, rolling.rolled);
      setAfter(r);
      setGame(r);
    }, 1100);
    return () => { clearInterval(id); clearTimeout(t); };
  }, [rolling, after]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (c) => { if (!rolling) setRolling({ card: c, rolled: rollCard(game, c, round) }); };
  const next = () => {
    const r = after || game;
    setRolling(null);
    setAfter(null);
    if (round + 1 >= BUILD_ROUNDS) onDone(finishBuild(r));
    else setRound(round + 1);
  };
  const luck = rolling && after ? LUCK_WORDS.find(([min]) => rolling.rolled.luck >= min) : null;
  const shown = (k, v) => {
    if (!rolling || v == null) return null;
    return after ? rolling.rolled.rolled[k] : 1 + ((spin * 7 + k.length * 3) % Math.max(2, Math.round(hi * (Object.keys(rolling.card.attrs).length > 1 ? 0.6 : 1))));
  };
  const draft = (
    <Panel className="ps-pop" style={{ minWidth: 0 }}>
      <div style={{ ...label, color: GOLD }}>BUILD YOUR PLAYER</div>
      <div style={{ ...H, fontSize: m ? 28 : 34, lineHeight: 1.05 }}>ROLL {round + 1} OF {BUILD_ROUNDS}</div>
      {/* The rounds: each one's average roll, biggest first */}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${BUILD_ROUNDS}, minmax(0,1fr))`, gap: 6, margin: "12px 0 10px" }}>
        {ROUND_BUMP.slice(0, BUILD_ROUNDS).map((b, i) => (
          <div key={i} style={{ borderRadius: 10, padding: "7px 4px", textAlign: "center", border: `1px solid ${i === round ? GOLD : LINE}`, background: i === round ? "rgba(246,162,29,.12)" : i < round ? "#0e1a30" : "#0b1426", opacity: i < round ? 0.55 : 1 }}>
            <div style={{ ...label, fontSize: 9, color: i === round ? GOLD : MUTED }}>{i < round ? "✓ " : ""}RD {i + 1}</div>
            <div style={{ fontFamily: BEBAS, fontSize: 18, lineHeight: 1.1 }}>AVG +{b}</div>
          </div>
        ))}
      </div>
      <div style={{ color: SOFT, fontSize: 12, fontWeight: 700, marginBottom: 12 }}>Pick what to work on. The roll decides how much: this round lands between +{lo} and +{hi}, around +{avg}.</div>
      <div style={{ display: "grid", gap: 10 }}>
        {cards.map((c) => {
          const mine = rolling?.card.id === c.id;
          const dim = rolling && !mine;
          const keys = Object.keys(c.attrs);
          return (
            <button key={c.id} className="ps-choice" disabled={!!rolling} onClick={() => pick(c)} style={{
              textAlign: "left", width: "100%", minHeight: m ? 68 : 76, padding: m ? "12px 14px" : "14px 16px", borderRadius: 14, cursor: rolling ? "default" : "pointer", opacity: dim ? 0.35 : 1,
              border: `1px solid ${mine ? GOLD : c.kind === "body" ? "#5b8fd6" : LINE}`, background: c.kind === "body" ? "linear-gradient(120deg,#132748,#0b1426)" : "#0b1426", color: "#fff", fontFamily: BODY, display: "flex", alignItems: "center", gap: 12,
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ ...label, fontSize: 9, color: c.kind === "body" ? "#8fb8ef" : MUTED }}>{c.kind === "body" ? "YOUR FRAME" : keys.length > 1 ? "SPLIT ROLL" : ATHLETIC.includes(keys[0]) ? "ATHLETIC" : "FOOTBALL"}</div>
                <div style={{ fontFamily: BEBAS, fontSize: m ? 22 : 24, lineHeight: 1.05, marginTop: 2 }}>{c.label}</div>
                {c.sub && <div style={{ color: SOFT, fontSize: 12, fontWeight: 700, marginTop: 2 }}>{c.sub}</div>}
              </div>
              <div style={{ fontFamily: BEBAS, fontSize: 22, color: mine && after ? GOOD : GOLD, whiteSpace: "nowrap", flexShrink: 0, textAlign: "right" }}>
                {mine
                  ? keys.filter((k) => c.attrs[k] > 0).map((k) => <div key={k} className={after ? "ps-pop" : ""}>+{shown(k, c.attrs[k])}{keys.length > 1 ? ` ${ATTR_SHORT[k] || ""}` : ""}</div>)
                  : keys.length > 1 ? `~+${Math.round(avg / 2 + 0.5)} EACH` : c.kind === "body" ? "ROLL" : `~+${avg}`}
              </div>
            </button>
          );
        })}
      </div>
      {luck && (
        <div className="ps-pop" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ ...H, fontSize: 26, color: luck[2] }}>{luck[1]}</div>
          <button onClick={next} style={{ marginLeft: "auto", border: "none", borderRadius: 999, padding: "11px 24px", minHeight: 48, cursor: "pointer", background: `linear-gradient(180deg, #ffb53d, ${GOLD})`, color: "#111", fontFamily: BEBAS, fontSize: 20, letterSpacing: "0.06em", width: m ? "100%" : "auto" }}>{round + 1 >= BUILD_ROUNDS ? "FINISH YOUR BUILD →" : "NEXT ROLL →"}</button>
        </div>
      )}
    </Panel>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: m ? "minmax(0,1fr)" : "minmax(0,1fr) minmax(0,1fr)", gap: 16, alignItems: "start" }}>
      <div style={m ? {} : { position: "sticky", top: "calc(var(--ps-nav, 66px) + 12px)" }}><PlayerBuildCard game={game} school={school} /></div>
      {draft}
    </div>
  );
}
