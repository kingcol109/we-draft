// src/utils/creatorInvite.js — what we send a creator with their signup
// link (user, 2026-12-10; creator page added 2026-12-11): the message and
// three pictures — the Creator Sim, a creator page (a stand-in creator,
// not a real one) and a player page. Used by Admin → Creators (desktop:
// copy the message, copy / download each picture) and Admin → Go →
// Creators (phone: make a link and send it all through the share sheet).

export const CREATOR_SHOTS = [
  { src: "/creators/creator-sim.jpg", file: "we-draft-creator-sim.jpg", label: "Creator Sim" },
  { src: "/creators/creator-page.jpg", file: "we-draft-creator-page.jpg", label: "Creator page" },
  { src: "/creators/player-page.jpg", file: "we-draft-player-page.jpg", label: "Player page" },
];

export function creatorMessage(url, { shirt = false } = {}) {
  return [
    "Hey! I run the draft website We-Draft.com and we would love to have you as a featured creator.",
    "On the site you can:",
    "• Create your own prospect evaluations for the public to view",
    "• Manage your own board and easily create and share graphics",
    "• Run a full NFL Draft simulator built to stream on YouTube",
    "• Follow every step of the road to the draft",
    "",
    "As a creator, you would get:",
    "• Free We-Draft+",
    "• Your own creator page in your colors: your evaluations, big board, mock drafts and takes in one link, with followers and a pinned take",
    "• A verified badge which prioritizes your public evaluations to player page viewers (we get thousands a day)",
    "• Creator Sim: a camera-ready Draft Sim for recording or streaming your mocks, with your name on screen",
    ...(shirt ? ["• A free We-Draft.com tee"] : []),
    "Pictures attached: the Creator Sim, a creator page and a player page.",
    "We love your work and look forward to you joining our scouting community!",
    `Sign up through your link: ${url}`,
  ].join("\n");
}

// The pictures as Files (for the share sheet); any that won't load are left out.
export async function shotFiles() {
  const got = await Promise.all(CREATOR_SHOTS.map((s) => fetch(s.src).then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? new File([b], s.file, { type: b.type || "image/jpeg" }) : null)).catch(() => null)));
  return got.filter(Boolean);
}

// The share sheet with the message and the pictures → "shared", "text"
// (the sheet took the message but not the pictures), "cancelled", or
// "none" (no share sheet here — copy instead).
export async function shareInvite(text) {
  if (!navigator.share) return "none";
  const files = await shotFiles();
  try {
    if (files.length && navigator.canShare?.({ files, text })) { await navigator.share({ text, files }); return "shared"; }
    await navigator.share({ text });
    return "text";
  } catch (e) {
    return e?.name === "AbortError" ? "cancelled" : "none";
  }
}

// One picture onto the clipboard (as a PNG — what clipboards take).
export async function copyShot(src) {
  const png = fetch(src).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bmp) => {
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    return new Promise((res) => c.toBlob(res, "image/png"));
  });
  try { await navigator.clipboard.write([new window.ClipboardItem({ "image/png": png })]); return true; } catch { return false; }
}
