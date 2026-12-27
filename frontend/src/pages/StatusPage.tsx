import { useEffect, useState } from "react";
import { fetchDbCheck, fetchHealth } from "../api";
import { Logo, Reading } from "../brand";
import { useTitle } from "../title";

type State = { ok: boolean; note: string } | null;

function Row({ name, state }: { name: string; state: State }) {
  return (
    <li className="flex items-center justify-between gap-6 py-5">
      <span className="font-semibold text-ink">{name}</span>
      {state ? (
        <span className="flex items-center gap-2.5 text-right text-ui">
          {state.note}
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${state.ok ? "bg-good" : "bg-bad"}`} aria-hidden="true" />
        </span>
      ) : (
        <Reading />
      )}
    </li>
  );
}

export default function StatusPage() {
  useTitle("Library status");
  const [server, setServer] = useState<State>(null);
  const [database, setDatabase] = useState<State>(null);
  useEffect(() => {
    fetchHealth().then(
      () => setServer({ ok: true, note: "Running" }),
      () => setServer({ ok: false, note: "Not answering" }),
    );
    fetchDbCheck().then(
      (db) => setDatabase({ ok: db.connected, note: db.connected ? "Connected" : "Not connected" }),
      () => setDatabase({ ok: false, note: "Unknown, the server isn’t answering" }),
    );
  }, []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-3 pb-24">
      <a href="/" aria-label="GroundWork, home" className="mb-6 w-fit">
        <Logo />
      </a>
      <div className="sheet px-7 py-4">
        <h1 className="pt-4 title">Library status</h1>
        <ul className="mt-3 divide-y divide-line" aria-live="polite">
          <Row name="Server" state={server} />
          <Row name="Database" state={database} />
        </ul>
      </div>
    </main>
  );
}
