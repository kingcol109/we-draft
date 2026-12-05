// src/components/profileHub/PlusTab.jsx
//
// Profile → Plus: the one place We-Draft+ is pitched (user, 2026-12-05: "we
// wont bombard non plus users with ads for it"). It sits right after Feed and
// stands out in the tab strip. Not released yet: only PREVIEW_UIDS see it
// (utils/membership.js membershipsOpen). Also the player page's "Get more
// with Plus" popup (PlusModal).
//
// The trial needs no card (server/shop/memberships.js startTrial). States:
//   never tried          "Start my free trial" — 30 days free, then $10/month
//   card-free trial      N days left · "Keep Plus — add a card": the first
//                        $10 is charged the day the trial ends
//   trial with a card    N days left · charged $10 on {day} · Manage
//   paying member        status · Open in Plus · Manage
//   trial used, no plan  "Join We-Draft+ — $10/month"
// The price is always on screen. Then the features as slides (PlusSlides).
// Signed out (PlusModal, after release): sign in first.
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { PlusLogoImg } from "../terminal/theme";
import PlusSlides from "./PlusSlides";
import { isPlus } from "../../utils/plus";
import {
  subscribe, manageMembership, myMembership, startTrial, daysLeft, fmtDay, membershipsOpen, MEMBERSHIPS_RELEASED, PITCH_PREVIEW_UIDS, PLAN_PRICE, TRIAL_DAYS,
} from "../../utils/membership";

const NAVY = "#0b2545";
const GOLD = "#f6a21d";
const BODY = "Arial, sans-serif";
const PRICE = PLAN_PRICE.plus;
const ms = (t) => t?.toMillis?.() || 0;

// The membership doc → which state to show.
function stateOf(m, standing) {
  const now = Date.now();
  if (m?.source === "trial" && m.plan === "plus" && ms(m.trialEnd) > now) return { kind: "trial", end: ms(m.trialEnd) };
  if (m?.source === "stripe" && ["trialing", "active", "past_due"].includes(m.status)) {
    return m.status === "trialing" ? { kind: "cardTrial", end: ms(m.trialEnd) } : { kind: "paid", end: ms(m.currentPeriodEnd), pastDue: m.status === "past_due" };
  }
  if (standing) return { kind: "standing" }; // comp'd / the site's own account
  return { kind: m?.trialUsed?.plus ? "join" : "new" };
}

