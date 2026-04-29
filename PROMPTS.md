# Prompts Used

This file records the AI prompts used during development, as required by the assignment instructions. The prompts are grouped chronologically and focus on requests that shaped the final implementation.

## 1. Initial Assignment Request

```text
I am applying for an internship and this is part of the requirement:

Optional Assignment Instructions: We plan to fast track review of candidates who complete an assignment to build a type of AI-powered application(https://agents.cloudflare.com/) on Cloudflare. An AI-powered application should include the following components:
LLM (recommend using Llama 3.3 on Workers AI), or an external LLM of your choice
Workflow / coordination (recommend using Workflows, Workers or Durable Objects)
User input via chat or voice (recommend using Pages or Realtime)
Memory or state
Find additional documentation here (https://developers.cloudflare.com/agents/).

IMPORTANT NOTE:
To be considered, your repository name must be prefixed with cf_ai_, must include a README.md file with project documentation and clear running instructions to try out components (either locally or via deployed link). AI-assisted coding is encouraged, but you must include AI prompts used in PROMPTS.md

All work must be original; copying from other submissions is strictly prohibited.

Give me options of things we can build, also, I do not want any trace of AI in this repo as it is an assessment
Proceed
```

## 2. Project Idea Selection

```text
give me more options than this: Cloudflare Agents app that helps internship candidates turn role descriptions and assignment prompts into a project plan
```

```text
lets do an ai agent that reads a book out, can be interrupted and asked a question about anything that has been read in the book. and also asked to stop.
```

## 3. Naming Requests

```text
change the signalforge name to fit something else
```

```text
change it to cf_ai_readaloudai
```

## 4. Initial Implementation Direction

```text
Convert the Cloudflare Agents app into a read-aloud book companion. Use browser speech synthesis for fast playback and interruption, Cloudflare Agent state for book text, read progress, status, and question history, and Workers AI Llama 3.3 to answer questions using only the text already read aloud.
```

## 5. Setup And Running Instructions

```text
how do I setup and run this
```

```text
X [ERROR] You need to register a workers.dev subdomain before running the dev command in remote mode. You can either enable local mode by pressing l, or register a workers.dev subdomain here: https://dash.cloudflare.com/9476267d11a3f819cdb87e2d4a2b47b4/workers/onboarding

Enable local mode.
```

```text
npm run dev

> cf_ai_readaloudai@0.1.0 dev
> vite --local --host 0.0.0.0

file:///C:/Users/LSUSStudent/Documents/ochis_projects/cloudflare/cf_ai_readaloudai/node_modules/vite/dist/node/cli.js:366
...
CACError: Unknown option `--local`
```

## 6. PDF Upload And Voice Interruption

```text
i want to be able to upload a pdf and get a continous voice output, also I want to be able to interrupt with my voice, by saying a couple of things, put in suggestions for interrutption, how I would normally interrupt a person
```

## 7. UI Simplification

```text
remove title and book text fields and any other ties to that in other functions. Just load the book, play, pause, stop and voice interrupt. the interrupt Q&A is good
```

## 8. Runtime Bug Fixes

```text
nothing shows on the screen, white scrren:
ncaught TypeError: Cannot read properties of undefined (reading 'length')
    at App
```

```text
PDF extraction failed: crypto.randomUUID is not a function
```

```text
same error
```

## 9. Q&A, Voice Quality, And Microphone Fixes

```text
when I ask a question with a prompt it returns: I cannot answer from the PDF yet because nothing has been read aloud. Start reading first, then interrupt me with a question.

And not an actual response. fix that, also the voice is very geenric, I want something better.

Another thing, the voice interruption does not work, it is supposed to give access to my mic and then i can interrupt it with my voice
```

## 10. Cloudflare Workers AI Setup

```text
what part of this repo uses cloudflare
```

```text
Who is that again?

I could not answer that yet. Check the Workers AI binding and try again. Runtime detail: Binding AI needs to be run remotely
```

```text
all questions produce this answer?
```

```text
I could not answer that yet. Check the Workers AI binding and try again. Runtime detail: Binding AI needs to be run remotely
```

```text
how can I setupto use workers AI
```

```text
our Worker has access to the following bindings:
Binding                                    Resource
env.BookReaderAgent (BookReaderAgent)      Durable Object
env.AI                                     AI

Uploaded cf-ai-readaloudai (5.65 sec)
...
```

```text
Deployed cf-ai-readaloudai triggers (1.02 sec)
  https://cf-ai-readaloudai.chukajide.workers.dev
Current Version ID: 544bc1a1-f8ba-4345-b124-1da01bd8275c
```

## 11. Documentation Request

```text
With all the data you have on this repo, make me a readme file about the repo.
This is the instruction from the assignment:
README.md file with project documentation and clear running instructions to try out components (either locally or via deployed link). AI-assisted coding is encouraged, but you must include AI prompts used in PROMPTS.md
```

```text
the prompt MD does not seem complete to me
```
