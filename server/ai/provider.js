// server/ai/provider.js
//
// The one place the site talks to a text model (user, 2026-12-18: ChatGPT
// for written analysis — generated in batches, never per page view or per
// sim). OpenAI's Chat Completions over plain fetch (no SDK). Swap the model
// with OPENAI_MODEL, or the provider by changing only this file.
//   OPENAI_API_KEY  required (Vercel env + .env) — without it nothing runs
//   OPENAI_MODEL    optional, default DEFAULT_MODEL

const DEFAULT_MODEL = "gpt-4o-mini";
const URL = "https://api.openai.com/v1/chat/completions";

const configured = () => !!process.env.OPENAI_API_KEY;
const modelName = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;

// { system, prompt, maxTokens, json } → { text, usage: { in, out }, model }.
// json: ask for one JSON object back (the caller parses text).
// model: a caller's own choice (the weekly write-ups' rules), else OPENAI_MODEL / the default.
async function generate({ system, prompt, maxTokens = 2000, json = false, temperature = 0.7, model = null }) {
  if (!configured()) {
    const e = new Error("AI isn't set up: OPENAI_API_KEY is missing.");
    e.status = 501;
    e.publicMessage = e.message;
    throw e;
  }
  const r = await fetch(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: model || modelName(),
      messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(`AI request failed (${r.status}): ${body?.error?.message || "no detail"}`);
    e.status = 502;
    e.publicMessage = `The AI service said no (${r.status}).`;
    throw e;
  }
  return {
    text: body.choices?.[0]?.message?.content || "",
    usage: { in: body.usage?.prompt_tokens || 0, out: body.usage?.completion_tokens || 0 },
    model: body.model || modelName(),
  };
}

module.exports = { generate, configured, modelName, DEFAULT_MODEL };
