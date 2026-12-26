import { useEffect, useRef, useState } from "react";
import { useBackdrop } from "../components/backdrop";
import { XIcon } from "../components/icons";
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

export default function KeyDialog({ open, onClose, connection, onChange, reason }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const cancel = useRef<AbortController | null>(null);
  const [key, setKey] = useState("");
  const [chosen, setChosen] = useState<ProviderId | "">("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState<"" | "openrouter" | "key">("");
  const [error, setError] = useState("");
  const [models, setModels] = useState<Model[]>([]);
  const [today, setToday] = useState<{ left: number; of: number } | null>(null);

  useEffect(() => {
    if (open && !box.current?.open) {
      box.current?.showModal();
      box.current?.querySelector<HTMLElement>("[data-first]")?.focus();
      setRemember(isRemembered());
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
    saveConnection(next, remember);
    setModels(list);
    setKey("");
    setChosen("");
    onChange(next);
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

  return (
    <dialog ref={box} onClose={onClose} {...useBackdrop(onClose)} aria-labelledby="key-title" className="dialog">
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <h2 id="key-title" className="title !text-[1.5rem]">
            {connection ? `${providerById(connection.provider).name} is connected.` : "Keep going on your own key."}
          </h2>
          <button type="button" onClick={onClose} className="btn-icon -mt-1.5 -mr-2" aria-label="Close">
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {connection ? (
          <div className="mt-5 space-y-5">
            <label className="block text-ui font-medium text-ink">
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
            {(today || Boolean(connection.backups?.length)) && (
              <p className="text-ui">
                {today && `${today.left} of ${today.of} free requests left today. `}
                {Boolean(connection.backups?.length) && "If this model is full, another free one answers, and we tell you."}
              </p>
            )}
            <p className="text-ui">{isRemembered() ? "The key stays on this device until you remove it." : "The key goes away when you close this tab."}</p>
            {error && (
              <p role="alert" className="text-ui text-bad">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} data-first className="btn btn-primary">
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  forgetConnection();
                  setModels([]);
                  onChange(null);
                }}
                className="btn btn-quiet"
              >
                Remove key
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-2 text-ui">{reason ? `${reason} ` : ""}Free keys work, and your questions go straight to the AI company.</p>

            <button type="button" data-first onClick={() => void run("openrouter")} disabled={busy !== ""} className="btn btn-primary btn-lg mt-6 w-full">
              {busy === "openrouter" ? "Finish in the other window" : "Connect OpenRouter for free"}
            </button>
            <p className="mt-3 text-note text-quiet">
              Sign in there and approve. You get 50 requests a day and there’s no key to copy. Some free models may train on what you send, so skip this one for private files.
            </p>

            <form
              className="mt-6 border-t border-line pt-6"
              onSubmit={(e) => {
                e.preventDefault();
                void run("key");
              }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="ai-key" className="text-ui font-medium text-ink">
                  Or paste a key
                </label>
                <a href={providerById(provider && provider !== "ollama" ? provider : "groq").keyUrl} target="_blank" rel="noreferrer" className="link text-note">
                  Get a {provider && provider !== "ollama" ? `${providerById(provider).name} key` : "free Groq key"}
                </a>
              </div>
              <input
                id="ai-key"
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="From Groq, Gemini or OpenAI"
                className="field mt-2"
              />
              {typed && guess && <p className="mt-2 text-note text-quiet">That’s a {providerById(guess).name} key.</p>}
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
              {typed && (
                <div className="rise">
                  <label className="mt-4 flex w-fit items-center gap-2.5 text-ui text-ink">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-[1.125rem] w-[1.125rem] accent-ink" />
                    Remember it on this device
                  </label>
                  <button type="submit" disabled={busy !== "" || !provider} className="btn btn-primary mt-4 w-full">
                    {busy === "key" ? "Checking the key" : "Use this key"}
                  </button>
                </div>
              )}
              {error && (
                <p role="alert" className="mt-3 text-ui text-bad">
                  {error}
                </p>
              )}
            </form>
            {local && (
              <button type="button" onClick={() => void run("key", "ollama", "")} disabled={busy !== ""} className="btn btn-quiet mt-3 w-full">
                Use Ollama on this computer
              </button>
            )}
            <p className="mt-5 text-note text-quiet">Your key stays in this browser and goes only to the company it belongs to.</p>
          </>
        )}
      </div>
    </dialog>
  );
}
