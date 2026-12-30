// server/shop/memberships.js
//
// Paid memberships (user, 2026-12-05):
//   We-Draft+   $10 / month   fans          /plus   users/{uid}.plus
//   We-Draft X  $25 / month   professionals /x      users/{uid}.xMember (X includes +)
// Each starts with a 30-day free trial — once per plan per account — and
// the trial needs NO card (user, 2026-12-05): "Start my free trial"
// (startTrial) grants access until users/{uid}.plusUntil (/ .xUntil), which
// simply runs out — nothing to revoke, no cron. Any time during it the
// member can add a card: Stripe Checkout starts the subscription with
// trial_end = the trial's end, so the first $10 is charged the day the
// trial ends and access never breaks. The member can cancel any time in the
// Customer Portal (its own configuration: cancel at period end, switch
// between the two plans, update the card, see invoices).
//
// Prices are found by lookup key (no env vars to keep in sync); Admin →
// Shop → Setup → "Set up memberships" creates the products, prices and the
// portal configuration in whatever mode STRIPE_SECRET_KEY is in. Setting
// STRIPE_PRICE_PLUS / STRIPE_PRICE_X overrides the lookup.
//
// Firestore (server-only writes):
//   memberships/{uid}   { uid, email, plan, status, access, stripe:
//                         { customerId, subscriptionId, priceId },
//                         trialEnd, currentPeriodEnd, cancelAtPeriodEnd,
//                         cancelAt, trialUsed: { plus, x }, comp, updatedAt }
//                       — the member reads their own (firestore.rules)
//   users/{uid}.plus / .xMember  what the site checks (utils/plus.js, utils/x.js).
//     NOT .x — that's the profile's X (Twitter) handle.
//   users/{uid}.plusUntil / .xUntil  a card-free trial's end (Timestamp)
//   memberships/{uid}.source  "trial" (card-free trial) | "stripe"
//   shopSettings/membership { portalConfigId, prices }  (no client access)
//
// Access follows the subscription: trialing / active / past_due (Stripe is
// retrying the card) keep it; canceled / unpaid / incomplete_expired end
// it. Every webhook re-reads the subscription from Stripe, so events
// arriving out of order can't leave a stale state. A membership marked
// comp: true (set by hand) is never revoked here.

const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { SITE_URL, env, userError, automaticTax } = require("./config");
const { getStripe } = require("./stripe");

const MEMBERSHIPS = "memberships";
const PLANS = {
  plus: { name: "We-Draft+", lookup: "wedraft_plus_monthly", cents: 1000, path: "/plus", envPrice: "STRIPE_PRICE_PLUS",
    description: "The Scouting Terminal: every college player, game notes, your board, the Film Assistant and lists. No ads anywhere on We-Draft.com." },
  x: { name: "We-Draft X", lookup: "wedraft_x_monthly", cents: 2500, path: "/x", envPrice: "STRIPE_PRICE_X",
    description: "For professionals: every college roster, team needs by level, player and school fits, your own ratings — plus everything in We-Draft+." },
};
const TRIAL_DAYS = 30;
// Not released yet (user, 2026-12-05: "not releasing either for a couple
// weeks"): until RELEASED, only PREVIEW_UIDS can start a membership. Keep in
// step with src/utils/membership.js.
const RELEASED = true; // released 2026-12-05 (first charges from 2027-01-04)
const PREVIEW_UIDS = ["pYSpX6IRyHdAlYpFP5NNbQ19ARI3"]; // King Cold Sports
// We-Draft X is sold only through invite links (/x?invite=CODE) the site
// sends — xInvites/{code} { note, maxUses, uses, active, redeemed: [uid…] }.
const X_INVITES = "xInvites";
const canPreview = (uid) => PREVIEW_UIDS.includes(uid);
const ACCESS = new Set(["trialing", "active", "past_due"]);

const idOf = (v) => (typeof v === "string" ? v : v?.id || null);
const tsOf = (sec) => (sec ? Timestamp.fromMillis(Number(sec) * 1000) : null);

