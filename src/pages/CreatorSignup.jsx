// src/pages/CreatorSignup.jsx — /creators/signup/:code (user, 2026-12-10):
// the plain creator signup link (creatorLinks/{code}, made in Admin →
// Creators). No pitch — what they get, then make an account (or log in);
// the account becomes a creator (server/creators.js claimLink) and they set
// up their profile right here (CreatorSetupForm).
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useAuth } from "../context/AuthContext";
import { viewCreatorLink, claimCreatorLink, openCreatorLink } from "../utils/creators";
import { getAnonId } from "../utils/anonId";
import CreatorSetupForm from "../components/CreatorSetupForm";
import LoadingSpinner from "../components/LoadingSpinner";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const NAVY = "#0b2545";
const BEBAS = "'Bebas Neue', 'Arial Black', Arial, sans-serif";
const BODY = "Arial, sans-serif";
const btn = (primary) => ({
  border: primary ? "none" : `2px solid ${BLUE}`, background: primary ? BLUE : "#fff", color: primary ? "#fff" : BLUE,
  borderRadius: 999, padding: "12px 22px", fontWeight: 900, fontSize: 14, letterSpacing: ".04em", cursor: "pointer", fontFamily: BODY,
});

export default function CreatorSignup() {
  const { code } = useParams();
  const { user, profile, authReady, openAuthModal, patchProfile } = useAuth();
  const [link, setLink] = useState(null);
  const [err, setErr] = useState("");
  const [claimed, setClaimed] = useState(false);
  const [done, setDone] = useState(false);
  const claiming = useRef(false);

  useEffect(() => { viewCreatorLink(code).then(setLink).catch((e) => setErr(e.message)); }, [code]);

  // An open counts once a person touches, scrolls or types here — link-preview
  // bots load the page but never do (server/creators.js linkOpen).
  useEffect(() => {
    if (!link) return undefined;
    const evs = ["pointerdown", "touchstart", "scroll", "keydown", "wheel"];
    const once = () => {
      evs.forEach((e) => window.removeEventListener(e, once, true));
      openCreatorLink(code, getAnonId()).catch(() => {});
    };
    evs.forEach((e) => window.addEventListener(e, once, { capture: true, passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, once, true));
  }, [link, code]);

  // Signed in (just now or already): make the account a creator.
  useEffect(() => {
    if (!authReady || !user || !profile || !link || claiming.current) return;
    claiming.current = true;
    claimCreatorLink(code)
      .then((r) => { patchProfile({ creator: true, creatorId: r.profileId, verified: true, plusUntil: r.plusUntil }); setClaimed(true); })
      .catch((e) => { setErr(e.message); claiming.current = false; });
  }, [authReady, user, profile, link, code, patchProfile]);

  const perks = [
    ["We-Draft+ free", "Every We-Draft+ tool, free. No card."],
    ["Verified", "The verified badge next to your name across the site."],
    ["Your socials", "Your channels on a card wherever your name shows."],
    ["Draft Creators", "A spot on our creators page."],
  ];

  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: "24px 16px 70px", fontFamily: BODY, color: "#0f1b2d" }}>
      <Helmet>
        <title>Join as a Creator | We-Draft.com</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div style={{ borderRadius: 18, background: `linear-gradient(120deg, #06182f 0%, ${NAVY} 50%, ${BLUE} 100%)`, color: "#fff", padding: "26px 24px" }}>
        <div style={{ fontFamily: BEBAS, color: GOLD, letterSpacing: ".22em", fontSize: 16 }}>We-Draft.com</div>
        <h1 style={{ fontFamily: BEBAS, fontWeight: 400, fontSize: 46, lineHeight: 0.95, margin: "4px 0 0" }}>{claimed ? "You're a creator" : "Join as a creator"}</h1>
        {!claimed && <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.5, color: "rgba(255,255,255,.85)" }}>You've been invited to join We-Draft.com as a draft creator.</p>}
      </div>

      <div style={{ marginTop: 18, background: "#fff", border: "1px solid #e6ebf2", borderRadius: 16, padding: 20, boxShadow: "0 4px 14px rgba(15,27,45,.06)" }}>
        {err ? (
          <div style={{ color: "#b91c1c", fontWeight: 700 }}>{err}</div>
        ) : !link || !authReady || (user && !claimed && !err) ? (
          <LoadingSpinner label="Loading" size={36} minHeight="140px" />
        ) : !user ? (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {perks.map(([t, d]) => (
                <div key={t} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span style={{ width: 10, height: 10, marginTop: 5, borderRadius: 3, background: GOLD, flexShrink: 0 }} />
                  <div><div style={{ fontWeight: 900, color: NAVY }}>{t}</div><div style={{ fontSize: 14, color: "#526077" }}>{d}</div></div>
                </div>
              ))}
              {link.shirtOffered && (
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                  <span style={{ width: 10, height: 10, marginTop: 5, borderRadius: 3, background: GOLD, flexShrink: 0 }} />
                  <div><div style={{ fontWeight: 900, color: NAVY }}>A free tee</div><div style={{ fontSize: 14, color: "#526077" }}>We'll ship you a We-Draft.com shirt.</div></div>
                </div>
              )}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
              <button type="button" style={btn(true)} onClick={() => openAuthModal("signup")}>Create your account</button>
              <button type="button" style={btn(false)} onClick={() => openAuthModal("signin")}>I already have an account</button>
            </div>
          </>
        ) : done ? (
          <div>
            <div style={{ fontWeight: 900, fontSize: 18, color: NAVY }}>You're all set.</div>
            <p style={{ fontSize: 14, color: "#526077", lineHeight: 1.5 }}>Change any of it whenever you want in your Profile.</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link to="/profile" style={{ ...btn(true), textDecoration: "none" }}>Go to your profile</Link>
              <a href="/plus" style={{ ...btn(false), textDecoration: "none" }}>Open We-Draft+</a>
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontWeight: 900, fontSize: 18, color: NAVY, marginBottom: 4 }}>Set up your creator profile</div>
            <p style={{ fontSize: 14, color: "#526077", margin: "0 0 16px", lineHeight: 1.5 }}>Your free We-Draft+ is on. Add your socials and colors.</p>
            <CreatorSetupForm setup onDone={() => setDone(true)} />
          </>
        )}
      </div>
    </div>
  );
}
