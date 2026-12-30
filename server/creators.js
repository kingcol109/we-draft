// server/creators.js — the Creator program (user, 2026-12-06).
//
// We recruit draft content creators: each gets a personal pitch link
// (/creators/join/CODE). Accepting it (signed in — they make their account
// first) preloads their account with:
//   • We-Draft+ free through July 31, 2027  (users.plusUntil — the same
//     field the card-free trial uses, so access simply runs out)
//   • users.creator = true, users.creatorId (their public profile)
//   • verified + their socials (the hover card everywhere their name shows)
//   • their channel picture as the profile picture (avatar kind "creator")
//   • a spot on /creators (creatorProfiles/{id}, featured)
// Some (not all) are offered a free T-shirt: they give a size and a US
// address on the pitch page; Admin → Creators tracks it to the door.
//
// Firestore:
//   creators/{code}          PRIVATE (no client access): the invite, the
//                            pipeline (sent / opened / accepted / declined),
//                            the shirt (size + address) and its status.
//   creatorProfiles/{id}     PUBLIC read: name, photo, socials, featured.
//                            Written only here (Admin SDK).
// The code is the secret in the link; creatorProfiles ids are public slugs.
//
// The pitch links turned out too over the top (user, 2026-12-10). The way in now:
//   • an admin labels any user a creator (Admin → Users → Creator), or
//   • an admin sends a signup link (/creators/signup/CODE — creatorLinks/{code},
//     private; one use by default, or reusable) and whoever signs up (or logs
//     in) with it becomes a creator.
// Either way: Plus through July 31 2027, verified, a creatorProfiles entry,
// and a private record in creators/{u<hash of uid>} (source "label" / "link")
// so Admin → Creators tracks them like the invites (shirt, featured).
// Then they're asked to set up (users.creatorSetupAt unset → the prompt):
// display name, creator name, picture, socials, shirt (if their link offers one).
// They can change all of it any time (Profile → Creator profile).

const { FieldValue, Timestamp } = require("firebase-admin/firestore");
const { userError, SITE_URL } = require("./shop/config");

const crypto = require("crypto");
const INVITES = "creators";
const LINKS = "creatorLinks";
const PROFILES = "creatorProfiles";
// Free We-Draft+ ends after July 31, 2027 (Eastern) — user, 2026-12-06.
const PLUS_THROUGH_MS = Date.UTC(2027, 7, 1, 3, 59, 59); // July 31 11:59:59 PM EDT
const SOCIALS = ["youtube", "x", "instagram", "tiktok", "twitch"];
const SIZES = ["S", "M", "L", "XL", "2XL", "3XL"];
const SHIRT_STATUSES = ["", "ordered", "shipped", "delivered"];
const PHOTO_MAX = 400 * 1024; // data URL characters

