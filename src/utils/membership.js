// src/utils/membership.js — We-Draft+ ($10/mo) and We-Draft X ($25/mo)
// memberships, the browser side (server: server/shop/memberships.js).
//
// Both start with a 30-day free trial, once per plan per account. Checkout
// is Stripe's; when it comes back (?checkout=success) the webhook has
// usually already set users/{uid}.plus / .x — waitForAccess() watches for it
// and patches the signed-in profile so the page opens without a reload.
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { shopPost } from "./shop";
import { isPlus, ownPlus, untilMs } from "./plus";

export const PLAN_PRICE = { plus: 10, x: 25 };
export const PLAN_NAME = { plus: "We-Draft+", x: "We-Draft X" };
export const TRIAL_DAYS = 30;

// Not released yet: only PREVIEW_UIDS see the profile's Plus tab and can
// subscribe (the server enforces the same — server/shop/memberships.js).
// We-Draft X is never advertised: it's sold through invite links
// (/x?invite=CODE, made in Admin → Shop → Setup).
export const MEMBERSHIPS_RELEASED = true; // released 2026-12-05
export const PREVIEW_UIDS = ["pYSpX6IRyHdAlYpFP5NNbQ19ARI3"]; // King Cold Sports
export const membershipsOpen = (uid) => MEMBERSHIPS_RELEASED || (!!uid && PREVIEW_UIDS.includes(uid));
// Accounts that see the pitch (trial offer, "Get more with Plus") even though
// they have standing access — King Cold, to see what members will (user,
// 2026-12-05). Their own trial / membership, once started, shows as usual.
export const PITCH_PREVIEW_UIDS = ["pYSpX6IRyHdAlYpFP5NNbQ19ARI3"];
// Should this visitor be pitched We-Draft+? (signed out: only once released)
export const showsPlusPitch = (uid, profile) => (uid
  ? membershipsOpen(uid) && (PITCH_PREVIEW_UIDS.includes(uid) ? !ownPlus(profile) : !isPlus(uid, profile))
  : MEMBERSHIPS_RELEASED);

// Start the card-free trial → { plan, trialEnd (ms) }.
export const startTrial = (plan = "plus", invite) => shopPost("startTrial", { plan, ...(invite ? { invite } : {}) });

// Whole days left until ms (a trial's last day counts as 1).
export const daysLeft = (ms) => Math.max(0, Math.ceil((ms - Date.now()) / 86400000));
export const fmtDay = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: "long", day: "numeric" }) : "");

// { open, xInvite, plans: { plus: { cents, trialAvailable }, x: … }, member: { plan, status, access, cancelAtPeriodEnd } | null }
export const membershipInfo = (invite) => shopPost("membershipInfo", invite ? { invite } : {});

// → Stripe Checkout (or, for a member switching plans, { changed: true }).
// returnTo "profile": come back to Profile → Plus (else the product page).
export async function subscribe(plan, invite, returnTo) {
  const r = await shopPost("subscribe", { plan, ...(invite ? { invite } : {}), ...(returnTo ? { returnTo } : {}) });
  if (r.url) window.location.assign(r.url);
  return r;
}

// Stripe's portal: cancel, switch plans, card, invoices.
export async function manageMembership() {
  const r = await shopPost("membershipPortal");
  if (r.url) window.location.assign(r.url);
  return r;
}

// The member's own membership doc (firestore.rules: owner read).
export async function myMembership(uid) {
  try { return (await getDoc(doc(db, "memberships", uid))).data() || null; } catch { return null; }
}

// After checkout: poll users/{uid} until the flag for `plan` is on (the
// webhook sets it). → true when it is, false after ~40 s.
export async function waitForAccess(uid, plan, { tries = 20, every = 2000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const u = (await getDoc(doc(db, "users", uid))).data() || {};
    const now = Date.now();
    const x = u.xMember === true || untilMs(u.xUntil) > now;
    const plus = u.plus === true || x || untilMs(u.plusUntil) > now;
    if (plan === "x" ? x : plus) return { plus: !!u.plus || !!u.x, x: !!u.x, plusUntil: u.plusUntil || null, xUntil: u.xUntil || null };
    await new Promise((r) => setTimeout(r, every));
  }
  return null;
}
