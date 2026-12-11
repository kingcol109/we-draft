// src/components/draftSim/CreatorRecap.jsx — Creator Sim's end screen
// (user, 2026-12-10): a recap made to sit at the end of a YouTube video,
// not a page of copy. The team and its class grade on the left; on the
// right the first pick featured (his action shot cut out, fitted top to
// bottom — pickPhotos.js) and the rest of the class read down the columns.
// The buttons (carry over to the next class, full results, new sim) sit
// small in the corner. Fades only.
import { useEffect, useMemo, useState } from "react";
import { teamHaul, groupedNeeds, needName } from "../../utils/draftSim/engine";
import { NFL_TEAMS } from "../../utils/coachHistory";
import { accentOf } from "../../utils/drafthouse/colors";
import WdLogo from "../../assets/Logo2.png";
import { usePickPhoto, PlacedShot, placedWidth } from "./pickPhotos";
import { shade, ordinal, ft, Medallion } from "./PickTakeover";

const FONT = "'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
const GOLD = "#f6a21d";
const gradeColor = (l) => (l.startsWith("A") ? "#3fb950" : l.startsWith("B") ? "#58a6ff" : l.startsWith("C") ? GOLD : "#f85149");
const schoolLogo = (p) => p.logoDark || p.logo || "";

// sim, data: the finished run; username: the creator's We-Draft username;
// onCarry / carryYear / carrying: carry over to the next class; onFull: the
// full results; onNew: a new sim.
export default function CreatorRecap({ sim, ...rest }) {
  const hauls = useMemo(() => sim.userTeams.map((t) => teamHaul(sim, t)).filter((h) => h.rows.length), [sim]);
  return <RecapBody hauls={hauls} {...rest} />;
}
// hauls: the user's teams' (engine teamHaul) with picks.
export function RecapBody({ hauls, data, username = "", onCarry, carryYear, carrying = false, onFull, onNew }) {
  const [ti, setTi] = useState(0);
  const h = hauls[Math.min(ti, hauls.length - 1)];
  const [shown, setShown] = useState(false);
  useEffect(() => { setShown(false); const a = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(a); }, [h?.team]);
  const fade = (delay) => ({ opacity: shown ? 1 : 0, transition: `opacity .6s ease ${shown ? delay : 0}s` });

  const btn = (bg, fg = "#fff") => ({ border: "none", borderRadius: 999, padding: "9px 16px", background: bg, color: fg, fontFamily: FONT, fontSize: 12, fontWeight: 900, letterSpacing: "0.06em", cursor: "pointer", whiteSpace: "nowrap" });
  const controls = (
    <div style={{ position: "absolute", right: 14, bottom: 12, zIndex: 5, display: "flex", gap: 8, alignItems: "center" }}>
      {hauls.length > 1 && hauls.map((x, i) => (
        <button key={x.team} onClick={() => setTi(i)} style={btn(i === ti ? "#fff" : "rgba(0,0,0,0.45)", i === ti ? "#111" : "#fff")}>{x.team}</button>
      ))}
      {onCarry && carryYear && <button onClick={onCarry} disabled={carrying} style={{ ...btn(GOLD, "#111"), opacity: carrying ? 0.7 : 1 }}>{carrying ? `LOADING ${carryYear}…` : `CARRY OVER TO ${carryYear} →`}</button>}
      <button onClick={onFull} style={btn("rgba(0,0,0,0.45)")}>FULL RESULTS</button>
      <button onClick={onNew} style={btn("rgba(0,0,0,0.45)")}>NEW SIM</button>
    </div>
  );

  if (!h) {
    return (
      <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", color: "#fff", fontFamily: FONT, fontSize: 34 }}>
        THE DRAFT IS COMPLETE
        {controls}
      </div>
    );
  }

  const b = data.branding?.[h.team] || {};
  const c1 = b.Color1 || "#0b2a55";
  const c2 = accentOf({ c1, c2: b.Color2 || GOLD });
  const deep = shade(c1, 0.2);
  const teamLogo = b.LogoDark || b.Logo1 || "";
  const teamName = NFL_TEAMS[h.team] || `${b.City || ""} ${b.Team || h.team}`.trim();
  const needs = h.needs?.items?.length ? groupedNeeds(h.needs) : null;
  const [lead, ...rest] = h.rows;
  // The rest read down the columns: 1–x down the left, then the right.
  const perCol = rest.length > 6 ? Math.ceil(rest.length / 2) : rest.length;
  const compact = rest.length > 8;

  return (
    <div style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", display: "flex", fontFamily: FONT, color: "#fff",
      background: `radial-gradient(900px 600px at 18% 30%, ${shade(c1, 0.85)} 0%, ${deep} 65%, #050a14 100%)` }}>
      {teamLogo && <img src={teamLogo} alt="" style={{ position: "absolute", left: -160, bottom: -170, width: 640, height: 640, objectFit: "contain", opacity: 0.07, pointerEvents: "none" }} />}
      <div style={{ position: "absolute", inset: 0, background: "repeating-linear-gradient(62deg, rgba(255,255,255,0.025) 0 2px, transparent 2px 28px)", pointerEvents: "none" }} />

      {/* The team and its grade. */}
      <div style={{ position: "relative", width: 470, flexShrink: 0, padding: "40px 34px 34px 44px", display: "flex", flexDirection: "column" }}>
        <div style={{ ...fade(0), display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 36, height: 5, background: c2, borderRadius: 3 }} />
          <span style={{ fontSize: 16, fontWeight: 900, letterSpacing: "0.32em", color: c2 }}>{data.year} DRAFT RECAP</span>
        </div>
        <div style={{ ...fade(0.1), display: "flex", alignItems: "center", gap: 18, marginTop: 24 }}>
          {teamLogo && <img src={teamLogo} alt="" style={{ width: 110, height: 110, objectFit: "contain", filter: "drop-shadow(0 8px 20px rgba(0,0,0,0.45))" }} />}
          <div style={{ fontSize: 38, fontWeight: 900, lineHeight: 0.98, textTransform: "uppercase" }}>{teamName}</div>
        </div>

        <div style={{ ...fade(0.25), marginTop: 34, display: "flex", alignItems: "stretch", gap: 0, borderRadius: 18, overflow: "hidden", border: "1px solid rgba(255,255,255,0.12)", background: "rgba(0,0,0,0.3)" }}>
          <div style={{ width: 190, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "18px 0", background: `linear-gradient(160deg, ${shade(c1, 1.1)}, ${shade(c1, 0.5)})` }}>
            <div style={{ fontFamily: BODY, fontSize: 12, fontWeight: 900, letterSpacing: "0.24em", opacity: 0.85 }}>CLASS GRADE</div>
            <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 1, color: "#fff", textShadow: `0 0 30px ${gradeColor(h.letter)}66` }}>{h.letter}</div>
          </div>
          <div style={{ flex: 1, padding: "18px 20px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}>
            <Stat label="PICKS" value={h.rows.length} c2={c2} />
            <Stat label="FIRST PICK" value={`NO. ${lead.pick.overall}`} c2={c2} />
            {h.trades?.length > 0 && <Stat label="TRADES" value={h.trades.length} c2={c2} />}
          </div>
        </div>

        {needs && (needs.met.length > 0 || needs.open.length > 0) && (
          <div style={{ ...fade(0.4), marginTop: 26 }}>
            {needs.met.length > 0 && <Chips label="NEEDS MET" items={needs.met.map((n) => needName(n.key))} color="#4ade80" />}
            {needs.open.length > 0 && <div style={{ marginTop: 12 }}><Chips label="STILL OPEN" items={needs.open.map((n) => needName(n.key))} color="#ff8a9a" /></div>}
          </div>
        )}

        <div style={{ ...fade(0.55), marginTop: "auto", display: "flex", alignItems: "center", gap: 14 }}>
          <img src={WdLogo} alt="We-Draft.com" style={{ height: 24, width: "auto" }} />
          {username && <span style={{ width: 1, height: 22, background: "rgba(255,255,255,0.3)" }} />}
          {username && <span style={{ fontSize: 19, fontWeight: 900, letterSpacing: "0.04em" }}>{username}</span>}
        </div>
      </div>

      {/* The class. */}
      <div style={{ position: "relative", flex: 1, minWidth: 0, padding: "34px 40px 60px 10px", display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={fade(0.2)}><Featured row={lead} c1={c1} c2={c2} deep={deep} /></div>
        {rest.length > 0 && (
          <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: perCol < rest.length ? "1fr 1fr" : "1fr", gridTemplateRows: `repeat(${perCol}, minmax(0, 1fr))`, gridAutoFlow: "column", gap: compact ? 6 : 10, alignContent: "start" }}>
            {rest.map((r, i) => <div key={r.pick.overall} style={{ ...fade(0.35 + i * 0.08), minHeight: 0 }}><Row row={r} c1={c1} c2={c2} deep={deep} compact={compact} /></div>)}
          </div>
        )}
      </div>

      {controls}
    </div>
  );
}