const clean = (v, n = 120) => String(v ?? "").trim().slice(0, n);
const cleanCode = (c) => String(c || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
const ms = (t) => t?.toMillis?.() || null;
// "@name", "name" or a pasted profile URL → the bare handle.
function handleOf(raw) {
  const t = clean(raw, 200).replace(/\/+$/, "");
  if (!t) return "";
  const last = t.includes("/") ? t.split("/").pop() : t;
  return last.replace(/^@/, "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 60);
}
function socialsOf(src = {}) {
  const out = {};
  SOCIALS.forEach((k) => { const h = handleOf(src[k]); if (h) out[k] = h; });
  return out;
}
function photoOf(v) {
  if (v == null || v === "") return null;
  const s = String(v);
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) throw userError(400, "That picture isn't a JPEG, PNG or WebP image.");
  if (s.length > PHOTO_MAX) throw userError(400, "That picture is too big — try a smaller one.");
  return s;
}
const slugOf = (name) => clean(name, 60).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "creator";
async function uniqueProfileId(db, name) {
  const base = slugOf(name);
  for (let i = 0; i < 50; i++) {
    const id = i ? `${base}-${i + 1}` : base;
    const taken = (await db.collection(PROFILES).doc(id).get()).exists
      || !(await db.collection(INVITES).where("profileId", "==", id).limit(1).get()).empty;
    if (!taken) return id;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// The stage an invite is at (Admin → Creators pipeline).
function stageOf(d) {
  if (d.removedAt) return "removed";
  if (d.active === false) return "off";
  if (d.acceptedAt) return "accepted";
  if (d.declinedAt) return "declined";
  if (d.firstOpenedAt) return "opened";
  if (d.sentAt) return "sent";
  return "new";
}
// Where the shirt is: not offered / waiting on their info / to order / ordered / shipped / delivered.
function shirtStageOf(d) {
  if (!d.shirtOffered) return "none";
  if (d.shirtStatus) return d.shirtStatus;
  if (d.shirt?.size && d.shirt?.line1) return "toOrder";
  return d.acceptedAt ? "needInfo" : "offered";
}

// ── The pitch page (public — the code is the key) ──

// What the page shows. Counts a view (first/last opened) unless the viewer
// is the admin previewing (preview: true from an admin is not counted — the
// API decides that).
async function inviteView(db, code, { uid = null, count = true } = {}) {
  const c = cleanCode(code);
  if (!c) throw userError(404, "That link isn't valid.");
  const ref = db.collection(INVITES).doc(c);
  const d = (await ref.get()).data();
  if (!d || d.active === false) throw userError(404, "This invite isn't active anymore. Reach out to us and we'll sort it out.");
  if (count && !(d.uid && d.uid === uid)) {
    await ref.update({
      views: FieldValue.increment(1), lastOpenedAt: FieldValue.serverTimestamp(),
      ...(d.firstOpenedAt ? {} : { firstOpenedAt: FieldValue.serverTimestamp() }),
    });
  }
  const yours = !!uid && d.uid === uid;
  return {
    name: d.name, photo: d.photo || null, message: d.message || "", socials: d.socials || {},
    shirtOffered: !!d.shirtOffered, plusThrough: PLUS_THROUGH_MS,
    status: d.acceptedAt ? "accepted" : d.declinedAt ? "declined" : "open",
    yours, takenBySomeoneElse: !!d.uid && !yours,
    profileId: d.profileId,
    // Their own shirt details back (only to the account that accepted).
    shirt: yours && d.shirtOffered ? { ...(d.shirt || {}), status: d.shirtStatus || "", tracking: d.tracking || "" } : null,
  };
}

// Accept: preload the account. Safe to call again (idempotent for the same account).
async function acceptInvite(db, code, user) {
  const c = cleanCode(code);
  const ref = db.collection(INVITES).doc(c);
  const userRef = db.collection("users").doc(user.uid);
  let profileId = null;
  await db.runTransaction(async (tx) => {
    const [snap, uSnap] = await Promise.all([tx.get(ref), tx.get(userRef)]);
    const d = snap.data();
    if (!d || d.active === false) throw userError(404, "This invite isn't active anymore.");
    if (d.uid && d.uid !== user.uid) throw userError(409, "This invite was already accepted on another account. If that wasn't you, let us know.");
    const u = uSnap.data() || {};
    if (u.creatorId && u.creatorId !== d.profileId) throw userError(409, "This account already belongs to another creator.");
    profileId = d.profileId;
    const plusUntil = Timestamp.fromMillis(Math.max(PLUS_THROUGH_MS, ms(u.plusUntil) || 0));
    const socials = d.socials || {};
    // Socials: fill only what the account doesn't have (never overwrite theirs).
    const fill = {};
    ["youtube", "x", "instagram"].forEach((k) => { if (socials[k] && !clean(u[k])) fill[k] = socials[k]; });
    tx.set(userRef, {
      creator: true, creatorId: d.profileId, verified: true, plusUntil, ...fill,
      // Their channel picture, unless they've already picked one of their own.
      ...(d.photo && !u.avatar ? { avatar: { kind: "creator", id: d.profileId } } : {}),
    }, { merge: true });
    const now = FieldValue.serverTimestamp();
    tx.set(db.collection(PROFILES).doc(d.profileId), {
      name: d.name, photo: d.photo || null, ...Object.fromEntries(SOCIALS.map((k) => [k, socials[k] || null])),
      uid: user.uid, featured: d.featured !== false, ...(d.acceptedAt ? {} : { joinedAt: now }), updatedAt: now,
    }, { merge: true });
    tx.update(ref, {
      uid: user.uid, email: user.email || null, ...(d.acceptedAt ? {} : { acceptedAt: now }),
      declinedAt: null, updatedAt: now,
    });
  });
  return { ok: true, profileId, plusThrough: PLUS_THROUGH_MS };
}

async function declineInvite(db, code, reason) {
  const ref = db.collection(INVITES).doc(cleanCode(code));
  const d = (await ref.get()).data();
  if (!d || d.active === false) throw userError(404, "This invite isn't active anymore.");
  if (d.acceptedAt) throw userError(409, "You've already accepted — you're in.");
  await ref.update({ declinedAt: FieldValue.serverTimestamp(), declineReason: clean(reason, 500), updatedAt: FieldValue.serverTimestamp() });
  return { ok: true };
}

// Their shirt size + address (US only, like the store).
async function saveShirt(db, code, body, user) {
  const ref = db.collection(INVITES).doc(cleanCode(code));
  const d = (await ref.get()).data();
  if (!d || d.uid !== user.uid) throw userError(403, "Accept the offer first.");
  if (!d.shirtOffered) throw userError(403, "There's no shirt on this offer.");
  if (["shipped", "delivered"].includes(d.shirtStatus)) throw userError(409, "Your shirt is already on its way.");
  const s = body?.shirt || {};
  const shirt = {
    size: SIZES.includes(s.size) ? s.size : "", name: clean(s.name, 80), line1: clean(s.line1, 120), line2: clean(s.line2, 120),
    city: clean(s.city, 60), state: clean(s.state, 2).toUpperCase(), zip: clean(s.zip, 10), country: "US",
  };
  if (!shirt.size) throw userError(400, "Pick a size.");
  if (!shirt.name || !shirt.line1 || !shirt.city || !/^[A-Z]{2}$/.test(shirt.state) || !/^\d{5}(-\d{4})?$/.test(shirt.zip)) {
    throw userError(400, "Fill in your name and full US address (2-letter state, 5-digit ZIP).");
  }
  await ref.update({ shirt, shirtAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return { ok: true, shirt };
}

// A creator changes their own profile picture (resized in the browser).
async function setOwnPhoto(db, body, user) {
  const u = (await db.collection("users").doc(user.uid).get()).data() || {};
  if (!u.creator || !u.creatorId) throw userError(403, "Only We-Draft.com creators can upload a picture.");
  const photo = photoOf(body?.photo);
  if (!photo) throw userError(400, "No picture.");
  await db.collection(PROFILES).doc(u.creatorId).set({ photo, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await db.collection("users").doc(user.uid).set({ avatar: { kind: "creator", id: u.creatorId } }, { merge: true });
  return { ok: true, avatar: { kind: "creator", id: u.creatorId } };
}

// ── Admin (Admin → Creators) ──

function adminView(id, d) {
  return {
    code: id, url: d.source ? null : `${SITE_URL}/creators/join/${id}`, profileId: d.profileId,
    name: d.name, photo: d.photo || null, socials: d.socials || {}, message: d.message || "", note: d.note || "",
    shirtOffered: !!d.shirtOffered, shirt: d.shirt || null, shirtStatus: d.shirtStatus || "", tracking: d.tracking || "",
    featured: d.featured !== false, active: d.active !== false,
    source: d.source || "invite", linkCode: d.linkCode || null, setupAt: ms(d.setupAt), removedAt: ms(d.removedAt),
    stage: stageOf(d), shirtStage: shirtStageOf(d),
    views: d.views || 0, uid: d.uid || null, email: d.email || null, declineReason: d.declineReason || "",
    createdAt: ms(d.createdAt), sentAt: ms(d.sentAt), firstOpenedAt: ms(d.firstOpenedAt), lastOpenedAt: ms(d.lastOpenedAt),
    acceptedAt: ms(d.acceptedAt), declinedAt: ms(d.declinedAt), shirtAt: ms(d.shirtAt), shirtUpdatedAt: ms(d.shirtUpdatedAt),
  };
}

async function list(db) {
  const s = await db.collection(INVITES).orderBy("createdAt", "desc").limit(500).get();
  const rows = s.docs.map((d) => adminView(d.id, d.data()));
  // Usernames of accounts that accepted.
  const uids = rows.map((r) => r.uid).filter(Boolean);
  const names = new Map();
  for (let i = 0; i < uids.length; i += 300) {
    const refs = uids.slice(i, i + 300).map((u) => db.collection("users").doc(u));
    if (refs.length) (await db.getAll(...refs)).forEach((u) => names.set(u.id, u.data()?.username || ""));
  }
  rows.forEach((r) => { r.username = r.uid ? names.get(r.uid) || "" : ""; });
  return { creators: rows, plusThrough: PLUS_THROUGH_MS, sizes: SIZES };
}

async function create(db, body) {
  const name = clean(body?.name, 80);
  if (!name) throw userError(400, "Give the creator a name.");
  const code = require("crypto").randomBytes(12).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  const doc = {
    name, profileId: await uniqueProfileId(db, name), socials: socialsOf(body?.socials), photo: photoOf(body?.photo),
    message: clean(body?.message, 600), note: clean(body?.note, 600), shirtOffered: !!body?.shirtOffered,
    featured: true, active: true, views: 0, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  };
  await db.collection(INVITES).doc(code).set(doc);
  return { creator: adminView(code, { ...doc, createdAt: null, updatedAt: null }) };
}

// Edit an invite. Accepted creators' public profile follows name/photo/socials/featured.
async function update(db, body) {
  const ref = db.collection(INVITES).doc(cleanCode(body?.code));
  const d = (await ref.get()).data();
  if (!d) throw userError(404, "No such creator.");
  const p = body?.patch || {};
  const patch = { updatedAt: FieldValue.serverTimestamp() };
  if ("name" in p) { patch.name = clean(p.name, 80); if (!patch.name) throw userError(400, "Name can't be empty."); }
  if ("socials" in p) patch.socials = socialsOf(p.socials);
  if ("photo" in p) patch.photo = photoOf(p.photo);
  if ("message" in p) patch.message = clean(p.message, 600);
  if ("note" in p) patch.note = clean(p.note, 600);
  if ("shirtOffered" in p) patch.shirtOffered = !!p.shirtOffered;
  if ("featured" in p) patch.featured = !!p.featured;
  if ("active" in p) patch.active = !!p.active;
  if ("sent" in p) patch.sentAt = p.sent ? FieldValue.serverTimestamp() : null;
  if ("shirtStatus" in p) {
    if (!SHIRT_STATUSES.includes(p.shirtStatus)) throw userError(400, "Unknown shirt status.");
    patch.shirtStatus = p.shirtStatus; patch.shirtUpdatedAt = FieldValue.serverTimestamp();
  }
  if ("tracking" in p) patch.tracking = clean(p.tracking, 120);
  if ("shirt" in p && p.shirt) {
    const s = p.shirt;
    patch.shirt = { size: SIZES.includes(s.size) ? s.size : "", name: clean(s.name, 80), line1: clean(s.line1, 120), line2: clean(s.line2, 120), city: clean(s.city, 60), state: clean(s.state, 2).toUpperCase(), zip: clean(s.zip, 10), country: "US" };
  }
  await ref.update(patch);
  // Keep the public profile in step once they've accepted.
  if (d.acceptedAt && d.profileId) {
    const pub = {};
    if (patch.name) pub.name = patch.name;
    if ("photo" in patch) pub.photo = patch.photo;
    if (patch.socials) SOCIALS.forEach((k) => { pub[k] = patch.socials[k] || null; });
    if ("featured" in patch) pub.featured = patch.featured;
    if ("active" in patch && !patch.active) pub.featured = false;
    if (Object.keys(pub).length) await db.collection(PROFILES).doc(d.profileId).set({ ...pub, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  return { creator: adminView(ref.id, (await ref.get()).data()) };
}

// Delete an invite that was never accepted (accepted ones: turn off instead).
async function remove(db, body) {
  const ref = db.collection(INVITES).doc(cleanCode(body?.code));
  const d = (await ref.get()).data();
  if (!d) return { ok: true };
  if (d.acceptedAt) throw userError(409, "They've accepted — turn the link off or un-feature them instead of deleting.");
  await ref.delete();
  return { ok: true };
}

async function handleAdmin(db, action, body) {
  switch (action) {
    case "list": return list(db);
    case "create": return create(db, body);
    case "update": return update(db, body);
    case "remove": return remove(db, body);
    case "label": {
      const uid = clean(body?.uid, 128);
      if (!uid) throw userError(400, "No user.");
      if (body?.on === false) return unmakeCreator(db, uid);
      return { ok: true, ...(await makeCreator(db, uid, { source: "label", shirtOffered: !!body?.shirtOffered })) };
    }
    case "links": return { links: await listLinks(db) };
    case "linkCreate": return createLink(db, body);
    case "linkUpdate": return updateLink(db, body);
    default: throw userError(400, "Unknown action.");
  }
}

// ── Creators without a pitch (user, 2026-12-10): labeled by an admin or
// joined through a signup link ──

// Their private record: the invite they accepted, else creators/u<hash>.
const recordIdOf = (uid) => `u${crypto.createHash("sha1").update(String(uid)).digest("hex").slice(0, 24)}`;
async function recordRefFor(db, uid) {
  const q = await db.collection(INVITES).where("uid", "==", uid).limit(1).get();
  return q.empty ? db.collection(INVITES).doc(recordIdOf(uid)) : q.docs[0].ref;
}

// Make an account a creator. Idempotent; a returning creator keeps their profile id.
async function makeCreator(db, uid, { source, linkCode = null, shirtOffered = false } = {}) {
  const userRef = db.collection("users").doc(uid);
  const [userSnap, emailSnap] = await Promise.all([userRef.get(), db.collection("accountEmails").doc(uid).get()]);
  const u = userSnap.data();
  if (!u) throw userError(404, "No such user.");
  const recRef = await recordRefFor(db, uid);
  const rec = (await recRef.get()).data() || null;
  const name = clean(u.username, 80) || clean(rec?.name, 80) || "Creator";
  const profileId = u.creatorId || rec?.profileId || await uniqueProfileId(db, name);
  const now = FieldValue.serverTimestamp();
  const plusUntil = Timestamp.fromMillis(Math.max(PLUS_THROUGH_MS, ms(u.plusUntil) || 0));
  const socials = socialsOf(u);
  await userRef.set({ creator: true, creatorId: profileId, verified: true, plusUntil }, { merge: true });
  const profRef = db.collection(PROFILES).doc(profileId);
  const prof = (await profRef.get()).data();
  await profRef.set({
    ...(prof ? {} : { name, photo: null, ...Object.fromEntries(SOCIALS.map((k) => [k, socials[k] || null])), joinedAt: now }),
    uid, featured: rec?.featured !== false, updatedAt: now,
  }, { merge: true });
  await recRef.set({
    ...(rec ? {} : { name, profileId, socials, source, createdAt: now, acceptedAt: now, featured: true, views: 0 }),
    ...(linkCode ? { linkCode } : {}),
    ...(shirtOffered ? { shirtOffered: true } : {}),
    uid, email: emailSnap.data()?.email || u.email || null, active: true, removedAt: null, updatedAt: now,
  }, { merge: true });
  return { profileId, plusUntil: plusUntil.toMillis() };
}

// Admin: take the label off. Their free Plus goes (unless it was something
// else's), off /creators; verified and their picture stay.
async function unmakeCreator(db, uid) {
  const userRef = db.collection("users").doc(uid);
  const u = (await userRef.get()).data();
  if (!u) throw userError(404, "No such user.");
  await userRef.set({ creator: false, creatorPage: false, ...(ms(u.plusUntil) === PLUS_THROUGH_MS ? { plusUntil: FieldValue.delete() } : {}) }, { merge: true });
  if (u.creatorId) await db.collection(PROFILES).doc(u.creatorId).set({ featured: false, page: { on: false }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const recRef = await recordRefFor(db, uid);
  if ((await recRef.get()).exists) await recRef.set({ removedAt: FieldValue.serverTimestamp(), featured: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { ok: true };
}

// The signup link's page (public — the code is the key).
async function linkView(db, code, uid = null) {
  const d = (await db.collection(LINKS).doc(cleanCode(code)).get()).data();
  const used = d && d.maxUses > 0 && (d.uses || 0) >= d.maxUses && !(uid && (d.uids || []).includes(uid));
  if (!d || d.active === false || used) throw userError(404, "This creator link isn't active anymore. Reach out to us and we'll sort it out.");
  return { ok: true, plusThrough: PLUS_THROUGH_MS, shirtOffered: !!d.shirtOffered };
}

// An open, for Admin → Creators (user, 2026-12-11: counts were off — every
// page load counted, link-preview bots included, seconds after sending).
// The page only calls this once a person touches, scrolls or types on it;
// link unfurlers and crawlers (by user agent), admins and anyone who already
// joined through it don't count, and each browser (vid, utils/anonId.js)
// counts once — opens = different people/devices.
const BOT_UA = /bot|crawl|spider|preview|facebookexternalhit|meta-external|embedly|slack|discord|whatsapp|telegram|skype|headless|lighthouse|python|curl|wget|okhttp|go-http|node-fetch|axios/i;
async function linkOpen(db, code, { uid = null, vid = "", ua = "", admin = false } = {}) {
  if (admin || !ua || BOT_UA.test(ua)) return { ok: true };
  const key = String(uid || vid || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (!key) return { ok: true };
  const ref = db.collection(LINKS).doc(cleanCode(code));
  await db.runTransaction(async (t) => {
    const d = (await t.get(ref)).data();
    if (!d || (uid && (d.uids || []).includes(uid))) return;
    const openers = d.openers || [];
    if (openers.includes(key)) return;
    t.update(ref, { opens: FieldValue.increment(1), openers: [...openers, key].slice(-200), lastOpenedAt: FieldValue.serverTimestamp() });
  }).catch(() => {});
  return { ok: true };
}

// Signed in through the link: they're a creator. Uses are counted once per account.
async function claimLink(db, code, user) {
  const ref = db.collection(LINKS).doc(cleanCode(code));
  let shirtOffered = false;
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    if (!d || d.active === false) throw userError(404, "This creator link isn't active anymore.");
    shirtOffered = !!d.shirtOffered;
    if ((d.uids || []).includes(user.uid)) return;
    if (d.maxUses > 0 && (d.uses || 0) >= d.maxUses) throw userError(409, "This creator link has already been used. Ask us for a new one.");
    tx.update(ref, { uses: FieldValue.increment(1), uids: FieldValue.arrayUnion(user.uid), lastUsedAt: FieldValue.serverTimestamp() });
  });
  const out = await makeCreator(db, user.uid, { source: "link", linkCode: ref.id, shirtOffered });
  return { ok: true, ...out, shirtOffered };
}

// Their own creator profile, for the setup / edit form.
async function myCreator(db, user) {
  const u = (await db.collection("users").doc(user.uid).get()).data() || {};
  if (!u.creator || !u.creatorId) throw userError(403, "This account isn't a We-Draft.com creator.");
  const prof = (await db.collection(PROFILES).doc(u.creatorId).get()).data() || {};
  const rec = (await (await recordRefFor(db, user.uid)).get()).data() || {};
  return {
    profileId: u.creatorId, username: u.username || "", name: prof.name || "", photo: prof.photo || null,
    socials: Object.fromEntries(SOCIALS.map((k) => [k, prof[k] || u[k] || ""])),
    shirtOffered: !!rec.shirtOffered, shirt: rec.shirtOffered ? { ...(rec.shirt || {}), status: rec.shirtStatus || "", tracking: rec.tracking || "" } : null,
    setupDone: !!u.creatorSetupAt, plusThrough: PLUS_THROUGH_MS,
    theme: themeOf(u.creatorTheme),
    page: pageOf(prof.page),
  };
}

// Their public page (/creator/{profileId} — user, 2026-12-11): opt-in, off
// until they turn it on in We-Draft+ → Creator → My Page. on: shown;
// evals / ranks / mocks: which sections; cls + depth: the positional ranks'
// class and how many a position; tagline: one line under their name.
// users/{uid}.creatorPage mirrors on — firestore.rules lets anyone read
// their board (whiteboards) while it's true.
const PAGE_CLASSES = ["2027", "2028", "2029"];
// depth 0 = every ranked player. rankGrades: their grade beside each.
// spotlights: player ids for the Evaluations tab ([] = their top 5).
// search: a box for visitors to look up any player they've graded. takes:
// the Takes tab (users/{uid}/takes).
function pageOf(p) {
  const x = p || {};
  return {
    on: x.on === true, evals: x.evals !== false, ranks: x.ranks !== false, mocks: x.mocks !== false, takes: x.takes !== false,
    cls: PAGE_CLASSES.includes(String(x.cls)) ? String(x.cls) : PAGE_CLASSES[0],
    depth: [0, 3, 5, 10].includes(Number(x.depth)) ? Number(x.depth) : 5,
    rankGrades: x.rankGrades === true, search: x.search === true,
    spotlights: (Array.isArray(x.spotlights) ? x.spotlights : []).map((v) => clean(v, 60)).filter(Boolean).slice(0, 10),
    // mockSel: the mocks on the Mock Drafts tab — "s:{id}" a saved Draft Sim
    // (publicDraftSims), "m:{id}" a written mock (mockDrafts); [] = the newest.
    mockSel: (Array.isArray(x.mockSel) ? x.mockSel : []).map(String).filter((v) => /^[sm]:[A-Za-z0-9_-]{1,80}$/.test(v)).slice(0, 8),
    tagline: clean(x.tagline, 140),
    // pin: a Take (users/{uid}/takes/{id}) pinned to the top of the page.
    pin: /^[A-Za-z0-9_-]{1,60}$/.test(String(x.pin || "")) ? String(x.pin) : "",
  };
}

// A creator's color theme (users/{uid}.creatorTheme — user, 2026-12-11):
// { base, corner } #hex, or null for none. Their name's hover card and the
// default colors of their Plus → Creator graphics.
const HEX = /^#[0-9a-f]{6}$/i;
function themeOf(t) {
  if (!t || !HEX.test(t.base || "") || !HEX.test(t.corner || "")) return null;
  return { base: t.base.toLowerCase(), corner: t.corner.toLowerCase() };
}

// Save it (the setup prompt and Profile → Creator profile). Any field left
// out stays as it is. Display name is checked for being taken, like Profile does.
async function saveOwnProfile(db, body, user) {
  const userRef = db.collection("users").doc(user.uid);
  const u = (await userRef.get()).data() || {};
  if (!u.creator || !u.creatorId) throw userError(403, "This account isn't a We-Draft.com creator.");
  const recRef = await recordRefFor(db, user.uid);
  const rec = (await recRef.get()).data() || {};
  const now = FieldValue.serverTimestamp();
  const userPatch = {};
  const pub = {};
  const recPatch = {};
  if ("username" in body) {
    const un = clean(body.username, 40);
    if (!un) throw userError(400, "Pick a display name.");
    if (un !== u.username) {
      const taken = await db.collection("users").where("usernameLower", "==", un.toLowerCase()).limit(2).get();
      if (taken.docs.some((d) => d.id !== user.uid)) throw userError(409, "That display name is taken — try another.");
      Object.assign(userPatch, { username: un, usernameLower: un.toLowerCase() });
    }
  }
  if ("name" in body) {
    const n = clean(body.name, 80);
    if (!n) throw userError(400, "Give your creator name (your channel or brand).");
    pub.name = n; recPatch.name = n;
  }
  if ("socials" in body) {
    const so = socialsOf(body.socials);
    SOCIALS.forEach((k) => { pub[k] = so[k] || null; userPatch[k] = so[k] || ""; });
    recPatch.socials = so;
  }
  if ("photo" in body && body.photo !== undefined) {
    pub.photo = photoOf(body.photo);
    if (pub.photo && (!u.avatar || u.avatar.kind === "creator")) userPatch.avatar = { kind: "creator", id: u.creatorId };
  }
  if (body.shirt && rec.shirtOffered && !["shipped", "delivered"].includes(rec.shirtStatus)) {
    const sh = body.shirt;
    const shirt = { size: SIZES.includes(sh.size) ? sh.size : "", name: clean(sh.name, 80), line1: clean(sh.line1, 120), line2: clean(sh.line2, 120), city: clean(sh.city, 60), state: clean(sh.state, 2).toUpperCase(), zip: clean(sh.zip, 10), country: "US" };
    const any = shirt.size || shirt.line1 || shirt.city || shirt.zip;
    if (any) {
      if (!shirt.size) throw userError(400, "Pick a shirt size.");
      if (!shirt.name || !shirt.line1 || !shirt.city || !/^[A-Z]{2}$/.test(shirt.state) || !/^\d{5}(-\d{4})?$/.test(shirt.zip)) throw userError(400, "Fill in your name and full US address for the shirt (2-letter state, 5-digit ZIP).");
      Object.assign(recPatch, { shirt, shirtAt: now });
    }
  }
  if ("theme" in body) userPatch.creatorTheme = themeOf(body.theme);
  if (body.page && typeof body.page === "object") {
    pub.page = pageOf(body.page);
    userPatch.creatorPage = pub.page.on;
  }
  if (body.done) { userPatch.creatorSetupAt = now; recPatch.setupAt = now; }
  if (Object.keys(userPatch).length) await userRef.set(userPatch, { merge: true });
  if (Object.keys(pub).length) await db.collection(PROFILES).doc(u.creatorId).set({ ...pub, updatedAt: now }, { merge: true });
  if (Object.keys(recPatch).length && (await recRef.get()).exists) await recRef.set({ ...recPatch, updatedAt: now }, { merge: true });
  // What changed on users/{uid}, for the page to fold in (no timestamps).
  const profile = { ...userPatch };
  if (profile.creatorSetupAt) profile.creatorSetupAt = Date.now();
  return { ok: true, profile };
}

// ── Admin: signup links ──
function linkAdminView(id, d) {
  return {
    code: id, url: `${SITE_URL}/creators/signup/${id}`, label: d.label || "", maxUses: d.maxUses || 0, uses: d.uses || 0,
    uids: d.uids || [], shirtOffered: !!d.shirtOffered, active: d.active !== false,
    createdAt: ms(d.createdAt), lastUsedAt: ms(d.lastUsedAt),
    opens: d.opens || 0, lastOpenedAt: ms(d.lastOpenedAt), sentAt: ms(d.sentAt),
  };
}
async function listLinks(db) {
  const s = await db.collection(LINKS).orderBy("createdAt", "desc").limit(300).get();
  return s.docs.map((d) => linkAdminView(d.id, d.data()));
}
async function createLink(db, body) {
  const code = crypto.randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
  const maxUses = Math.max(0, Math.min(1000, Math.floor(Number(body?.maxUses ?? 1)) || 0));
  const d = { label: clean(body?.label, 80), maxUses, uses: 0, uids: [], shirtOffered: !!body?.shirtOffered, active: true, createdAt: FieldValue.serverTimestamp() };
  await db.collection(LINKS).doc(code).set(d);
  return { link: linkAdminView(code, { ...d, createdAt: null }) };
}
async function updateLink(db, body) {
  const ref = db.collection(LINKS).doc(cleanCode(body?.code));
  if (!(await ref.get()).exists) throw userError(404, "No such link.");
  const p = body?.patch || {};
  const patch = {};
  if ("label" in p) patch.label = clean(p.label, 80);
  if ("active" in p) patch.active = !!p.active;
  if ("shirtOffered" in p) patch.shirtOffered = !!p.shirtOffered;
  if ("maxUses" in p) patch.maxUses = Math.max(0, Math.min(1000, Math.floor(Number(p.maxUses)) || 0));
  if (p.sent) patch.sentAt = FieldValue.serverTimestamp();
  await ref.update(patch);
  return { link: linkAdminView(ref.id, (await ref.get()).data()) };
}

module.exports = {
  inviteView, acceptInvite, declineInvite, saveShirt, setOwnPhoto, handleAdmin,
  makeCreator, unmakeCreator, linkView, linkOpen, claimLink, myCreator, saveOwnProfile, recordIdOf,
  PLUS_THROUGH_MS, SIZES, stageOf, shirtStageOf, handleOf, slugOf,
};