// ── Prices ──
let priceCache = null;
async function prices() {
  if (priceCache && Date.now() - priceCache.at < 10 * 60 * 1000) return priceCache.map;
  const map = {};
  Object.entries(PLANS).forEach(([k, p]) => { if (env(p.envPrice)) map[k] = env(p.envPrice); });
  const need = Object.entries(PLANS).filter(([k]) => !map[k]);
  if (need.length) {
    const r = await getStripe().prices.list({ lookup_keys: need.map(([, p]) => p.lookup), active: true, limit: 10 });
    need.forEach(([k, p]) => { const hit = r.data.find((x) => x.lookup_key === p.lookup); if (hit) map[k] = hit.id; });
  }
  priceCache = { at: Date.now(), map };
  return map;
}
async function planOfPrice(priceId) {
  const map = await prices();
  return Object.keys(map).find((k) => map[k] === priceId) || null;
}

// ── Checkout ──
// body: { plan } — signed in only (the membership belongs to an account).
async function createMembershipCheckout(db, body, user) {
  const plan = body?.plan;
  if (!PLANS[plan]) throw userError(400, "Unknown plan.");
  if (!RELEASED && !canPreview(user.uid)) throw userError(403, "Memberships aren't open yet.");
  const invite = plan === "x" ? await checkInvite(db, body?.invite, user.uid) : null;
  const priceId = (await prices())[plan];
  if (!priceId) throw userError(503, "Memberships aren't set up yet. Please try again later.");
  const ref = db.collection(MEMBERSHIPS).doc(user.uid);
  const m = (await ref.get()).data() || {};

  // Already a member: switch plans on the same subscription instead of a second one.
  if (m.stripe?.subscriptionId && ACCESS.has(m.status)) {
    if (m.plan === plan) throw userError(409, `You're already a ${PLANS[plan].name} member.`);
    const r = await changePlan(db, user.uid, plan);
    if (invite) await redeemInvite(db, invite, user.uid);
    return r;
  }
  // On a card-free trial of this plan: the subscription's first charge is
  // the day the trial ends (Stripe Checkout wants trial_end ≥ 48 h away —
  // a trial with less left runs a day or so longer).
  const trialEndMs = m.source === "trial" && m.plan === plan ? m.trialEnd?.toMillis?.() || 0 : 0;
  const keepTrial = trialEndMs > Date.now();
  const trial = !keepTrial && !m.trialUsed?.[plan];
  const meta = { kind: "membership", uid: user.uid, plan, ...(invite ? { invite } : {}) };
  let session;
  try {
    session = await getStripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      ...(m.stripe?.customerId ? { customer: m.stripe.customerId } : user.email ? { customer_email: user.email } : {}),
      client_reference_id: user.uid,
      metadata: meta,
      subscription_data: {
        metadata: meta,
        ...(keepTrial ? { trial_end: Math.ceil(Math.max(trialEndMs, Date.now() + 49 * 3600 * 1000) / 1000) }
          : trial ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } } : {}),
      },
      ...(automaticTax() ? { automatic_tax: { enabled: true }, ...(m.stripe?.customerId ? { customer_update: { address: "auto" } } : {}) } : {}),
      allow_promotion_codes: true,
      success_url: `${backTo(body, plan)}${backTo(body, plan).includes("?") ? "&" : "?"}checkout=success`,
      cancel_url: `${backTo(body, plan)}${backTo(body, plan).includes("?") ? "&" : "?"}checkout=canceled`,
    });
  } catch (e) {
    console.error("membership checkout:", e.message);
    throw userError(502, "We couldn't start checkout. Please try again.");
  }
  return { url: session.url, trial: trial || keepTrial };
}
// Where checkout comes back to: the profile's Plus tab, or the product page.
const backTo = (body, plan) => (body?.returnTo === "profile" ? `${SITE_URL}/profile?tab=plus` : `${SITE_URL}${PLANS[plan].path}`);

