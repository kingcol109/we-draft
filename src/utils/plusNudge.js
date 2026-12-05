// src/utils/plusNudge.js — the mini We-Draft+ ad after saving an
// evaluation on the site (user, 2026-12-05): about 1 in every 5 saves, and
// at most once a week per user. Only for people who'd see the Plus pitch
// at all (utils/membership.js showsPlusPitch — not members, and only once
// memberships are open; King Cold sees it for now).
//
// Saves are counted in this browser; the week is kept on users/{uid}
// (plusNudgeAt, ms, so it holds across devices) and in this browser.
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";

export const NUDGE_EVERY = 5;
export const NUDGE_GAP_MS = 7 * 86400000;
const countKey = (uid) => `wd_plusNudgeSaves_${uid}`;
const atKey = (uid) => `wd_plusNudgeAt_${uid}`;
const read = (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } };
const write = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* storage blocked */ } };

// Call after each Save Evaluation. blocked: something else is already
// showing for this save (the share prompt) — the save still counts, and the
// ad waits for the next one. → true when the ad should show now (and marks
// this week as used).
export function claimPlusNudge(uid, profile, { blocked = false, now = Date.now() } = {}) {
  if (!uid) return false;
  const saves = read(countKey(uid)) + 1;
  write(countKey(uid), saves);
  if (blocked || saves < NUDGE_EVERY) return false;
  const last = Math.max(read(atKey(uid)), Number(profile?.plusNudgeAt) || 0);
  if (last && now - last < NUDGE_GAP_MS) return false;
  write(countKey(uid), 0);
  write(atKey(uid), now);
  updateDoc(doc(db, "users", uid), { plusNudgeAt: now }).catch(() => {});
  return true;
}
