// src/utils/imgOptimize.js
//
// Smaller images on the public site, without touching every <img>.
//
// Most of the site's image weight is ESPN headshots (full-size ~300 KB PNGs)
// and Imgur logos / ad shots (100 KB – 2 MB PNGs), almost all shown at
// thumbnail size. Both hosts serve resized copies, so every <img> src that
// points at one is rewritten as it's set — to a small copy first — and once
// it has loaded, an image displayed bigger than that copy can show sharply
// steps up to a size that can (or the original). Thumbnails stay small;
// only big images (a player page's hero) make a second request.
//
//   - ESPN  a.espncdn.com/i/...png  → the combiner at a width (PNG,
//     transparency kept; a missing photo still 404s, so "no photo"
//     fallbacks behave the same).
//   - Imgur imgur.com/{id}.png|jpg  → i.imgur.com/{id}{m|l|h}.webp. WebP is
//     the only resized format that keeps transparency (the .png/.jpg sizes
//     come back as JPEG on black). GIFs and already-suffixed ids are left
//     alone.
//
// Both hosts send Access-Control-Allow-Origin: *, so canvas/share exports
// still work. The original URL is kept on the element (data-orig-src) — the
// share-image exporter (exportImages.js) prefers it — and if a resized copy
// ever fails to load, the original is tried before the page's own onError
// sees anything.
//
// Off on admin, broadcast and voice-admin routes: graphics, video and print
// tools there want the full-size files. An <img> given crossOrigin before
// its src (canvas loaders) is left alone too.

const ORIG_ATTR = "data-orig-src";

const isToolRoute = () => /^\/(admin|broadcast|voice\/admin)(\/|$)/.test(window.location.pathname);

const ESPN_RE = /^https?:\/\/a\.espncdn\.com\/(i\/[^?#]+\.png)$/i;
// Imgur ids are 5 or 7 characters; anything longer already carries a size suffix.
const IMGUR_RE = /^https?:\/\/(?:i\.)?imgur\.com\/([A-Za-z0-9]{5}|[A-Za-z0-9]{7})\.(png|jpe?g)$/i;

// Size steps per host, smallest first: [width in px, url]. The last step is
// the original file.
function steps(url) {
  const espn = url.match(ESPN_RE);
  if (espn) {
    const at = (w) => `https://a.espncdn.com/combiner/i?img=/${espn[1]}&w=${w}`;
    const ws = /\/teamlogos\//i.test(espn[1]) ? [160, 320] : [250, 500, 800];
    return [...ws.map((w) => [w, at(w)]), [Infinity, url]];
  }
  const imgur = url.match(IMGUR_RE);
  if (imgur) {
    const at = (s) => `https://i.imgur.com/${imgur[1]}${s}.webp`;
    return [[320, at("m")], [640, at("l")], [1024, at("h")], [Infinity, url]];
  }
  return null;
}

export function optimizedImageUrl(url) {
  if (typeof url !== "string" || url.length > 300) return url;
  const s = steps(url);
  return s ? s[0][1] : url;
}

// The source width this image needs to look sharp where it's drawn
// (object-fit aware; device pixel ratio capped at 2 — past that the
// difference isn't visible at these sizes, and the bytes are).
function neededWidth(img) {
  const r = img.getBoundingClientRect();
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!r.width || !r.height || !nw || !nh) return 0;
  const fit = getComputedStyle(img).objectFit;
  const sx = r.width / nw, sy = r.height / nh;
  const scale = fit === "contain" || fit === "scale-down" ? Math.min(sx, sy) : Math.max(sx, sy);
  return nw * scale * Math.min(window.devicePixelRatio || 1, 2);
}

let installed = false;
export function installImageOptimizer() {
  if (installed || typeof window === "undefined" || typeof HTMLImageElement === "undefined") return;
  installed = true;

  const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  const nativeSetAttribute = Element.prototype.setAttribute;

  // The URL to actually load for this <img>, remembering the original.
  const rewrite = (img, value) => {
    const url = String(value);
    if (isToolRoute() || img.crossOrigin) {
      if (img.hasAttribute(ORIG_ATTR)) img.removeAttribute(ORIG_ATTR);
      return url;
    }
    const next = optimizedImageUrl(url);
    if (next !== url) nativeSetAttribute.call(img, ORIG_ATTR, url);
    else if (img.hasAttribute(ORIG_ATTR)) img.removeAttribute(ORIG_ATTR);
    return next;
  };

  // React sets src with setAttribute; plain scripts (new Image()) use the property.
  Element.prototype.setAttribute = function setAttribute(name, value) {
    if (this instanceof HTMLImageElement && (name === "src" || name === "SRC")) {
      const out = nativeSetAttribute.call(this, name, rewrite(this, value));
      markForStepUp(this);
      return out;
    }
    return nativeSetAttribute.call(this, name, value);
  };
  if (srcDesc?.set) {
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...srcDesc,
      set(value) { srcDesc.set.call(this, rewrite(this, value)); markForStepUp(this); },
    });
  }

  // Loaded: step up if it's drawn bigger than this copy can show sharply.
  // Re-checked whenever the image's box changes size (a ResizeObserver also
  // reports the first layout, and a hidden tab / flip card / carousel slide
  // being shown), so a layout that settles after load is still caught.
  const stepUp = (img) => {
    const orig = img.getAttribute(ORIG_ATTR);
    if (!orig || !img.complete || !img.naturalWidth) return;
    const need = neededWidth(img);
    if (!need || need <= img.naturalWidth * 1.15) return;
    const s = steps(orig);
    if (!s) return;
    const cur = img.getAttribute("src");
    const at = s.findIndex(([, u]) => u === cur);
    const next = s.find(([w], i) => i > at && w >= need) || s[s.length - 1];
    if (!next || next[1] === cur) return;
    if (next[0] === Infinity) { // the original: nothing left to step to or fall back to
      img.removeAttribute(ORIG_ATTR);
      ro?.unobserve(img);
    }
    nativeSetAttribute.call(img, "src", next[1]);
  };
  const ro = typeof ResizeObserver === "function"
    ? new ResizeObserver((entries) => { for (const en of entries) stepUp(en.target); })
    : null;
  const watched = new WeakSet();
  const watch = (img) => {
    if (watched.has(img)) return;
    watched.add(img);
    // Listened on the image itself: an <img> that's still detached when it
    // loads (React sets src before inserting it) never reaches window.
    img.addEventListener("load", () => requestAnimationFrame(() => stepUp(img)));
    ro?.observe(img);
  };
  const markForStepUp = (img) => { if (img.hasAttribute(ORIG_ATTR)) watch(img); };

  // A resized copy that fails: retry the original before anyone else hears
  // about the error (capture on window runs ahead of the image's own listeners).
  window.addEventListener("error", (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const orig = img.getAttribute(ORIG_ATTR);
    if (!orig) return;
    e.stopPropagation();
    img.removeAttribute(ORIG_ATTR);
    nativeSetAttribute.call(img, "src", orig);
  }, true);
}
