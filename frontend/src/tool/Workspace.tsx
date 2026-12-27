import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../brand";
import { ArrowLeftIcon, PlusIcon, UserIcon } from "../components/icons";
import AskPane from "./AskPane";
import Panel, { type PanelHandle } from "./Panel";
import PdfPane, { type Target } from "./PdfPane";
import SignIn from "./SignIn";
import Split from "./Split";
import StudyPane from "./StudyPane";
import { QuoteChecker, type Source } from "./lib/citations";
import { freeLeft as countFree } from "./lib/free";
import { forgetConnection, isRemembered, saveConnection } from "./lib/keys";
import type { OpenPdf } from "./lib/pdf";
import { connectTo, listModels, providerById, type Connection } from "./lib/providers";
import { PdfIndex } from "./lib/search";
import type { Mode } from "./pages";
import { MODES, ToolTabs } from "./Tabs";

export interface WorkspaceProps {
  pdf: OpenPdf;
  /** The tab picked on the start page. */
  startMode: Mode;
  connection: Connection | null;
  onConnection: (c: Connection | null) => void;
  onBack: () => void;
  onNew: () => void;
}

const NONE: Source[] = [];

export default function Workspace({ pdf, startMode, connection, onConnection, onBack, onNew }: WorkspaceProps) {
  const [mode, setMode] = useState<Mode>(startMode);
  const [target, setTarget] = useState<Target | null>(null);
  const [evidence, setEvidence] = useState<Partial<Record<Mode, Source[]>>>({});
  const [free, setFree] = useState(countFree);
  const [keyBox, setKeyBox] = useState<{ open: boolean; reason?: string }>({ open: false });
  const [about, setAbout] = useState<string | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const panel = useRef<PanelHandle>(null);
  const jumps = useRef(0);
  const touched = useRef(false);

  const index = useMemo(() => new PdfIndex(pdf.pages), [pdf]);
  const checker = useMemo(() => new QuoteChecker(pdf.pages), [pdf]);

  useEffect(() => setMode(startMode), [startMode]);

  // A key saved by an older version of this page has no backup models yet.
  useEffect(() => {
    if (!connection || connection.backups) return;
    const { provider: id, key, model } = connection;
    listModels(id, key).then(
      (models) => {
        if (!models.length) return;
        const next = connectTo(id, key, models, models.some((m) => m.id === model) ? model : undefined);
        saveConnection(next, isRemembered());
        onConnection(next);
      },
      () => {}, // the next question will say what's wrong
    );
  }, [connection, onConnection]);

  // On a phone, start with the answers half open: the document stays in view.
  useEffect(() => panel.current?.show("half"), []);

  const peeking = useRef(false); // you left a full panel to look at the page
  const jump = useCallback((source: Source) => {
    if (panel.current?.at() === "full") peeking.current = true;
    panel.current?.show("half");
    setTarget({ source, id: ++jumps.current });
  }, []);
  /** An answer found its line. Show it, unless you're busy reading elsewhere. */
  const arrive = useCallback((source: Source) => {
    if (!touched.current) setTarget({ source, id: ++jumps.current });
  }, []);
  const asking = useCallback(() => void (touched.current = false), []);
  const needKey = useCallback((reason?: string) => setKeyBox({ open: true, reason }), []);
  const keyEnded = useCallback(
    (reason: string) => {
      forgetConnection();
      onConnection(null);
      setKeyBox({ open: true, reason });
    },
    [onConnection],
  );
  const pick = (next: Mode) => {
    setMode(next);
    panel.current?.raise();
  };
  const coveredFrom = useCallback(() => panel.current?.edge() ?? null, []);
  const provider = connection && providerById(connection.provider);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="topbar">
        <button type="button" onClick={onBack} className="-ml-3 flex h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-ink hover:bg-well" aria-label="Back to the start page">
          <ArrowLeftIcon className="h-5 w-5" />
          <Icon className="max-sm:hidden" />
        </button>
        <h1 className="-ml-1 min-w-0 flex-1 truncate text-ui font-semibold" title={pdf.name}>
          {pdf.name}
        </h1>
        <button type="button" onClick={onNew} className="btn btn-sm btn-quiet">
          <PlusIcon className="-ml-1 h-4 w-4 max-sm:hidden" />
          New PDF
        </button>
        {provider ? (
          <button type="button" onClick={() => setKeyBox({ open: true })} className="btn btn-sm btn-quiet relative max-sm:!w-9 max-sm:!px-0">
            <UserIcon className="h-4.5 w-4.5 sm:hidden" />
            <span className="h-2 w-2 rounded-full bg-good max-sm:absolute max-sm:right-1.5 max-sm:bottom-1.5 max-sm:ring-2 max-sm:ring-sheet" aria-hidden="true" />
            <span className="max-sm:sr-only">{provider.name.replace(/ \(.*/, "")}</span>
          </button>
        ) : (
          <button type="button" onClick={() => setKeyBox({ open: true })} className="btn btn-sm btn-quiet">
            Sign in
          </button>
        )}
      </header>

      <Split>
        <PdfPane
          pdf={pdf}
          target={target}
          evidence={evidence[mode] ?? NONE}
          onJump={jump}
          onAskAbout={(text) => {
            setAbout(text);
            setMode("ask");
            panel.current?.show("half");
          }}
          onTouch={() => (touched.current = true)}
          coveredFrom={coveredFrom}
        />
        <Panel ref={panel} label="Answers" tabs={<ToolTabs mode={mode} onChange={pick} />} foot={<div ref={setFoot} />}>
          {/* Hidden, not removed: a running job or a chat survives a tab switch. */}
          {MODES.map((id) => (
            <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={mode !== id} className="min-h-full">
              {id === "ask" ? (
                <AskPane
                  active={mode === "ask"}
                  foot={foot}
                  index={index}
                  silent={pdf.silent}
                  checker={checker}
                  connection={connection}
                  freeLeft={free}
                  about={about}
                  current={target?.source ?? null}
                  onAbout={setAbout}
                  onAsk={asking}
                  onFreeUsed={() => setFree(countFree())}
                  onNeedKey={needKey}
                  onKeyEnded={keyEnded}
                  onJump={jump}
                  onArrive={arrive}
                  onEvidence={(found) => setEvidence((all) => ({ ...all, [id]: found }))}
                />
              ) : (
                <StudyPane
                  kind={id}
                  index={index}
                  silent={pdf.silent}
                  checker={checker}
                  pdfName={pdf.name}
                  connection={connection}
                  freeLeft={free}
                  current={target?.source ?? null}
                  onStart={() => {
                    asking();
                    // Cards and quizzes want the whole phone. A summary leaves the page in view.
                    if (id !== "summary") panel.current?.show("full");
                  }}
                  onNext={() => {
                    if (peeking.current) panel.current?.show("full");
                    peeking.current = false;
                  }}
                  onFreeUsed={() => setFree(countFree())}
                  onNeedKey={needKey}
                  onKeyEnded={keyEnded}
                  onJump={jump}
                  onEvidence={(found) => setEvidence((all) => ({ ...all, [id]: found }))}
                />
              )}
            </div>
          ))}
        </Panel>
      </Split>

      <SignIn open={keyBox.open} reason={keyBox.reason} connection={connection} onChange={onConnection} onClose={() => setKeyBox({ open: false })} />
    </div>
  );
}
