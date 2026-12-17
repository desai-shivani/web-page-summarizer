import * as cheerio from "cheerio";
import { UserError } from "./errors";

const MIN_CHARS = 80;
const NOISE =
  "script, style, noscript, template, svg, canvas, iframe, form, button, select, dialog, nav, aside, " +
  "body > header, body > footer, [role=navigation], [role=banner], [role=contentinfo], [role=dialog], [hidden], [aria-hidden=true]";
const BLOCKS =
  "p, div, section, article, main, h1, h2, h3, h4, h5, h6, li, dt, dd, tr, blockquote, pre, figcaption, header, footer";

const tidy = (text: string) =>
  text
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();

export interface ExtractedPage {
  title: string;
  text: string;
}

/** Turns raw HTML into a title and the readable text of its main content. */
export function extractPage(body: Buffer, contentType: string): ExtractedPage {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];

  if (/text\/plain/i.test(contentType)) {
    return requireText({ title: "", text: tidy(body.toString("utf8")) });
  }

  // loadBuffer works out the encoding from the header, BOM or <meta charset>.
  const $ = cheerio.loadBuffer(body, { encoding: { transportLayerEncodingLabel: charset } });

  const title = tidy(
    $('meta[property="og:title"]').attr("content") || $("title").first().text() || $("h1").first().text(),
  ).replace(/\n/g, " ");

  $(NOISE).remove();
  $("br").replaceWith("\n");
  // Keep neighbouring blocks and table cells from running together.
  $(BLOCKS).append("\n");
  $("td, th").append(" ");

  // Prefer the most specific content container that has real text in it.
  for (const selector of ["article", "main, [role=main]", "body"]) {
    const texts = $(selector)
      .map((_, el) => tidy($(el).text()))
      .get();
    const longest = texts.reduce((a, b) => (b.length > a.length ? b : a), "");
    if (longest.length >= 500 || selector === "body") {
      return requireText({ title, text: longest });
    }
  }
  return requireText({ title, text: "" });
}

function requireText(page: ExtractedPage): ExtractedPage {
  if (page.text.length < MIN_CHARS) {
    throw new UserError(
      "There isn't enough text on that page to summarize. It may load its content with JavaScript.",
      422,
    );
  }
  return page;
}

/** Counts words in any language, including ones written without spaces. */
export function countWords(text: string): number {
  let count = 0;
  for (const part of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    if (part.isWordLike) count++;
  }
  return count;
}
