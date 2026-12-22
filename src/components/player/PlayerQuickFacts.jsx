// src/components/player/PlayerQuickFacts.jsx
//
// The player page's Quick facts card (user, 2026-12-21 SEO pass, Ahrefs):
// the facts people search with a prospect's name — height, weight, age,
// high school, hometown, transfer path, draft projection — as plain text
// on the page (most of it otherwise sits behind the Info tab, which
// crawlers don't open). Only what we have: a missing fact's row is left
// out, and the card isn't shown with fewer than two rows. Age only from a
// real birthday (never the RecruitYear estimate).
import { Link } from "react-router-dom";

// A saved birthday ("2004-03-09") → whole years today, else null.
export function exactAge(birthday, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthday || "").trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age -= 1;
  return age > 10 && age < 60 ? age : null;
}

// His college path, oldest first ("Washington State → Miami"), when he's
// been at more than one school.
export function collegePath(player) {
  const stops = (Array.isArray(player?.CareerStops) ? player.CareerStops : []).map((s) => s?.School).filter(Boolean);
  if (player?.School && stops[stops.length - 1] !== player.School && !player.InPortal) stops.push(player.School);
  const path = stops.filter((s, i) => s !== stops[i - 1]);
  if (path.length > 1) return path.join(" → ");
  return player?.PriorSchool && player?.School && player.PriorSchool !== player.School ? `${player.PriorSchool} → ${player.School}` : "";
}

const weightText = (w) => {
  const s = String(w ?? "").trim();
  return !s ? "" : /^\d+(\.\d+)?$/.test(s) ? `${s} lbs` : s;
};

// player: the player doc. height: display-formatted. grade: his community
// grade label ("" / "Watchlist" for none). mock: { year, overall, teamName }
// from his class's current Weekly Mock. drafted: "Round 1 · Pick 3, New York Jets".
// narrow: the desktop side column (220px — user, 2026-12-22): each label
// sits over its value instead of beside it, and the short facts (height,
// weight, age) share a row as tiles.
export default function PlayerQuickFacts({ player, height = "", grade = "", mock = null, drafted = "", color = "#0055a5", isMobile = false, narrow = false }) {
  if (!player) return null;
  const name = `${player.First || ""} ${player.Last || ""}`.trim();
  const age = exactAge(player.Birthday);
  const hs = [player.HighSchool, player.State].filter(Boolean).join(", ");
  const stars = Number(player.RecruitStars) || 0;
  const year = /^\d{4}$/.test(String(player.Eligible || "")) ? String(player.Eligible) : "";
  const rows = [
    ["Position", [player.Position, player.School].filter(Boolean).join(" · ")],
    ["Height / weight", [height, weightText(player.Weight)].filter(Boolean).join(" · ")],
    ["Age", age ? String(age) : ""],
    ["Hometown", player.Hometown || ""],
    ["High school", hs],
    ["Recruiting", stars ? `${stars}-star recruit${player.RecruitRank ? ` · No. ${player.RecruitRank} nationally` : ""}${player.RecruitYear ? ` (${player.RecruitYear})` : ""}` : ""],
    ["College path", collegePath(player)],
    ["Draft class", drafted ? "" : year ? `${year} NFL Draft` : ""],
    ["Drafted", drafted],
    ["Community grade", grade && grade !== "Watchlist" ? grade : ""],
    ["Weekly mock", mock ? <Link to={`/mocks/${mock.year}`} style={{ color, fontWeight: 800, textDecoration: "none" }}>No. {mock.overall} to the {mock.teamName}</Link> : ""],
  ].filter(([, v]) => v);
  if (rows.length < 2) return null;
  if (narrow) {
    const w = weightText(player.Weight);
    const tiles = [["Height", height], ["Weight", w], ["Age", age ? String(age) : ""]].filter(([, v]) => v);
    const skip = tiles.length >= 2 ? ["Height / weight", "Age"] : [];
    const label = { fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "#7a8699" };
    return (
      <section aria-label={`${name} quick facts`} style={{ background: "#fff", border: `2px solid ${color}`, borderRadius: 10, overflow: "hidden" }}>
        <h2 style={{ margin: 0, background: color, color: "#fff", padding: "9px 12px", fontSize: 13, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", lineHeight: 1.25 }}>
          {name} quick facts
        </h2>
        {tiles.length >= 2 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${tiles.length}, 1fr)`, gap: 6, padding: "10px 10px 2px" }}>
            {tiles.map(([k, v]) => (
              <div key={k} style={{ background: "#f3f6fa", borderRadius: 8, padding: "7px 4px", textAlign: "center" }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: "#1b2533", lineHeight: 1.1, whiteSpace: "nowrap" }}>{v.replace(/ lbs$/, "")}</div>
                <div style={{ ...label, fontSize: 9, marginTop: 3 }}>{k === "Weight" && /lbs$/.test(v) ? "Lbs" : k}</div>
              </div>
            ))}
          </div>
        )}
        <dl style={{ margin: 0, padding: "4px 12px 8px" }}>
          {rows.filter(([k]) => !skip.includes(k)).map(([k, value], i) => (
            <div key={k} style={{ padding: "7px 0", borderTop: i ? "1px solid #eef1f5" : "none" }}>
              <dt style={label}>{k}</dt>
              <dd style={{ margin: "2px 0 0", color: "#1b2533", fontWeight: 700, fontSize: 13, lineHeight: 1.35 }}>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  return (
    <section aria-label={`${name} quick facts`} style={{ background: "#fff", border: `2px solid ${color}`, borderRadius: 10, overflow: "hidden" }}>
      <h2 style={{ margin: 0, background: color, color: "#fff", padding: isMobile ? "8px 12px" : "9px 14px", fontSize: isMobile ? 13 : 14, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>
        {name} quick facts
      </h2>
      <dl style={{ margin: 0, padding: isMobile ? "4px 12px 8px" : "6px 14px 10px" }}>
        {rows.map(([label, value]) => (
          <div key={label} style={{ display: "flex", gap: 12, padding: "6px 0", borderTop: "1px solid #eef1f5", fontSize: 13, lineHeight: 1.4 }}>
            <dt style={{ width: isMobile ? 112 : 118, flexShrink: 0, color: "#6b778a", fontWeight: 800 }}>{label}</dt>
            <dd style={{ margin: 0, color: "#1b2533", fontWeight: 700, minWidth: 0 }}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
