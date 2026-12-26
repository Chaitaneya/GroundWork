import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../brand";
import { KeyIcon, PlusIcon } from "../components/icons";
import AskPane from "./AskPane";
import KeyDialog from "./KeyDialog";
import Panel, { type PanelHandle } from "./Panel";
import PdfPane, { type Target } from "./PdfPane";
import Split from "./Split";
import StudyPane from "./StudyPane";
import { QuoteChecker, type Source } from "./lib/citations";
import { freeLeft as countFree } from "./lib/free";
import { isRemembered, loadConnection, saveConnection } from "./lib/keys";
import type { OpenPdf } from "./lib/pdf";
import { connectTo, listModels, providerById, type Connection } from "./lib/providers";
import { PdfIndex } from "./lib/search";
import type { Mode } from "./content/types";
import { TABS, ToolTabs } from "./Tabs";
import { spend, useTip } from "./tips";

export interface WorkspaceProps {
  pdf: OpenPdf;
  startMode: Mode;
  onOpenAnother: () => void;
}

const NONE: Source[] = [];

export default function Workspace({ pdf, startMode, onOpenAnother }: WorkspaceProps) {
  const [mode, setMode] = useState<Mode>(startMode);
  const [target, setTarget] = useState<Target | null>(null);
  const [evidence, setEvidence] = useState<Partial<Record<Mode, Source[]>>>({});
  const [connection, setConnection] = useState<Connection | null>(loadConnection);
  const [free, setFree] = useState(countFree);
  const [keyBox, setKeyBox] = useState<{ open: boolean; reason?: string }>({ open: false });
  const [about, setAbout] = useState<string | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [hasWork, setHasWork] = useState(false);
  const panel = useRef<PanelHandle>(null);
  const jumps = useRef(0);
  const touched = useRef(false);
  const [reading, setReading] = useState(false);
  const tip = useTip(reading ? "select" : null);

  const index = useMemo(() => new PdfIndex(pdf.pages), [pdf]);
  const checker = useMemo(() => new QuoteChecker(pdf.pages), [pdf]);

  useEffect(() => {
    document.title = `${pdf.name} | GroundWork`;
  }, [pdf]);

  // A key saved by an older version of this page has no backup models yet.
  useEffect(() => {
    if (!connection || connection.backups) return;
    const { provider: id, key, model } = connection;
    listModels(id, key).then(
      (models) => {
        if (!models.length) return;
        const next = connectTo(id, key, models, models.some((m) => m.id === model) ? model : undefined);
        saveConnection(next, isRemembered());
        setConnection(next);
      },
      () => {}, // the next question will say what's wrong
    );
  }, [connection]);

  // On a phone, start with the answers half open: the document stays in view.
  useEffect(() => panel.current?.show("half"), []);

  const jump = useCallback((source: Source) => {
    panel.current?.show("half");
    setTarget({ source, id: ++jumps.current });
  }, []);
  /** An answer found its line. Show it, unless you're busy reading elsewhere. */
  const arrive = useCallback((source: Source) => {
    if (!touched.current) setTarget({ source, id: ++jumps.current });
  }, []);
  const asking = useCallback(() => {
    touched.current = false;
    setHasWork(true);
  }, []);
  const needKey = useCallback((reason?: string) => setKeyBox({ open: true, reason }), []);
  const coveredFrom = useCallback(() => panel.current?.edge() ?? null, []);
  const provider = connection && providerById(connection.provider);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="topbar flat !gap-3 max-sm:!px-3">
        <a
          href="/"
          aria-label="GroundWork, start over"
          onClick={(e) => {
            if (hasWork && !confirm("Close this PDF? Your questions and answers go with it.")) e.preventDefault();
          }}
          className="flex transition-transform duration-300 ease-quick active:scale-95"
        >
          <Icon />
        </a>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-ui font-semibold" title={pdf.name}>
            {pdf.name}
          </h1>
          <p className="text-note text-quiet max-sm:hidden">
            {`${pdf.pages.length} ${pdf.pages.length === 1 ? "page" : "pages"}, on this device`}
          </p>
        </div>
        <button type="button" onClick={onOpenAnother} className="btn btn-sm btn-quiet max-sm:!w-9 max-sm:!px-0" aria-label="Open another PDF">
          <PlusIcon className="h-4 w-4 sm:-ml-1" />
          <span className="max-sm:hidden">Open another</span>
        </button>
        <button type="button" onClick={() => setKeyBox({ open: true })} className="btn btn-sm btn-quiet">
          {provider ? <span className="h-2 w-2 rounded-full bg-good" aria-hidden="true" /> : <KeyIcon className="-ml-0.5 h-4 w-4" />}
          {provider ? provider.name.replace(/ \(.*/, "") : "Add your key"}
        </button>
      </header>

      <Split>
        <PdfPane
          pdf={pdf}
          target={target}
          evidence={evidence[mode] ?? NONE}
          onJump={jump}
          onAskAbout={(text) => {
            spend("select");
            setReading(false);
            setAbout(text);
            setMode("ask");
            panel.current?.show("half");
          }}
          onTouch={() => {
            touched.current = true;
            if (hasWork) setReading(true);
          }}
          tip={tip === "select"}
          coveredFrom={coveredFrom}
        />
        <Panel ref={panel} label="Answers" tabs={<ToolTabs mode={mode} onChange={setMode} />} foot={<div ref={setFoot} />}>
          {/* Hidden, not removed: a running job or a chat survives a tab switch. */}
          {TABS.map((t) => (
            <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={mode !== t.id} className="min-h-full">
              {t.id === "ask" ? (
                <AskPane
                  active={mode === "ask"}
                  foot={foot}
                  index={index}
                  checker={checker}
                  connection={connection}
                  freeLeft={free}
                  about={about}
                  current={target?.source ?? null}
                  onAbout={setAbout}
                  onAsk={asking}
                  onFreeUsed={() => setFree(countFree())}
                  onNeedKey={needKey}
                  onJump={jump}
                  onArrive={arrive}
                  onStudy={() => setMode("cards")}
                  onEvidence={(found) => setEvidence((all) => ({ ...all, [t.id]: found }))}
                />
              ) : (
                <StudyPane
                  kind={t.id}
                  index={index}
                  checker={checker}
                  pdfName={pdf.name}
                  connection={connection}
                  current={target?.source ?? null}
                  onStart={asking}
                  onNeedKey={needKey}
                  onJump={jump}
                  onEvidence={(found) => setEvidence((all) => ({ ...all, [t.id]: found }))}
                />
              )}
            </div>
          ))}
        </Panel>
      </Split>

      <KeyDialog open={keyBox.open} reason={keyBox.reason} connection={connection} onChange={setConnection} onClose={() => setKeyBox({ open: false })} />
    </div>
  );
}
