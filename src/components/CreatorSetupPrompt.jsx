// src/components/CreatorSetupPrompt.jsx — site-wide (user, 2026-12-10): a
// creator who hasn't set up their profile yet (users.creatorSetupAt unset —
// an admin labeled them, or they left the signup page early) is asked to,
// once per visit. "Later" hides it until the next visit.
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { isCreator } from "../utils/creators";
import CreatorSetupForm from "./CreatorSetupForm";

const NAVY = "#0b2545";
const GOLD = "#f6a21d";
const KEY = "wd.creatorSetupLater";

export default function CreatorSetupPrompt() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const [later, setLater] = useState(() => { try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; } });
  if (!isCreator(profile) || profile.creatorSetupAt || later || pathname.startsWith("/creators/signup") || pathname.startsWith("/admin")) return null;
  const hide = () => { try { sessionStorage.setItem(KEY, "1"); } catch { /* private */ } setLater(true); };
  return (
    <div role="dialog" aria-modal="true" aria-label="Set up your creator profile" style={{ position: "fixed", inset: "0 0 var(--wd-anchor, 0px) 0", zIndex: 3000, background: "rgba(6,24,47,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }}>
      <div style={{ width: "100%", maxWidth: 560, maxHeight: "calc(92vh - var(--wd-anchor, 0px))", overflowY: "auto", background: "#fff", borderRadius: 18, boxShadow: "0 24px 60px rgba(0,0,0,.35)" }}>
        <div style={{ background: `linear-gradient(120deg, #06182f, ${NAVY})`, color: "#fff", padding: "18px 20px", borderRadius: "18px 18px 0 0" }}>
          <div style={{ fontFamily: "'Bebas Neue', 'Arial Black', Arial, sans-serif", color: GOLD, letterSpacing: ".2em", fontSize: 14 }}>We-Draft.com creator</div>
          <div style={{ fontFamily: "Arial, sans-serif", fontWeight: 900, fontSize: 20, marginTop: 2 }}>Set up your creator profile</div>
          <div style={{ fontFamily: "Arial, sans-serif", fontSize: 13, color: "rgba(255,255,255,.8)", marginTop: 4 }}>You're verified, and We-Draft+ is free for you.</div>
        </div>
        <div style={{ padding: 20 }}>
          <CreatorSetupForm setup onDone={() => setLater(true)} onLater={hide} />
        </div>
      </div>
    </div>
  );
}