// ── The card-free trial ──
async function startTrial(db, body, user) {
  const plan = body?.plan;
  if (!PLANS[plan]) throw userError(400, "Unknown plan.");
  if (!RELEASED && !canPreview(user.uid)) throw userError(403, "Memberships aren't open yet.");
  const invite = plan === "x" ? await checkInvite(db, body?.invite, user.uid) : null;
  const ref = db.collection(MEMBERSHIPS).doc(user.uid);
  const end = Timestamp.fromMillis(Date.now() + TRIAL_DAYS * 86400000);
  await db.runTransaction(async (tx) => {
    const m = (await tx.get(ref)).data() || {};
    if (m.trialUsed?.[plan]) throw userError(409, "You've already used your free trial.");
    if (m.stripe?.subscriptionId && ACCESS.has(m.status)) throw userError(409, "You're already a member.");
    tx.set(ref, {
      uid: user.uid, email: m.email || user.email || null, plan, status: "trialing", access: true, source: "trial",
      trialStart: FieldValue.serverTimestamp(), trialEnd: end, cancelAtPeriodEnd: false,
      trialUsed: { ...(m.trialUsed || {}), [plan]: true }, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    tx.set(db.collection("users").doc(user.uid), plan === "x" ? { xUntil: end, plusUntil: end } : { plusUntil: end }, { merge: true });
  });
  if (invite) await redeemInvite(db, invite, user.uid);
  return { plan, trialEnd: end.toMillis() };
}

// Move a live subscription to the other plan (prorated; a trial keeps its end date).
async function changePlan(db, uid, plan) {
  const ref = db.collection(MEMBERSHIPS).doc(uid);
  const m = (await ref.get()).data();
  const priceId = (await prices())[plan];
  const stripe = getStripe();
  const sub = await stripe.subscriptions.retrieve(m.stripe.subscriptionId);
  const item = sub.items.data[0];
  await stripe.subscriptions.update(sub.id, {
    items: [{ id: item.id, price: priceId }],
    proration_behavior: sub.status === "trialing" ? "none" : "create_prorations",
    metadata: { ...sub.metadata, plan },
  });
  await syncSubscription(db, sub.id);
  return { changed: true, plan };
}

// ── Webhooks ──
// Re-read the subscription and write the membership + the user's flags.
async function syncSubscription(db, subId) {
  const sub = await getStripe().subscriptions.retrieve(subId);
  const uid = sub.metadata?.uid;
  if (!uid) return { ignored: "no uid" };
  const priceId = sub.items?.data?.[0]?.price?.id || null;
  const plan = (await planOfPrice(priceId)) || sub.metadata?.plan || null;
  const ref = db.collection(MEMBERSHIPS).doc(uid);
  await db.runTransaction(async (tx) => {
    const m = (await tx.get(ref)).data() || {};
    // Another, newer subscription owns this membership: leave it alone
    // unless this one is the one granting access.
    if (m.stripe?.subscriptionId && m.stripe.subscriptionId !== sub.id && ACCESS.has(m.status) && !ACCESS.has(sub.status)) return;
    const access = ACCESS.has(sub.status);
    const cancelAt = Number(sub.cancel_at) || null;
    const item = sub.items?.data?.[0];
    tx.set(ref, {
      uid, email: m.email || null, plan, status: sub.status, access, source: "stripe",
      stripe: { customerId: idOf(sub.customer), subscriptionId: sub.id, priceId },
      trialEnd: tsOf(sub.trial_end),
      currentPeriodEnd: tsOf(item?.current_period_end ?? sub.current_period_end),
      cancelAtPeriodEnd: !!sub.cancel_at_period_end || (!!cancelAt && sub.status !== "canceled"),
      cancelAt: tsOf(cancelAt),
      // A trial counts as used the moment one starts.
      trialUsed: { ...(m.trialUsed || {}), ...(sub.trial_start && plan ? { [plan]: true } : {}) },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    const comp = !!m.comp;
    const flags = {
      xMember: (access && plan === "x") || (comp && m.compPlan === "x"), // never .x: the X handle
      plus: (access && (plan === "plus" || plan === "x")) || comp,
    };
    tx.set(db.collection("users").doc(uid), flags, { merge: true });
  });
  return { ok: true, uid, plan, status: sub.status };
}

async function onCheckoutCompleted(db, session) {
  const uid = session.metadata?.uid;
  const subId = idOf(session.subscription);
  if (!uid || !subId) return;
  await db.collection(MEMBERSHIPS).doc(uid).set({
    uid, email: session.customer_details?.email || null, stripe: { customerId: idOf(session.customer) },
  }, { merge: true });
  await syncSubscription(db, subId);
  if (session.metadata?.invite) await redeemInvite(db, session.metadata.invite, uid);
}

// ── X invites ──
const cleanCode = (c) => String(c || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
// The invite a member is using, or a 403. Preview accounts need none.
async function checkInvite(db, code, uid) {
  const c = cleanCode(code);
  if (!c) { if (canPreview(uid)) return null; throw userError(403, "We-Draft X is invite-only."); }
  const d = (await db.collection(X_INVITES).doc(c).get()).data();
  const open = d && d.active !== false && ((d.redeemed || []).includes(uid) || (d.uses || 0) < (d.maxUses || 1));
  if (!open) { if (canPreview(uid)) return null; throw userError(403, "That invite link isn't valid anymore."); }
  return c;
}
async function redeemInvite(db, code, uid) {
  const ref = db.collection(X_INVITES).doc(cleanCode(code));
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d || (d.redeemed || []).includes(uid)) return;
    tx.update(ref, { uses: (d.uses || 0) + 1, redeemed: [...(d.redeemed || []), uid], lastUsedAt: FieldValue.serverTimestamp() });
  });
}
// Admin: make / list / switch off invite links.
async function createXInvite(db, { note = "", maxUses = 1 } = {}) {
  const code = require("crypto").randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const doc = { note: String(note).slice(0, 120), maxUses: Math.max(1, Math.min(100, Number(maxUses) || 1)), uses: 0, redeemed: [], active: true, createdAt: FieldValue.serverTimestamp() };
  await db.collection(X_INVITES).doc(code).set(doc);
  return { code, url: `${SITE_URL}/x?invite=${code}` };
}
async function listXInvites(db) {
  const s = await db.collection(X_INVITES).orderBy("createdAt", "desc").limit(200).get();
  return { invites: s.docs.map((d) => {
    const v = d.data();
    return { code: d.id, url: `${SITE_URL}/x?invite=${d.id}`, note: v.note || "", maxUses: v.maxUses || 1, uses: v.uses || 0, active: v.active !== false, createdAt: v.createdAt?.toMillis?.() || null };
  }) };
}
async function setXInvite(db, { code, active }) {
  const c = cleanCode(code);
  if (!c) throw userError(400, "No invite.");
  await db.collection(X_INVITES).doc(c).update({ active: !!active });
  return { ok: true };
}

// Invoices and subscription events: is it a membership?
const isMembershipSub = (sub) => sub?.metadata?.kind === "membership";
function invoiceSub(invoice) {
  const s = invoice.parent?.subscription_details?.subscription ?? invoice.subscription;
  return { id: idOf(s), kind: invoice.parent?.subscription_details?.metadata?.kind || null };
}

// ── The member ──
async function membershipPortal(db, uid) {
  const m = (await db.collection(MEMBERSHIPS).doc(uid).get()).data();
  if (!m?.stripe?.customerId) throw userError(404, "We couldn't find a membership on your account.");
  const settings = (await db.collection("shopSettings").doc("membership").get()).data() || {};
  const s = await getStripe().billingPortal.sessions.create({
    customer: m.stripe.customerId,
    ...(settings.portalConfigId ? { configuration: settings.portalConfigId } : {}),
    return_url: `${SITE_URL}${PLANS[m.plan]?.path || "/plus"}`,
  });
  return { url: s.url };
}

// What the pages show before checkout: prices, trial eligibility.
async function membershipInfo(db, uid, invite) {
  const m = uid ? (await db.collection(MEMBERSHIPS).doc(uid).get()).data() || {} : {};
  let inviteOk = false;
  if (cleanCode(invite)) {
    const d = (await db.collection(X_INVITES).doc(cleanCode(invite)).get()).data();
    inviteOk = !!d && d.active !== false && ((uid && (d.redeemed || []).includes(uid)) || (d.uses || 0) < (d.maxUses || 1));
  }
  return {
    open: RELEASED || (!!uid && canPreview(uid)),
    xInvite: inviteOk || (!!uid && canPreview(uid)),
    plans: Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, { name: p.name, cents: p.cents, trialDays: TRIAL_DAYS, trialAvailable: !m.trialUsed?.[k] }])),
    member: m.plan ? memberView(m) : null,
  };
}

