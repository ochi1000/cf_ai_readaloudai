import { Agent, callable, routeAgentRequest } from "agents";

type Role = "user" | "assistant";
type ReadingStatus = "idle" | "reading" | "paused" | "stopped";

export type ChatMessage = {
  id: string;
  role: Role;
  content: string;
  createdAt: string;
};

export type BookReaderState = {
  documentName: string;
  documentText: string;
  readOffset: number;
  status: ReadingStatus;
  messages: ChatMessage[];
  questionCount: number;
  lastReadAt?: string;
};

export interface Env {
  AI: Ai;
  BookReaderAgent: DurableObjectNamespace<BookReaderAgent>;
}

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const CONTEXT_LIMIT = 14000;

const INITIAL_STATE: BookReaderState = {
  documentName: "",
  documentText: "",
  readOffset: 0,
  status: "idle",
  messages: [
    {
      id: "welcome",
      role: "assistant",
      content:
        "Upload a PDF, press Play, and interrupt me whenever you want to ask about what has already been read.",
      createdAt: new Date(0).toISOString(),
    },
  ],
  questionCount: 0,
};

export class BookReaderAgent extends Agent<Env, BookReaderState> {
  initialState = INITIAL_STATE;

  @callable()
  loadDocument(documentName: string, documentText: string) {
    const cleanName = documentName.trim() || "Uploaded PDF";
    const cleanText = normalizeText(documentText);

    this.setState({
      ...INITIAL_STATE,
      documentName: cleanName,
      documentText: cleanText,
      status: cleanText ? "paused" : "idle",
      messages: [
        {
          id: createId(),
          role: "assistant",
          content: cleanText
            ? `Loaded "${cleanName}". I will only answer questions using the part that has been read aloud.`
            : "Upload a PDF before starting the read-aloud session.",
          createdAt: new Date().toISOString(),
        },
      ],
    });

    return this.state;
  }

  @callable()
  markReading(readOffset: number, status: ReadingStatus = "reading") {
    const documentText = getDocumentText(this.state);
    const safeOffset = clampOffset(readOffset, documentText.length);

    this.setState({
      ...this.state,
      readOffset: safeOffset,
      documentText,
      documentName: getDocumentName(this.state),
      status: safeOffset >= documentText.length ? "stopped" : status,
      lastReadAt: new Date().toISOString(),
    });

    return this.state;
  }

  @callable()
  stopReading() {
    this.setState({
      ...this.state,
      status: "stopped",
    });

    return this.state;
  }

  @callable()
  async askQuestion(question: string) {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
      return this.state;
    }

    const userMessage = createMessage("user", cleanQuestion);
    const holdingMessage = createMessage("assistant", "Paused. Checking the part we have read...");

    this.setState({
      ...this.state,
      status: "paused",
      messages: [...this.state.messages, userMessage, holdingMessage],
      questionCount: this.state.questionCount + 1,
    });

    if (isStopCommand(cleanQuestion)) {
      this.setState({
        ...this.state,
        status: "stopped",
        messages: replaceLastAssistant(
          this.state.messages,
          createMessage("assistant", "Stopped the read-aloud session. Your place is saved."),
        ),
      });
      return this.state;
    }

    const documentText = getDocumentText(this.state);

    if (!documentText) {
      this.setState({
        ...this.state,
        messages: replaceLastAssistant(
          this.state.messages,
          createMessage(
            "assistant",
            "Upload a PDF first, then ask a question about it.",
          ),
        ),
      });
      return this.state;
    }

    try {
      const hasReadText = this.state.readOffset > 0;
      const readText = hasReadText ? documentText.slice(0, this.state.readOffset) : documentText;
      const context = readText.slice(-CONTEXT_LIMIT);
      const result = await this.env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content: [
              "You are a read-aloud companion for a book session.",
              hasReadText
                ? "Answer questions using only the passage that has already been read aloud."
                : "Nothing has been read aloud yet, so answer using the uploaded PDF text available in context.",
              hasReadText
                ? "If the answer is not present in the read text, say that it has not appeared in the read portion yet."
                : "If the answer is not present in the uploaded text, say that it is not available in the PDF context.",
              "Be concise, specific, and mention the relevant detail from the available text.",
              `Document name: ${getDocumentName(this.state)}`,
              `Characters read so far: ${this.state.readOffset}`,
            ].join("\n"),
          },
          {
            role: "user",
            content: `Read portion:\n${context}\n\nQuestion:\n${cleanQuestion}`,
          },
        ],
        temperature: 0.2,
        max_tokens: 500,
      });

      this.setState({
        ...this.state,
        status: "paused",
        messages: replaceLastAssistant(
          this.state.messages,
          createMessage("assistant", parseWorkersAiResponse(result)),
        ),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Workers AI did not return a response.";
      const fallback = answerFromContext(cleanQuestion, documentText, this.state.readOffset);

      this.setState({
        ...this.state,
        status: "paused",
        messages: replaceLastAssistant(
          this.state.messages,
          createMessage(
            "assistant",
            `${fallback}\n\nLocal note: Workers AI was unavailable in this dev session (${message}). Deploying to Cloudflare or enabling remote bindings will use the LLM response path.`,
          ),
        ),
      });
    }

    return this.state;
  }

  @callable()
  resetWorkspace() {
    this.setState({
      ...INITIAL_STATE,
      messages: [
        {
          ...INITIAL_STATE.messages[0],
          createdAt: new Date().toISOString(),
        },
      ],
    });
  }
}