export default function PlusTab({ uid, profile, isMobile, onDone }) {
  const { patchProfile, openAuthModal } = useAuth() || {};
  const [params, setParams] = useSearchParams();
  const [m, setM] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null); // { text, bad? }

  const reload = () => (uid ? myMembership(uid).then(setM) : Promise.resolve(setM(null)));
  useEffect(() => { reload(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back from adding a card: wait for the webhook to switch the trial over.
  const back = params.get("checkout");
  useEffect(() => {
    if (!uid || !back) return undefined;
    let live = true;
    if (back === "canceled") setNote({ text: "No card added — nothing was charged." });
    else {
      setNote({ text: "Adding your card…" });
      (async () => {
        for (let i = 0; i < 20 && live; i++) {
          const d = await myMembership(uid);
          if (d?.source === "stripe") { if (live) { setM(d); setNote({ text: "You're all set. Your membership continues when your trial ends." }); } break; }
          await new Promise((r) => setTimeout(r, 2000));
        }
      })();
    }
    setParams((p) => { p.delete("checkout"); p.delete("session_id"); return p; }, { replace: true });
    return () => { live = false; };
  }, [uid, back]); // eslint-disable-line react-hooks/exhaustive-deps

  // King Cold sees the pitch, not his standing access (PITCH_PREVIEW_UIDS).
  const standing = isPlus(uid, profile) && !PITCH_PREVIEW_UIDS.includes(uid);
  const st = m === undefined ? null : stateOf(m, standing);
  const member = st && ["trial", "cardTrial", "paid", "standing"].includes(st.kind);

  const go = async (fn) => {
    setBusy(true); setNote(null);
    try { await fn(); } catch (e) { setNote({ text: e.message, bad: true }); } finally { setBusy(false); }
  };
  const begin = () => (uid ? go(async () => {
    const r = await startTrial("plus");
    patchProfile?.({ plusUntil: r.trialEnd });
    await reload();
    setNote({ text: `Your free trial is on. Enjoy We-Draft+ until ${fmtDay(r.trialEnd)}.` });
  }) : openAuthModal?.("signin"));
  const addCard = () => go(() => subscribe("plus", "", "profile"));
  const manage = () => go(manageMembership);

  const btn = (primary) => ({
    minHeight: 48, padding: "0 24px", borderRadius: 999, border: primary ? "none" : "2px solid rgba(255,255,255,.4)", cursor: busy ? "default" : "pointer",
    background: primary ? GOLD : "transparent", color: primary ? NAVY : "#fff", fontWeight: 900, fontSize: 15, letterSpacing: "0.04em", fontFamily: "inherit", opacity: busy ? 0.7 : 1,
    display: "inline-flex", alignItems: "center", textDecoration: "none",
  });
  const small = { fontFamily: BODY, fontSize: 13.5, lineHeight: 1.5, color: "rgba(255,255,255,.75)" };
  const openPlus = <a href="/plus" onClick={onDone} style={btn(!st || st.kind !== "trial")}>OPEN IN PLUS</a>;

  // ── The hero, by state ──
  let headline; let sub; let actions;
  const days = st?.end ? daysLeft(st.end) : 0;
  const counter = (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 18 }}>
      <span style={{ fontSize: isMobile ? 64 : 84, fontWeight: 900, lineHeight: 0.9, color: GOLD }}>{days}</span>
      <span style={{ fontSize: isMobile ? 18 : 22, fontWeight: 900, lineHeight: 1.1 }}>day{days === 1 ? "" : "s"} left<br />in your free trial</span>
    </div>
  );
  if (!st) {
    headline = "Scout like it's your job."; sub = ""; actions = <span style={small}>Loading…</span>;
  } else if (st.kind === "trial") {
    headline = null;
    sub = `Keep We-Draft+ after your trial for $${PRICE}/month. Add a card any time — you won't be charged until ${fmtDay(st.end)}, and nothing changes in between.`;
    actions = (<>
      <button type="button" disabled={busy} onClick={addCard} style={btn(true)}>{busy ? "OPENING…" : `KEEP PLUS — $${PRICE}/MONTH`}</button>
      {openPlus}
    </>);
  } else if (st.kind === "cardTrial") {
    headline = null;
    sub = `You're all set. Your card will be charged $${PRICE} on ${fmtDay(st.end)}, then $${PRICE} every month. Cancel any time before then and you won't be charged.`;
    actions = (<>{openPlus}<button type="button" disabled={busy} onClick={manage} style={btn(false)}>MANAGE MEMBERSHIP</button></>);
  } else if (st.kind === "paid" || st.kind === "standing") {
    headline = "Your scouting operation.";
    sub = st.kind === "standing" ? "You're a We-Draft+ member."
      : st.pastDue ? "Your last payment didn't go through. Update your card to keep We-Draft+."
        : m.cancelAtPeriodEnd ? `Your membership ends ${fmtDay(st.end)}.` : `You're a We-Draft+ member — $${PRICE}/month${st.end ? `, renews ${fmtDay(st.end)}` : ""}.`;
    actions = (<>{openPlus}{st.kind === "paid" && <button type="button" disabled={busy} onClick={manage} style={btn(false)}>{st.pastDue ? "UPDATE CARD" : "MANAGE MEMBERSHIP"}</button>}</>);
  } else if (!(uid ? membershipsOpen(uid) : MEMBERSHIPS_RELEASED)) {
    // Not released yet: the product, no sign-up.
    headline = "Scout like it's your job.";
    sub = "We-Draft+ turns your evaluations into a full scouting operation, with every college player, every game and your board on one screen. And no ads, anywhere on We-Draft.com.";
    actions = (<>
      <span style={{ ...btn(true), cursor: "default" }}>COMING SOON</span>
      <div style={small}>{TRIAL_DAYS} days free — no card needed.<br />Then just <b style={{ color: "#fff" }}>${PRICE}/month</b>.</div>
    </>);
  } else if (st.kind === "new") {
    headline = "Scout like it's your job.";
    sub = "We-Draft+ turns your evaluations into a full scouting operation, with every college player, every game and your board on one screen. And no ads, anywhere on We-Draft.com.";
    actions = (<>
      <button type="button" disabled={busy} onClick={begin} style={btn(true)}>{busy ? "STARTING…" : uid ? "START MY FREE TRIAL" : "SIGN IN TO START YOUR TRIAL"}</button>
      <div style={small}>{TRIAL_DAYS} days free — no card needed.<br />Then just <b style={{ color: "#fff" }}>${PRICE}/month</b> if you keep it.</div>
    </>);
  } else {
    headline = "Get more with We-Draft+.";
    sub = "Every college player, every game and your board on one screen — and no ads, anywhere on We-Draft.com.";
    actions = (<>
      <button type="button" disabled={busy} onClick={addCard} style={btn(true)}>{busy ? "OPENING…" : `JOIN — $${PRICE}/MONTH`}</button>
      <div style={small}>Just <b style={{ color: "#fff" }}>${PRICE}/month</b>. Cancel any time.</div>
    </>);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ background: `linear-gradient(135deg, ${NAVY} 0%, #12376b 100%)`, borderRadius: 18, padding: isMobile ? "26px 20px" : "38px 40px", color: "#fff", boxShadow: "0 10px 30px rgba(11,37,69,.25)" }}>
        <PlusLogoImg height={isMobile ? 30 : 40} />
        {headline ? <div style={{ fontSize: isMobile ? 30 : 44, fontWeight: 900, lineHeight: 1.05, marginTop: 20, maxWidth: 640 }}>{headline}</div> : counter}
        {sub && <div style={{ fontFamily: BODY, fontSize: isMobile ? 15 : 17, lineHeight: 1.6, color: "rgba(255,255,255,.82)", marginTop: 12, maxWidth: 620 }}>{sub}</div>}
        {!member && st && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 16, padding: "6px 14px", borderRadius: 999, background: "rgba(246,162,29,.15)", border: "1px solid rgba(246,162,29,.5)", fontFamily: BODY, fontSize: 13, fontWeight: 700, color: GOLD }}>
            <span aria-hidden="true">✕</span> No ads across the whole site
          </div>
        )}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 24 }}>{actions}</div>
        {note && <div style={{ fontFamily: BODY, fontSize: 14, color: note.bad ? "#ffb3b0" : "#bfe9cf", marginTop: 14 }}>{note.text}</div>}
      </div>

      <PlusSlides isMobile={isMobile} />

      {st && !member && (
        <div style={{ fontFamily: BODY, fontSize: 13, color: "#667", lineHeight: 1.6, padding: "0 4px" }}>
          Your free account stays free. Everything you do on We-Draft.com today, like grading players, building your Whiteboard and running the Draft Sim, isn't going anywhere.
        </div>
      )}
    </div>
  );
}
