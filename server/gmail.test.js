/** @jest-environment node */
const { parseSenders, headerText, textToHtml, buildMessage, checkEmail } = require("./gmail");

const senders = parseSenders("We-Draft.com <Hello@we-draft.com>, press@we-draft.com, junk");
const ok = { from: "hello@we-draft.com", to: "a@x.com, A@x.com; b@y.co", subject: "Hi", text: "Hello" };
const decode = (h) => h.split(/\r\n /).map((w) => Buffer.from(w.match(/^=\?UTF-8\?B\?(.+)\?=$/)[1], "base64").toString()).join("");

test("senders", () => expect(senders).toEqual([{ name: "We-Draft.com", email: "hello@we-draft.com" }, { name: "", email: "press@we-draft.com" }]));
test("an alias names the user it sends through", () => expect(parseSenders("W <updates@we-draft.com> via Will@we-draft.com, x@we-draft.com via nope")).toEqual([{ name: "W", email: "updates@we-draft.com", via: "will@we-draft.com" }]));
test("own html and headers go in, on one line each", () => {
  const raw = buildMessage({ from: senders[0], to: ["a@x.com"], subject: "S", text: "T", html: "<b>H</b>", headers: { "List-Unsubscribe": "<https://we-draft.com/x>\r\nBcc: z@z.com" } });
  expect(raw).toContain("List-Unsubscribe: <https://we-draft.com/x> Bcc: z@z.com\r\n");
  expect(raw).toContain(Buffer.from("<b>H</b>").toString("base64"));
});
test("only our addresses send; recipients are deduped", () => {
  expect(checkEmail(ok, senders).to).toEqual(["a@x.com", "b@y.co"]);
  expect(() => checkEmail({ ...ok, from: "boss@we-draft.com" }, senders)).toThrow("sending addresses");
});
test("bad input is refused", () => {
  expect(() => checkEmail({ ...ok, to: ["a@x.com\r\nBcc: z@z.com"] }, senders)).toThrow("isn't an email");
  expect(() => checkEmail({ ...ok, to: "" }, senders)).toThrow("someone");
  expect(() => checkEmail({ ...ok, subject: " " }, senders)).toThrow("subject");
  expect(() => checkEmail({ ...ok, to: Array.from({ length: 21 }, (_, i) => `a${i}@x.com`) }, senders)).toThrow("At most");
});
test("headers can't be injected, and emoji / accents survive", () => {
  expect(headerText("Hi\r\nBcc: z@z.com")).toBe("Hi Bcc: z@z.com");
  const s = "Résumé 🏈 — ".repeat(12).trim();
  expect(decode(headerText(s))).toBe(s);
  headerText(s).split("\r\n ").forEach((w) => expect(w.length).toBeLessThanOrEqual(75));
});
test("html is escaped, links work", () => {
  const h = textToHtml("<b>&\nSee https://we-draft.com/a?b=1&c=2.");
  expect(h).toContain("&lt;b&gt;&amp;<br>");
  expect(h).toContain('<a href="https://we-draft.com/a?b=1&amp;c=2">https://we-draft.com/a?b=1&amp;c=2</a>.');
});
test("message has both parts and the text round-trips", () => {
  const text = "Héllo\n" + "long ".repeat(100);
  const raw = buildMessage({ ...checkEmail({ ...ok, text, bcc: "c@z.com" }, senders) });
  expect(raw).toContain('From: "We-Draft.com" <hello@we-draft.com>\r\n');
  expect(raw).toContain("Bcc: c@z.com\r\n");
  const plain = raw.split('text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split("\r\n--")[0];
  expect(Buffer.from(plain, "base64").toString()).toBe(text.trim());
});
