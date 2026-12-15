// scripts/sim-notes/api.cjs — DEV ONLY. Mounted by src/setupProxy.js under `npm start`; never part of the
// production build or Vercel. Admin → Football Sim → Playbook keeps the admin's own notes here:
//
//   GET  /api/sim-notes          the notes file { version, notes, plays, formations, saved }
//   POST /api/sim-notes  {doc}   save it (atomic write + .bak)
//
// The file is sim-notes/notes.json at the repo root — plain JSON, so Claude can read it directly
// when turning the notes into AI changes. Shape:
//   notes:      { [key]: [{ id, text, status: "open"|"done", at, doneAt? }] }
//               keys: "O|{play}|*|{player}" (every formation), "O|{play}|{formation}|{player}" (only out of
//               that formation), "{player}" = "_play" for a play-wide note; defense uses "D|{coverage}|…" with
//               fronts as formations; "R|{ruleId}" general rules; custom plays "C|{id}|…".
//   formations: { "O|{play}": { added: [formation], removed: [formation] } }  (admin's changes, pending code)
//   plays:      [{ id, side: "O"|"D", name, formations: [..], players: [..], summary, at }]  (admin-made plays)
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "..", "..", "sim-notes", "notes.json");
const EMPTY = { version: 1, notes: {}, formations: {}, plays: [] };

function load() {
  try { return { ...EMPTY, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch (e) { return { ...EMPTY }; }
}

function save(doc) {
  const clean = {
    version: 1,
    notes: doc.notes && typeof doc.notes === "object" ? doc.notes : {},
    formations: doc.formations && typeof doc.formations === "object" ? doc.formations : {},
    plays: Array.isArray(doc.plays) ? doc.plays : [],
    saved: new Date().toISOString(),
  };
  // Drop empty note lists so the file stays readable.
  for (const k of Object.keys(clean.notes)) if (!Array.isArray(clean.notes[k]) || !clean.notes[k].length) delete clean.notes[k];
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  if (fs.existsSync(FILE)) fs.copyFileSync(FILE, FILE + ".bak");
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2));
  fs.renameSync(tmp, FILE);
  return clean;
}

module.exports = function mountSimNotes(app, express) {
  app.get("/api/sim-notes", (req, res) => res.json(load()));
  app.post("/api/sim-notes", express.json({ limit: "8mb" }), (req, res) => {
    try { res.json(save(req.body || {})); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });
};
