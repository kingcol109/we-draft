// api/press-embed.js
//
// A team's box for writers to put in an article (user, 2026-12-27), as a
// small HTML page for an <iframe> — the code is copied from /press/{team}:
//
//   GET ?team=nyj&show=picks   the team's picks in this week's mock
//   GET ?team=nyj&show=fans    who its fans drafted most, as a share of
//                              the mocks they ran
//   &ref=…                     the writer it was copied for (rides on its
//                              links as utm_content)
//
// Always the current week. No scripts, cookies or ads: it runs on other
// people's sites. A link inside a frame doesn't count for search, so the
// copied code has its own visible credit link under the frame (pressData.js
// embedCode).
const TEAMS = {
  ARI: "Arizona Cardinals", ATL: "Atlanta Falcons", BAL: "Baltimore Ravens", BUF: "Buffalo Bills", CAR: "Carolina Panthers", CHI: "Chicago Bears",
  CIN: "Cincinnati Bengals", CLE: "Cleveland Browns", DAL: "Dallas Cowboys", DEN: "Denver Broncos", DET: "Detroit Lions", GB: "Green Bay Packers",
  HOU: "Houston Texans", IND: "Indianapolis Colts", JAX: "Jacksonville Jaguars", KC: "Kansas City Chiefs", LV: "Las Vegas Raiders", LAC: "Los Angeles Chargers",
  LAR: "Los Angeles Rams", MIA: "Miami Dolphins", MIN: "Minnesota Vikings", NE: "New England Patriots", NO: "New Orleans Saints", NYG: "New York Giants",
  NYJ: "New York Jets", PHI: "Philadelphia Eagles", PIT: "Pittsburgh Steelers", SF: "San Francisco 49ers", SEA: "Seattle Seahawks", TB: "Tampa Bay Buccaneers",
  TEN: "Tennessee Titans", WAS: "Washington Commanders",
};
const SITE = "https://we-draft.com";
const YEAR = "2027";
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const hexOf = (c, or) => (/^#[0-9a-f]{6}$/i.test(String(c || "").trim()) ? String(c).trim() : or);
const imgOf = (u) => {
  const s = String(u || "").trim().replace(/^http:/, "https:").replace(/^https:\/\/imgur\.com\/([A-Za-z0-9]+\.\w+)$/, "https://i.imgur.com/$1");
  return /^https:\/\//.test(s) ? s : "";
};
// Black type on a light team color.
const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 165 ? "#10151d" : "#ffffff";
};
const share = (n, of) => { const p = of ? (n / of) * 100 : 0; return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`; };

function page({ team, show, ref, week, pulse, nfl }) {
  const name = TEAMS[team];
  const nick = name.split(" ").pop();
  const color = hexOf(nfl.Color1, "#00305c");
  const ink = inkOn(color);
  const logo = imgOf(ink === "#ffffff" ? nfl.LogoDark || nfl.Logo1 : nfl.Logo1);
  const utm = `utm_source=embed&utm_medium=widget&utm_campaign=${team.toLowerCase()}-${show}${ref ? `&utm_content=${encodeURIComponent(ref)}` : ""}`;
  const mock = (round = 1, overall = 0) => `${SITE}/mocks/${YEAR}${round > 1 ? `/round-${round}` : ""}?${utm}${overall ? `#pick-${overall}` : ""}`;
  const date = week.publishedAt.toDate().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  const link = (href, inner) => `<a href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>`;
  let title, sub, rows;
  if (show === "fans") {
    const tp = pulse?.teams?.[team] || {};
    title = `Who ${nick} fans are drafting`;
    sub = `Share of the ${Number(tp.sims || 0).toLocaleString("en-US")} mock drafts fans ran as the ${nick} last week`;
    rows = (tp.sims ? tp.list || [] : []).map(([id, n], i) => {
      const p = pulse.players?.[id];
      return p ? `<li><span class="n">${i + 1}</span><span class="p">${link(p.slug ? `${SITE}/player/${encodeURIComponent(p.slug)}?${utm}` : mock(), esc(p.name))}<small>${esc([p.pos, p.school].filter(Boolean).join(" · "))}</small></span><b>${share(n, tp.sims)}</b></li>` : "";
    });
  } else {
    title = `${nick} picks: ${YEAR} NFL mock draft`;
    sub = `Driven by fan picks · ${date}`;
    rows = (week.picks || []).filter((p) => p.owner === team && p.player).sort((a, b) => a.overall - b.overall).map((p) => {
      const lg = imgOf(p.player.logo);
      return `<li><span class="n">${esc(p.overall)}</span>${lg ? `<img src="${esc(lg)}" alt="" referrerpolicy="no-referrer">` : ""}<span class="p">${link(mock(p.round, p.overall), esc(`${p.player.First} ${p.player.Last}`))}<small>${esc([p.player.Position, p.player.School].filter(Boolean).join(" · "))}</small></span><b class="r">Rd ${esc(p.round)}</b></li>`;
    });
  }
  rows = rows.filter(Boolean);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>
*{box-sizing:border-box}html,body{margin:0;height:100%}body{font:15px/1.35 Arial,Helvetica,sans-serif;color:#1d2430;background:#fff}
.w{height:100%;display:flex;flex-direction:column;border:1px solid #d8dee8;border-radius:12px;overflow:hidden}
header{background:${color};color:${ink};padding:12px 16px;display:flex;align-items:center;gap:12px}header img{width:44px;height:44px;object-fit:contain}
h1{margin:0;font-size:18px;line-height:1.2}header p{margin:3px 0 0;font-size:12px;opacity:.9}
ol{list-style:none;margin:0;padding:0 16px;flex:1;overflow:auto}li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #eef1f5}li:first-child{border:0}
li img{width:26px;height:26px;object-fit:contain}.n{width:32px;text-align:center;font-weight:700;color:#5a6474}.p{flex:1;min-width:0}.p a{color:#1d2430;font-weight:700;text-decoration:none}.p a:hover{text-decoration:underline}
small{display:block;font-size:12px;color:#5a6474}.r{font-size:12px;color:#5a6474}.e{padding:20px 0;color:#5a6474}
footer{padding:10px 16px;border-top:1px solid #eef1f5;font-size:12px;display:flex;justify-content:space-between;gap:10px}footer a{color:#0b4f9c;font-weight:700;text-decoration:none}
</style></head><body><div class="w"><header>${logo ? `<img src="${esc(logo)}" alt="" referrerpolicy="no-referrer">` : ""}<div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></header><ol>${rows.join("") || '<li class="e">Nothing to show this week. Check back Tuesday.</li>'}</ol><footer>${link(`${SITE}/?${utm}`, "We-Draft.com")}${link(mock(), "See the full mock draft")}</footer></div></body></html>`;
}

module.exports = async function handler(req, res) {
  const team = String(req.query?.team || "").toUpperCase();
  const show = req.query?.show === "fans" ? "fans" : "picks";
  const ref = String(req.query?.ref || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60);
  res.setHeader("X-Robots-Tag", "noindex");
  if (!Object.prototype.hasOwnProperty.call(TEAMS, team)) return res.status(404).json({ error: "no team" });
  try {
    const db = require("../scripts/firebaseAdmin").getFirestore();
    const weekId = (await db.collection("config").doc("weeklyMock").get()).data()?.weekId;
    if (!weekId) throw new Error("no current week");
    const [week, pulse, nfl] = await Promise.all([
      db.collection("weeklyMocks").doc(weekId).get(),
      show === "fans" ? db.collection("compSnapshots").doc(`weeklyFanPulse_${weekId}`).get() : null,
      db.collection("nfl").doc(team).get(),
    ]);
    if (!week.data()?.publishedAt) throw new Error("week not published");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src https:; style-src 'unsafe-inline'; frame-ancestors *");
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).send(page({ team, show, ref, week: week.data(), pulse: pulse?.data() || null, nfl: nfl.data() || {} }));
  } catch (e) {
    console.error("press-embed:", e);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: "embed failed" });
  }
};
