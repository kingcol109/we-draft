// src/utils/parseBirthday.js
//
// A birthday however it was written or pasted (Admin → Go → Birthdays,
// components/AdminGo.jsx) → players.Birthday's "YYYY-MM-DD", or "" when it
// isn't a real date for a prospect (born 1990–2015). Finds the date inside
// whatever else was pasted with it ("Born: August 4, 2004 (age 22 years),
// Stillwater, OK"): 2004-08-04, 8/4/2004 (US order), 08042004, Aug 4 2004,
// 4 August 2004.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const PATTERNS = [
  [new RegExp("\\b(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})\\b"), (r) => [r[1], r[2], r[3]]],
  [new RegExp("\\b(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})\\b"), (r) => [r[3], r[1], r[2]]],
  [new RegExp(`\\b${MONTH} (\\d{1,2}) (\\d{4})\\b`), (r) => [r[3], MONTHS.indexOf(r[1].slice(0, 3)) + 1, r[2]]],
  [new RegExp(`\\b(\\d{1,2}) ${MONTH} (\\d{4})\\b`), (r) => [r[3], MONTHS.indexOf(r[2].slice(0, 3)) + 1, r[1]]],
  [/^(\d{2})(\d{2})(\d{4})$/, (r) => [r[3], r[1], r[2]]],
];

export function parseBirthday(text) {
  const t = String(text || "").trim().toLowerCase()
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ");
  for (const [re, parts] of PATTERNS) {
    const r = re.exec(t);
    if (!r) continue;
    const [y, m, d] = parts(r).map(Number);
    if (!(y >= 1990 && y <= 2015) || !(m >= 1 && m <= 12)) continue;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) continue;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return "";
}
