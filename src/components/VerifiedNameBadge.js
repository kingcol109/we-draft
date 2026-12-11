import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import verifiedBadgeIcon from "../assets/verified.png";
import { cssRect, viewportCssWidth, viewportCssHeight } from "../utils/pageZoom";
import { creatorThemeOf } from "../utils/creators";
import { textOn } from "../utils/teamColors";
import UserAvatar from "./UserAvatar";

// Module-level, not component state — socials for a given uid are fetched
// at most once per page load no matter how many rows/badges for that same
// person get hovered (a standings board can show the same verified user
// several times across different weeks/scopes).
const socialsCache = new Map(); // uid -> { youtube, x, instagram, tiktok, twitch, avatar, username, creator }

// Handles are stored as whatever the user/admin typed — this strips a
// leading "@" or a pasted full profile URL down to the bare handle before
// building the actual link, so "@handle", "handle", and a full
// youtube.com/@handle-style paste all resolve to the same place.
export function toHandle(raw) {
  if (!raw) return "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  const afterSlash = trimmed.includes("/") ? trimmed.split("/").pop() : trimmed;
  return afterSlash.replace(/^@/, "");
}

// Brand marks (simple, single-color SVG paths) on each platform's color.
const svg = (d, vb = "0 0 24 24") => <svg viewBox={vb} width="15" height="15" fill="#fff" aria-hidden="true"><path d={d} /></svg>;
export const SOCIAL_PLATFORMS = [
  { key: "youtube", label: "YouTube", bg: "#ff0000", icon: svg("M23 7.2s-.2-1.6-.9-2.3c-.9-.9-1.9-.9-2.3-1C16.5 3.6 12 3.6 12 3.6s-4.5 0-7.8.3c-.4.1-1.4.1-2.3 1C1.2 5.6 1 7.2 1 7.2S.8 9 .8 10.9v1.8c0 1.9.2 3.7.2 3.7s.2 1.6.9 2.3c.9.9 2 .9 2.5 1 1.8.2 7.6.2 7.6.2s4.5 0 7.8-.3c.4-.1 1.4-.1 2.3-1 .7-.7.9-2.3.9-2.3s.2-1.9.2-3.7v-1.8C23.2 9 23 7.2 23 7.2zM9.7 14.9V8.6l6 3.2-6 3.1z"), href: (h) => `https://youtube.com/@${toHandle(h)}` },
  { key: "x", label: "X", bg: "#000000", icon: svg("M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.3h7l4.8 6.4 5.5-6.4zm-1.2 17.9h1.9L7.1 4.2H5.1l11.9 16z"), href: (h) => `https://x.com/${toHandle(h)}` },
  { key: "instagram", label: "Instagram", bg: "linear-gradient(45deg, #f9ce34, #ee2a7b 50%, #6228d7)", icon: svg("M12 7.3A4.7 4.7 0 1 0 12 16.7 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0zM21.9 8.2c-.1-1.6-.4-3-1.6-4.2-1.2-1.2-2.6-1.5-4.2-1.6-1.6-.1-6.6-.1-8.3 0-1.6.1-3 .4-4.2 1.6C2.4 5.2 2.1 6.6 2 8.2c-.1 1.6-.1 6.6 0 8.3.1 1.6.4 3 1.6 4.2 1.2 1.2 2.6 1.5 4.2 1.6 1.6.1 6.6.1 8.3 0 1.6-.1 3-.4 4.2-1.6 1.2-1.2 1.5-2.6 1.6-4.2.1-1.7.1-6.6 0-8.3zm-2.1 10.1c-.3.9-1 1.6-1.9 1.9-1.3.5-4.4.4-5.9.4s-4.6.1-5.9-.4c-.9-.3-1.6-1-1.9-1.9-.5-1.3-.4-4.4-.4-5.9s-.1-4.6.4-5.9c.3-.9 1-1.6 1.9-1.9C7.4 4.1 10.5 4.2 12 4.2s4.6-.1 5.9.4c.9.3 1.6 1 1.9 1.9.5 1.3.4 4.4.4 5.9s.1 4.6-.4 5.9z"), href: (h) => `https://instagram.com/${toHandle(h)}` },
  { key: "tiktok", label: "TikTok", bg: "#000000", icon: svg("M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.7a5.7 5.7 0 0 0-.8-.1 5.7 5.7 0 1 0 5.7 5.7V9a7.3 7.3 0 0 0 4.3 1.4V7.3a4.3 4.3 0 0 1-3.2-1.5z"), href: (h) => `https://tiktok.com/@${toHandle(h)}` },
  { key: "twitch", label: "Twitch", bg: "#9146ff", icon: svg("M4.3 2 3 5.4v13.8h4.7V22h2.6l2.7-2.8h3.9l5.2-5.2V2H4.3zm15.9 11.2-2.9 3h-4.7l-2.6 2.6v-2.6H6.1V3.8h14.1v9.4zM17.3 7.1v5.3h-1.8V7.1h1.8zm-4.9 0v5.3h-1.8V7.1h1.8z"), href: (h) => `https://twitch.tv/${toHandle(h)}` },
];
// The card's fade-in, added to the page once.
let styled = false;
function ensureStyle() {
  if (styled || typeof document === "undefined") return;
  styled = true;
  const el = document.createElement("style");
  el.textContent = "@keyframes wd-vcard-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}} .wd-vcard-link:hover{background:#f1f5f9}";
  document.head.appendChild(el);
}


