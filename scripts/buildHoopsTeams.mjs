// node scripts/buildHoopsTeams.mjs — NBA teams (names, colors, logos) from
// ESPN into src/hoops/lib/nbaTeams.json. Rerun after a rebrand.
import { writeFileSync } from "node:fs";
const j = await (await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams?limit=40")).json();
const teams = j.sports[0].leagues[0].teams.map(({ team: t }) => ({
  abbr: t.abbreviation, city: t.location, name: t.name, full: t.displayName,
  color: `#${t.color}`, color2: `#${t.alternateColor}`,
  logo: t.logos.find((l) => l.rel.join() === "full,default").href, logoDark: t.logos.find((l) => l.rel.join() === "full,dark").href,
})).sort((a, b) => a.full.localeCompare(b.full));
if (teams.length !== 30) throw new Error(`Expected 30 teams, got ${teams.length}`);
writeFileSync(new URL("../src/hoops/lib/nbaTeams.json", import.meta.url), `[\n${teams.map((t) => `  ${JSON.stringify(t)}`).join(",\n")}\n]\n`);
console.log(`${teams.length} teams written`);
