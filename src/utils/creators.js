// src/utils/creators.js — the Creator program, browser side
// (server/creators.js via api/creators.js).
//
// Draft content creators get a personal pitch link (/creators/join/CODE,
// pages/CreatorPitch.jsx). Accepting preloads their account: free
// We-Draft+, verified + socials.
// Admin → Creators tracks it all.
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "../firebase";

// Free We-Draft+ for creators: theirs for as long as they're creators
// (utils/plus.js ownPlus — user, 2026-12-11). Never shown with a date; just
// "free We-Draft+". (server/creators.js still sets users.plusUntil to
// PLUS_THROUGH_MS at signup — harmless; the creator flag is what counts.)
export const CREATOR_PLUS_THROUGH = Date.UTC(2027, 7, 1, 3, 59, 59);
export const SHIRT_SIZES = ["S", "M", "L", "XL", "2XL", "3XL"];

export const isCreator = (profile) => profile?.creator === true;

// A creator's color theme (users/{uid}.creatorTheme { base, corner } —
// user, 2026-12-11): set in the creator setup form; their name's hover card
// and the default colors of their Plus → Creator graphics. null = none.
const HEX = /^#[0-9a-f]{6}$/i;
export const creatorThemeOf = (profileOrUser) => {
  const t = profileOrUser?.creatorTheme;
  return t && HEX.test(t.base || "") && HEX.test(t.corner || "") ? t : null;
};
export const CREATOR_THEMES = [
  { label: "We-Draft.com", base: "#0a3a6e", corner: "#f6a21d" },
  { label: "Midnight", base: "#15171c", corner: "#60a5fa" },
  { label: "Crimson", base: "#5b0f16", corner: "#f6a21d" },
  { label: "Forest", base: "#0b4a2c", corner: "#a3e635" },
  { label: "Royal", base: "#2f1d69", corner: "#f6a21d" },
  { label: "Teal", base: "#0f3d3a", corner: "#2dd4bf" },
  { label: "Ember", base: "#1c1f26", corner: "#f97316" },
  { label: "Pink", base: "#15171c", corner: "#e93d82" },
];

// Where each social handle goes.
export const SOCIAL_LINKS = [
  { key: "youtube", label: "YouTube", href: (h) => `https://youtube.com/@${h}` },
  { key: "x", label: "X", href: (h) => `https://x.com/${h}` },
  { key: "instagram", label: "Instagram", href: (h) => `https://instagram.com/${h}` },
  { key: "tiktok", label: "TikTok", href: (h) => `https://tiktok.com/@${h}` },
  { key: "twitch", label: "Twitch", href: (h) => `https://twitch.tv/${h}` },
];

async function call(action, body = {}) {
  let headers = { "Content-Type": "application/json" };
  try { const t = await auth.currentUser?.getIdToken(); if (t) headers = { ...headers, Authorization: `Bearer ${t}` }; } catch { /* signed out */ }
  const r = await fetch("/api/creators", { method: "POST", headers, body: JSON.stringify({ action, ...body }) });
  let data = {};
  let json = false;
  try { data = await r.json(); json = true; } catch { /* empty */ }
  if (!r.ok && !json && r.status === 404) throw new Error("The creators API only runs on Vercel (or `vercel dev`), not `npm start`.");
  if (!r.ok) { const e = new Error(data.error || "Something went wrong. Please try again."); e.status = r.status; throw e; }
  return data;
}

export const viewInvite = (code, preview) => call("view", { code, ...(preview ? { preview: true } : {}) });
export const acceptInvite = (code) => call("accept", { code });
export const declineInvite = (code, reason) => call("decline", { code, reason });
export const saveShirt = (code, shirt) => call("shirt", { code, shirt });
export const uploadCreatorPhoto = (photo) => call("photo", { photo });
export const creatorAdmin = (op, body = {}) => call("admin", { op, ...body });
// Signup links + a creator's own profile (user, 2026-12-10).
export const viewCreatorLink = (code) => call("link", { code });
export const openCreatorLink = (code, vid) => call("linkOpen", { code, vid });
export const claimCreatorLink =(code) => call("claim", { code });
export const myCreator = () => call("me");
export const saveCreator = (fields) => call("save", fields);
// Admin: label a user a creator (on) or take it off.
export const labelCreator = (uid, on) => call("admin", { op: "label", uid, on });

// A picked image file → a square JPEG data URL (center crop), small enough
// to live in a Firestore doc.
export function squareImage(file, size = 320, quality = 0.86) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error("Pick an image file.")); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = size; c.height = size;
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, size, size);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That image couldn't be read.")); };
    img.src = url;
  });
}

// creatorProfiles/{id} — public. Cached for the page (profile pictures).
const profileCache = new Map();
export function loadCreatorProfile(id, { fresh = false } = {}) {
  if (!id) return Promise.resolve(null);
  if (!fresh && profileCache.has(id)) return profileCache.get(id);
  const p = getDoc(doc(db, "creatorProfiles", id)).then((s) => (s.exists() ? { id, ...s.data() } : null)).catch(() => null);
  profileCache.set(id, p);
  return p;
}
export function primeCreatorProfile(id, data) { profileCache.set(id, Promise.resolve(data ? { id, ...data } : null)); }
