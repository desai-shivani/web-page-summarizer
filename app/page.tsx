"use client";

import { useState, type FormEvent } from "react";

interface Result {
  url: string;
  title: string;
  overview: string;
  keyPoints: string[];
  pageWords: number;
  summaryWords: number;
  truncated: boolean;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    setError("");
    setResult(null);
    setCopied(false);

    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error ?? "Something went wrong. Please try again.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function copySummary() {
    if (!result) return;
    const points = result.keyPoints.map((p) => `- ${p}`).join("\n");
    try {
      await navigator.clipboard.writeText(`${result.title}\n${result.url}\n\n${result.overview}\n\n${points}`);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Select the text and copy it instead.");
    }
  }

  return (
    <main>
      <h1>Web page summarizer</h1>
      <p className="intro">Enter the address of an article or blog post to get a short summary of it.</p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="url">Page URL</label>
        <div className="row">
          <input
            id="url"
            type="text"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            Summarize
          </button>
        </div>
      </form>

      <div role="status">{loading && <p className="loading">Loading...</p>}</div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <article>
          <h2>{result.title}</h2>
          <a className="source" href={result.url} target="_blank" rel="noopener noreferrer">
            {result.url}
          </a>

          <p>{result.overview}</p>

          {result.keyPoints.length > 0 && (
            <>
              <h3>Key points</h3>
              <ul>
                {result.keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </>
          )}

          <p className="meta">
            Shortened from {result.pageWords.toLocaleString("en")} words to {result.summaryWords}.
            {result.truncated && " The page was long, so only the first part was used."}{" "}
            <button type="button" className="copy" onClick={copySummary}>
              {copied ? "Copied" : "Copy summary"}
            </button>
          </p>
        </article>
      )}
    </main>
  );
}