// The membership as the pages show it: a card-free trial's access ends on its own.
function memberView(m) {
  const ms = (t) => t?.toMillis?.() || null;
  const cardFree = m.source === "trial";
  const trialEnd = ms(m.trialEnd);
  const access = cardFree ? (trialEnd || 0) > Date.now() : !!m.access;
  return {
    plan: m.plan, status: cardFree && !access ? "expired" : m.status, access, hasCard: !cardFree && !!m.stripe?.subscriptionId,
    trialEnd, currentPeriodEnd: ms(m.currentPeriodEnd), cancelAtPeriodEnd: !!m.cancelAtPeriodEnd,
  };
}

// ── Admin → Money → Plus: who started a trial, who signed up ──
// Every membership doc (one per user who ever started one), each sorted
// into a stage:
//   trial         card-free trial, still running
//   trialEnded    card-free trial ran out, never signed up
//   cardTrial     signed up (card on file), still in the free month
//   paying        signed up and being charged
//   pastDue       signed up, last charge failed
//   canceled      signed up, then canceled
// "Signed up" = put a card in (source "stripe"), whatever happened after.
const PAID_STAGES = new Set(["cardTrial", "paying", "pastDue"]);
function stageOf(m, now) {
  if (m.source === "trial") return (m.trialEnd?.toMillis?.() || 0) > now ? "trial" : "trialEnded";
  if (m.status === "trialing") return "cardTrial";
  if (m.status === "active") return "paying";
  if (m.status === "past_due" || m.status === "unpaid") return "pastDue";
  return "canceled"; // canceled, incomplete, incomplete_expired, paused
}
async function membershipStats(db) {
  const now = Date.now();
  const snap = await db.collection(MEMBERSHIPS).limit(5000).get();
  const docs = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  // Names from users/{uid} and addresses from accountEmails/{uid}, for the list.
  const users = new Map();
  const emails = new Map();
  for (let i = 0; i < docs.length; i += 300) {
    const refs = docs.slice(i, i + 300).map((m) => db.collection("users").doc(m.uid));
    if (refs.length) (await db.getAll(...refs)).forEach((u) => users.set(u.id, u.data() || {}));
    const need = docs.slice(i, i + 300).filter((m) => !m.email).map((m) => db.collection("accountEmails").doc(m.uid));
    if (need.length) (await db.getAll(...need)).forEach((e) => emails.set(e.id, e.data()?.email || ""));
  }
  const ms = (t) => t?.toMillis?.() || null;
  const members = docs.map((m) => {
    const u = users.get(m.uid) || {};
    return {
      uid: m.uid, name: u.displayName || u.username || u.name || "", email: m.email || emails.get(m.uid) || u.email || "",
      plan: m.plan || null, stage: stageOf(m, now), status: m.status || null,
      trialUsed: { plus: !!m.trialUsed?.plus, x: !!m.trialUsed?.x },
      signedUp: m.source === "stripe", cancelAtPeriodEnd: !!m.cancelAtPeriodEnd,
      trialStart: ms(m.trialStart), trialEnd: ms(m.trialEnd), currentPeriodEnd: ms(m.currentPeriodEnd), updatedAt: ms(m.updatedAt),
    };
  }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  // Per plan. A started trial counts for the plan it was on (trialUsed).
  const plans = {};
  for (const k of Object.keys(PLANS)) {
    const mine = members.filter((m) => m.plan === k);
    const count = (st) => mine.filter((m) => m.stage === st).length;
    const trialsStarted = members.filter((m) => m.trialUsed[k]).length;
    const signedUp = mine.filter((m) => m.signedUp).length;
    const active = mine.filter((m) => PAID_STAGES.has(m.stage)).length;
    plans[k] = {
      name: PLANS[k].name, cents: PLANS[k].cents,
      trialsStarted, signedUp, active,
      trial: count("trial"), trialEnded: count("trialEnded"), cardTrial: count("cardTrial"), paying: count("paying"), pastDue: count("pastDue"), canceled: count("canceled"),
      canceling: mine.filter((m) => PAID_STAGES.has(m.stage) && m.cancelAtPeriodEnd).length,
      // What's being billed each month right now (paying only, before tax).
      mrrCents: count("paying") * PLANS[k].cents,
    };
  }
  return { plans, members, released: RELEASED, at: now };
}

// ── Admin: set it all up in Stripe (idempotent) ──
async function setupMemberships(db) {
  const stripe = getStripe();
  const out = { prices: {} };
  for (const [k, p] of Object.entries(PLANS)) {
    const found = await stripe.prices.list({ lookup_keys: [p.lookup], active: true, limit: 1 });
    let price = found.data[0];
    if (!price) {
      const product = await stripe.products.create({ name: p.name, description: p.description, metadata: { kind: "membership", plan: k } });
      price = await stripe.prices.create({
        product: product.id, currency: "usd", unit_amount: p.cents, recurring: { interval: "month" },
        lookup_key: p.lookup, tax_behavior: "exclusive", metadata: { kind: "membership", plan: k },
      });
    }
    if (price.unit_amount !== p.cents) out.warning = `${p.name} is priced at ${price.unit_amount}¢ in Stripe, not ${p.cents}¢.`;
    out.prices[k] = { id: price.id, product: idOf(price.product), cents: price.unit_amount };
  }
  const settingsRef = db.collection("shopSettings").doc("membership");
  const settings = (await settingsRef.get()).data() || {};
  const features = {
    customer_update: { enabled: true, allowed_updates: ["email", "address"] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "missing_features", "unused", "other"] } },
    subscription_update: {
      enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations",
      products: Object.values(out.prices).map((x) => ({ product: x.product, prices: [x.id] })),
    },
  };
  const business_profile = { headline: "Manage your We-Draft.com membership" };
  let configId = settings.portalConfigId || null;
  if (configId) {
    try { await stripe.billingPortal.configurations.update(configId, { features, business_profile, active: true }); } catch { configId = null; }
  }
  if (!configId) configId = (await stripe.billingPortal.configurations.create({ features, business_profile, metadata: { kind: "membership" } })).id;
  await settingsRef.set({ portalConfigId: configId, prices: out.prices, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  priceCache = null;
  return { ...out, portalConfigId: configId };
}

async function setupStatus(db) {
  const settings = (await db.collection("shopSettings").doc("membership").get()).data() || {};
  let found = {};
  try { found = await prices(); } catch { /* Stripe not configured */ }
  return { prices: found, portalConfigId: settings.portalConfigId || null, ready: !!(found.plus && found.x) };
}

module.exports = {
  MEMBERSHIPS, PLANS, TRIAL_DAYS, createMembershipCheckout, changePlan, syncSubscription, onCheckoutCompleted,
  isMembershipSub, invoiceSub, membershipPortal, membershipInfo, setupMemberships, setupStatus,
  createXInvite, listXInvites, setXInvite, startTrial, memberView, membershipStats, RELEASED, PREVIEW_UIDS,
};
