// src/components/ConfirmEmail.jsx
//
// The sign-up window's last screen (AuthModal.jsx): waiting for a new
// password account to click the link in its confirmation email
// (AuthContext pendingUser). Moves on by itself once the link is clicked,
// here or on another device.
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

const BLUE = "#0055a5";
const GOLD = "#f6a21d";
const CHECK_MS = 5000;
const RESEND_WAIT = 60; // seconds
const linkStyle = { background: "none", border: "none", color: BLUE, fontWeight: 900, cursor: "pointer", textDecoration: "underline", fontFamily: "inherit", fontSize: "13px", padding: 0 };

export default function ConfirmEmail({ linkFailed, onDone, onOtherEmail }) {
  const { pendingUser, checkConfirmed, resendConfirmation, logout } = useAuth();
  const [note, setNote] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let alive = true, checking = false;
    const check = async () => {
      if (checking || document.hidden) return;
      checking = true;
      try { if (await checkConfirmed() && alive) done.current(); } catch { /* offline: the next one */ }
      checking = false;
    };
    const t = setInterval(check, CHECK_MS);
    window.addEventListener("focus", check);
    return () => { alive = false; clearInterval(t); window.removeEventListener("focus", check); };
  }, [checkConfirmed]);
  useEffect(() => {
    if (!wait) return undefined;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    setBusy(true); setNote(null);
    try {
      await resendConfirmation();
      setNote({ ok: true, text: "Sent. Check your inbox and spam folder." });
      setWait(RESEND_WAIT);
    } catch (e) {
      setNote({ ok: false, text: e.code === "auth/too-many-requests" ? "Too many emails sent. Wait a few minutes and try again." : "Couldn't send it. Please try again." });
    }
    setBusy(false);
  };
  const check = async () => {
    setBusy(true); setNote(null);
    try {
      if (await checkConfirmed()) { done.current(); return; }
      setNote({ ok: false, text: "Not confirmed yet. Click the link in the email first." });
    } catch { setNote({ ok: false, text: "Couldn't check. Please try again." }); }
    setBusy(false);
  };

  return (
    <div style={{ textAlign: "center" }}>
      <p style={{ fontFamily: "Arial, sans-serif", fontSize: "15px", color: "#444", lineHeight: 1.5, margin: "0 0 18px", overflowWrap: "anywhere" }}>
        {linkFailed
          ? <>Your account is ready, but the email to <strong>{pendingUser?.email}</strong> didn&apos;t send. Use Resend below.</>
          : <>Click the link we emailed to <strong>{pendingUser?.email}</strong>. This screen will move on by itself.</>}
      </p>
      <button type="button" onClick={check} disabled={busy} style={{ width: "100%", padding: "13px", borderRadius: "8px", background: BLUE, color: "#fff", border: `2px solid ${GOLD}`, fontWeight: 900, fontSize: "15px", fontFamily: "inherit", cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}>
        I clicked the link
      </button>
      {note && <p role={note.ok ? "status" : "alert"} style={{ fontFamily: "Arial, sans-serif", fontSize: "13px", fontWeight: 700, color: note.ok ? "#1a7f37" : "#c0392b", margin: "12px 0 0" }}>{note.text}</p>}
      <div style={{ display: "flex", justifyContent: "center", gap: "22px", marginTop: "18px", flexWrap: "wrap" }}>
        <button type="button" onClick={resend} disabled={busy || wait > 0} style={{ ...linkStyle, opacity: busy || wait ? 0.5 : 1 }}>{wait ? `Resend in ${wait}s` : "Resend email"}</button>
        <button type="button" onClick={async () => { await logout(); onOtherEmail(); }} disabled={busy} style={linkStyle}>Use a different email</button>
      </div>
    </div>
  );
}
