// src/components/player/PlayerTalk.jsx
//
// A player page's Talk tab: a mini player card with four one-tap reactions —
// Like (anyone, even signed out: players/{id}/reactions/{uid}.liked, the
// old header Like's data) and Hype / Bust / Gem (signed in, one at a time:
// reactions/{uid}.take), counted with count() queries — then his thread,
// which is the same posts /talk shows (components/talk/TalkFeed.jsx,
// utils/talk.js). Not for search engines: nothing loads for crawlers / the
// prerenderer, and the section is marked data-nosnippet.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { collection, query, getDoc, doc, setDoc, where, getCountFromServer, serverTimestamp } from "firebase/firestore";
import { db } from "../../firebase";
import { useAuth } from "../../context/AuthContext";
import { getAnonId } from "../../utils/anonId";
import { TalkIcon } from "./TalkIcons";
import TalkFeed from "../talk/TalkFeed";

// The three "takes" — one at a time per person.
const TAKES = [
  { key: "hype", label: "Hype", on: "#ea580c" },
  { key: "bust", label: "Bust", on: "#475569" },
  { key: "gem", label: "Gem", on: "#7c3aed" },
];

const isCrawler = () =>
  typeof navigator !== "undefined" && /bot|crawl|spider|slurp|prerender|headless|lighthouse|facebookexternalhit/i.test(navigator.userAgent || "");

// Starts loading only when the section gets near the screen (most visitors
// never scroll this far, so they cost no reads).
function useNearScreen(ref) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return undefined;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "600px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near, ref]);
  return near;
}

// ─── Mini player card + reactions ──────────────────────────────────────────
function useReactions(playerId, active) {
  const { user, login } = useAuth();
  const [counts, setCounts] = useState(null); // { like, hype, bust, gem }
  const [mine, setMine] = useState({ liked: false, take: null });
  const [busy, setBusy] = useState(false);
  const rid = user ? user.uid : null;

  useEffect(() => {
    if (!active || !playerId) return;
    let dead = false;
    const col = collection(db, "players", playerId, "reactions");
    const count = (q) => getCountFromServer(q).then((s) => s.data().count).catch(() => 0);
    Promise.all([
      count(query(col, where("liked", "==", true))),
      ...TAKES.map((t) => count(query(col, where("take", "==", t.key)))),
    ]).then(([like, hype, bust, gem]) => { if (!dead) setCounts({ like, hype, bust, gem }); });
    const myId = rid || getAnonId();
    getDoc(doc(col, myId)).then((s) => {
      if (dead || !s.exists()) return;
      const d = s.data();
      setMine({ liked: !!d.liked, take: d.take || null });
    }).catch(() => {});
    return () => { dead = true; };
  }, [playerId, active, rid]);

  const toggleLike = async () => {
    if (busy) return;
    const next = !mine.liked;
    const myId = rid || getAnonId();
    setBusy(true);
    setMine((m) => ({ ...m, liked: next }));
    setCounts((c) => c && { ...c, like: c.like + (next ? 1 : -1) });
    try {
      // Signed out: the exact shape the anon rule allows (vote must be null).
      const data = rid ? { uid: myId, liked: next, updatedAt: serverTimestamp() }
        : { uid: myId, liked: next, vote: null, updatedAt: serverTimestamp() };
      await setDoc(doc(db, "players", playerId, "reactions", myId), data, { merge: true });
    } catch (e) {
      console.error("Talk like error:", e);
      setMine((m) => ({ ...m, liked: !next }));
      setCounts((c) => c && { ...c, like: c.like + (next ? -1 : 1) });
    } finally { setBusy(false); }
  };

  const pickTake = async (key) => {
    if (!user) { login(); return; }
    if (busy) return;
    const prev = mine.take;
    const next = prev === key ? null : key;
    setBusy(true);
    setMine((m) => ({ ...m, take: next }));
    setCounts((c) => c && { ...c, ...(prev ? { [prev]: c[prev] - 1 } : {}), ...(next ? { [next]: c[next] + 1 } : {}) });
    try {
      await setDoc(doc(db, "players", playerId, "reactions", user.uid), { uid: user.uid, take: next, updatedAt: serverTimestamp() }, { merge: true });
    } catch (e) {
      console.error("Talk take error:", e);
      setMine((m) => ({ ...m, take: prev }));
      setCounts((c) => c && { ...c, ...(next ? { [next]: c[next] - 1 } : {}), ...(prev ? { [prev]: c[prev] + 1 } : {}) });
    } finally { setBusy(false); }
  };

  return { counts, mine, busy, toggleLike, pickTake };
}

