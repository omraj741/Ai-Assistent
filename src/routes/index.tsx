import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, AudioLines, Send } from "lucide-react";
import { askJarvis, speakJarvis, transcribeAudio } from "@/lib/jarvis.functions";
import { blobToBase64, startRecording, type Recorder } from "@/lib/recorder";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Jarvis — Voice AI Assistant" },
      {
        name: "description",
        content:
          "Talk to Jarvis, a futuristic voice assistant. Speak, get transcribed instantly, and hear replies in natural AI voice.",
      },
      { property: "og:title", content: "Jarvis — Voice AI Assistant" },
      {
        property: "og:description",
        content: "A sleek voice interface for talking with Jarvis, your AI assistant.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: JarvisPage,
});

type Message = { id: string; role: "user" | "jarvis"; text: string };
type Status = "idle" | "listening" | "transcribing" | "thinking" | "speaking";

const STATUS_LABEL: Record<Status, string> = {
  idle: "Standing by",
  listening: "Listening",
  transcribing: "Transcribing",
  thinking: "Processing",
  speaking: "Speaking",
};

function JarvisPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [draft, setDraft] = useState("");

  const recorderRef = useRef<Recorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const transcribe = useServerFn(transcribeAudio);
  const ask = useServerFn(askJarvis);
  const speak = useServerFn(speakJarvis);

  const busy = status === "transcribing" || status === "thinking";

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioRef.current?.pause();
    };
  }, []);

  const push = (role: Message["role"], text: string) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, role, text },
    ]);
  };

  const playReply = useCallback(
    async (text: string) => {
      try {
        setStatus("speaking");
        const { audioBase64 } = await speak({ data: { text } });
        const audio = new Audio(`data:audio/mpeg;base64,${audioBase64}`);
        audioRef.current = audio;
        audio.onended = () => setStatus("idle");
        await audio.play();
      } catch {
        setStatus("idle");
      }
    },
    [speak],
  );

  const send = useCallback(
    async (text: string) => {
      push("user", text);
      setStatus("thinking");
      try {
        const { reply } = await ask({ data: { message: text } });
        push("jarvis", reply);
        await playReply(reply);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Jarvis could not be reached.");
        setStatus("idle");
      }
    },
    [ask, playReply],
  );

  const beginListening = async () => {
    setError(null);
    audioRef.current?.pause();
    try {
      const recorder = await startRecording();
      recorderRef.current = recorder;
      setStatus("listening");
      const tick = () => {
        setLevel(recorder.getLevel());
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setError("Microphone access is needed to talk to Jarvis.");
    }
  };

  const endListening = async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setLevel(0);
    setStatus("transcribing");
    try {
      const blob = await recorder.stop();
      const audioBase64 = await blobToBase64(blob);
      const { text } = await transcribe({ data: { audioBase64, mimeType: "audio/wav" } });
      if (!text) {
        setError("I didn't catch that — try speaking a little longer.");
        setStatus("idle");
        return;
      }
      await send(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed.");
      setStatus("idle");
    }
  };

  const submitDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setError(null);
    await send(text);
  };

  const orbScale = status === "listening" ? 1 + level * 0.35 : status === "speaking" ? 1.08 : 1;

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 grid-backdrop" aria-hidden />
      <div className="pointer-events-none absolute inset-0 aura animate-drift" aria-hidden />

      <header className="relative z-10 flex items-center justify-between px-6 py-6 sm:px-10">
        <div className="flex items-center gap-3">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-full border border-primary/40">
            <span className="h-2.5 w-2.5 rounded-full bg-primary glow-shadow" />
          </span>
          <div className="leading-none">
            <h1 className="font-display text-lg font-semibold tracking-[0.28em] uppercase">
              Jarvis
            </h1>
            <p className="mt-1 font-mono text-[10px] tracking-[0.3em] text-muted-foreground uppercase">
              voice interface
            </p>
          </div>
        </div>
        <span className="flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 font-mono text-[10px] tracking-[0.22em] text-muted-foreground uppercase backdrop-blur">
          <span
            className={`h-1.5 w-1.5 rounded-full ${status === "idle" ? "bg-muted-foreground" : "bg-primary"}`}
          />
          {STATUS_LABEL[status]}
        </span>
      </header>

      <section className="relative z-10 flex flex-1 flex-col items-center px-4 pb-6 sm:px-6">
        <div className="relative mt-2 mb-6 flex h-40 w-40 items-center justify-center sm:h-48 sm:w-48">
          {(status === "listening" || status === "speaking") && (
            <>
              <span className="absolute inset-0 animate-pulse-ring rounded-full border border-primary/50" />
              <span
                className="absolute inset-0 animate-pulse-ring rounded-full border border-accent/40"
                style={{ animationDelay: "1.2s" }}
              />
            </>
          )}
          <div
            className="h-28 w-28 rounded-full orb-core glow-shadow transition-transform duration-150 sm:h-32 sm:w-32"
            style={{ transform: `scale(${orbScale})` }}
          />
          <div className="absolute inset-0 rounded-full border border-primary/20" />
        </div>

        <div
          ref={feedRef}
          className="flex w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto pb-4"
        >
          {messages.length === 0 && (
            <div className="animate-rise text-center">
              <p className="text-balance text-xl font-medium sm:text-2xl">
                Hold the mic and speak. I'll handle the rest.
              </p>
              <p className="mt-2 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                voice · transcription · reply
              </p>
            </div>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              className={`flex animate-rise ${message.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div className="max-w-[85%]">
                <span className="mb-1.5 block font-mono text-[10px] tracking-[0.24em] text-muted-foreground uppercase">
                  {message.role === "user" ? "You" : "Jarvis"}
                </span>
                {message.role === "user" ? (
                  <p className="rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground">
                    {message.text}
                  </p>
                ) : (
                  <div className="rounded-2xl rounded-tl-sm border border-border bg-card/40 px-4 py-2.5 text-sm leading-relaxed text-card-foreground backdrop-blur prose prose-invert max-w-none">
  <ReactMarkdown remarkPlugins={[remarkGfm]}>
    {message.text}
  </ReactMarkdown>
</div>
                )}
              </div>
            </div>
          ))}

          {busy && (
            <div className="flex animate-rise items-center gap-2 font-mono text-xs tracking-[0.2em] text-primary uppercase">
              <AudioLines className="h-3.5 w-3.5 animate-pulse" />
              {STATUS_LABEL[status]}…
            </div>
          )}
        </div>

        {error && (
          <p className="mb-3 max-w-2xl rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive-foreground">
            {error}
          </p>
        )}

        <div className="w-full max-w-2xl">
          <div className="mb-4 flex justify-center">
            <button
              type="button"
              disabled={busy}
              onPointerDown={beginListening}
              onPointerUp={endListening}
              onPointerLeave={() => recorderRef.current && endListening()}
              aria-label={status === "listening" ? "Stop recording" : "Hold to speak"}
              className="group relative flex h-16 w-16 items-center justify-center rounded-full border border-primary/40 bg-card/70 text-primary backdrop-blur transition-all hover:border-primary hover:glow-shadow disabled:opacity-40"
            >
              {status === "listening" ? (
                <Square className="h-5 w-5 fill-current" />
              ) : (
                <Mic className="h-6 w-6" />
              )}
            </button>
          </div>

          <form
            onSubmit={submitDraft}
            className="flex items-center gap-2 rounded-2xl border border-border bg-card/50 px-3 py-2 backdrop-blur"
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="…or type a message"
              className="flex-1 bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity disabled:opacity-30"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
          <p className="mt-3 pb-4 text-center font-mono text-[10px] tracking-[0.24em] text-muted-foreground uppercase">
            hold mic to talk
          </p>
        </div>
      </section>
    </main>
  );
}
