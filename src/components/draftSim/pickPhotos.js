// src/components/draftSim/pickPhotos.js — Creator Sim's player pictures
// (the pick takeover and the end recap — user, 2026-12-10).
//
// Action shots follow the placement set for graphics in Admin → Content →
// Photos (playerPhotos action[i].firstPick — the First Pick card's
// { x, y, scale, rotate }, utils/instagram/firstPick.js): the same cut-out
// shot (SocialMakerKit loadFeatureImage — the placement is saved against
// it) in the same box, moved the same way, and the same window shown — the
// card's top edge down to its split (FIRST_PICK_SPLIT). So the top and the
// bottom fall exactly where they were set; only the sides are cropped,
// around him. The placed shot first; an unplaced one as laid out.
// No action shot: his headshot, trimmed to him, with where his head is
// across it (headX), so a medallion centers on his face.
// → { kind: "action" | "headshot" | "", url, w, h, facing, adjust?, headX? }
import { useEffect, useState } from "react";
import { loadPhotosDoc } from "../../utils/photoDocs";
import { FIRST_PICK_SPLIT, FIRST_PICK_PHOTO, firstPickAdjust } from "../../utils/instagram/firstPick";

const cache = new Map();
const NONE = { kind: "", url: "", w: 0, h: 0, facing: "center" };
const CARD_W = 1080;

const loadImg = (url) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = url;
});

// Where his head is across the picture (0–1): the middle of what's solid in
// its top fifth.
function headCenter(img) {
  try {
    const w = Math.min(200, img.naturalWidth);
    const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const rows = Math.max(1, Math.round(h * 0.2));
    const d = ctx.getImageData(0, 0, w, rows).data;
    let sum = 0;
    let n = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) { sum += x; n++; }
    return n ? sum / n / w : 0.5;
  } catch { return 0.5; }
}

async function headshotOf(ph) {
  const url = ph?.headshot?.url;
  if (!url) return NONE;
  const kit = await import("../SocialMakerKit");
  const cut = await kit.loadFeatureImage(url, true).catch(() => null);
  if (cut?.href && cut.w && cut.h) {
    const img = await loadImg(cut.href);
    return { kind: "headshot", url: cut.href, w: cut.w, h: cut.h, facing: "center", headX: img ? headCenter(img) : 0.5 };
  }
  const img = await loadImg(url);
  return img ? { kind: "headshot", url, w: img.naturalWidth, h: img.naturalHeight, facing: "center", headX: 0.5 } : NONE;
}

export function loadPickPhoto(id, { action = true } = {}) {
  const key = `${action ? "a" : "h"}|${id}`;
  if (!id) return Promise.resolve(NONE);
  if (!cache.has(key)) {
    cache.set(key, loadPhotosDoc(id).catch(() => null).then(async (ph) => {
      if (action) {
        const shots = (ph?.action || []).filter((a) => a?.url);
        const shot = shots.find((a) => a.firstPick) || shots[0];
        if (shot) {
          const kit = await import("../SocialMakerKit");
          const cut = await kit.loadFeatureImage(shot.url, true).catch(() => null);
          if (cut?.href && cut.w && cut.h) {
            await loadImg(cut.href);
            return { kind: "action", url: cut.href, w: cut.w, h: cut.h, facing: shot.orientation || "center", adjust: firstPickAdjust(shot.firstPick) };
          }
        }
      }
      return headshotOf(ph);
    }).catch(() => NONE));
  }
  return cache.get(key);
}

// null until it's ready (the image is loaded first, so it fades in whole).
export function usePickPhoto(id, opts) {
  const action = opts?.action !== false;
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    let live = true;
    setPhoto(null);
    loadPickPhoto(id, { action }).then((p) => live && setPhoto(p));
    return () => { live = false; };
  }, [id, action]);
  return photo;
}

// ── The placed shot ──
// On the card (1080 wide, its top down to the split): the shot fitted in
// FIRST_PICK_PHOTO standing on its foot ("xMidYMax meet"), turned about the
// box's middle, then scaled about his feet and moved (posts.js placed).
function geometry(photo) {
  const b = FIRST_PICK_PHOTO;
  const k = Math.min(b.w / photo.w, b.h / photo.h);
  const dw = photo.w * k;
  const dh = photo.h * k;
  const x0 = b.x + (b.w - dw) / 2;
  const y0 = b.y + b.h - dh;
  const a = photo.adjust || { x: 0, y: 0, scale: 1, rotate: 0 };
  const ax = b.x + b.w / 2;
  const ay = b.y + b.h;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const rad = ((a.rotate || 0) * Math.PI) / 180;
  const s = a.scale || 1;
  const map = ([px, py]) => {
    const rx = cx + (px - cx) * Math.cos(rad) - (py - cy) * Math.sin(rad);
    const ry = cy + (px - cx) * Math.sin(rad) + (py - cy) * Math.cos(rad);
    return [ax + (a.x || 0) + s * (rx - ax), ay + (a.y || 0) + s * (ry - ay)];
  };
  const xs = [[x0, y0], [x0 + dw, y0], [x0, y0 + dh], [x0 + dw, y0 + dh]].map(map).map((p) => p[0]);
  const left = Math.max(0, Math.min(...xs));
  const right = Math.min(CARD_W, Math.max(...xs));
  const transform = `translate(${ax + (a.x || 0)}px, ${ay + (a.y || 0)}px) scale(${s}) translate(${-ax}px, ${-ay}px) translate(${cx}px, ${cy}px) rotate(${a.rotate || 0}deg) translate(${-cx}px, ${-cy}px)`;
  return { x0, y0, dw, dh, left, right, transform };
}

// How wide he is at a given height (px) — for sizing the photo's side.
export function placedWidth(photo, height) {
  const g = geometry(photo);
  return Math.round((g.right - g.left) * (height / FIRST_PICK_SPLIT));
}

// The window, `height` tall and `width` wide, centered on him.
export function PlacedShot({ photo, width, height, style }) {
  const g = geometry(photo);
  const z = height / FIRST_PICK_SPLIT;
  const mid = ((g.left + g.right) / 2) * z;
  return (
    <div style={{ position: "absolute", top: 0, left: 0, width, height, overflow: "hidden", ...style }}>
      <div style={{ position: "absolute", top: 0, left: Math.round(width / 2 - mid), width: CARD_W, height: FIRST_PICK_SPLIT, transformOrigin: "0 0", transform: `scale(${z})` }}>
        <div style={{ position: "absolute", inset: 0, transformOrigin: "0 0", transform: g.transform }}>
          <img src={photo.url} alt="" style={{ position: "absolute", left: g.x0, top: g.y0, width: g.dw, height: g.dh, filter: "drop-shadow(0 14px 18px rgba(0,0,0,0.5))" }} />
        </div>
      </div>
    </div>
  );
}
