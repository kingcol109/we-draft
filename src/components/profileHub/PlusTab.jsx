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
// The price is always on screen. Under the hero text, a billing line says
// exactly where they stand (user, 2026-12-05): when they start paying, when
// it renews, or that it ends — and why (no card / canceled). Then the
// features as slides (PlusSlides).
// Signed out (PlusModal, after release): sign in first.
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { PlusLogoImg } from "../terminal/theme";
import PlusSlides from "./PlusSlides";
import { isPlus, untilMs } from "../../utils/plus";
import { isCreator } from "../../utils/creators";
import {
  subscribe, manageMembership, myMembership, startTrial, daysLeft, fmtDay, membershipsOpen, MEMBERSHIPS_RELEASED, PITCH_PREVIEW_UIDS, PLAN_PRICE, TRIAL_DAYS,
} from "../../utils/membership";

const NAVY = "#0b2545";
const GOLD = "#f6a21d";
const BODY = "Arial, sans-serif";
const PRICE = PLAN_PRICE.plus;
const ms = (t) => t?.toMillis?.() || 0;

// The membership doc → which state to show.
// creatorEnd: a We-Draft.com creator's free We-Draft+ (utils/creators.js) —
// shown unless a paid membership of their own is running.
function stateOf(m, standing, creatorEnd = 0) {
  const now = Date.now();
  const paying = m?.source === "stripe" && ["trialing", "active", "past_due"].includes(m.status);
  if (!paying && creatorEnd > now) return { kind: "creator", end: creatorEnd };
  if (m?.source === "trial" && m.plan === "plus" && ms(m.trialEnd) > now) return { kind: "trial", end: ms(m.trialEnd) };
  if (m?.source === "stripe" && ["trialing", "active", "past_due"].includes(m.status)) {
    return m.status === "trialing" ? { kind: "cardTrial", end: ms(m.trialEnd) } : { kind: "paid", end: ms(m.currentPeriodEnd), pastDue: m.status === "past_due" };
  }
  if (standing) return { kind: "standing" }; // comp'd / the site's own account
  return { kind: m?.trialUsed?.plus ? "join" : "new" };
}

// tone: ok (green, card on file / renewing), warn (gold, ends unless they
// act), off (gray, canceled — no charge), bad (red, payment failed).
const TONES = {
  ok: { bg: "rgba(52,194,122,.14)", line: "rgba(52,194,122,.55)", ink: "#9be7bf", icon: "✓" },
  warn: { bg: "rgba(246,162,29,.14)", line: "rgba(246,162,29,.55)", ink: "#ffd48a", icon: "!" },
  off: { bg: "rgba(255,255,255,.08)", line: "rgba(255,255,255,.3)", ink: "#dfe6f0", icon: "○" },
  bad: { bg: "rgba(239,83,80,.16)", line: "rgba(239,83,80,.6)", ink: "#ffb3b0", icon: "!" },
};
// The membership → { tone, title, detail } for the billing line, or null.
export function billingLine(st, m) {
  if (!st) return null;
  const day = st.end ? fmtDay(st.end) : null;
  const canceled = !!m?.cancelAtPeriodEnd;
  if (st.kind === "creator") return { tone: "ok", title: `Creator — We-Draft+ is on us through ${day}`, detail: "No card, nothing to cancel. Thanks for building with We-Draft.com." };
  if (st.kind === "trial") return { tone: "warn", title: `No card on file — your free trial ends ${day}`, detail: `We-Draft+ stops on ${day} unless you add a card. Add one any time to keep it: your first payment of $${PRICE} would be on ${day}.` };
  if (st.kind === "cardTrial") return canceled
    ? { tone: "off", title: `Canceled — We-Draft+ ends ${day}`, detail: `You won't be charged. You keep everything until ${day}. Changed your mind? Manage membership to keep it.` }
    : { tone: "ok", title: `Card on file — your first payment is ${day}`, detail: `$${PRICE} on ${day}, then $${PRICE} every month on that date. Cancel before ${day} and you won't be charged.` };
  if (st.kind === "paid") {
    if (st.pastDue) return { tone: "bad", title: "Your last payment didn't go through", detail: "Update your card to keep We-Draft+. We'll try the charge again over the next few days." };
    return canceled
      ? { tone: "off", title: `Canceled — We-Draft+ ends ${day}`, detail: `You won't be charged again. You keep everything until ${day}.` }
      : { tone: "ok", title: `Renews ${day} — $${PRICE}`, detail: `Your membership renews automatically every month. Cancel any time before ${day} to stop the next payment.` };
  }
  return null;
}
function BillingLine({ line }) {
  if (!line) return null;
  const t = TONES[line.tone];
  return (
    <div role="status" style={{ display: "flex", gap: 12, alignItems: "flex-start", marginTop: 18, padding: "12px 16px", borderRadius: 12, background: t.bg, border: `1px solid ${t.line}`, maxWidth: 640 }}>
      <span aria-hidden="true" style={{ flex: "0 0 auto", width: 22, height: 22, borderRadius: "50%", border: `2px solid ${t.ink}`, color: t.ink, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 900, marginTop: 1 }}>{t.icon}</span>
      <div>
        <div style={{ fontWeight: 900, fontSize: 15.5, color: t.ink }}>{line.title}</div>
        <div style={{ fontFamily: BODY, fontSize: 13.5, lineHeight: 1.5, color: "rgba(255,255,255,.8)", marginTop: 3 }}>{line.detail}</div>
      </div>
    </div>
  );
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
  const creatorEnd = isCreator(profile) ? untilMs(profile?.plusUntil) : 0;
  const st = m === undefined ? null : stateOf(m, standing, creatorEnd);
  const member = st && ["trial", "cardTrial", "paid", "standing", "creator"].includes(st.kind);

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
    sub = `Keep We-Draft+ after your trial for $${PRICE}/month. Add a card any time — nothing changes until your trial ends.`;
    actions = (<>
      <button type="button" disabled={busy} onClick={addCard} style={btn(true)}>{busy ? "OPENING…" : `KEEP PLUS — $${PRICE}/MONTH`}</button>
      {openPlus}
    </>);
  } else if (st.kind === "cardTrial") {
    headline = null;
    sub = m.cancelAtPeriodEnd ? "Enjoy the rest of your free trial." : `You're all set — We-Draft+ carries on after your trial for $${PRICE}/month.`;
    actions = (<>{openPlus}<button type="button" disabled={busy} onClick={manage} style={btn(false)}>MANAGE MEMBERSHIP</button></>);
  } else if (st.kind === "creator") {
    headline = "Welcome to the team.";
    sub = "You're a We-Draft.com creator — every We-Draft+ tool is yours, free.";
    actions = openPlus;
  } else if (st.kind === "paid" || st.kind === "standing") {
    headline = "Your scouting operation.";
    sub = st.kind === "standing" ? "You're a We-Draft+ member."
      : `You're a We-Draft+ member — $${PRICE}/month.`;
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
        <BillingLine line={billingLine(st, m)} />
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
