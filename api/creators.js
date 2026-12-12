// api/creators.js — the Creator program (server/creators.js).
//
// POST { action, ... } (JSON). Public (the invite code is the key):
//   view    { code, preview? }   the pitch page's data; counts an open
//                                (not for the account that accepted, nor an
//                                admin's preview)
//   decline { code, reason? }
// Signed in (Authorization: Bearer <Firebase ID token>):
//   accept  { code }             preload the account (Plus, socials, picture…)
//   shirt   { code, shirt }      size + US address for the free tee
//   photo   { photo }            a creator's own profile picture (data URL)
//   claim   { code }             a signup link (/creators/signup/CODE) → creator
//   me      {}                   a creator's own profile (setup / edit form)
//   save    { username?, name?, socials?, photo?, shirt?, theme?, page?, done? }
// Public: link { code } — is the signup link good?
//         linkOpen { code, vid } — a person opened it (once per browser; no bots/admins)
// Admin (users/{uid}.role == "admin", checked here on every call):
//   admin   { op: list | create | update | remove, ... }  Admin → Creators

const { getFirestore } = require("../scripts/firebaseAdmin");
const { optionalUser, requireUser, requireAdmin } = require("../server/shop/auth");
const { rateLimit } = require("../server/shop/rateLimit");
const { sendError } = require("../server/shop/http");
const creators = require("../server/creators");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only." });
  const db = getFirestore();
  const body = req.body && typeof req.body === "object" ? req.body : {};
  try {
    switch (body.action) {
      case "view": {
        await rateLimit(db, req, "creatorView", 60, 600);
        const user = await optionalUser(req);
        let count = true;
        if (body.preview && user) {
          const u = (await db.collection("users").doc(user.uid).get()).data();
          if (u?.role === "admin") count = false;
        }
        return res.status(200).json(await creators.inviteView(db, body.code, { uid: user?.uid || null, count }));
      }
      case "decline": {
        await rateLimit(db, req, "creatorDecline", 10, 600);
        return res.status(200).json(await creators.declineInvite(db, body.code, body.reason));
      }
      case "accept": {
        await rateLimit(db, req, "creatorAccept", 10, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.acceptInvite(db, body.code, user));
      }
      case "shirt": {
        await rateLimit(db, req, "creatorShirt", 20, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.saveShirt(db, body.code, body, user));
      }
      case "photo": {
        await rateLimit(db, req, "creatorPhoto", 20, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.setOwnPhoto(db, body, user));
      }
      case "link": {
        await rateLimit(db, req, "creatorLink", 60, 600);
        const user = await optionalUser(req);
        return res.status(200).json(await creators.linkView(db, body.code, user?.uid || null));
      }
      case "linkOpen": {
        await rateLimit(db, req, "creatorLinkOpen", 30, 600);
        const user = await optionalUser(req);
        const admin = user ? (await db.collection("users").doc(user.uid).get()).data()?.role === "admin" : false;
        return res.status(200).json(await creators.linkOpen(db, body.code, { uid: user?.uid || null, vid: body.vid, ua: req.headers["user-agent"] || "", admin }));
      }
      case "claim": {
        await rateLimit(db, req, "creatorClaim", 10, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.claimLink(db, body.code, user));
      }
      case "me": {
        await rateLimit(db, req, "creatorMe", 60, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.myCreator(db, user));
      }
      case "save": {
        await rateLimit(db, req, "creatorSave", 30, 600);
        const user = await requireUser(req);
        return res.status(200).json(await creators.saveOwnProfile(db, body, user));
      }
      case "admin": {
        await requireAdmin(req, db);
        return res.status(200).json(await creators.handleAdmin(db, String(body.op || ""), body));
      }
      default:
        return res.status(400).json({ error: "Unknown action." });
    }
  } catch (e) {
    return sendError(res, e, "creators");
  }
};
