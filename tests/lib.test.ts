import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { countWords, extractPage } from "../lib/extract";
import { assertNotPrivateLiteral, fetchPage, isPublicAddress, parseUrl } from "../lib/safe-fetch";
import { parseSummary, summarize } from "../lib/summarize";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
});

const LONG = "The quick brown fox jumps over the lazy dog. ".repeat(20);
const reply = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });
const html = (s: string) => extractPage(Buffer.from(s), "text/html; charset=utf-8");

test("parseUrl adds https and rejects unsafe or broken input", () => {
  assert.equal(parseUrl(" example.com/a ").href, "https://example.com/a");
  assert.equal(parseUrl("http://example.com").protocol, "http:");
  for (const bad of ["not a url", "file:///etc/passwd", "javascript:alert(1)", "https://u:p@example.com"]) {
    assert.throws(() => parseUrl(bad), { name: "UserError" }, bad);
  }
});

test("private addresses are blocked, however they are written", () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  assert.equal(isPublicAddress("93.184.215.14"), true);
  for (const u of ["http://2130706433/", "http://0x7f.1/", "http://[::ffff:7f00:1]/"]) {
    assert.throws(() => assertNotPrivateLiteral(new URL(u)), { name: "UserError" }, u);
  }
});

test("hostnames that resolve to private addresses are blocked", async () => {
  await assert.rejects(fetchPage(new URL("http://localhost:8123/")), /private network/);
});

test("extractPage keeps the article and drops page furniture", () => {
  const page = html(`<title>Foxes &amp; dogs</title><nav>MENU</nav><script>SCRIPT</script>
    <article><h1>Foxes</h1><p>First.</p><p>${LONG}</p></article><footer>FOOTER</footer>`);
  assert.equal(page.title, "Foxes & dogs");
  assert.match(page.text, /^Foxes\nFirst\.\nThe quick/);
  assert.doesNotMatch(page.text, /MENU|SCRIPT|FOOTER/);
});

test("extractPage falls back to the body, and decodes older encodings", () => {
  assert.match(html(`<body><div>${LONG}</div></body>`).text, /quick brown fox/);
  const latin = Buffer.from(`<meta charset="iso-8859-1"><p>Café ${LONG}</p>`, "latin1");
  assert.match(extractPage(latin, "text/html").text, /^Café/);
});

test("extractPage explains pages with no text", () => {
  assert.throws(() => html('<div id="root"></div>'), /JavaScript/);
});

test("countWords works with and without spaces", () => {
  assert.equal(countWords("One, two three."), 3);
  assert.ok(countWords("これは日本語の文章です") > 3);
});

test("parseSummary checks the model's reply", () => {
  assert.deepEqual(parseSummary(reply('{"overview":" Hi. ","keyPoints":["a","",2]}')), { overview: "Hi.", keyPoints: ["a"] });
  for (const bad of [{}, reply("nope"), reply('{"overview":""}')]) {
    assert.throws(() => parseSummary(bad), { name: "UserError" });
  }
});

test("summarize falls back to the second model when the first is over its limit", async () => {
  process.env.GEMINI_API_KEY = "test";
  const calls: string[] = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return calls.length === 1
      ? new Response("busy", { status: 429 })
      : Response.json(reply('{"overview":"Ok.","keyPoints":[]}'));
  };
  assert.equal((await summarize({ title: "t", text: LONG })).overview, "Ok.");
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0], calls[1]);
});

test("summarize gives clear errors for a missing or invalid key", async () => {
  await assert.rejects(summarize({ title: "", text: LONG }), /GEMINI_API_KEY/);
  process.env.GEMINI_API_KEY = "bad";
  globalThis.fetch = async () => new Response("{}", { status: 400 });
  await assert.rejects(summarize({ title: "", text: LONG }), /valid/);
});
