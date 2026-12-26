import { useEffect, useRef, useState } from "react";
import { Icon, Reading } from "../brand";
import { finishConnect } from "./lib/openrouter";

/** The popup lands here after OpenRouter. It passes the key on and closes. */
export default function ConnectPage() {
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // the code works once
    started.current = true;
    const search = location.search;
    history.replaceState(null, "", location.pathname); // keep the code out of history
    finishConnect(search).then(
      () => {
        setMessage("You’re signed in. You can close this window.");
        setTimeout(() => window.close(), 400);
      },
      (err: Error) => {
        setMessage(err.message);
        setFailed(true);
      },
    );
  }, []);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center" role="status">
      <Icon size={52} />
      {message ? <p className="max-w-sm text-lead text-balance text-ink">{message}</p> : <Reading />}
      {failed && (
        <button type="button" onClick={() => window.close()} className="btn btn-quiet">
          Close this window
        </button>
      )}
    </main>
  );
}
