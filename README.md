# ReadAloud AI

ReadAloud AI is an AI-powered Cloudflare application that turns an uploaded PDF into an interactive read-aloud session. The app reads the document continuously, lets the user pause or stop playback, and supports typed or spoken interruptions so the user can ask questions about the material.

Deployed app:

```text
https://cf-ai-readaloudai.chukajide.workers.dev
```

## Features

- Upload a PDF document.
- Extract PDF text in the browser.
- Read the document aloud with browser speech synthesis.
- Choose from available browser voices.
- Pause, stop, and resume the read-aloud session.
- Interrupt with typed questions.
- Interrupt with voice commands in supported browsers.
- Ask questions about the PDF through Workers AI.
- Persist session state with a Cloudflare Agent backed by Durable Objects.

Example interruption phrases:

```text
Hold on
Pause for a second
Wait, what does that mean?
Can you explain that?
Who is that again?
Why did that happen?
Stop reading
```

## Cloudflare Architecture

This project uses the required Cloudflare AI application components:

- **LLM:** Cloudflare Workers AI using `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- **Workflow / coordination:** Cloudflare Agents SDK coordinates document loading, read progress, stop/pause behavior, and Q&A.
- **State / memory:** The Agent is backed by Durable Objects and stores extracted document text, document name, read offset, reading status, message history, question count, and last read time.
- **User input:** React UI supports PDF upload, typed questions, playback controls, and browser speech recognition.
- **Voice output:** Browser `SpeechSynthesis` provides continuous read-aloud playback.
- **PDF extraction:** `pdfjs-dist` extracts readable text from uploaded PDFs in the browser.

## Key Files

```text
src/server.ts      Cloudflare Agent, Workers AI call, Durable Object state
src/client.tsx     React UI, PDF upload, speech playback, voice interruption
src/styles.css     Responsive application styling
wrangler.jsonc     Cloudflare Worker, Workers AI, and Durable Object bindings
vite.config.ts     Vite, React, Cloudflare, and Agents plugin setup
PROMPTS.md         AI prompt log required by the assignment
```

## Try The Deployed App

1. Open:

```text
https://cf-ai-readaloudai.chukajide.workers.dev
```

2. Upload a PDF.
3. Press **Play**.
4. Use **Pause**, **Stop**, or **Voice Interrupt**.
5. Ask a question in the **Interrupt Q&A** panel.

Voice interruption works best in Chrome or Edge. The browser may ask for microphone permission.

## Local Setup

Prerequisites:

- Node.js 18 or newer
- A Cloudflare account
- Workers AI enabled on the Cloudflare account
- Wrangler authenticated with the same account

Install dependencies:

```bash
npm install
```

Log in to Cloudflare:

```bash
npx wrangler login
```

Run the app locally:

```bash
npm run dev
```

Open the local URL printed by Vite, usually:

```text
http://localhost:5173
```

Workers AI uses Cloudflare resources even during development. If local Workers AI calls do not work, use the deployed URL or enable remote bindings after completing Cloudflare Workers onboarding.

## Deployment

Deploy to Cloudflare Workers:

```bash
npm run deploy
```

Current deployed Worker:

```text
https://cf-ai-readaloudai.chukajide.workers.dev
```

## Verification Commands

Run TypeScript checks:

```bash
npm run typecheck
```

Build the project:

```bash
npm run build
```

## Assignment Notes

The repository name is prefixed with `cf_ai_` as required:

```text
cf_ai_readaloudai
```

AI-assisted development prompts are recorded in:

```text
PROMPTS.md
```

This project is an original implementation for the Cloudflare AI application assignment.
