// src/utils/dynasty/release.js
//
// The dynasty and devy rankings (/dynasty/{year}, /devy) are admin-only while
// the admin sets the orders (user, 2026-12-31): a 404 for everyone else, and
// off the menu and the Community Board. To release them: true here, the same
// switch in scripts/generate-sitemap.js, and "dynasty" back in ENABLED in
// api/_botCachePolicy.js.
export const DYNASTY_RELEASED = false;
