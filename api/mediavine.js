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
//   day       ?date=YYYY-MM-DD — that day's earnings row + every breakdown (pages,
//             devices, adunits, sources, countries, partners) in one call
//   page-history ?path=/x&start&end — one page's earnings per day (≤ 92 days)
// day and page-history keep settled days in Firestore (adRevenue/day_{date}):
// a day 3+ days old whose revenue is finalized never changes, so it's read
// from there instead of asking Mediavine again (Admin → Money → Revenue).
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

// ── Day breakdowns, cached once settled ──
const BREAKDOWNS = ["devices", "adunits", "sources", "countries", "partners"];
const todayEt = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const addDays = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
// Settled: revenue finalized and GA pageviews in (they lag ~2 days).
const settled = (date, earningsRow) => date <= addDays(todayEt(), -3) && earningsRow && earningsRow.finalized !== false;

async function allPages(site, date) {
  const q = { start_date: date, end_date: date, sort: "net_revenue", direction: "desc", limit: 1000 };
  let page = await mv(`/site-reports/${site}/pages`, q);
  const rows = [...(page.data || [])];
  for (let i = 0; i < 9 && page.pagination?.has_more && page.pagination?.next_cursor; i++) {
    page = await mv(`/site-reports/${site}/pages`, { ...q, cursor: page.pagination.next_cursor });
    rows.push(...(page.data || []));
  }
  // Compact for the Firestore doc (1 MB cap): the fields the Admin tab shows.
  return rows.map((r) => ({ path: r.path, net_revenue: r.net_revenue, pageviews: r.pageviews, monetizable_pageviews: r.monetizable_pageviews, cpm: r.cpm, pageviews_rpm: r.pageviews_rpm, viewability: r.viewability }));
}

async function dayReport(db, site, date, { pagesOnly = false } = {}) {
  const ref = db.collection("adRevenue").doc(`day_${site}_${date}`);
  const snap = await ref.get();
  const saved = snap.exists ? snap.data() : null;
  // A full copy, or a page-only copy (partial) when pages are all that's asked.
  if (saved && (!saved.partial || pagesOnly)) return { ...saved, cached: true };
  const one = { start_date: date, end_date: date };
  const needBase = !saved;
  const needRest = !pagesOnly;
  const [earnings, pages, ...rest] = await Promise.all([
    needBase ? mv(`/site-reports/${site}/earnings`, one) : null,
    needBase ? allPages(site, date) : null,
    ...(needRest ? BREAKDOWNS.map((k) => mv(`/site-reports/${site}/${k}`, one)) : []),
  ]);
  const row = saved ? saved.earnings : (earnings.data || [])[0] || null;
  const out = { date, site, earnings: row, pages: saved ? saved.pages : pages };
  if (needRest) BREAKDOWNS.forEach((k, i) => { out[k] = rest[i].data || []; });
  if (settled(date, row)) {
    try { await ref.set({ ...out, partial: !needRest, savedAt: Date.now() }); } catch (e) { console.error("mediavine: cache write", e.message); }
  }
  return { ...out, partial: !needRest, cached: false };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only." });
  try {
    const db = getFirestore();
    if (!cronCaller(req)) await requireAdmin(req, db);
    if (!apiKey()) return res.status(500).json({ error: "MEDIAVINE-API-KEY isn't set on this deployment." });

    const q = req.query || {};
    const report = String(q.report || "earnings");
    if (report === "me") return res.status(200).json(await mv("/me"));

    if (report === "day") {
      const date = String(q.date || "");
      if (!DATE.test(date)) return res.status(400).json({ error: "date must be YYYY-MM-DD." });
      const site = q.site ? Number(q.site) : await defaultSite();
      return res.status(200).json(await dayReport(db, site, date));
    }
    if (report === "page-history") {
      const path = String(q.path || "");
      const start = String(q.start || ""), end = String(q.end || "");
      if (!path.startsWith("/") || !DATE.test(start) || !DATE.test(end) || start > end) return res.status(400).json({ error: "path, start and end (YYYY-MM-DD) are required." });
      const days = [];
      for (let d = start; d <= end && days.length < 92; d = addDays(d, 1)) days.push(d);
      const site = q.site ? Number(q.site) : await defaultSite();
      const rows = new Array(days.length);
      let next = 0;
      // Four days at a time — Mediavine publishes no rate limit; mv() backs off on 429.
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (next < days.length) {
          const i = next++;
          const day = await dayReport(db, site, days[i], { pagesOnly: true }).catch(() => null);
          const hit = day?.pages?.find((p) => p.path === path) || null;
          rows[i] = { date_et: days[i], ...(hit || { net_revenue: 0, pageviews: 0 }), found: !!hit, missing: !day };
        }
      }));
      return res.status(200).json({ site, path, data: rows });
    }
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
