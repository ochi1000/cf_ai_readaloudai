import "./styles.css";

import { FileText, Mic, MicOff, Pause, Play, RotateCcw, Send, Square } from "lucide-react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { useAgent } from "agents/react";
import type { BookReaderAgent, BookReaderState } from "./server";

type SpeechRecognitionConstructor = new () => SpeechRecognition;

type SpeechRecognition = EventTarget & {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onend: (() => void) | null;
  onerror: ((event: Event) => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionEvent = Event & {
  results: SpeechRecognitionResultList;
};

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
ensureRandomUUID();

const fallbackState: BookReaderState = {
  documentName: "",
  documentText: "",
  readOffset: 0,
  status: "idle",
  messages: [],
  questionCount: 0,
};

const interruptionSuggestions = [
  "Hold on",
  "Wait, what does that mean?",
  "Pause for a second",
  "Can you explain that?",
  "Who is that again?",
  "Why did that happen?",
  "Stop reading",
];

function App() {
  const [state, setState] = useState<BookReaderState>(fallbackState);
  const [question, setQuestion] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState("");
  const [pending, setPending] = useState(false);
  const stateRef = useRef(state);
  const speakingRef = useRef(false);
  const listeningRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);

  const agent = useAgent<BookReaderAgent, BookReaderState>({
    agent: "BookReaderAgent",
    name: "read-session",
    onStateUpdate: (nextState) => {
      setState(nextState);
      stateRef.current = nextState;
      setPending(false);
    },
  });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      window.speechSynthesis.cancel();
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    const updateVoices = () => {
      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);
      setSelectedVoiceURI((current) => current || chooseBestVoice(availableVoices)?.voiceURI || "");
    };

    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);

    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
    };
  }, []);

  const progress = useMemo(() => {
    if (!getDocumentText(state).length) {
      return 0;
    }

    return Math.round((state.readOffset / getDocumentText(state).length) * 100);
  }, [state, state.readOffset]);

  async function uploadPdf(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setUploadStatus("Extracting PDF text...");

    try {
      const data = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data }).promise;
      const pages: string[] = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const pageText = content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();

        if (pageText) {
          pages.push(pageText);
        }
      }

      const extractedText = pages.join("\n\n");
      const documentName = file.name.replace(/\.pdf$/i, "");
      window.speechSynthesis.cancel();
      speakingRef.current = false;
      setIsSpeaking(false);
      await agent.stub.loadDocument(documentName, extractedText);
      setUploadStatus(`Loaded ${file.name} / ${pdf.numPages} pages extracted.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not read this PDF.";
      setUploadStatus(`PDF extraction failed: ${message}`);
    } finally {
      event.target.value = "";
    }
  }

  async function startReading() {
    if (!getDocumentText(stateRef.current) || speakingRef.current) {
      return;
    }

    speakingRef.current = true;
    setIsSpeaking(true);
    await agent.stub.markReading(stateRef.current.readOffset, "reading");
    speakNextChunk();
  }

  async function pauseReading() {
    window.speechSynthesis.cancel();
    speakingRef.current = false;
    setIsSpeaking(false);
    await agent.stub.markReading(stateRef.current.readOffset, "paused");
  }

  async function stopReading() {
    window.speechSynthesis.cancel();
    speakingRef.current = false;
    setIsSpeaking(false);
    await agent.stub.stopReading();
  }

  async function askQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanQuestion = question.trim();
    if (!cleanQuestion || pending) {
      return;
    }

    setQuestion("");
    await submitInterruption(cleanQuestion);
  }

  async function submitInterruption(text: string) {
    const cleanText = text.trim();
    if (!cleanText || pending) {
      return;
    }

    window.speechSynthesis.cancel();
    speakingRef.current = false;
    setIsSpeaking(false);

    const command = classifyInterruption(cleanText);
    if (command === "pause") {
      await agent.stub.markReading(stateRef.current.readOffset, "paused");
      return;
    }

    if (command === "stop") {
      await agent.stub.stopReading();
      return;
    }

    await agent.stub.markReading(stateRef.current.readOffset, "paused");
    setPending(true);
    await agent.stub.askQuestion(cleanText);
  }

  function toggleListening() {
    if (isListening) {
      listeningRef.current = false;
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus("Voice interruption is not supported in this browser. Chrome or Edge works best.");
      return;
    }

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      const latest = event.results[event.results.length - 1];
      const transcript = latest[0]?.transcript?.trim();

      if (transcript) {
        setVoiceStatus(`Heard: "${transcript}"`);
        void submitInterruption(transcript);
      }
    };

    recognition.onerror = (event) => {
      const speechError = event as Event & { error?: string };
      listeningRef.current = false;
      setIsListening(false);
      setVoiceStatus(`Mic stopped: ${speechError.error || "speech recognition error"}`);
    };

    recognition.onend = () => {
      if (listeningRef.current) {
        try {
          recognition.start();
        } catch {
          listeningRef.current = false;
          setIsListening(false);
        }
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      listeningRef.current = true;
      recognition.start();
      setIsListening(true);
      setVoiceStatus("Listening for interruptions. Your browser may ask for microphone access.");
    } catch (error) {
      listeningRef.current = false;
      setIsListening(false);
      setVoiceStatus(error instanceof Error ? error.message : "Could not start microphone listening.");
    }
  }

  function speakNextChunk() {
    const current = stateRef.current;
    const documentText = getDocumentText(current);
    const chunk = nextChunk(documentText, current.readOffset);

    if (!chunk.text) {
      speakingRef.current = false;
      setIsSpeaking(false);
      void agent.stub.markReading(documentText.length, "stopped");
      return;
    }

    const utterance = new SpeechSynthesisUtterance(chunk.text);
    const selectedVoice = voices.find((voice) => voice.voiceURI === selectedVoiceURI) ?? chooseBestVoice(voices);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    utterance.rate = 0.92;
    utterance.pitch = 0.98;

    utterance.onboundary = (event) => {
      if (typeof event.charIndex !== "number") {
        return;
      }

      const liveOffset = Math.min(chunk.startOffset + event.charIndex, chunk.endOffset);
      stateRef.current = {
        ...stateRef.current,
        readOffset: liveOffset,
      };
      setState((currentState) => ({
        ...currentState,
        readOffset: liveOffset,
      }));
    };

    utterance.onend = () => {
      const nextOffset = chunk.endOffset;
      stateRef.current = {
        ...stateRef.current,
        readOffset: nextOffset,
      };

      void agent.stub.markReading(nextOffset, "reading");

      if (speakingRef.current) {
        window.setTimeout(speakNextChunk, 80);
      }
    };

    utterance.onerror = () => {
      speakingRef.current = false;
      setIsSpeaking(false);
      void agent.stub.markReading(stateRef.current.readOffset, "paused");
    };

    window.speechSynthesis.speak(utterance);
  }

  return (
    <main className="shell">
      <section className="workspace" aria-label="ReadAloud AI workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Cloudflare Agents read-aloud app</p>
            <h1>ReadAloud AI</h1>
          </div>
          <button className="iconButton" onClick={() => agent.stub.resetWorkspace()} title="Reset session">
            <RotateCcw size={18} />
          </button>
        </header>

        <div className="contentGrid">
          <section className="readerPane" aria-label="Book reader">
            <div className="uploadPanel">
              <label className="pdfUpload">
                <span>Load PDF Book</span>
                <input accept="application/pdf" onChange={uploadPdf} type="file" />
              </label>
            </div>
            {uploadStatus && <p className="uploadStatus">{uploadStatus}</p>}

            <div className="readControls">
              <button className="primaryButton" onClick={startReading} disabled={!getDocumentText(state) || isSpeaking}>
                <Play size={18} />
                <span>Play</span>
              </button>
              <button className="controlButton" onClick={pauseReading} disabled={!getDocumentText(state) || !isSpeaking}>
                <Pause size={18} />
                <span>Pause</span>
              </button>
              <button className="controlButton" onClick={stopReading} disabled={!getDocumentText(state)}>
                <Square size={16} />
                <span>Stop</span>
              </button>
              <button className={isListening ? "listeningButton" : "controlButton"} onClick={toggleListening} disabled={!getDocumentText(state)}>
                {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                <span>{isListening ? "Listening" : "Voice Interrupt"}</span>
              </button>
            </div>
            <label className="voiceSelect">
              <span>Reading voice</span>
              <select value={selectedVoiceURI} onChange={(event) => setSelectedVoiceURI(event.target.value)}>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </label>
            {voiceStatus && <p className="voiceStatus">{voiceStatus}</p>}

            <div className="progressBlock">
              <div className="meter">
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="stats">
                <span>{progress}% read</span>
                <span>{state.readOffset.toLocaleString()} / {getDocumentText(state).length.toLocaleString()} characters</span>
              </div>
            </div>

            <article className="readWindow">
              <p className="readText">
                <span>{getDocumentText(state).slice(0, state.readOffset)}</span>
                <mark>{getDocumentText(state).slice(state.readOffset, state.readOffset + 420)}</mark>
              </p>
            </article>
          </section>

          <aside className="qaPane" aria-label="Question panel">
            <div className="panelHeader">
              <div>
                <h2>Interrupt Q&A</h2>
                <p>{state.status} / {state.questionCount} questions</p>
              </div>
            </div>

            <div className="suggestions" aria-label="Interruption suggestions">
              {interruptionSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => {
                    setQuestion("");
                    void submitInterruption(suggestion);
                  }}
                >
                  {suggestion === "Stop reading" ? <Square size={13} /> : <FileText size={13} />}
                  <span>{suggestion}</span>
                </button>
              ))}
            </div>

            <div className="messages">
              {state.messages.map((message) => (
                <article className={`message ${message.role}`} key={message.id}>
                  <p>{message.content}</p>
                </article>
              ))}
            </div>

            <form className="questionForm" onSubmit={askQuestion}>
              <textarea
                aria-label="Ask a question"
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about anything already read, or type stop..."
                value={question}
              />
              <button className="sendButton" disabled={pending || !question.trim()} title="Ask question">
                <Send size={18} />
              </button>
            </form>
          </aside>
        </div>
      </section>
    </main>
  );
}

function getDocumentText(state: BookReaderState) {
  const legacyState = state as BookReaderState & { bookText?: string };
  return state.documentText ?? legacyState.bookText ?? "";
}

function classifyInterruption(text: string) {
  const normalized = text.toLowerCase().replace(/[^\w\s]/g, "").trim();

  if (/^(stop|stop reading|quit|end reading|that is enough)$/.test(normalized)) {
    return "stop";
  }

  if (
    /^(hold on|wait|pause|pause for a second|pause for a sec|give me a second|one second|hang on)$/.test(
      normalized,
    )
  ) {
    return "pause";
  }

  return "question";
}

function nextChunk(text: string, offset: number) {
  const remaining = text.slice(offset);
  if (!remaining) {
    return { text: "", startOffset: offset, endOffset: offset };
  }

  const target = remaining.slice(0, 700);
  const sentenceEnd = Math.max(
    target.lastIndexOf(". "),
    target.lastIndexOf("? "),
    target.lastIndexOf("! "),
  );
  const chunkLength = sentenceEnd > 180 ? sentenceEnd + 1 : target.length;
  const chunkText = remaining.slice(0, chunkLength).trim();

  return {
    text: chunkText,
    startOffset: offset,
    endOffset: offset + chunkText.length + leadingSpaceCount(remaining.slice(chunkText.length)),
  };
}

function chooseBestVoice(voices: SpeechSynthesisVoice[]) {
  const preferredNames = [
    "Microsoft Aria",
    "Microsoft Jenny",
    "Microsoft Guy",
    "Google US English",
    "Google UK English Female",
    "Samantha",
    "Alex",
  ];

  return (
    preferredNames
      .map((name) => voices.find((voice) => voice.name.includes(name)))
      .find(Boolean) ??
    voices.find((voice) => voice.lang.startsWith("en") && voice.localService === false) ??
    voices.find((voice) => voice.lang.startsWith("en")) ??
    voices[0]
  );
}

function leadingSpaceCount(text: string) {
  const match = text.match(/^\s+/);
  return match ? match[0].length : 0;
}

createRoot(document.getElementById("root")!).render(<App />);

function ensureRandomUUID() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return;
  }

  const createUuid = () => {
    const bytes = new Uint8Array(16);

    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = Math.floor(Math.random() * 256);
      }
    }

    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
      .slice(6, 8)
      .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
  };

  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: createUuid,
  });
}
