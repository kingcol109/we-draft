// src/components/drafthouse/assets.js
//
// NFL Drafthouse's pictures, ready to draw on a canvas (CORS-safe data URLs):
//   head    his headshot (playerPhotos/{id}.headshot — ESPN's transparent PNG)
//   photo   his action shot, cut out (the one picked on his targets entry,
//           else his first placed shot — Content → Photos), via loadFeatureImage
//   school  his school's logo (the sim board's)
//   card    the We-Draft.com draft card (DraftCardGraphic) — only when a
//           "Draft card" style is picked
import { useEffect, useRef, useState } from "react";
import { loadDataImage, loadFeatureImage } from "../SocialMakerKit";
import { loadHeadshot } from "../draftSim/simHeadshots";
import { drawDraftCard, playerShots } from "../DraftCardGraphic";

const toImg = (href) => new Promise((res) => {
  if (!href) { res(null); return; }
  const im = new Image();
  im.onload = () => res(im);
  im.onerror = () => res(null);
  im.src = href;
});
const viaData = (url) => (url ? loadDataImage(url).then((r) => toImg(r?.href)).catch(() => null) : Promise.resolve(null));

export const loadLogo = viaData;

/** players: [{ id, first, last, pos, school, shot?, logo? }]; withCard: draw the draft cards too.
 *  → { [id]: { head, photo, school, card } } (filled in as they load). */
export function usePlayerImages(players, { year, withCard = false } = {}) {
  const [imgs, setImgs] = useState({});
  const started = useRef(new Set());
  const key = players.map((p) => `${p.id}:${p.shot || ""}:${p.logo || ""}`).join("|");
  useEffect(() => {
    players.forEach((p) => {
      const k = `${p.id}:${p.shot || ""}:${withCard ? 1 : 0}`;
      if (!p.id || started.current.has(k)) return;
      started.current.add(k);
      const put = (field, im) => { if (im) setImgs((m) => ({ ...m, [p.id]: { ...(m[p.id] || {}), [field]: im } })); };
      loadHeadshot(p.id).then(viaData).then((im) => put("head", im));
      if (p.logo) viaData(p.logo).then((im) => put("school", im));
      playerShots(p.id).then((shots) => {
        const s = (p.shot && shots.find((x) => x.url === p.shot)) || shots[0] || (p.shot ? { url: p.shot } : null);
        return s ? loadFeatureImage(s.url, true).then((r) => toImg(r?.href)) : null;
      }).catch(() => null).then((im) => put("photo", im));
      if (withCard) {
        drawDraftCard({ player: { id: p.id, first: p.first, last: p.last, pos: p.pos, school: p.school, shot: p.shot || "" }, year })
          .then(toImg).catch(() => null).then((im) => put("card", im));
      }
    });
  }, [key, withCard, year]); // eslint-disable-line react-hooks/exhaustive-deps
  return imgs;
}
