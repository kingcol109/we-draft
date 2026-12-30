// api/country.js
//
// GET → { country: "US" | … | "" } — the visitor's country, from Vercel's own
// header. The sign-up form (components/AuthModal.jsx) pre-checks the weekly
// email box only for "US": the EU, UK and Canada require the person to tick
// it themselves. Nothing is stored.
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const c = String(req.headers?.["x-vercel-ip-country"] || "").toUpperCase();
  res.status(200).json({ country: /^[A-Z]{2}$/.test(c) ? c : "" });
};
