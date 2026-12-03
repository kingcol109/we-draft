// api/sim-share.js
//
// A Draft Sim share image as a link, for posting to X from a computer: X's
// post link carries only text, so the image goes up as the link's preview
// card instead (components/draftSim/SimResults.jsx ShareFlow; the wide
// 1200 × 628 cards in SimShareCards.jsx).
//
// POST { image, title, description, link } saves one: image a JPEG data URL
// exactly WIDTH × HEIGHT and under MAX_BYTES, title and description the
// preview's text, link the sim page a visitor lands on (a /draftsim path).
// Stored in simShares/{id} (written only here — firestore.rules has no
// client access); answers { url }.
//
// GET ?id= is the page the post links to: the preview's meta tags for X's
// crawler, and a redirect to the sim for everyone else. GET ?id=&img=1 is the
// image itself.

const WIDTH = 1200;
const HEIGHT = 628;
const MAX_BYTES = 700 * 1024;
const PREFIX = "data:image/jpeg;base64,";

// A JPEG's size from its first start-of-frame marker; null if it isn't one.
function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clean = (s, max) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

module.exports = async function handler(req, res) {
  const { getFirestore } = require("../scripts/firebaseAdmin");
  const shares = getFirestore().collection("simShares");
  const origin = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;

  if (req.method === "POST") {
    const { image, title, description, link } = req.body || {};
    if (typeof image !== "string" || !image.startsWith(PREFIX)) return res.status(400).json({ error: "image" });
    const buf = Buffer.from(image.slice(PREFIX.length), "base64");
    const size = jpegSize(buf);
    if (buf.length > MAX_BYTES || !size || size.width !== WIDTH || size.height !== HEIGHT) return res.status(400).json({ error: "image" });
    const path = typeof link === "string" && /^\/draftsim(\/[\w-]*)*$/.test(link) ? link : "/draftsim";
    const ref = await shares.add({
      image: buf.toString("base64"),
      title: clean(title, 120) || "My NFL Draft Sim",
      description: clean(description, 200),
      link: path,
      createdAt: new Date(),
    });
    return res.status(200).json({ url: `${origin}/api/sim-share?id=${ref.id}` });
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return res.status(404).send("Not found");
  const snap = await shares.doc(id).get();
  if (!snap.exists) return res.status(404).send("Not found");
  const share = snap.data();

  if (req.query.img) {
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.status(200).send(Buffer.from(share.image, "base64"));
  }

  const imageUrl = `${origin}/api/sim-share?id=${id}&img=1`;
  const target = `${origin}${share.link}`;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.status(200).send(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${esc(share.title)} | We-Draft.com</title>
<meta name="description" content="${esc(share.description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="We-Draft.com">
<meta property="og:title" content="${esc(share.title)}">
<meta property="og:description" content="${esc(share.description)}">
<meta property="og:image" content="${esc(imageUrl)}">
<meta property="og:image:width" content="${WIDTH}">
<meta property="og:image:height" content="${HEIGHT}">
<meta property="og:url" content="${esc(`${origin}/api/sim-share?id=${id}`)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@WeDraftSite">
<meta name="twitter:title" content="${esc(share.title)}">
<meta name="twitter:description" content="${esc(share.description)}">
<meta name="twitter:image" content="${esc(imageUrl)}">
<script>location.replace(${JSON.stringify(target)});</script>
</head><body style="margin:0;background:#071a33;font-family:Arial,sans-serif;text-align:center;color:#fff">
<img src="${esc(imageUrl)}" alt="" style="max-width:100%;display:block;margin:0 auto">
<p><a href="${esc(target)}" style="color:#f6a21d;font-weight:900">Make yours on We-Draft.com</a></p>
</body></html>`);
};
