// src/components/UserAvatar.jsx
//
// Profile pictures. For now a user picks from a fixed set — no uploads:
//   { kind: "nfl", id: "NYJ", dark }     an NFL team logo
//   { kind: "cfb", id: "Ohio State", dark } a college (FBS) logo
//   { kind: "wd" }                        the We-Draft.com badge
//   { kind: "draft" }                     the NFL Draft logo (utils/draftLogos.js)
//   { kind: "kc" }                        King Cold — that account only
//                                         (firestore.rules: admins only)
//   { kind: "creator", id }               a We-Draft.com creator's own picture
//                                         (creatorProfiles/{id}.photo —
//                                         utils/creators.js; rules: own id only)
// `dark`: the team's dark logo on its own color (Color1); otherwise the
// regular logo on white. `alt`: the team's alternate logo (Logo2 — mostly
// throwbacks) instead, on white or on Color1 the same way; falls back to
// the main logo if a team has none. Stored as users/{uid}.avatar — only ids, never a
// URL, so the image always comes from our own team data. No avatar → the
// name's first letter on gold, as before.
import { useEffect, useState } from "react";
import { getSiteSnapshot } from "../utils/siteSnapshots";
import wdBadge from "../assets/wd-badge.png";
import kingCold from "../assets/avatar-king-cold.png";
import { draftLogo } from "../utils/draftLogos";
import { loadCreatorProfile } from "../utils/creators";

const GOLD = "#f6a21d";
// The NFL Draft logo year shown as a profile picture.
const DRAFT_LOGO_YEAR = 2027;

// Both team lists, loaded once for the whole app.
let catalogPromise = null;
let catalogCache = null;
export function loadAvatarCatalog() {
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      getSiteSnapshot("_nflBranding").catch(() => null),
      getSiteSnapshot("_cfbTeams").catch(() => null),
    ]).then(([nfl, cfb]) => {
      catalogCache = { nfl: nfl?.teams || {}, cfb: Object.fromEntries(Object.values(cfb?.teams || {}).filter((t) => t.School).map((t) => [t.School, t])) };
      return catalogCache;
    });
  }
  return catalogPromise;
}
export function useAvatarCatalog(enabled = true) {
  const [cat, setCat] = useState(catalogCache);
  useEffect(() => {
    if (!enabled || catalogCache) return undefined;
    let live = true;
    loadAvatarCatalog().then((c) => live && setCat(c));
    return () => { live = false; };
  }, [enabled]);
  return cat;
}

// → { src, bg, full } or null. full: the image is already a filled circle /
// square (no padding).
export function resolveAvatar(avatar, cat) {
  if (!avatar?.kind) return null;
  if (avatar.kind === "wd") return { src: wdBadge, bg: "#fff", full: true };
  if (avatar.kind === "kc") return { src: kingCold, bg: "#0055a5", full: true };
  if (avatar.kind === "draft") return { src: draftLogo(DRAFT_LOGO_YEAR), bg: "#fff", scale: 0.84 };
  if (avatar.kind === "creator") return null; // resolved in the component (async photo)
  if (!cat) return { pending: true };
  const t = avatar.kind === "nfl" ? cat.nfl[avatar.id] : avatar.kind === "cfb" ? cat.cfb[avatar.id] : null;
  if (!t) return null;
  if (avatar.alt && t.Logo2) return { src: t.Logo2, bg: avatar.dark ? t.Color1 || "#0055a5" : "#fff" };
  if (avatar.dark) {
    const src = (avatar.kind === "cfb" ? t.LogoBlack || t.LogoDark : t.LogoDark) || t.Logo1 || "";
    return src ? { src, bg: t.Color1 || "#0055a5" } : null;
  }
  return t.Logo1 ? { src: t.Logo1, bg: "#fff" } : null;
}

export function avatarLabel(avatar, cat) {
  if (!avatar?.kind) return "";
  if (avatar.kind === "wd") return "We-Draft.com";
  if (avatar.kind === "kc") return "King Cold";
  if (avatar.kind === "creator") return "Your picture";
  if (avatar.kind === "draft") return "NFL Draft";
  const alt = avatar.alt ? " (Alt)" : "";
  if (avatar.kind === "nfl") { const t = cat?.nfl?.[avatar.id]; return (t ? `${t.City || ""} ${t.Team || ""}`.trim() : avatar.id) + alt; }
  return avatar.id + alt;
}

export default function UserAvatar({ avatar, name = "", size = 36, ring = "#fff", ringWidth, style }) {
  const cat = useAvatarCatalog(!!avatar && (avatar.kind === "nfl" || avatar.kind === "cfb"));
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [avatar?.kind, avatar?.id, avatar?.dark, avatar?.alt]);
  // A creator's own picture lives on their public profile.
  const creatorId = avatar?.kind === "creator" ? avatar.id : null;
  const [creatorPhoto, setCreatorPhoto] = useState(undefined);
  useEffect(() => {
    if (!creatorId) return undefined;
    let live = true;
    setCreatorPhoto(undefined);
    loadCreatorProfile(creatorId).then((p) => live && setCreatorPhoto(p?.photo || null));
    return () => { live = false; };
  }, [creatorId, avatar?.photoKey]);
  const r = broken ? null
    : creatorId ? (creatorPhoto === undefined ? { pending: true } : creatorPhoto ? { src: creatorPhoto, bg: "#fff", full: true } : null)
    : resolveAvatar(avatar, cat);
  const bw = ringWidth ?? Math.max(1.5, Math.round(size / 22));
  const box = {
    width: size, height: size, borderRadius: "50%", flexShrink: 0, overflow: "hidden", boxSizing: "border-box",
    border: ring ? `${bw}px solid ${ring}` : "none", display: "inline-flex", alignItems: "center", justifyContent: "center", ...style,
  };
  if (r?.pending) return <span aria-hidden="true" style={{ ...box, background: "#e2e8f0" }} />;
  if (!r) {
    const initial = (name || "?").trim()[0]?.toUpperCase() || "?";
    return (
      <span aria-hidden="true" style={{ ...box, background: GOLD, color: "#0b2545", fontWeight: 900, fontSize: Math.round(size * 0.44), lineHeight: 1, fontFamily: "'Arial Black', Arial, sans-serif" }}>
        {initial}
      </span>
    );
  }
  return (
    <span style={{ ...box, background: r.bg }}>
      <img src={r.src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)}
        style={r.full ? { width: "100%", height: "100%", objectFit: "cover" } : { width: `${(r.scale || 0.72) * 100}%`, height: `${(r.scale || 0.72) * 100}%`, objectFit: "contain" }} />
    </span>
  );
}
