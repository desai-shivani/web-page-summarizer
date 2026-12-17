import { UserError } from "@/lib/errors";
import { countWords, extractPage } from "@/lib/extract";
import { fetchPage, parseUrl } from "@/lib/safe-fetch";
import { MAX_INPUT_CHARS, summarize } from "@/lib/summarize";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/summarize  { "url": "https://..." } */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (typeof body?.url !== "string" || !body.url.trim()) {
      throw new UserError("Enter a URL to summarize.", 400);
    }

    const fetched = await fetchPage(parseUrl(body.url));
    const page = extractPage(fetched.body, fetched.contentType);
    const summary = await summarize(page);

    return Response.json({
      url: fetched.url,
      title: page.title || new URL(fetched.url).hostname,
      ...summary,
      pageWords: countWords(page.text),
      summaryWords: countWords([summary.overview, ...summary.keyPoints].join(" ")),
      truncated: page.text.length > MAX_INPUT_CHARS,
    });
  } catch (error) {
    if (error instanceof UserError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "Something went wrong on the server. Try again." }, { status: 500 });
  }
}
