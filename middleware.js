export const config = {
  matcher: '/((?!static|.*\\..*).*)',
};

// Search crawlers — re-crawl constantly, so every page they reach gets
// cached (and then periodically re-rendered, each one billed) by
// Prerender.io.
const SEARCH_BOTS = ['googlebot', 'bingbot', 'yandex', 'baiduspider', 'applebot'];
// Link-preview bots — only fetch a page when someone actually shares its
// link, and can't run JavaScript at all (no prerender = no title/image in
// the preview), so they're always sent through Prerender.io.
const SOCIAL_BOTS = [
  'facebookexternalhit', 'twitterbot', 'linkedinbot',
  'slackbot', 'discordbot', 'whatsapp',
  // Reddit's link cards (draft fans share mocks in team subreddits; it got
  // the generic site before — 2026-12-15).
  'redditbot',
];
// AI search engines' crawlers and their on-demand fetchers (ChatGPT search,
// Perplexity, Claude): they read raw HTML without running JavaScript, so
// without a prerender they got the empty app. Answered like search crawlers
// (past-class player pages skipped). Training-only crawlers (GPTBot,
// ClaudeBot, CCBot) are left out on purpose — they send no visitors, and
// each page they'd pull through is a billed render.
const AI_SEARCH_BOTS = [
  'oai-searchbot', 'chatgpt-user', 'perplexitybot', 'perplexity-user',
  'claude-searchbot', 'claude-user',
];

// Player-scoped pages for past classes don't need regular prerendering —
// only current prospect classes change week to week. /player/<slug> and
// /comparison/<slug> for a class before FIRST_PROSPECT_YEAR skip
// Prerender.io for *search* crawlers (Google/Bing render the page's
// JavaScript themselves); social bots still get the prerendered page so a
// shared link keeps its preview. Everything else (teams, news, boards,
// current prospects, ...) is prerendered for every bot, as before.
// Bump FIRST_PROSPECT_YEAR each year once a class is drafted.
const FIRST_PROSPECT_YEAR = 2027;

// Class year from a player slug — "kanye-udoh-2027-rb",
// "ashton-hampton-2027-db-1", a supplemental "…-2026s-qb", or year-last
// ("sam-darnold-qb-2017") all work. null if the path isn't a player-scoped
// page or its slug carries no year.
function playerPageYear(pathname) {
  const m = /^\/(player|comparison)\/([^/]+)/.exec(pathname);
  if (!m) return null;
  const y = /-(\d{4})s?(?=-|$)/.exec(decodeURIComponent(m[2]));
  return y ? Number(y[1]) : null;
}

// Our own prerender cache (api/bot-render.js, policy in
// api/_botCachePolicy.js) answers first: it serves its stored copy, or
// renders through Prerender.io on its own schedule for the page types it
// handles. Only a response marked x-bot-cache is used — a type it doesn't
// handle (bypass), or any failure at all, falls back to asking Prerender.io
// directly, exactly as before.
const BOT_CACHE_ANSWERS = ['hit', 'miss', 'stale', 'pass'];
async function fromBotCache(req) {
  try {
    const r = await fetch(new URL(`/api/bot-render?url=${encodeURIComponent(req.url)}`, req.url), {
      headers: { 'x-bot-cache-key': process.env.PRERENDER_TOKEN || '' },
      cache: 'no-store',
    });
    if (!BOT_CACHE_ANSWERS.includes(r.headers.get('x-bot-cache'))) return null;
    const headers = { 'content-type': 'text/html', 'x-bot-cache': r.headers.get('x-bot-cache') };
    const location = r.headers.get('location');
    if (location) headers.location = location;
    return new Response(await r.text(), { status: r.status, headers });
  } catch {
    return null;
  }
}

export default async function middleware(req) {
  const ua = req.headers.get('user-agent')?.toLowerCase() || '';
  const isSearchBot = SEARCH_BOTS.some((bot) => ua.includes(bot)) || AI_SEARCH_BOTS.some((bot) => ua.includes(bot));
  const isSocialBot = SOCIAL_BOTS.some((bot) => ua.includes(bot));
  if (!isSearchBot && !isSocialBot) return;
  const { pathname, searchParams } = new URL(req.url);
  if (pathname.startsWith('/api/')) return;

  // A private preview link (/player/<slug>?preview=<token>, see
  // src/utils/previewLinks.js): link-preview bots get its own card — the
  // player's pitch graphic — from api/preview-og.js, not the page.
  const previewToken = searchParams.get('preview');
  if (isSocialBot && previewToken && pathname.startsWith('/player/')) {
    try {
      const r = await fetch(new URL(`/api/preview-og?token=${encodeURIComponent(previewToken)}`, req.url), { cache: 'no-store' });
      return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'text/html; charset=utf-8' } });
    } catch {
      // fall through to the usual bot handling
    }
  }

  if (isSearchBot && !isSocialBot) {
    const year = playerPageYear(pathname);
    if (year != null && year < FIRST_PROSPECT_YEAR) return; // past class: serve the normal app
  }

  const cached = await fromBotCache(req);
  if (cached) return cached;

  const targetUrl = `https://service.prerender.io/${req.url}`;
  const prerenderRes = await fetch(targetUrl, {
    headers: { 'X-Prerender-Token': process.env.PRERENDER_TOKEN },
    cache: 'no-store', // never let Vercel's edge cache this response — always ask Prerender.io fresh, so Prerender.io's own cache/recache logic is actually in control
  });
  return new Response(await prerenderRes.text(), {
    status: prerenderRes.status,
    headers: { 'content-type': 'text/html' },
  });
}
