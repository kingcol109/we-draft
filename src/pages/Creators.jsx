// src/pages/Creators.jsx — /creators: the draft content creators who've
// joined We-Draft.com (the Creator program — utils/creators.js). Reads the
// public creatorProfiles where featured == true; one creator per full-width
// row with their picture and socials.
import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";
import LoadingSpinner from "../components/LoadingSpinner";
import { SOCIAL_LINKS } from "../utils/creators";

const NAVY = "#0b2545";
const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";

const CSS = `
@keyframes cr-in { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
.cr-row { transition: transform .25s ease, box-shadow .25s ease, border-color .25s ease; }
.cr-row:hover { transform: translateY(-3px); box-shadow: 0 16px 34px rgba(11,37,69,.16); border-color: ${GOLD}; }
.cr-chip { transition: background .2s, color .2s; }
.cr-chip:hover { background: ${BLUE}; color: #fff; }
@media (prefers-reduced-motion: reduce) { .cr-row, .cr-row * { animation: none !important; transition: none !important; } }
`;

export default function Creators() {
  const [rows, setRows] = useState(null);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 760);
  useEffect(() => { const f = () => setIsMobile(window.innerWidth < 760); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  useEffect(() => {
    getDocs(query(collection(db, "creatorProfiles"), where("featured", "==", true)))
      .then((s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.joinedAt?.toMillis?.() || 0) - (b.joinedAt?.toMillis?.() || 0))))
      .catch(() => setRows([]));
  }, []);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: isMobile ? "12px 14px 60px" : "24px 20px 70px", fontFamily: BODY, color: "#0f1b2d" }}>
      <Helmet>
        <title>Draft Creators | We-Draft.com</title>
        <meta name="description" content="The NFL Draft content creators who build with We-Draft.com — find their channels on YouTube, X, Instagram, TikTok and Twitch." />
      </Helmet>
      <style>{CSS}</style>
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 20, background: `linear-gradient(120deg, #06182f 0%, ${NAVY} 45%, ${BLUE} 100%)`, color: "#fff", padding: isMobile ? "26px 20px" : "38px 36px", boxShadow: "0 12px 34px rgba(0,40,90,.2)" }}>
        <span aria-hidden="true" style={{ position: "absolute", right: -16, bottom: -24, fontFamily: BEBAS, fontSize: isMobile ? 120 : 190, color: "rgba(255,255,255,.05)", lineHeight: 1, whiteSpace: "nowrap" }}>CREATORS</span>
        <div style={{ position: "relative" }}>
          <div style={{ fontFamily: BEBAS, color: GOLD, letterSpacing: ".25em", fontSize: isMobile ? 15 : 18 }}>We-Draft.com</div>
          <h1 style={{ fontFamily: BEBAS, fontWeight: 400, fontSize: isMobile ? 48 : 72, lineHeight: 0.95, margin: "4px 0 0" }}>Draft Creators</h1>
          <p style={{ margin: "10px 0 0", fontSize: isMobile ? 15 : 17, lineHeight: 1.55, color: "rgba(255,255,255,.82)", maxWidth: 560 }}>
            The voices of draft season who build with We-Draft.com. Go give them a follow.
          </p>
        </div>
      </div>

      <div style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        {rows === null ? <LoadingSpinner label="Loading" size={44} minHeight="30vh" />
          : rows.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 18px", color: "#64748b", fontWeight: 700 }}>The first creators are on their way.</div>
          ) : rows.map((c, i) => {
            const socials = SOCIAL_LINKS.filter((s) => c[s.key]);
            return (
              <div key={c.id} className="cr-row" style={{ display: "flex", alignItems: "center", gap: isMobile ? 14 : 20, padding: isMobile ? 14 : "18px 22px", borderRadius: 16, background: "#fff", border: "1px solid #e6ebf2", boxShadow: "0 4px 14px rgba(15,27,45,.06)", animation: `cr-in .5s ${Math.min(i, 12) * 0.05}s both`, flexWrap: isMobile ? "wrap" : "nowrap" }}>
                <div style={{ width: isMobile ? 64 : 84, height: isMobile ? 64 : 84, borderRadius: "50%", overflow: "hidden", flexShrink: 0, border: `3px solid ${GOLD}`, background: c.photo ? "#fff" : NAVY, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {c.photo ? <img src={c.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    : <span style={{ fontFamily: BEBAS, color: GOLD, fontSize: 36 }}>{(c.name || "?")[0]}</span>}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: BEBAS, fontSize: isMobile ? 28 : 34, lineHeight: 1, color: NAVY }}>{c.name}</div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    {socials.map((s) => (
                      <a key={s.key} className="cr-chip" href={s.href(c[s.key])} target="_blank" rel="noreferrer"
                        style={{ fontSize: 12, fontWeight: 800, color: BLUE, textDecoration: "none", padding: "5px 11px", borderRadius: 999, border: `1.5px solid ${BLUE}` }}>
                        {s.label} <span style={{ opacity: 0.7, fontWeight: 700 }}>@{c[s.key]}</span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
