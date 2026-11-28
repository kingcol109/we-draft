// src/utils/instagram/publishFlow.js
//
// The steps of publishing a saved post (api/instagram.js), shared by the
// desktop SaveBar (AdminInstagram.jsx) and Admin → Go → Posts on a phone, so
// the two can't drift: the carousel's order (drawn slides + uploaded videos),
// sending the drawn slides as JPEGs, and running the publish until Instagram
// is done with it.
import { igApi } from "./api";
import { svgToJpegBase64 } from "../../components/SocialMakerKit";

// The carousel in order: the drawn slides ({ svg }), each video ({ video:
// its ig-videos path }) put in at its place (at: its slide index).
export function carouselOrder(svgs, videos = []) {
  const out = svgs.map((svg) => ({ svg }));
  [...videos].sort((a, b) => a.at - b.at).forEach((v) => out.splice(Math.min(v.at, out.length), 0, { video: v.path }));
  return out;
}
export const videoMapOf = (order) => Object.fromEntries(order.map((s, i) => (s.video ? [i, s.video] : null)).filter(Boolean));

// Sends the drawn slides of a started publish (the server copies the videos itself).
export async function sendSlides(postId, attempt, order, setPhase = () => {}) {
  const drawn = order.filter((s) => s.svg).length;
  let k = 0;
  for (let i = 0; i < order.length; i++) {
    if (!order[i].svg) continue;
    setPhase(`Sending slide ${++k} of ${drawn}…`);
    await igApi("stage", { postId, attempt, index: i, jpeg: await svgToJpegBase64(order[i].svg) }); // eslint-disable-line no-await-in-loop
  }
}

// Runs the post's publish (server) until Instagram is done with it: each
// call goes up to ~4 minutes and returns pending if Instagram is still
// processing, then picks up where it was.
export async function runUntilDone(postId, attempt, onPhase) {
  for (let k = 0; k < 6; k++) {
    const r = await igApi("publish", { postId, attempt }); // eslint-disable-line no-await-in-loop
    if (!r.pending) return r;
    onPhase?.("Instagram is still processing…");
    await new Promise((res) => setTimeout(res, 15000)); // eslint-disable-line no-await-in-loop
  }
  return { pending: true };
}

// Publish a saved post now: start, send the drawn slides, run it. → the
// server's result ({ pending } while Instagram is still at it).
export async function publishSaved(postId, order, setPhase = () => {}) {
  setPhase("Starting…");
  const start = await igApi("publish-start", { postId, slides: order.length, videos: videoMapOf(order) });
  if (start.alreadyPublished) return start;
  await sendSlides(postId, start.attempt, order, setPhase);
  setPhase("Publishing — Instagram is processing…");
  return runUntilDone(postId, start.attempt, setPhase);
}

// Slide 1 as a small JPEG data URI (the saved post's card).
export async function svgThumb(svg, width = 216) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const c = document.createElement("canvas");
    const [, sw, sh] = svg.match(/<svg[^>]*?width="(\d+)"[^>]*?height="(\d+)"/) || [0, 1080, 1350];
    c.width = width;
    c.height = Math.round((width * Number(sh)) / Number(sw));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  } finally {
    URL.revokeObjectURL(url);
  }
}
// Firestore takes no undefined: the state as plain JSON.
export const plain = (v) => JSON.parse(JSON.stringify(v ?? null));

// Every path a post keeps in Storage: each video and, for a film video, its
// clean copy (server/instagram/videos.js keeps a clip while a saved post lists it).
export const videoPathsOf = (videos) => [...new Set((videos || []).flatMap((v) => [v.path, v.cleanPath]).filter(Boolean))];