function MiniPlayerCard({ player, headshot, logo, color1, color2, r, isMobile }) {
  const { counts, mine, toggleLike, pickTake } = r;
  const name = `${player.First || ""} ${player.Last || ""}`.trim();
  const btn = (on, onColor) => ({
    flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 2,
    padding: isMobile ? "8px 2px" : "9px 6px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit",
    border: `2px solid ${on ? onColor : "#e2e8f0"}`, background: on ? onColor : "#fff", color: on ? "#fff" : onColor,
    transition: "background .15s ease, border-color .15s ease, transform .1s ease",
  });
  const n = (k) => (counts ? counts[k] : "–");
  return (
    <div style={{ borderRadius: 14, overflow: "hidden", border: `2px solid ${color1}`, background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", background: `linear-gradient(120deg, ${color1}, ${color1} 60%, ${color2})` }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", overflow: "hidden", flexShrink: 0, background: "rgba(255,255,255,0.15)", border: "2px solid #fff" }}>
          {headshot ? <img src={headshot} alt={name} referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            : logo ? <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", padding: 6 }} /> : null}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: "#fff", fontWeight: 900, fontSize: isMobile ? 17 : 19, textTransform: "uppercase", lineHeight: 1.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name}</div>
          <div style={{ color: "rgba(255,255,255,0.8)", fontWeight: 800, fontSize: 12, letterSpacing: "0.05em", textTransform: "uppercase" }}>
            {[player.Position, player.School].filter(Boolean).join(" · ")}
          </div>
        </div>
        {!isMobile && <div style={{ color: "rgba(255,255,255,0.85)", fontWeight: 900, fontSize: 11, letterSpacing: "0.12em", textTransform: "uppercase", textAlign: "right" }}>Your call</div>}
      </div>
      <div style={{ display: "flex", gap: 8, padding: 10 }}>
        <button type="button" onClick={toggleLike} style={btn(mine.liked, "#e11d48")} title={mine.liked ? "Remove your like" : "Like"}>
          <TalkIcon name="like" inner={mine.liked ? "#e11d48" : "#fff"} />
          <span style={{ fontWeight: 900, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: mine.liked ? "#fff" : "#334155" }}>Like</span>
          <span style={{ fontWeight: 900, fontSize: 13, color: mine.liked ? "#fff" : "#334155" }}>{n("like")}</span>
        </button>
        {TAKES.map((t) => {
          const on = mine.take === t.key;
          return (
            <button key={t.key} type="button" onClick={() => pickTake(t.key)} style={btn(on, t.on)} title={on ? `Take back your ${t.label}` : t.label}>
              <TalkIcon name={t.key} inner={on ? t.on : "#fff"} />
              <span style={{ fontWeight: 900, fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: on ? "#fff" : "#334155" }}>{t.label}</span>
              <span style={{ fontWeight: 900, fontSize: 13, color: on ? "#fff" : "#334155" }}>{n(t.key)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PlayerTalk({ player, headshot, logo, color1 = "#0055a5", color2 = "#f6a21d", isMobile }) {
  const box = useRef(null);
  const near = useNearScreen(box);
  const crawler = isCrawler();
  const active = near && !crawler && !!player?.id;
  const r = useReactions(player?.id, active);
  const src = useMemo(() => ({ kind: "player", player, name: `${player?.First || ""} ${player?.Last || ""}`.trim() }), [player]);
  if (crawler || !player?.id) return null;
  return (
    <section ref={box} data-nosnippet="" style={{ marginBottom: isMobile ? 0 : 24 }}>
      <MiniPlayerCard player={player} headshot={headshot} logo={logo} color1={color1} color2={color2} r={r} isMobile={isMobile} />
      <div style={{ marginTop: 12 }}>
        <TalkFeed src={src} color={color1} isMobile={isMobile} active={active} playerFirst={player.First} />
      </div>
      <div style={{ textAlign: "right", marginTop: 6 }}>
        <Link to="/talk/players" style={{ fontSize: 12, fontWeight: 800, color: color1, textDecoration: "none" }}>All player threads on Talk →</Link>
      </div>
    </section>
  );
}