// ── Verified-only profile hover card (modernized 2026-12-10: their picture,
// name, @username, a Creator chip, one row per social with its brand mark,
// TikTok/Twitch too). Wraps a display name (plus its own
// verified checkmark) so hovering (desktop) or tapping (mobile — there's no
// hover to trigger on touch) shows a card linking out to whichever
// of YouTube/X/Instagram/TikTok/Twitch this person has added on their own profile
// (UserProfile.js) or had added for them (AdminPanel.js's Users section) —
// both write the same users/{uid}.youtube/x/instagram fields this reads.
// An unverified name renders exactly as it always did (plain text, no
// badge, no popover) — this component is meant to be dropped in anywhere a
// name+VerifiedBadge pair already exists, everywhere in the app, not just a
// single page's own list.
//
// Rendered through a portal straight onto document.body rather than as a
// child of whatever card/row the name sits in — several of those cards
// (PlayerProfile's evaluation cards, GamePage's picks feed rows) clip
// overflowing content with `overflow: hidden`, which was silently eating
// the popover any time the name was near the top of one of those cards (no
// room to open upward before hitting that clip). Position is measured
// against the anchor's real on-screen rect and re-measured against the
// popover's own actual size once it's rendered (useLayoutEffect, before
// paint) so it flips above/below/left/right as needed to always land fully
// on-screen, regardless of how many links are in it or where the name sits
// on the page. ──
export default function VerifiedNameBadge({ uid, name, verified, size = 13, fallback = "Anonymous Fan" }) {
  const [socials, setSocials] = useState(() => socialsCache.get(uid) || null);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false); // click/tap-toggled — the only way in on mobile
  const [loading, setLoading] = useState(false);
  const [pos, setPos] = useState(null); // { top, left } — viewport (fixed) coordinates
  const anchorRef = useRef(null);
  const popoverRef = useRef(null);
  const hideTimer = useRef(null);
  const open = hoverOpen || pinnedOpen;

  const ensureSocials = async () => {
    if (!uid) return;
    // Another badge for this same uid elsewhere on the page may have
    // already populated the cache after this one mounted (with socials
    // still null) — pick that up now instead of silently staying empty
    // forever just because this instance's own fetch never ran.
    if (socialsCache.has(uid)) { setSocials(socialsCache.get(uid)); return; }
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, "users", uid));
      const data = snap.exists() ? snap.data() : {};
      const s = {
        youtube: data.youtube || "", x: data.x || "", instagram: data.instagram || "", tiktok: data.tiktok || "", twitch: data.twitch || "",
        avatar: data.avatar || null, username: data.username || "", creator: data.creator === true,
        theme: data.creator === true ? creatorThemeOf(data) : null,
        // Their public page, when they've turned it on (utils/creatorPage.js).
        page: data.creator === true && data.creatorPage === true && data.creatorId ? `/creator/${data.creatorId}` : "",
      };
      socialsCache.set(uid, s);
      setSocials(s);
    } catch (e) {
      console.error("Verified socials fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  // First pass — a reasonable guess (top-left corner, roughly centered
  // under the name using an assumed width) before the popover's own real
  // size is known; the layout effect below corrects it to the popover's
  // actual measured size the instant it renders, before the browser paints
  // — so this guess is never actually visible, just a starting point for
  // that measurement to react to.
  // (ASSUMED_WIDTH — the card's fixed width, module level below.)
  const guessPosition = () => {
    const rect = anchorRef.current && cssRect(anchorRef.current);
    if (!rect) return;
    setPos({ top: rect.bottom + 8, left: rect.left + rect.width / 2 - ASSUMED_WIDTH / 2 });
  };

  const handleMouseEnter = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    ensureStyle();
    guessPosition();
    setHoverOpen(true);
    ensureSocials();
  };
  // Small delay before actually closing — lets the pointer travel from the
  // name down into the popover itself (to click a link) without it
  // vanishing mid-move.
  const handleMouseLeave = () => {
    hideTimer.current = setTimeout(() => setHoverOpen(false), 150);
  };
  // Tap/click toggles independently of hover — the only way this ever
  // opens on a touch device, where "hover" never fires at all.
  const handleClick = (e) => {
    if (!verified) return;
    e.stopPropagation();
    if (!pinnedOpen) { ensureStyle(); guessPosition(); ensureSocials(); }
    setPinnedOpen((v) => !v);
  };

  // Closes a pinned (tapped-open) popover on an outside tap/click — hover-
  // opened ones already close themselves via handleMouseLeave.
  useEffect(() => {
    if (!pinnedOpen) return;
    const handleOutside = (e) => {
      if (anchorRef.current?.contains(e.target)) return;
      if (popoverRef.current?.contains(e.target)) return;
      setPinnedOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [pinnedOpen]);

  // Second, exact pass — once the popover has actually rendered (still
  // before paint, via useLayoutEffect), clamp/flip it against the real
  // viewport using its own real measured size instead of the ASSUMED_WIDTH
  // guess above. Flips above the name if there's no room below (this is
  // the actual fix for the popover getting clipped/hidden when the name
  // sits near the top of an `overflow: hidden` card — see this file's own
  // top comment), and clamps both axes so it never runs off any edge no
  // matter where the name is on the page.
  useLayoutEffect(() => {
    if (!open || !pos || !popoverRef.current || !anchorRef.current) return;
    const anchorRect = cssRect(anchorRef.current);
    const popRect = cssRect(popoverRef.current);
    const margin = 8;
    let top = anchorRect.bottom + margin;
    if (top + popRect.height > viewportCssHeight() - margin) {
      top = anchorRect.top - popRect.height - margin;
    }
    top = Math.max(margin, Math.min(top, viewportCssHeight() - popRect.height - margin));
    let left = anchorRect.left + anchorRect.width / 2 - popRect.width / 2;
    left = Math.max(margin, Math.min(left, viewportCssWidth() - popRect.width - margin));
    if (Math.abs(left - pos.left) > 1 || Math.abs(top - pos.top) > 1) {
      setPos({ top, left });
    }
  }, [open, pos]);

  // Every verified name gets the card — their picture and name even with no links.
  const showPopover = verified && open && pos;

  return (
    <span
      ref={anchorRef}
      style={{ position: "relative", display: "inline-flex", alignItems: "center", cursor: verified ? "pointer" : "default" }}
      onMouseEnter={verified ? handleMouseEnter : undefined}
      onMouseLeave={verified ? handleMouseLeave : undefined}
      onClick={handleClick}
    >
      <span>{name || fallback}</span>
      {verified && (
        <img
          src={verifiedBadgeIcon} alt="Verified" title="Verified"
          style={{ width: size, height: size, marginLeft: "5px", flexShrink: 0, verticalAlign: "middle" }}
        />
      )}
      {showPopover && createPortal(
        <div
          ref={popoverRef}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onClick={(e) => e.stopPropagation()}
          style={{ ...VERIFIED_CARD_STYLE, position: "fixed", top: pos.top, left: pos.left, zIndex: 2000, cursor: "default", animation: "wd-vcard-in .16s ease-out" }}
        >
          <VerifiedCardBody socials={socials} name={name} fallback={fallback} loading={loading} />
        </div>,
        document.body
      )}
    </span>
  );
}

const ASSUMED_WIDTH = 272;
// The card itself (header, picture, name, links) — the hover popover above,
// and the live mock-up in Profile → Creator (CreatorSetupForm).
export const VERIFIED_CARD_STYLE = {
  width: ASSUMED_WIDTH, boxSizing: "border-box", background: "#fff", borderRadius: 16, overflow: "hidden", whiteSpace: "normal", textAlign: "left",
  boxShadow: "0 18px 44px rgba(6,22,44,0.28), 0 2px 6px rgba(6,22,44,0.12)", border: "1px solid rgba(6,22,44,0.08)",
  fontFamily: "Arial, sans-serif", color: "#0f1b2d",
};
export function VerifiedCardBody({ socials, name, fallback = "Anonymous Fan", loading = false }) {
  const links = socials ? SOCIAL_PLATFORMS.filter((p) => socials[p.key]) : [];
  return (
    <>
      {/* The header: the site's colors — or a creator's own theme (base
          + corner, creatorTheme) — their picture over its edge. */}
      <div style={{ height: 52, position: "relative", background: socials?.theme
        ? `radial-gradient(140% 190% at 100% 0%, ${socials.theme.corner}cc 0%, ${socials.theme.corner}00 58%), linear-gradient(120deg, ${socials.theme.base} 0%, ${socials.theme.base} 100%)`
        : "linear-gradient(120deg, #06162c 0%, #0b2545 45%, #0055a5 100%)" }}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: socials?.theme?.corner || "#f6a21d" }} />
        {socials?.creator && (
          <span style={{ position: "absolute", top: 10, right: 12, fontSize: 10, fontWeight: 900, letterSpacing: "0.12em", color: textOn(socials?.theme?.corner || "#f6a21d"), background: socials?.theme?.corner || "#f6a21d", borderRadius: 999, padding: "3px 9px", fontFamily: "'Arial Black', Arial, sans-serif" }}>CREATOR</span>
        )}
      </div>
      <div style={{ padding: "0 16px 14px" }}>
        <div style={{ marginTop: -28, position: "relative", zIndex: 1, lineHeight: 0 }}>
          <UserAvatar avatar={socials?.avatar} name={name || fallback} size={56} ring="#fff" ringWidth={3} style={{ boxShadow: "0 4px 12px rgba(0,0,0,0.18)" }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
          <span style={{ fontSize: 16, fontWeight: 900, fontFamily: "'Arial Black', Arial, sans-serif", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name || fallback}</span>
          <img src={verifiedBadgeIcon} alt="Verified" style={{ width: 15, height: 15, flexShrink: 0 }} />
        </div>
        {socials?.username && socials.username !== name && <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", marginTop: 2 }}>@{socials.username}</div>}
        <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", marginTop: 4 }}>{socials?.creator ? "Verified We-Draft.com creator" : "Verified on We-Draft.com"}</div>

        {loading && !socials ? (
          <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
            {[0, 1].map((i) => <div key={i} style={{ height: 38, borderRadius: 10, background: "#f1f5f9" }} />)}
          </div>
        ) : links.length > 0 ? (
          <div style={{ display: "grid", gap: 4, marginTop: 12 }}>
            {links.map((p) => (
              <a key={p.key} className="wd-vcard-link" href={p.href(socials[p.key])} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", margin: "0 -8px", borderRadius: 10, textDecoration: "none", color: "#0f1b2d", transition: "background .12s" }}>
                <span style={{ width: 28, height: 28, borderRadius: 8, background: p.bg, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{p.icon}</span>
                <span style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
                  <span style={{ display: "block", fontSize: 12.5, fontWeight: 900 }}>{p.label}</span>
                  <span style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#64748b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{toHandle(socials[p.key])}</span>
                </span>
                <span aria-hidden="true" style={{ color: "#94a3b8", fontSize: 13, fontWeight: 900 }}>↗</span>
              </a>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8", marginTop: 10 }}>No links added yet.</div>
        )}
        {socials?.page && (
          <a href={socials.page} onClick={(e) => e.stopPropagation()}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, padding: "9px 12px", borderRadius: 10, textDecoration: "none", fontSize: 12.5, fontWeight: 900, letterSpacing: ".04em",
              background: socials?.theme?.base || "#0b2545", color: "#fff", boxShadow: `inset 0 -3px 0 ${socials?.theme?.corner || "#f6a21d"}` }}>
            See {name || fallback}'s page →
          </a>
        )}

      </div>
    </>
  );
}
