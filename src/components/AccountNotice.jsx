// src/components/AccountNotice.jsx
//
// A small card, bottom left, for one of (first that applies):
//   pending  a new password account that closed the confirm screen — opens
//            it again. "Not now" hides it until the next visit.
//   confirm  a password account from before we asked, address not confirmed:
//            send the link, with the weekly email box if they've never chosen.
//            Nothing is locked. "Not now": 30 days.
//   weekly   everyone else who has never chosen (Google accounts, mostly):
//            just the weekly email. "No thanks" is saved, so it's asked once.
// Not on the simulators or admin, where it would sit on the controls.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { loadEmailPrefs, markConfirmed, saveWeekly, useWeeklyBox, visitorCountry } from "../utils/emailPrefs";
import WeeklyBox from "./WeeklyBox";

const BLUE = "#0055a5";
const HIDE_MS = 30 * 24 * 60 * 60 * 1000;
const KEY = "wd.accountNoticeLater";
const SKIP = /^\/(admin|draftsim|portalsim|recruitsim|offseasonsim|prospectsim|sim)(\/|$)/;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private */ } };
const snoozed = () => Date.now() < Number(read(KEY) || 0);
export const snoozeAccountNotice = () => write(KEY, String(Date.now() + HIDE_MS));

export default function AccountNotice() {
  const { user, pendingUser, emailUnconfirmed, justCreated, authModalOpen, openAuthModal, resendConfirmation, checkConfirmed } = useAuth();
  const { pathname } = useLocation();
  const [later, setLater] = useState(false);
  const [state, setState] = useState(""); // "" | busy | sent | joined | failed
  const [asked, setAsked] = useState(true); // they've chosen about the weekly email (or we don't know yet)
  const uid = user?.uid;

  // One read a visit until they've chosen and are confirmed; then none.
  useEffect(() => {
    setLater(false); setState(""); setAsked(true);
    if (!uid || justCreated || read(`wd.weeklyAsked.${uid}`)) return undefined;
    let alive = true;
    loadEmailPrefs(uid).then(async (p) => {
      if (!p) { if (alive) setAsked(false); return; }
      if (!p.confirmed && user.emailVerified) await markConfirmed(user);
      if (user.emailVerified) write(`wd.weeklyAsked.${uid}`, "1");
    }).catch((e) => console.warn("Email settings:", e?.code || e));
    return () => { alive = false; };
    // emailUnconfirmed: run again once they confirm (user is the same object).
  }, [uid, user, justCreated, emailUnconfirmed]);

  // They click the link in another tab, then come back to this one.
  useEffect(() => {
    if (state !== "sent") return undefined;
    const check = () => { checkConfirmed().catch(() => {}); };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [state, checkConfirmed]);

  const kind = pendingUser ? "pending" : !uid || justCreated ? "" : emailUnconfirmed ? "confirm" : !asked || state === "joined" ? "weekly" : "";
  const show = !!kind && !authModalOpen && !later && !SKIP.test(pathname) && !(kind !== "pending" && state === "" && snoozed());
  const box = useWeeklyBox(show && kind === "confirm" && !asked);
  if (!show) return null;

  const hide = () => { if (kind !== "pending") snoozeAccountNotice(); setLater(true); };
  const run = async (fn, done) => {
    setState("busy");
    try { await fn(); setState(done); } catch (e) { console.error("Account notice:", e); setState("failed"); }
  };
  const sendLink = () => run(async () => {
    await resendConfirmation();
    if (!asked) await saveWeekly(user, box.choice(), "prompt").then(() => setAsked(true));
  }, "sent");
  const join = () => run(async () => saveWeekly(user, { weekly: true, country: await visitorCountry() }, "prompt").then(() => setAsked(true)), "joined");
  const decline = () => { saveWeekly(user, { weekly: false }, "prompt").catch((e) => console.error("Weekly email:", e)); setLater(true); };

  const email = (user || pendingUser).email;
  const busy = state === "busy";
  const finished = state === "sent" || state === "joined";
  const VIEW = {
    pending: { title: "Finish signing up", text: <>Click the link we emailed to {email} to start using your account.</>, go: "Finish", act: () => openAuthModal("signin"), no: "Not now", dismiss: hide },
    confirm: { title: "Confirm your email", text: <>Help keep your account safe: we&apos;ll send a link to {email}.</>, go: "Send link", act: sendLink, no: "Not now", dismiss: hide },
    weekly: { title: "Get weekly updates?", text: <>What&apos;s new on We-Draft.com, once a week, sent to {email}. Unsubscribe anytime.</>, go: "Yes, email me", act: join, no: "No thanks", dismiss: decline },
  }[kind];
  return (
    <div role="status" style={{ position: "fixed", left: 14, bottom: "calc(var(--wd-anchor, 0px) + 14px)", zIndex: 2500, width: "min(340px, calc(100vw - 28px))", boxSizing: "border-box", background: "#fff", border: "1px solid #dbe3ee", borderTop: `4px solid ${BLUE}`, borderRadius: 12, boxShadow: "0 10px 34px rgba(11,37,69,.22)", padding: "14px 16px", fontFamily: "Arial, sans-serif", color: "#1b2533" }}>
      <div style={{ fontWeight: 900, fontSize: 15 }}>{state === "joined" ? "You're signed up" : VIEW.title}</div>
      <div style={{ fontSize: 13, lineHeight: 1.45, color: "#51607a", margin: "4px 0 12px", overflowWrap: "anywhere" }}>
        {state === "sent" ? <>We sent a link to {email}. Click it and you&apos;re done.</>
          : state === "joined" ? "You can change this anytime in your profile settings."
            : state === "failed" ? "That didn't work. Please try again in a few minutes." : VIEW.text}
      </div>
      {kind === "confirm" && !asked && !finished && <WeeklyBox box={box} style={{ marginBottom: 14 }} />}
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        {!finished && <button type="button" onClick={VIEW.act} disabled={busy} style={{ background: BLUE, color: "#fff", border: 0, borderRadius: 8, padding: "9px 16px", fontWeight: 900, fontSize: 13, cursor: "pointer" }}>{busy ? "One moment…" : VIEW.go}</button>}
        <button type="button" onClick={finished ? () => setLater(true) : VIEW.dismiss} disabled={busy} style={{ background: "none", border: 0, padding: 0, color: "#667085", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>{finished ? "Close" : VIEW.no}</button>
      </div>
    </div>
  );
}
