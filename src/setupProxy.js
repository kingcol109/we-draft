// src/setupProxy.js — DEV ONLY (react-scripts loads this into `npm start`'s
// dev server; it is never part of the production build).
//
// On the live site /api/* are Vercel functions; locally there are none, so
// anything that talks to them (We-Draft+ → Creator's Settings and My Page,
// the creator setup form) just failed under `npm start`. This runs the
// listed api/<name>.js handlers right here, with the same service-account
// credentials the scripts use (.env — see scripts/firebaseAdmin.js), so they
// read and write the real (production) Firestore, same as the live site.
//
// Only what's listed in LOCAL_APIS runs — add a name to work on another
// endpoint locally. Server code is re-read on every request, so edits to
// api/ and server/ show up without restarting `npm start`.
const path = require("path");

const ROOT = path.join(__dirname, "..");
const LOCAL_APIS = ["creators", "ai-writeups", "first-pick", "press-embed", "press-request", "portal-report", "email", "weekly-email", "unsubscribe", "hoops"];

module.exports = function setupLocalApi(app) {
  // The server keys come from .env (what the scripts use). react-scripts has
  // already loaded .env.local first, which has its own GOOGLE_SERVICE_ACCOUNT_KEY,
  // so .env wins here for everything but the app's REACT_APP_ settings.
  const fs = require("fs");
  const vars = require("dotenv").parse(fs.readFileSync(path.join(ROOT, ".env")));
  Object.entries(vars).forEach(([k, v]) => { if (!k.startsWith("REACT_APP_")) process.env[k] = v; });
  const express = require("express");
  const fresh = (dir) => Object.keys(require.cache).forEach((k) => { if (k.startsWith(path.join(ROOT, dir) + path.sep)) delete require.cache[k]; });
  // Admin → Motion Lab: play files, film frames and tags from this PC's disk (scripts/motion-lab/api.cjs).
  try { require(path.join(ROOT, "scripts", "motion-lab", "api.cjs"))(app, express); }
  catch (e) { console.error("[local api] motion lab:", e.message); }
  // Admin → Football Sim → Playbook: the admin's AI notes, in sim-notes/notes.json (scripts/sim-notes/api.cjs).
  try { require(path.join(ROOT, "scripts", "sim-notes", "api.cjs"))(app, express); }
  catch (e) { console.error("[local api] sim notes:", e.message); }
  LOCAL_APIS.forEach((name) => {
    app.all(`/api/${name}`, express.json({ limit: "4mb" }), async (req, res) => {
      try {
        fresh("api");
        fresh("server");
        const handler = require(path.join(ROOT, "api", `${name}.js`));
        await handler(req, res);
      } catch (e) {
        console.error(`[local api] /api/${name}:`, e);
        if (!res.headersSent) res.status(500).json({ error: e.message || "Local API error." });
      }
    });
  });
};
