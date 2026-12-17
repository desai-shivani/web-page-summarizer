import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import ipaddr from "ipaddr.js";
import { Agent, fetch, type Response } from "undici";
import { UserError } from "./errors";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const BLOCKED_MESSAGE = "That address is on a private network. Use a public webpage.";

/** Accepts "example.com/page" as well as full URLs. Only http and https are allowed. */
export function parseUrl(input: string): URL {
  const trimmed = input.trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  let url: URL;
  try {
    url = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    throw new UserError("That isn't a valid URL. Try something like https://example.com/article.", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UserError("Only http and https links can be summarized.", 400);
  }
  if (url.username || url.password) {
    throw new UserError("Remove the username and password from the URL.", 400);
  }
  return url;
}

/** True only for ordinary internet addresses: not localhost, LAN, link-local, cloud metadata, etc. */
export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  return ipaddr.process(address).range() === "unicast";
}

/**
 * The server fetches whatever URL a visitor types, so it must not be usable to
 * reach internal services (SSRF). Checking inside the DNS lookup means the
 * address we approve is the same one the socket connects to.
 */
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, result) => {
    const addresses = result as LookupAddress[];
    if (error) return callback(error, "", 4);
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new UserError(BLOCKED_MESSAGE, 400), "", 4);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const agent = new Agent({ connect: { lookup: publicOnlyLookup } });

/** IP literals never go through DNS, so they need their own check. */
export function assertNotPrivateLiteral(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(host) && !isPublicAddress(host)) {
    throw new UserError(BLOCKED_MESSAGE, 400);
  }
}

async function readLimited(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new UserError("That page is too large to summarize (over 3 MB).", 422);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function toUserError(error: unknown): UserError {
  // undici wraps connection errors, so look through the cause chain.
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e instanceof UserError) return e;
    if (e.name === "TimeoutError") return new UserError("That page took too long to respond.", 504);
    if ("code" in e && e.code === "ENOTFOUND") {
      return new UserError("That website couldn't be found. Check the URL for typos.", 422);
    }
  }
  return new UserError("Couldn't connect to that website.", 502);
}

export interface FetchedPage {
  url: string;
  contentType: string;
  body: Buffer;
}

export async function fetchPage(start: URL): Promise<FetchedPage> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = start;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      assertNotPrivateLiteral(url);
      const response = await fetch(url, {
        dispatcher: agent,
        redirect: "manual", // each hop is checked by this loop
        signal,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; WebPageSummarizer/1.0)",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.8",
          "accept-language": "en;q=0.9,*;q=0.5",
        },
      });

      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = parseUrl(new URL(location, url).href);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        const blocked = [401, 403, 429].includes(response.status);
        throw new UserError(
          blocked
            ? `That website refused the request (${response.status}). It may need a login or block automated visits.`
            : `That website returned an error (${response.status}).`,
          422,
        );
      }

      const contentType = response.headers.get("content-type") ?? "text/html";
      if (!/text\/html|application\/xhtml\+xml|text\/plain/i.test(contentType)) {
        await response.body?.cancel();
        throw new UserError("That link isn't a webpage. PDFs, images and other files aren't supported.", 422);
      }
      return { url: url.href, contentType, body: await readLimited(response) };
    }
  } catch (error) {
    throw toUserError(error);
  }
  throw new UserError("That page redirects too many times.", 422);
}
