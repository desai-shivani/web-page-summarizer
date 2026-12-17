# Web page summarizer

A small full-stack app. You give it the URL of a web page, it scrapes the text and uses Google Gemini to write a short summary.

Live link: ADD_YOUR_VERCEL_LINK_HERE

![Screenshot of the app](docs/screenshot.png)

Built with Next.js (React and TypeScript). Cheerio does the HTML parsing, and the summary comes from the free tier of the Gemini API.

## Running it locally

You need Node.js 22 or newer and a free Gemini API key from https://aistudio.google.com/apikey.

Clone the repo, then install the packages from inside the project folder:

```bash
npm install
```

Create a file called `.env.local` in the main project folder, next to `package.json`, and put your key in it:

```
GEMINI_API_KEY=your_key_here
```

Use `.env.local`, not `.env.example`. The example file is committed to Git, so a real key should never go in it.

Start the app:

```bash
npm run dev
```

The frontend and backend are in the same Next.js project, so this starts both:

- Frontend: http://localhost:3000
- Backend: http://localhost:3000/api/summarize (accepts POST requests)

If you change `.env.local`, stop the app and start it again.

To run the tests, use `npm test`. They don't need an API key.

## How it works

The form sends the URL to `/api/summarize`. The server downloads the page, removes things like menus, scripts and footers, and sends the remaining text to Gemini. The summary comes back as JSON and is shown under the form.

The main files are:

- `app/page.tsx` - the page with the form and the summary
- `app/api/summarize/route.ts` - the API endpoint
- `lib/safe-fetch.ts` - downloads the page
- `lib/extract.ts` - gets the main text out of the HTML
- `lib/summarize.ts` - calls Gemini

The server fetches any URL a visitor enters, so `safe-fetch.ts` blocks localhost and private network addresses. It also stops after 10 seconds or 3 MB.

## Deploying

The app can be deployed on Vercel. Import the repo, add `GEMINI_API_KEY` under Environment Variables, and deploy with the default settings.

## What it can't do

- Read pages that only load their content with JavaScript, need a login, or block bots
- Summarize PDFs or other files
- Use all of a very long page (only the first 30,000 characters are sent to Gemini)