function Stat({ label, value, c2 }) {
  return (
    <div style={{ lineHeight: 1 }}>
      <div style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.22em", color: c2 }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function Chips({ label, items, color }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.2em", color, marginRight: 4 }}>{label}</span>
      {items.slice(0, 4).map((t) => (
        <span key={t} style={{ fontSize: 13, fontWeight: 900, padding: "5px 10px", borderRadius: 8, background: "rgba(0,0,0,0.3)", border: `1px solid ${color}55`, color: "#fff", textTransform: "uppercase" }}>{t}</span>
      ))}
    </div>
  );
}

// The first pick: his cut-out action shot fitted top to bottom (else his
// headshot medallion), the pick and his grade.
const FEATURE_H = 300;
function Featured({ row, c1, c2, deep }) {
  const { pick, prospect: p, letter } = row;
  const photo = usePickPhoto(p.id);
  const action = photo?.kind === "action";
  const pw = action ? Math.max(260, Math.min(440, placedWidth(photo, FEATURE_H) + 40)) : 300;
  const onRight = action && photo.facing === "left";
  const last = String(p.Last || "").toUpperCase();
  const photoBox = (
    <div style={{ position: "relative", width: pw, height: FEATURE_H, flexShrink: 0, overflow: "hidden", background: `radial-gradient(80% 75% at 50% 60%, ${shade(c1, 1.2)} 0%, ${shade(c1, 0.5)} 70%, ${deep} 100%)` }}>
      {action && <PlacedShot photo={photo} width={pw} height={FEATURE_H} />}
      {photo?.kind === "headshot" && <Medallion photo={photo} c1={c1} c2={c2} deep={deep} size={240} style={{ position: "absolute", left: (pw - 240) / 2, top: (FEATURE_H - 240) / 2 }} />}
      {photo && !photo.url && schoolLogo(p) && <img src={schoolLogo(p)} alt="" style={{ position: "absolute", left: "22%", top: "22%", width: "56%", height: "56%", objectFit: "contain" }} />}
    </div>
  );
  return (
    <div style={{ display: "flex", height: FEATURE_H, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(255,255,255,0.14)", background: `linear-gradient(${onRight ? 270 : 90}deg, ${shade(c1, 0.45)}, rgba(0,0,0,0.35))`, boxShadow: "0 14px 40px rgba(0,0,0,0.4)" }}>
      {!onRight && photoBox}
      <div style={{ flex: 1, minWidth: 0, padding: "0 30px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: 15, fontWeight: 900, letterSpacing: "0.24em", color: c2 }}>{ordinal(pick.round).toUpperCase()} ROUND  /  PICK {pick.overall}</div>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: "0.08em", opacity: 0.8, marginTop: 14, lineHeight: 1 }}>{String(p.First || "").toUpperCase()}</div>
        <div style={{ fontSize: Math.min(84, Math.floor(560 / Math.max(1, last.length * 0.8))), fontWeight: 900, lineHeight: 0.95, whiteSpace: "nowrap" }}>{last}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 16, minWidth: 0 }}>
          <span style={{ fontSize: 18, fontWeight: 900, padding: "5px 12px", borderRadius: 7, background: c2, color: "#111", flexShrink: 0 }}>{p.Position}</span>
          {schoolLogo(p) && <img src={schoolLogo(p)} alt="" style={{ width: 32, height: 32, objectFit: "contain", flexShrink: 0 }} />}
          <span style={{ fontSize: 18, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{String(p.School || "").toUpperCase()}</span>
          <span style={{ fontFamily: BODY, fontSize: 14, fontWeight: 800, opacity: 0.7, whiteSpace: "nowrap" }}>{[p.rank ? `Board #${p.rank}` : "", ft(p.height), p.weight ? `${p.weight} lbs` : ""].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      <Grade letter={letter} big />
      {onRight && photoBox}
    </div>
  );
}

// One of the rest: headshot medallion, the pick, his name, position + school, grade.
function Row({ row, c1, c2, deep, compact }) {
  const { pick, prospect: p, letter } = row;
  const photo = usePickPhoto(p.id, { action: false });
  const size = compact ? 46 : 62;
  return (
    <div style={{ height: "100%", maxHeight: compact ? 62 : 86, display: "flex", alignItems: "center", gap: 14, padding: compact ? "6px 12px" : "10px 14px", borderRadius: 12, background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.1)", boxSizing: "border-box", minWidth: 0 }}>
      <div style={{ width: compact ? 92 : 104, flexShrink: 0, lineHeight: 1.05, whiteSpace: "nowrap" }}>
        <div style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.16em", color: c2 }}>ROUND {pick.round}</div>
        <div style={{ fontSize: compact ? 20 : 24, fontWeight: 900 }}>NO. {pick.overall}</div>
      </div>
      {photo?.url
        ? <Medallion photo={photo} c1={c1} c2={c2} deep={deep} size={size} style={{ flexShrink: 0, boxShadow: "none" }} />
        : <span style={{ width: size, height: size, borderRadius: "50%", flexShrink: 0, background: "rgba(255,255,255,0.06)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{schoolLogo(p) && <img src={schoolLogo(p)} alt="" style={{ width: "62%", height: "62%", objectFit: "contain" }} />}</span>}
      <div style={{ flex: 1, minWidth: 0, lineHeight: 1.1 }}>
        <div style={{ fontSize: compact ? 18 : 22, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textTransform: "uppercase" }}>{p.First} {p.Last}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, fontFamily: BODY, fontSize: 13, fontWeight: 800, color: "#c9d4e5", minWidth: 0 }}>
          <span style={{ fontFamily: FONT, color: c2 }}>{p.Position}</span>
          {schoolLogo(p) && <img src={schoolLogo(p)} alt="" style={{ width: 18, height: 18, objectFit: "contain" }} />}
          <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.School}</span>
        </div>
      </div>
      <Grade letter={letter} />
    </div>
  );
}

function Grade({ letter, big = false }) {
  const c = gradeColor(letter);
  return (
    <div style={{ flexShrink: 0, alignSelf: "center", width: big ? 110 : 54, height: big ? 110 : 54, marginRight: big ? 26 : 0, borderRadius: big ? 18 : 12, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      background: `${c}22`, border: `2px solid ${c}`, lineHeight: 1 }}>
      {big && <div style={{ fontFamily: BODY, fontSize: 11, fontWeight: 900, letterSpacing: "0.2em", color: c }}>GRADE</div>}
      <div style={{ fontSize: big ? 56 : 26, fontWeight: 900, color: "#fff", marginTop: big ? 4 : 0 }}>{letter}</div>
    </div>
  );
}
