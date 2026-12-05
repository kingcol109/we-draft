// userMessages — admin → user replies (one doc per message). Written by the
// admin Requests section (AdminPanel.js) when a player request or issue
// report is resolved; read by the profile hub's Messages tab and counted
// into the Navbar's Profile sticker. See firestore.rules: the recipient can
// read their own, flip `read`, and delete; only admins create.
//
// Doc shape: { toUid, kind: "requestReply", source: "playerRequests" |
// "userReports", requestId, subject, original, message, outcome:
// "resolved" | "declined", createdAt, read }
// kind "announcement": a site update (+ optional link/linkLabel).
// kind "talkReply": a reply to the user's Talk post (utils/talk.js
// talkReplyMessage) — the only kind users (not admins) can create.
// kind "verified": the welcome to verification (sendVerifiedMessage below),
// drawn as its own card in the Messages tab.
import { addDoc, collection, getDocs, query, serverTimestamp, where, updateDoc, doc } from "firebase/firestore";
import { db } from "../firebase";

const toMs = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0);

// Only filters on toUid (no orderBy) so it needs no composite index; sorted
// newest first here.
export async function fetchUserMessages(uid) {
  const snap = await getDocs(query(collection(db, "userMessages"), where("toUid", "==", uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
}

export async function countUnreadMessages(uid) {
  const snap = await getDocs(query(collection(db, "userMessages"), where("toUid", "==", uid), where("read", "==", false)));
  return snap.size;
}

export const markMessagesRead = (ids) => Promise.all(ids.map((id) => updateDoc(doc(db, "userMessages", id), { read: true })));

export { toMs as messageTimeMs };

// The verification welcome — sent from Admin → Users (Verify, or the ✉ button).
export const VERIFIED_MESSAGE = "Thank you for using We-Draft.com! To show our appreciation, we have verified you on our website. You can now link your social media accounts to your We-Draft profile so people can find you on other platforms. Thank you again and never hesitate to reach out with any questions, suggestions, or comments!";
export const sendVerifiedMessage = (uid) => addDoc(collection(db, "userMessages"), {
  toUid: uid, kind: "verified", subject: "You're Verified on We-Draft.com", message: VERIFIED_MESSAGE,
  link: "/profile?tab=settings", linkLabel: "Link your socials", createdAt: serverTimestamp(), read: false,
});
