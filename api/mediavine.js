// api/mediavine.js
//
// Mediavine reporting (read-only), for admins and our own scripts. The
// Mediavine Publisher API key stays on the server: Vercel env
// MEDIAVINE-API-KEY (as the user named it, 2026-12-23) or MEDIAVINE_API_KEY.
// API reference: https://publisher-api.mediavine.com/openapi.json
//
// GET /api/mediavine?report=<name>&start=YYYY-MM-DD&end=YYYY-MM-DD
//   Authorization: Bearer <Firebase ID token of an admin>   (Admin pages)
//               or Bearer $CRON_SECRET                       (scripts/mediavine.cjs)
//
// report:
//   me        the token's user + sites (site ids)
//   earnings  per day: net_revenue, cpm, pageviews, sessions, RPMs, viewability…
//   pages     top pages (sort, direction, limit, cursor; all=1 follows cursors)
//   adunits   per ad unit · devices · countries · partners · sources (traffic)
//   videos    top videos (sort, direction, limit, cursor; all=1)
// site: Mediavine site id (default: the first site on the token).
// Dates are US Eastern, inclusive; omitted = Mediavine's default (last 30 days).
//
// Notes from the spec: yesterday settles ~1 PM ET (rows with finalized:false
// change); sessions/pageviews lag ~2 days (GA); fillrate/viewability are
// 0–100; cpm/RPMs are USD per 1,000 — sum counts and revenue, then divide.

const { getFirestore } = require("../scripts/firebaseAdmin");
const { requireAdmin } = require("../server/shop/auth");

const BASE = "https://publisher-api.mediavine.com/v1";
const REPORTS = ["earnings", "pages", "adunits", "countries", "devices", "partners", "sources", "videos"];
const PAGED = new Set(["pages", "videos"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const apiKey = () => process.env.MEDIAVINE_API_KEY || process.env["MEDIAVINE-API-KEY"] || "";

function cronCaller(req) {
  const secret = process.env.CRON_SECRET || "";
  const h = req.headers?.authorization || "";
  if (!secret || !h.startsWith("Bearer ")) return false;
  const a = Buffer.from(h.slice(7).trim()), b = Buffer.from(secret);
  return a.length === b.length && require("crypto").timingSafeEqual(a, b);
}

async function mv(path, query = {}) {
  const url = new URL(BASE + path);
  Object.entries(query).forEach(([k, v]) => { if (v != null && v !== "") url.searchParams.set(k, String(v)); });
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${apiKey()}`, Accept: "application/json" } });
    const body = await r.json().catch(() => ({}));
    if (r.ok) return body;
    // Mediavine: retry only rate_limited and upstream_error, with backoff.
    if ((body.code === "rate_limited" || body.code === "upstream_error") && attempt < 2) {
      await new Promise((ok) => setTimeout(ok, 1500 * (attempt + 1)));
      continue;
    }
    const e = new Error(body.error || `Mediavine ${r.status}`);
    e.status = r.status === 401 || r.status === 403 ? 502 : r.status >= 500 ? 502 : 400;
    e.code = body.code || String(r.status);
    throw e;
  }
}

let siteCache = null; // per warm instance
async function defaultSite() {
  if (!siteCache) siteCache = (await mv("/me")).sites || [];
  if (!siteCache.length) { const e = new Error("The Mediavine token has no sites."); e.status = 502; throw e; }
  return siteCache[0].id;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only." });
  try {
    if (!cronCaller(req)) await requireAdmin(req, getFirestore());
    if (!apiKey()) return res.status(500).json({ error: "MEDIAVINE-API-KEY isn't set on this deployment." });

    const q = req.query || {};
    const report = String(q.report || "earnings");
    if (report === "me") return res.status(200).json(await mv("/me"));
    if (!REPORTS.includes(report)) return res.status(400).json({ error: `report must be one of: me, ${REPORTS.join(", ")}` });

    const site = q.site ? Number(q.site) : await defaultSite();
    if (!Number.isInteger(site) || site <= 0) return res.status(400).json({ error: "site must be a Mediavine site id." });
    const query = {};
    for (const [k, name] of [["start", "start_date"], ["end", "end_date"]]) {
      if (q[k] == null) continue;
      if (!DATE.test(String(q[k]))) return res.status(400).json({ error: `${k} must be YYYY-MM-DD.` });
      query[name] = q[k];
    }
    if (PAGED.has(report)) {
      for (const k of ["sort", "direction", "limit", "cursor"]) if (q[k] != null) query[k] = q[k];
    }

    const path = `/site-reports/${site}/${report}`;
    const first = await mv(path, query);
    if (!PAGED.has(report) || q.all !== "1") return res.status(200).json({ site, ...first });

    // all=1: follow the cursor (sort and direction resent every page, per the spec), capped.
    const data = [...(first.data || [])];
    let page = first;
    for (let i = 0; i < 20 && page.pagination?.has_more && page.pagination?.next_cursor; i++) {
      page = await mv(path, { ...query, cursor: page.pagination.next_cursor });
      data.push(...(page.data || []));
    }
    return res.status(200).json({ site, meta: first.meta, data, pagination: page.pagination });
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error("mediavine:", e.code || "", e.message);
    return res.status(status).json({ error: e.message || "Mediavine request failed.", code: e.code });
  }
};
