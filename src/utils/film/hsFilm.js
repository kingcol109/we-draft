// src/utils/film/hsFilm.js
//
// High school film (user, 2026-11-30): a player's HS tape — a highlight reel
// or a game — kept on the admin's disk in the film library's "HS Film" folder
// (C:\KC Holdings\KC Entertainment\HS Film) and tied to players, so his Game
// Review (components/gameReview/GameReviewStudio.jsx) offers it beside his
// college plays. Film Manager → HS Film scans the folder, takes dropped files
// (copied into it) and ties each file to its players.
//
// Metadata only, in one doc (admin-only — firestore.rules filmGames):
//   filmGames/_hs { films: { [id]: { id, file, path (under "HS Film", "/"
//     between folders), players: [person], year, label, size, updatedAt } } }
// id = "hs-" + the path slugged. The video never leaves the computer.
import { deleteField, doc, getDoc, setDoc, updateDoc, FieldPath } from "firebase/firestore";
import { db } from "../../firebase";
import { gameIdOf } from "./library";

export const HS_FOLDER = "HS Film";
const HS_DOC = doc(db, "filmGames", "_hs");
const VIDEO = /\.(mp4|m4v|mov)$/i;

export const hsId = (path) => `hs-${gameIdOf(path)}`;

export async function loadHs() {
  const d = await getDoc(HS_DOC);
  return d.exists() ? d.data().films || {} : {};
}
export const saveHs = (entry) => setDoc(HS_DOC, { films: { [entry.id]: { ...entry, updatedAt: Date.now() } } }, { merge: true });
export const removeHs = (id) => updateDoc(HS_DOC, new FieldPath("films", id), deleteField());

// A player's HS film: every entry tied to him (by person key), newest year first.
export const hsFor = (films, key) => Object.values(films || {})
  .filter((f) => (f.players || []).some((p) => p.key === key))
  .sort((a, b) => String(b.year || "").localeCompare(String(a.year || "")) || String(a.file).localeCompare(String(b.file)));

// The HS Film folder under the library root (null when it isn't there).
export const hsDir = (root, create = false) => (root ? root.getDirectoryHandle(HS_FOLDER, { create }).catch(() => null) : Promise.resolve(null));

// Every video in it (and two levels of subfolders): [{ id, file, path, size, handle }].
export async function scanHs(root) {
  const dir = await hsDir(root);
  if (!dir) return null;
  const out = [];
  const walk = async (d, pre, depth) => {
    for await (const [n, h] of d.entries()) {
      const path = pre ? `${pre}/${n}` : n;
      if (h.kind === "file" && VIDEO.test(n)) {
        const f = await h.getFile().catch(() => null); // eslint-disable-line no-await-in-loop
        out.push({ id: hsId(path), file: n, path, size: f?.size || 0, handle: h });
      } else if (h.kind === "directory" && depth > 0) await walk(h, path, depth - 1); // eslint-disable-line no-await-in-loop
    }
  };
  await walk(dir, "", 2);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

// An entry's File, from its path under HS Film.
export async function hsFileOf(root, entry) {
  let d = await hsDir(root);
  if (!d || !entry?.path) return null;
  const parts = String(entry.path).split("/").filter(Boolean);
  for (const p of parts.slice(0, -1)) {
    d = await d.getDirectoryHandle(p).catch(() => null); // eslint-disable-line no-await-in-loop
    if (!d) return null;
  }
  const fh = await d.getFileHandle(parts[parts.length - 1]).catch(() => null);
  return fh ? fh.getFile() : null;
}

// Copy a dropped file into HS Film (the folder needs write permission — asked
// for with a click: canWrite / askWrite). A name already there gets " (2)".
export async function canWrite(root) {
  const d = await hsDir(root);
  return !!d && (await d.queryPermission?.({ mode: "readwrite" })) === "granted";
}
export async function askWrite(root) {
  const d = await hsDir(root, false);
  if (!d) throw new Error(`There's no "${HS_FOLDER}" folder in ${root?.name || "the film folder"}.`);
  return (await d.requestPermission({ mode: "readwrite" })) === "granted";
}
export async function copyIntoHs(root, file) {
  const d = await hsDir(root);
  if (!d) throw new Error(`There's no "${HS_FOLDER}" folder.`);
  const taken = new Set();
  for await (const n of d.keys()) taken.add(n.toLowerCase());
  const dot = file.name.lastIndexOf(".");
  const stem = dot > 0 ? file.name.slice(0, dot) : file.name;
  const ext = dot > 0 ? file.name.slice(dot) : "";
  let name = file.name;
  for (let i = 2; taken.has(name.toLowerCase()); i += 1) name = `${stem} (${i})${ext}`;
  const fh = await d.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await file.stream().pipeTo(w);
  return { id: hsId(name), file: name, path: name, size: file.size, handle: fh };
}
