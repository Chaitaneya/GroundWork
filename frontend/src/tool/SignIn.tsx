import { useEffect, useRef, useState } from "react";
import { useBackdrop } from "../components/backdrop";
import { XIcon } from "../components/icons";
import { count } from "./lib/count";
import { forgetConnection, isRemembered, saveConnection } from "./lib/keys";
import { connectOpenRouter } from "./lib/openrouter";
import { connectTo, detectProvider, freeLeftToday, listModels, providerById, providers, type Connection, type Model, type ProviderId } from "./lib/providers";

interface Props {
  open: boolean;
  onClose: () => void;
  connection: Connection | null;
  onChange: (c: Connection | null) => void;
  /** Why the box opened, when it wasn't the visitor's click. */
  reason?: string;
}

/** The one place to sign in. OpenRouter first, because it's free and takes one
 *  click. A key of your own second. The study library has its own accounts. */
export default function SignIn({ open, onClose, connection, onChange, reason }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const cancel = useRef<AbortController | null>(null);
  const [byKey, setByKey] = useState(false);
  const [key, setKey] = useState("");
  const [chosen, setChosen] = useState<ProviderId | "">("");
  const [stay, setStay] = useState(true);
  const [busy, setBusy] = useState<"" | "openrouter" | "key">("");
  const [error, setError] = useState("");
  const [models, setModels] = useState<Model[]>([]);
  const [today, setToday] = useState<{ left: number; of: number } | null>(null);

  useEffect(() => {
    if (open && !box.current?.open) {
      box.current?.showModal();
      box.current?.querySelector<HTMLElement>("[data-first]")?.focus();
      setError("");
    }
    if (!open) {
      cancel.current?.abort();
      box.current?.close();
    }
  }, [open]);

  // A key loaded from an earlier visit has no model list yet.
  useEffect(() => {
    if (!open || !connection || models.length) return;
    listModels(connection.provider, connection.key).then(setModels, (e: Error) => setError(e.message));
  }, [open, connection, models.length]);

  useEffect(() => {
    let here = true;
    setToday(null);
    if (open && connection) void freeLeftToday(connection).then((t) => here && setToday(t));
    return () => void (here = false);
  }, [open, connection]);

  const typed = key.trim();
  const guess = detectProvider(typed);
  const provider = guess ?? (chosen || null);
  const local = providers().find((p) => p.id === "ollama");

  async function connectWith(id: ProviderId, value: string) {
    const list = await listModels(id, value);
    if (!list.length) throw new Error(`${providerById(id).name} has no chat model for this key.`);
    const next = connectTo(id, value, list);
    saveConnection(next, stay);
    setModels(list);
    setKey("");
    setChosen("");
    setByKey(false);
    onChange(next);
    count("signin");
    onClose();
  }

  async function run(kind: "openrouter" | "key", id = provider, value = typed) {
    setError("");
    setBusy(kind);
    cancel.current = new AbortController();
    try {
      if (kind === "openrouter") await connectWith("openrouter", await connectOpenRouter(cancel.current.signal));
      else if (id) await connectWith(id, value);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  const problem = error && (
    <p role="alert" className="mt-3 text-ui text-bad">
      {error}
    </p>
  );

  return (
    <dialog ref={box} onClose={onClose} {...useBackdrop(onClose)} aria-labelledby="signin-title" className="dialog">
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="signin-title" className="title !text-[1.5rem]">
            {connection ? providerById(connection.provider).name : "Sign in"}
          </h2>
          <button type="button" onClick={onClose} className="btn-icon -mt-1.5 -mr-2" aria-label="Close">
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {connection ? (
          <>
            {today && (
              <p className="mt-1 text-ui">
                {today.left} of {today.of} free questions left today.
              </p>
            )}
            <label className="mt-5 block text-ui font-medium text-ink">
              Model
              <select
                value={connection.model}
                onChange={(e) => {
                  const next = connectTo(connection.provider, connection.key, models, e.target.value);
                  saveConnection(next, isRemembered());
                  onChange(next);
                }}
                className="field mt-1.5"
              >
                {[...new Set([connection.model, ...models.map((m) => m.id)])].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            {Boolean(connection.backups?.length) && <p className="mt-2 text-note text-quiet">If it’s full, another free model answers.</p>}
            {problem}
            <div className="mt-6 flex gap-2">
              <button type="button" onClick={onClose} data-first className="btn btn-primary flex-1">
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  forgetConnection();
                  setModels([]);
                  onChange(null);
                  onClose();
                }}
                className="btn btn-quiet"
              >
                Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-1 text-ui">{reason ?? "Free, and you get 50 AI questions a day."}</p>
            <button type="button" data-first onClick={() => void run("openrouter")} disabled={busy !== ""} className="btn btn-primary btn-lg mt-5 w-full">
              {busy === "openrouter" ? "Finish in the other window" : "Continue with OpenRouter"}
            </button>

            {byKey ? (
              <form
                className="rise mt-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("key");
                }}
              >
                <label htmlFor="ai-key" className="text-ui font-medium text-ink">
                  Key from Groq, Gemini, OpenAI or DeepSeek
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input id="ai-key" type="password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste it here" className="field min-w-0 flex-1" />
                  <button type="submit" disabled={busy !== "" || !typed || !provider} className="btn btn-quiet">
                    {busy === "key" ? "Checking" : "Use it"}
                  </button>
                </div>
                {typed && !guess && (
                  <label className="rise mt-3 block text-ui font-medium text-ink">
                    Which company is it from?
                    <select value={chosen} onChange={(e) => setChosen(e.target.value as ProviderId)} className="field mt-1.5">
                      <option value="">Choose one</option>
                      {providers()
                        .filter((p) => p.id !== "ollama")
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-2 text-note">
                  <a href={providerById(provider && provider !== "ollama" ? provider : "groq").keyUrl} target="_blank" rel="noreferrer" className="link">
                    Get {provider && provider !== "ollama" ? `a ${providerById(provider).name} key` : "a free Groq key"}
                  </a>
                  {local && (
                    <button type="button" onClick={() => void run("key", "ollama", "")} disabled={busy !== ""} className="link">
                      Use Ollama on this computer
                    </button>
                  )}
                </p>
              </form>
            ) : (
              <button type="button" onClick={() => setByKey(true)} className="btn btn-quiet btn-lg mt-2.5 w-full">
                Use an AI key
              </button>
            )}
            {problem}

            <label className="mt-4 flex w-fit items-center gap-2.5 text-ui text-ink">
              <input type="checkbox" checked={stay} onChange={(e) => setStay(e.target.checked)} className="h-[1.125rem] w-[1.125rem] accent-brand" />
              Keep me signed in on this device
            </label>
            <p className="mt-3 text-note text-quiet">Some free models may learn from what you send, so keep private files out.</p>

            <div className="mt-5 flex items-center justify-between gap-4 border-t border-line pt-5">
              <p className="text-ui">
                <strong className="block font-semibold text-ink">Study library</strong>
                Save your PDFs and cards.
              </p>
              <a href="/login" className="btn btn-sm btn-quiet">
                Log in
              </a>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
