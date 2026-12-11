// src/components/draftSim/PickTakeover.jsx — Creator Sim's pick takeover
// (user, 2026-12-10): when the creator's team picks, the whole frame turns
// into that pick for a few seconds.
// The photo (pickPhotos.js): his action shot cut out and fitted top to
// bottom — nothing above or below him — on the team's colors. Which side by
// the way he faces: center / right-facing on the left, left-facing on the
// right (facing the words either way). No action shot: his headshot in a
// medallion, centered; neither: his school's logo.
// The words: THE PICK IS IN, team + round / pick, name, position + school,
// board rank / height / weight, the creator's We-Draft username.
// Waits (up to a couple of seconds) for the photo so nothing jumps; fades only.
import { useEffect, useState } from "react";
import { NFL_TEAMS } from "../../utils/coachHistory";
import WdLogo from "../../assets/Logo2.png";
import { usePickPhoto, PlacedShot, placedWidth } from "./pickPhotos";

const FONT = "'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
export const shade = (h, f) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || "").trim());
  if (!m) return "#0b1220";
  return `#${[0, 2, 4].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(m[1].slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("")}`;
};
export const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) || n % 10 > 3 ? 0 : n % 10]}`;
export const ft = (inches) => (inches ? `${Math.floor(inches / 12)}'${inches % 12}"` : "");
const WAIT_MS = 2500;

