import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Logo } from "../brand";
import { ArrowLeftIcon, UploadIcon } from "../components/icons";
import DropLayer from "./DropLayer";
import { count } from "./lib/count";
import { loadConnection } from "./lib/keys";
import { loadPdfLibrary, openPdf, type OpenPdf } from "./lib/pdf";
import { providerById, type Connection } from "./lib/providers";
import { device } from "./lib/store";
import { PAGES, type PageInfo } from "./pages";
import { Progress, type ReadingState } from "./Progress";
import Sign from "./Sign";
import { PageTabs } from "./Tabs";
import type { WorkspaceProps } from "./Workspace";

const REPO = "https://github.com/Chaitaneya/GroundWork";
const loadWorkspace = () => import("./Workspace");
const loadSignIn = () => import("./SignIn");
const SignIn = lazy(loadSignIn);

/** Fetch the heavy parts while the visitor is still choosing a file. */
function warmUp() {
  void loadPdfLibrary().catch(() => {});
  void loadWorkspace().catch(() => {});
}

/** Turns the start page into the open PDF, or back. The sheet you dropped it on
 *  becomes the first page. */
async function turn(change: () => void, atOnce = false) {
  const now = () => flushSync(change);
  if (atOnce || !document.startViewTransition) return now();
  const turning = document.startViewTransition(now);
  turning.ready.catch(() => {}); // the browser may skip the animation
  await turning.updateCallbackDone;
}

const SAMPLE = "How bread rises.pdf";

/** The site is one screen. Your PDF goes in, and the screen turns into the tool.
 *  An open PDF is one step in the browser's history, so Back leads to the start
 *  page, on a phone as well. The PDF and its answers wait there.
 *
 *  A page with an `article` is one you read. Guides have the same sheet on top. */
