// src/utils/cutoutStore.js
//
// Uploaded player cutouts (PNGs from this computer — user, 2026-11-27:
// Recruiting Wrap-Up thumbnails "should also be able to upload cut outs"),
// kept in this browser's IndexedDB. Nothing leaves the computer; the pick
// points at the stored image by its key.
const DB = "wd-cutouts";
const STORE = "cutouts";

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(req?.result); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}

/** Keep an uploaded image → its key. */
export async function saveCutout(blob) {
  const key = `cut_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await tx("readwrite", (s) => s.put(blob, key));
  return key;
}
/** The stored image (a Blob), or null. */
export async function getCutout(key) {
  if (!key) return null;
  try { return (await tx("readonly", (s) => s.get(key))) || null; } catch { return null; }
}