// frame: { w, h }; card: { id, first, last, pos, school, logo, pick, round,
// team, rank, height, weight }; brand: the team's nfl branding; c2: its
// readable accent; username: the creator's We-Draft username; ms: how long
// it holds once shown; onDone.
export default function PickTakeover({ frame, card, brand = {}, c2 = "#f6a21d", username = "", ms = 7000, onDone }) {
  const loaded = usePickPhoto(card.id);
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), WAIT_MS); return () => clearTimeout(t); }, []);
  const photo = loaded || (late ? { kind: "", url: "" } : null);
  const ready = !!photo;

  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    const a = requestAnimationFrame(() => setShown(true));
    const out = setTimeout(() => setShown(false), ms - 450);
    const end = setTimeout(onDone, ms);
    return () => { cancelAnimationFrame(a); clearTimeout(out); clearTimeout(end); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ready) return null;

  const c1 = brand.Color1 || "#0b2a55";
  const deep = shade(c1, 0.2);
  const H = frame.h;
  // The photo side's width: the cut-out's own at full height (within reason).
  const action = photo.kind === "action";
  // Placed the way it's set for graphics: the card's top to its split, the frame's top to bottom.
  const pw = action ? Math.max(600, Math.min(1000, placedWidth(photo, H) + 60)) : 720;
  const onRight = action && photo.facing === "left";
  const side = frame.w - pw;

  const first = String(card.first || "").toUpperCase();
  const last = String(card.last || "").toUpperCase();
  const lastSize = Math.min(132, Math.floor((side - 150) / Math.max(1, last.length * 0.8)));
  const teamLogo = brand.LogoDark || brand.Logo1 || "";
  const teamName = NFL_TEAMS[card.team] || card.team || "";
  const fade = (delay) => ({ opacity: shown ? 1 : 0, transition: `opacity .5s ease ${shown ? delay : 0}s` });
  const facts = [
    card.rank ? ["BOARD", `#${card.rank}`] : null,
    card.height ? ["HEIGHT", ft(card.height)] : null,
    card.weight ? ["WEIGHT", `${card.weight}`] : null,
  ].filter(Boolean);
  const edge = onRight ? "270deg" : "90deg";

  const photoSide = (
    <div style={{ position: "relative", width: pw, height: H, overflow: "hidden", flexShrink: 0, background: `radial-gradient(80% 70% at 50% 60%, ${shade(c1, 1.2)} 0%, ${shade(c1, 0.55)} 60%, ${deep} 100%)` }}>
      {/* Behind him: the team's logo, big and faint, and light stripes. */}
      {teamLogo && <img src={teamLogo} alt="" style={{ position: "absolute", left: "6%", top: "8%", width: "88%", height: "84%", objectFit: "contain", opacity: 0.12 }} />}
      <div style={{ position: "absolute", inset: 0, background: `repeating-linear-gradient(${onRight ? -62 : 62}deg, rgba(255,255,255,0.035) 0 2px, transparent 2px 26px)` }} />

      {action && (
        <PlacedShot photo={photo} width={pw} height={H} style={{ opacity: shown ? 1 : 0, transition: "opacity .6s ease" }} />
      )}
      {photo.kind === "headshot" && <Medallion photo={photo} c1={c1} c2={c2} deep={deep} size={520} style={{ position: "absolute", left: (pw - 520) / 2, top: (H - 520) / 2 - 10, ...fade(0.1) }} />}
      {!photo.url && card.logo && <img src={card.logo} alt="" style={{ position: "absolute", left: "24%", top: "24%", width: "52%", height: "52%", objectFit: "contain", ...fade(0.1) }} />}

      {/* Shade low, and a soft edge into the words. */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "26%", background: "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.4) 100%)" }} />
      <div style={{ position: "absolute", top: 0, bottom: 0, [onRight ? "left" : "right"]: 0, width: 160, background: `linear-gradient(${edge}, rgba(0,0,0,0) 0%, ${deep} 95%)` }} />
    </div>
  );

  const words = (
    <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: onRight ? "0 28px 0 84px" : "0 84px 0 28px", color: "#fff", fontFamily: FONT, minWidth: 0 }}>
      <div style={{ ...fade(0.1), display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 40, height: 5, background: c2, borderRadius: 3 }} />
        <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: "0.36em", color: c2 }}>THE PICK IS IN</span>
      </div>

      <div style={{ ...fade(0.25), display: "flex", alignItems: "center", gap: 16, marginTop: 22 }}>
        {teamLogo && (
          <span style={{ width: 70, height: 70, borderRadius: 16, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.14)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <img src={teamLogo} alt="" style={{ width: 52, height: 52, objectFit: "contain" }} />
          </span>
        )}
        <div style={{ lineHeight: 1.12, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 900, letterSpacing: "0.2em", opacity: 0.72, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{teamName.toUpperCase()}</div>
          <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: "0.03em", whiteSpace: "nowrap" }}>
            {card.round ? `${ordinal(card.round).toUpperCase()} ROUND` : "ROUND"}<span style={{ color: c2 }}>  /  </span>PICK {card.pick}
          </div>
        </div>
      </div>

      <div style={{ ...fade(0.45), marginTop: 38, paddingLeft: 22, borderLeft: `6px solid ${c2}` }}>
        <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: "0.1em", color: "rgba(255,255,255,0.8)", lineHeight: 1 }}>{first}</div>
        <div style={{ fontSize: lastSize, fontWeight: 900, lineHeight: 0.92, marginTop: 8, whiteSpace: "nowrap", textShadow: "0 4px 18px rgba(0,0,0,0.35)" }}>{last}</div>
      </div>

      <div style={{ ...fade(0.6), display: "flex", alignItems: "center", gap: 14, marginTop: 28, minWidth: 0 }}>
        <span style={{ fontSize: 24, fontWeight: 900, padding: "7px 16px", borderRadius: 8, background: c2, color: "#111", flexShrink: 0 }}>{card.pos}</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 12, minWidth: 0, padding: "6px 16px 6px 8px", borderRadius: 10, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)" }}>
          {card.logo && <img src={card.logo} alt="" style={{ width: 40, height: 40, objectFit: "contain", flexShrink: 0 }} />}
          <span style={{ fontSize: 22, fontWeight: 900, letterSpacing: "0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{String(card.school || "").toUpperCase()}</span>
        </span>
      </div>

      {facts.length > 0 && (
        <div style={{ ...fade(0.75), display: "flex", gap: 0, marginTop: 30, alignSelf: "flex-start", background: "rgba(0,0,0,0.28)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, overflow: "hidden" }}>
          {facts.map(([k, v], i) => (
            <div key={k} style={{ padding: "14px 26px", borderLeft: i ? "1px solid rgba(255,255,255,0.1)" : "none", minWidth: 110 }}>
              <div style={{ fontFamily: BODY, fontSize: 12, fontWeight: 900, letterSpacing: "0.22em", color: c2 }}>{k}</div>
              <div style={{ fontSize: 32, fontWeight: 900, marginTop: 5, lineHeight: 1 }}>{v}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ ...fade(0.95), display: "flex", alignItems: "center", gap: 16, marginTop: 42 }}>
        <img src={WdLogo} alt="We-Draft.com" style={{ height: 22, width: "auto", opacity: 0.9 }} />
        {username && <span style={{ width: 1, height: 22, background: "rgba(255,255,255,0.3)" }} />}
        {username && <span style={{ fontSize: 19, fontWeight: 900, letterSpacing: "0.04em" }}>{username}</span>}
      </div>
    </div>
  );

  return (
    <div onClick={onDone} role="presentation" style={{ position: "absolute", inset: 0, zIndex: 50, display: "flex", background: deep, cursor: "pointer", overflow: "hidden", ...fade(0) }}>
      {teamLogo && <img src={teamLogo} alt="" style={{ position: "absolute", [onRight ? "left" : "right"]: -140, top: "50%", width: 600, height: 600, marginTop: -300, objectFit: "contain", opacity: 0.05, pointerEvents: "none" }} />}
      {onRight ? <>{words}{photoSide}</> : <>{photoSide}{words}</>}
    </div>
  );
}

// A headshot in a team-colored circle: as much of him as fits, his face
// (pickPhotos headX) on the circle's middle, his shoulders at its foot.
export function Medallion({ photo, c1, c2, deep, size, style }) {
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", position: "relative", overflow: "hidden", border: `${Math.max(3, Math.round(size / 70))}px solid ${c2}`, boxSizing: "border-box",
      background: `radial-gradient(70% 70% at 50% 40%, ${shade(c1, 1.25)} 0%, ${shade(c1, 0.6)} 75%, ${deep} 100%)`, boxShadow: "0 18px 50px rgba(0,0,0,0.5)", ...style }}>
      {(() => {
        // All of him that fits (most of his shoulders), his face on the circle's middle.
        const ratio = photo.w && photo.h ? photo.w / photo.h : 1.37;
        const hgt = Math.min(size * 0.74, (size * 0.96) / ratio);
        const wid = hgt * ratio;
        const inner = size - 2 * Math.max(3, Math.round(size / 70));
        return <img src={photo.url} alt="" style={{ position: "absolute", left: inner / 2 - (photo.headX ?? 0.5) * wid, bottom: 0, height: hgt, width: wid }} />;
      })()}
    </div>
  );
}
