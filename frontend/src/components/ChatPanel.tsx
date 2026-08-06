import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type SourceType } from "../api";
import { locatorLabel, youtubeId, youtubeWatchUrl } from "../format";
import { SendIcon } from "./icons";

export interface ChatSourceLike {
  page_number: number;
  snippet: string;
  source_type: SourceType;
  source_url?: string | null;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ChatSourceLike[];
}

interface ChatPanelProps {
  title: string;
  subtitle: string;
  placeholder: string;
  emptyHint: string;
  thinkingText: string;
  onSend: (
    question: string,
    history: { role: "user" | "assistant"; content: string }[],
  ) => Promise<{ answer: string; sources: ChatSourceLike[] }>;
  /** When set (a single video document), citation chips seek this player
   *  in place instead of linking out to YouTube. */
  onVideoSeek?: (seconds: number) => void;
  className?: string;
}

/** A citation chip: a page for files, a timestamp for video — clickable
 *  either way (seek the embedded player if one's given, else open YouTube). */
function SourceChip({ source, onVideoSeek }: { source: ChatSourceLike; onVideoSeek?: (s: number) => void }) {
  const label = locatorLabel(source.source_type, source.page_number);
  const chipClass =
    "rounded-full border border-blue/30 bg-blue/10 px-2 py-0.5 text-[11px] text-blue transition hover:bg-blue/20";

  if (source.source_type === "youtube") {
    if (onVideoSeek) {
      return (
        <button type="button" onClick={() => onVideoSeek(source.page_number)} title={source.snippet} className={chipClass}>
          {label}
        </button>
      );
    }
    const videoId = youtubeId(source.source_url ?? null);
    if (videoId) {
      return (
        <a
          href={youtubeWatchUrl(videoId, source.page_number)}
          target="_blank"
          rel="noreferrer"
          title={source.snippet}
          className={chipClass}
        >
          {label}
        </a>
      );
    }
  }
  return (
    <span title={source.snippet} className={`cursor-help ${chipClass}`}>
      {label}
    </span>
  );
}

/** A grounded Q&A chat panel: message list, source-cited chips, input.
 *  Shared by document chat (one source) and topic chat (every source). */
export default function ChatPanel({
  title,
  subtitle,
  placeholder,
  emptyHint,
  thinkingText,
  onSend,
  onVideoSeek,
  className = "",
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const question = input.trim();
    if (!question || thinking) return;
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setInput("");
    setThinking(true);
    try {
      const reply = await onSend(question, history);
      setMessages((prev) => [...prev, { role: "assistant", content: reply.answer, sources: reply.sources }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: err instanceof ApiError ? err.message : "Something went wrong — try again." },
      ]);
    } finally {
      setThinking(false);
    }
  }

  return (
    <section className={`card flex min-h-0 flex-col overflow-hidden !rounded-2xl ${className}`}>
      <div className="border-b border-edge px-4 py-2.5">
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-dust/80">{subtitle}</p>
      </div>

      <div ref={scrollRef} className="min-h-40 flex-1 space-y-3 overflow-y-auto p-4">
        {messages.length === 0 && !thinking && <p className="text-sm text-dust/80">{emptyHint}</p>}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                m.role === "user" ? "bg-card text-ink" : "border border-edge bg-lamp text-chalk"
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.sources && m.sources.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.sources.map((s, j) => (
                    <SourceChip key={j} source={s} onVideoSeek={onVideoSeek} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {thinking && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-edge bg-lamp px-3.5 py-2 text-sm text-dust">{thinkingText}</div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-edge p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          maxLength={2000}
          className="min-w-0 flex-1 rounded-xl border border-edge bg-lamp px-3 py-2 text-sm text-ink placeholder:text-dust/80 focus:border-blue/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={thinking || !input.trim()}
          className="rounded-xl bg-blue px-3.5 text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-bluedark active:scale-90 active:duration-75 active:ease-[var(--ease-press)] disabled:opacity-40"
          title="Send"
        >
          <SendIcon />
        </button>
      </form>
    </section>
  );
}
