// src/utils/displayName.js
//
// Setting users/{uid}.username: from Settings (profileHub/SettingsTab.jsx) and
// the new-account screen (WelcomeSetup.jsx).
import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";

const BANNED = [
  "fuck", "shit", "bitch", "tits", "cunt",
  "nigger", "nigga", "faggot", "fucc", "niga",
  "vagina", "penis", "asshole", "retard",
];
export const hasBannedWord = (text) => BANNED.some((w) => String(text).toLowerCase().includes(w));

// Saves it. Returns { error } (words for the user) or { fields } — what was
// written, for AuthContext patchProfile.
export async function saveDisplayName(user, raw) {
  const username = String(raw || "").trim();
  const usernameLower = username.toLowerCase();
  if (!username) return { error: "Enter a display name." };
  if (username.length < 6) return { error: "Display name must be at least 6 characters." };
  if (hasBannedWord(username)) return { error: "Display name contains inappropriate language." };
  try {
    const snap = await getDocs(query(collection(db, "users"), where("usernameLower", "==", usernameLower)));
    if (snap.docs.some((d) => d.id !== user.uid)) return { error: "That name is taken. Please choose another." };
    await setDoc(doc(db, "users", user.uid), { uid: user.uid, username, usernameLower }, { merge: true });
  } catch (e) {
    console.error("Display name:", e);
    return { error: "Couldn't save that. Please try again." };
  }
  return { fields: { username, usernameLower } };
}