function normalizeText(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function getDocumentText(state: BookReaderState) {
  const legacyState = state as BookReaderState & { bookText?: string };
  return state.documentText ?? legacyState.bookText ?? "";
}

function getDocumentName(state: BookReaderState) {
  const legacyState = state as BookReaderState & { title?: string };
  return state.documentName ?? legacyState.title ?? "Uploaded PDF";
}

function clampOffset(offset: number, max: number) {
  if (!Number.isFinite(offset)) {
    return 0;
  }

  return Math.min(Math.max(Math.round(offset), 0), max);
}

function createMessage(role: Role, content: string): ChatMessage {
  return {
    id: createId(),
    role,
    content,
    createdAt: new Date().toISOString(),
  };
}

function createId() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isStopCommand(text: string) {
  return /^(stop|quit|end reading|stop reading|that is enough|pause|pause reading|hold on|hang on)$/i.test(
    text.trim(),
  );
}

function parseWorkersAiResponse(result: unknown) {
  if (typeof result === "string") {
    return result;
  }

  if (result && typeof result === "object") {
    const record = result as Record<string, unknown>;
    const response = record.response ?? record.result;

    if (typeof response === "string") {
      return response;
    }

    if (response && typeof response === "object") {
      const nested = response as Record<string, unknown>;
      if (typeof nested.content === "string") {
        return nested.content;
      }
    }
  }

  return "I received an empty response from the model. Try asking the question again.";
}

function answerFromContext(question: string, documentText: string, readOffset: number) {
  const context = (readOffset > 0 ? documentText.slice(0, readOffset) : documentText).slice(-CONTEXT_LIMIT);
  const sentences = context
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 20);

  if (!sentences.length) {
    return "I do not have enough readable PDF text to answer that yet.";
  }

  if (/who|that again|person|character|name/i.test(question)) {
    const names = Array.from(
      new Set(context.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\b/g) ?? []),
    )
      .filter((name) => !/^(The|When|If|I|PDF|Document|Local|Workers|Cloudflare)$/i.test(name))
      .slice(-6);

    if (names.length) {
      return `The recent named people or entities in the available text are: ${names.join(", ")}.`;
    }
  }

  const keywords = question
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word));

  const ranked = sentences
    .map((sentence) => ({
      sentence,
      score: keywords.reduce(
        (total, keyword) => total + (sentence.toLowerCase().includes(keyword) ? 1 : 0),
        0,
      ),
    }))
    .sort((left, right) => right.score - left.score);

  const best = ranked.filter((item) => item.score > 0).slice(0, 3);

  if (best.length) {
    return `Based on the available PDF text: ${best.map((item) => item.sentence).join(" ")}`;
  }

  return `I found PDF text, but I could not locate a direct match for that question in the available context. The latest relevant passage is: ${sentences.slice(-2).join(" ")}`;
}

const STOP_WORDS = new Set([
  "about",
  "again",
  "does",
  "from",
  "have",
  "mean",
  "that",
  "there",
  "this",
  "what",
  "when",
  "where",
  "which",
  "with",
]);

function replaceLastAssistant(messages: ChatMessage[], replacement: ChatMessage) {
  const next = [...messages];

  for (let index = next.length - 1; index >= 0; index -= 1) {
    if (next[index].role === "assistant") {
      next[index] = replacement;
      return next;
    }
  }

  return [...next, replacement];
}

export default {
  async fetch(request: Request, env: Env) {
    return (
      (await routeAgentRequest(request, env)) ??
      new Response("Book reader agent route not found", { status: 404 })
    );
  },
} satisfies ExportedHandler<Env>;