export default function Site({ info, article }: { info: PageInfo; article?: ReactNode }) {
  const [page, setPage] = useState(info);
  const [open, setOpen] = useState<{ pdf: OpenPdf; Workspace: ComponentType<WorkspaceProps> } | null>(null);
  const [away, setAway] = useState(false); // on the start page while a PDF waits
  const [reading, setReading] = useState<ReadingState | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [member, setMember] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [signIn, setSignIn] = useState<boolean | null>(null); // null until the first click
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);

  const openFile = useCallback(async (file: File | undefined) => {
    if (!file || busy.current) return;
    busy.current = true;
    setError("");
    setReading({ name: file.name, done: 0, total: 0 });
    try {
      const [pdf, { default: Workspace }] = await Promise.all([
        openPdf(file, (done, total) => setReading({ name: file.name, done, total })),
        loadWorkspace(),
      ]);
      await turn(() => {
        setReading(null);
        setAway(false);
        setOpen((old) => {
          void old?.pdf.doc.loadingTask.destroy();
          return { pdf, Workspace };
        });
      });
      count(file.name === SAMPLE ? "sample" : "pdf");
      if (!history.state?.pdf) history.pushState({ pdf: true }, "");
      scrollTo(0, 0);
    } catch (err) {
      setReading(null);
      setError((err as Error).message);
    } finally {
      busy.current = false;
      if (input.current) input.current.value = "";
    }
  }, []);

  const openSample = useCallback(async () => {
    if (busy.current) return;
    warmUp();
    setError("");
    setReading({ name: SAMPLE, done: 0, total: 0 });
    try {
      const res = await fetch("/sample.pdf");
      if (!res.ok) throw new Error();
      await openFile(new File([await res.blob()], SAMPLE, { type: "application/pdf" }));
    } catch {
      setReading(null);
      setError("The sample didn’t load. Check your connection and try again.");
    }
  }, [openFile]);

  // Signed in on another tab? Then you're signed in here too.
  useEffect(() => {
    const look = () => setConnection((mine) => mine ?? loadConnection());
    addEventListener("storage", look);
    return () => removeEventListener("storage", look);
  }, []);

  useEffect(() => {
    setMember(device.getItem("groundwork_token") !== null);
    setConnection(loadConnection());
    // Someone quick may have picked a file before this code arrived.
    void openFile(input.current?.files?.[0]);
  }, [openFile]);

  // Installed on a computer, GroundWork can be the app that opens a PDF.
  useEffect(() => {
    window.launchQueue?.setConsumer(async ({ files }) => {
      if (files[0]) void openFile(await files[0].getFile());
    });
  }, [openFile]);

  // Drop a file anywhere, not only on the sheet.
  useEffect(() => {
    const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const onOver = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      warmUp();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const onDrop = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      setOver(false);
      void openFile(e.dataTransfer!.files[0]);
    };
    addEventListener("dragover", onOver);
    addEventListener("dragleave", onLeave);
    addEventListener("drop", onDrop);
    return () => {
      removeEventListener("dragover", onOver);
      removeEventListener("dragleave", onLeave);
      removeEventListener("drop", onDrop);
    };
  }, [openFile]);

  // Back and Forward, from the browser, a swipe or our own arrow.
  useEffect(() => {
    const step = (e: PopStateEvent) => {
      const leave = !e.state?.pdf;
      const change = () => {
        setPage(PAGES.find((p) => p.path === location.pathname) ?? info);
        setAway(leave);
      };
      // A swipe on a phone has moved the page already.
      void turn(change, !open || away === leave || e.hasUAVisualTransition);
    };
    addEventListener("popstate", step);
    return () => removeEventListener("popstate", step);
  }, [info, open, away]);
  const resume = () => {
    history.pushState({ pdf: true }, "");
    void turn(() => setAway(false));
  };

  const inside = open !== null && !away;
  useEffect(() => {
    document.title = inside ? `${open.pdf.name} | GroundWork` : page.title;
  }, [inside, open, page]);

  // The four tools switch in place too.
  const pick = (next: PageInfo, e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (next.path === page.path) return;
    history.pushState(null, "", next.path);
    setError("");
    setPage(next);
  };

  const picker = (
    <input
      ref={input}
      id="pdf-file"
      type="file"
      accept="application/pdf,.pdf"
      aria-label="Choose a PDF"
      className="sr-only"
      onChange={(e) => void openFile(e.target.files?.[0])}
      onFocus={warmUp}
    />
  );

  // Hidden while you're away, not closed. Your questions and cards stay.
  const workspace = open && (
    <div hidden={away}>
      <open.Workspace
        key={open.pdf.id}
        pdf={open.pdf}
        startMode={page.mode ?? "ask"}
        connection={connection}
        onConnection={setConnection}
        onBack={() => history.back()}
        onNew={() => {
          warmUp();
          input.current?.click();
        }}
      />
    </div>
  );
  if (inside) {
    return (
      <>
        {workspace}
        {picker}
        <DropLayer over={over} reading={reading} />
        {error && (
          <p role="alert" className="material fixed inset-x-4 bottom-6 z-50 mx-auto flex w-fit max-w-lg items-center gap-3 rounded-box py-3 pr-3 pl-4 text-ui text-ink">
            {error}
            <button type="button" onClick={() => setError("")} className="btn btn-sm btn-quiet">
              OK
            </button>
          </p>
        )}
      </>
    );
  }

  const waiting = reading !== null || over;
  const signs = !waiting && !open && !article;

  // The paper that takes your PDF.
  const sheet = (
    <label htmlFor="pdf-file" className="pile" data-over={over || undefined} onPointerEnter={warmUp}>
      <span className="paper" />
      <span className="paper" />
      <span className={`paper text-ink ${signs ? "max-lg:pt-9 short:pt-0" : ""}`} style={{ viewTransitionName: "first-page" }}>
        {reading ? (
          <Progress reading={reading} />
        ) : over ? (
          <span className="text-title font-bold">Let go to open it</span>
        ) : (
          <>
            <span className="btn btn-primary btn-lg">
              <UploadIcon className="-ml-0.5 h-5 w-5" />
              Choose a PDF
            </span>
            {error ? (
              <span role="alert" className="max-w-sm text-ui text-bad">
                {error}
              </span>
            ) : (
              <span className="text-ui text-quiet pointer-coarse:hidden">or drop it here</span>
            )}
          </>
        )}
      </span>
    </label>
  );
  const under = open ? (
    <p className="mt-[clamp(1.375rem,3svh,1.75rem)] flex max-w-full items-baseline justify-center gap-1.5 text-ui text-quiet">
      <span className="shrink-0">Still open:</span>
      <button type="button" onClick={resume} className="link truncate">
        {open.pdf.name}
      </button>
    </p>
  ) : (
    <p className="mt-[clamp(1.375rem,3svh,1.75rem)] text-center text-ui text-quiet">
      No PDF with you?{" "}
      <a
        href="/sample.pdf"
        className="link"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          void openSample();
        }}
      >
        Try a sample
      </a>
    </p>
  );

  const paper = page.mode && (
    <>
      {picker}
      <div className="mt-9 flex h-44">{sheet}</div>
      {under}
    </>
  );

  return (
    <>
      {workspace}
      <div className="start">
        <header className="topbar bare">
          <a href="/" aria-label="GroundWork, home" className="flex">
            <Logo narrow={member || Boolean(connection)} />
          </a>
          <div className="relative ml-auto flex items-center gap-2">
            {member && (
              <a href="/dashboard" className="btn btn-sm btn-quiet">
                My library
              </a>
            )}
            <button type="button" onClick={() => setSignIn(true)} onPointerEnter={() => void loadSignIn()} onFocus={() => void loadSignIn()} className="btn btn-sm btn-quiet">
              {connection && <span className="h-2 w-2 rounded-full bg-good" aria-hidden="true" />}
              {connection ? providerById(connection.provider).name.replace(/ \(.*/, "") : "Sign in"}
            </button>
            {!connection && signs && <Sign to="signin" />}
          </div>
        </header>

        {article ? (
          <main className="mx-auto w-full max-w-[42rem] flex-1 px-4 pt-7 sm:px-5 pb-16 sm:pt-12">
            {page.checked && (
              <a href="/guides" className="mb-2 -ml-2 inline-flex h-9 items-center gap-1 rounded-lg px-2 text-ui font-medium text-quiet hover:text-ink">
                <ArrowLeftIcon className="h-4 w-4" />
                Guides
              </a>
            )}
            <h1 className="headline">{page.heading}</h1>
            <p className="mt-3 text-lead text-quiet">{page.line}</p>
            {!page.paperLast && paper}
            <article className="article">{article}</article>
            {page.paperLast && paper}
          </main>
        ) : (
          <main className="flex flex-1 flex-col items-center justify-center px-4 sm:px-5 pt-[clamp(1.75rem,4.6svh,3.5rem)] pb-3 text-center short:pt-1">
            <div key={page.path} className={page === info ? undefined : "rise"}>
              <h1 className="headline">{page.heading}</h1>
              <p className="mt-3 text-lead text-balance text-quiet short:mt-1">{page.line}</p>
            </div>
            <div className="relative mt-[clamp(1.375rem,3.6svh,2.125rem)] w-full max-w-[25rem] short:mt-3">
              <PageTabs mode={page.mode!} onPick={pick} />
              {signs && <Sign to="tools" />}
            </div>
            {picker}
            {/* The paper takes the height that is left, so the page fits without scrolling. */}
            <div className="mt-12 flex max-h-[21.5rem] min-h-40 w-full flex-1 justify-center lg:mt-[clamp(1.625rem,4.2svh,2.75rem)] short:mt-5 short:min-h-28">
              <div className="relative flex w-full max-w-[35rem]">
                {sheet}
                {signs && <Sign to="drop" />}
              </div>
            </div>
            {under}
          </main>
        )}

        <footer className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4 pt-3 sm:px-5 pb-4 text-center text-note text-quiet sm:justify-between sm:px-6">
          <p>Your file stays on your device. The AI reads its text.</p>
          <nav aria-label="More" className="flex gap-5 font-medium">
            <a href="/guides" className="hover:text-ink">
              Guides
            </a>
            <a href="/privacy" className="hover:text-ink">
              Privacy
            </a>
            <a href={REPO} className="hover:text-ink">
              GitHub
            </a>
          </nav>
        </footer>

        {signIn !== null && (
          <Suspense>
            <SignIn open={signIn} connection={connection} onChange={setConnection} onClose={() => setSignIn(false)} />
          </Suspense>
        )}
      </div>
    </>
  );
}
