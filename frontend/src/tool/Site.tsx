import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { Logo } from "../brand";
import { FileIcon, PlusIcon } from "../components/icons";
import AnswerText from "./AnswerText";
import Deck from "./Deck";
import DropLayer, { type ReadingState } from "./DropLayer";
import type { Source } from "./lib/citations";
import { loadPdfLibrary, openPdf, type OpenPdf } from "./lib/pdf";
import { reduce } from "./lib/text";
import Panel, { type PanelHandle } from "./Panel";
import Quiz from "./Quiz";
import { PAGES, type PageInfo } from "./content";
import { REPO_URL } from "./content/parts";
import { useNewestOnTop } from "./newest";
import { PageTabs } from "./Tabs";
import type { WorkspaceProps } from "./Workspace";

const loadWorkspace = () => import("./Workspace");

/** Fetch the heavy parts while the visitor is still choosing a file. */
function warmUp() {
  void loadPdfLibrary().catch(() => {});
  void loadWorkspace().catch(() => {});
}

const known = (page: number, quote: string): Source => ({ page, quote, ranges: [], found: true, exact: true });
/** The answers about this site are written by us and checked by a test, so
 *  nothing is left to check here. */
const TRUST = { check: known };

/** Mark a line on this page, the way a quote gets marked in a PDF. */
function markLine({ page, quote }: { page: number; quote: string }, panelEdge: number | null) {
  const wanted = reduce(quote).text;
  const groups = new Map<string, HTMLElement[]>();
  for (const el of document.querySelectorAll<HTMLElement>(`[data-page="${page}"] [data-line]`)) {
    groups.set(el.dataset.line!, [...(groups.get(el.dataset.line!) ?? []), el]);
  }
  const hit = [...groups.values()].find((els) => reduce(els.map((el) => el.textContent).join(" ")).text.includes(wanted));
  if (!hit) return;
  for (const el of document.querySelectorAll(".line.on")) el.classList.remove("on");

  // Bring it into the part of the screen the panel doesn't cover.
  const top = 64;
  const bottom = panelEdge ?? innerHeight;
  const box = hit[0].getBoundingClientRect();
  const visible = box.top > top + 24 && box.bottom < bottom - 40;
  if (!visible) {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollTo({ top: scrollY + box.top - top - (bottom - top) * 0.36, behavior: calm ? "auto" : "smooth" });
  }
  void hit[0].offsetWidth; // so marking the same line twice draws it twice
  hit.forEach((el, i) => {
    el.style.transitionDelay = `${(visible ? 0 : 320) + i * 260}ms`;
    el.classList.add("on");
  });
}

export default function Site({ info }: { info: PageInfo }) {
  const [open, setOpen] = useState<{ pdf: OpenPdf; Workspace: ComponentType<WorkspaceProps> } | null>(null);
  const [reading, setReading] = useState<ReadingState | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<PanelHandle>(null);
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
      const swap = () =>
        flushSync(() => {
          setReading(null);
          setOpen((old) => {
            void old?.pdf.doc.loadingTask.destroy();
            return { pdf, Workspace };
          });
        });
      // The page you were on becomes the document you opened.
      if (document.startViewTransition) {
        const change = document.startViewTransition(swap);
        change.ready.catch(() => {}); // the browser may skip the animation
        await change.updateCallbackDone;
      } else swap();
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
    warmUp();
    try {
      const res = await fetch("/sample.pdf");
      if (!res.ok) throw new Error();
      await openFile(new File([await res.blob()], "How bread rises.pdf", { type: "application/pdf" }));
    } catch {
      setError("The sample didn’t load. Check your connection and try again.");
    }
  }, [openFile]);

  useEffect(() => {
    setSignedIn(localStorage.getItem("groundwork_token") !== null);
    // Someone quick may have picked a file before this code arrived.
    void openFile(input.current?.files?.[0]);
  }, [openFile]);

  // Installed on a computer, GroundWork can be the app that opens a PDF.
  useEffect(() => {
    window.launchQueue?.setConsumer(async ({ files }) => {
      if (files[0]) void openFile(await files[0].getFile());
    });
  }, [openFile]);

  // Drop a file anywhere, not only on a box.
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

  // Drawings play when you reach them.
  useEffect(() => {
    if (open) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("seen");
          watcher.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -16% 0px" },
    );
    document.querySelectorAll("[data-reveal]").forEach((el) => watcher.observe(el));
    return () => watcher.disconnect();
  }, [open]);

  const jump = useCallback((source: { page: number; quote: string }) => {
    panel.current?.show("half");
    markLine(source, panel.current?.edge() ?? null);
  }, []);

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
  const alert = error && (
    <p role="alert" className="material fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto flex w-fit max-w-lg items-center gap-3 rounded-box py-3 pr-2 pl-4 text-ui text-ink">
      {error}
      <button type="button" onClick={() => setError("")} className="btn btn-sm btn-quiet">
        OK
      </button>
    </p>
  );

  if (open) {
    return (
      <>
        {picker}
        <open.Workspace
          key={open.pdf.id}
          pdf={open.pdf}
          startMode={info.mode ?? "ask"}
          onOpenAnother={() => {
            warmUp();
            input.current?.click();
          }}
        />
        <DropLayer over={over} reading={reading} />
        {alert}
      </>
    );
  }

  return (
    <div
      onPointerOver={(e) => (e.target as Element).closest?.("[data-open], [data-sample]") && warmUp()}
      onClick={(e) => {
        const link = (e.target as Element).closest?.("[data-sample]");
        if (!link || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        void openSample();
      }}
    >
      <header className="topbar mx-auto max-w-[96rem]">
        <a href="/" aria-label="GroundWork, home" className="flex rounded-lg transition-transform duration-300 ease-quick active:scale-95">
          <Logo />
        </a>
        <nav aria-label="More" className="ml-auto flex items-center gap-1 text-ui font-medium">
          <a href="/free-ai-key" aria-current={info.path === "/free-ai-key" ? "page" : undefined} className="rounded-full px-3.5 py-2 text-quiet transition-colors hover:text-ink aria-[current]:text-ink max-sm:hidden">
            Free AI keys
          </a>
          <a href={signedIn ? "/dashboard" : "/login"} className="rounded-full px-3.5 py-2 text-quiet transition-colors hover:text-ink">
            {signedIn ? "My library" : "Sign in"}
          </a>
        </nav>
      </header>
      {picker}

      <div className="mx-auto grid max-w-[96rem] gap-3 px-2 sm:px-3 lg:grid-cols-[minmax(0,1fr)_clamp(23rem,31vw,28rem)]">
        <div className="min-w-0">
          <main className="space-y-3">{info.sheets}</main>
          <Footer />
        </div>
        <Demo ref={panel} info={info} onAsk={() => panel.current?.show("half")} onJump={jump} />
      </div>

      <DropLayer over={over} reading={reading} />
      {alert}
    </div>
  );
}

/** The panel on the public pages. It runs on the page itself, so visitors
 *  learn how answers link to lines before they open a file. */
function Demo({ ref, info, onAsk, onJump }: { ref: React.Ref<PanelHandle>; info: PageInfo; onAsk: () => void; onJump: (s: { page: number; quote: string }) => void }) {
  const asks = info.asks ?? [];
  const [thread, setThread] = useState<number[]>(asks.length ? [0] : []);
  const [current, setCurrent] = useState<{ page: number; quote: string } | null>(null);
  const timer = useRef(0);
  const asked = useRef(false); // the first answer is there when you arrive
  const newest = useNewestOnTop(thread.join(), thread.length < 2);
  useEffect(() => () => clearTimeout(timer.current), []);

  const jump = (s: { page: number; quote: string }) => {
    setCurrent(s);
    onJump(s);
  };

  function ask(i: number) {
    const first = /\[\[p(\d+)\|([^\]]*)\]\]/.exec(asks[i].a)!;
    // Let the words up to the first page link arrive, then go to the line.
    const words = asks[i].a.slice(0, first.index).trim().split(/\s+/).length;
    onAsk();
    asked.current = true;
    setThread([...thread.filter((n) => n !== i), i]);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => jump({ page: Number(first[1]), quote: first[2] }), words * 26 + 160);
  }

  const choose = (
    <label htmlFor="pdf-file" data-open className="btn btn-primary btn-lg w-full max-lg:hidden">
      <FileIcon className="-ml-1 h-5 w-5" />
      {info.mode === "summary" ? "Summarize your own PDF" : info.mode === "cards" ? "Make cards from your PDF" : info.mode === "quiz" ? "Make a quiz from your PDF" : "Ask your own PDF"}
    </label>
  );

  return (
    <Panel
      ref={ref}
      label="Try it on this page"
      tabs={<PageTabs mode={info.mode} />}
      foot={
        asks.length > 0 ? (
          <div className="lg:px-5 lg:pt-3 lg:pb-5">
            <p className="mb-2.5 hidden text-note text-quiet lg:block">Ask this page</p>
            <div className="flex items-center gap-2 max-lg:pb-3 max-lg:pl-3">
              <div className="no-scrollbar flex gap-2 max-lg:min-w-0 max-lg:flex-1 max-lg:overflow-x-auto max-lg:py-0.5 max-lg:pr-6 max-lg:[mask-image:linear-gradient(90deg,#000_calc(100%-1.75rem),transparent)] lg:flex-wrap">
                {asks.map((a, i) => (
                  <button key={a.q} type="button" onClick={() => ask(i)} aria-pressed={thread.at(-1) === i} className="ask max-lg:min-h-11 max-lg:whitespace-nowrap">
                    {a.q}
                  </button>
                ))}
              </div>
              <label htmlFor="pdf-file" data-open aria-label="Choose a PDF" className="btn btn-primary mr-3 w-11 !px-0 lg:hidden">
                <PlusIcon className="h-5 w-5" />
              </label>
            </div>
            <div className="mt-4 max-lg:hidden">{choose}</div>
          </div>
        ) : (
          <div className="px-3 pb-3 lg:px-5 lg:pt-3 lg:pb-5">
            <label htmlFor="pdf-file" data-open className="btn btn-primary w-full lg:hidden">
              Choose a PDF
            </label>
            {choose}
          </div>
        )
      }
    >
      <div className="flex min-h-full flex-col px-5 pt-1 pb-6 lg:pt-2">
        {thread.map((i, n) => {
          const isLast = n === thread.length - 1;
          return (
            <article key={i} ref={isLast ? newest.ref : undefined} className="shrink-0 pt-2.5 pb-6" style={isLast ? newest.style : undefined} aria-live="polite">
              <h2 className="text-heading font-semibold">{asks[i].q}</h2>
              <div className="mt-2.5">
                <AnswerText raw={asks[i].a} checker={TRUST} onJump={jump} current={current as Source | null} arrive={asked.current} />
              </div>
              {isLast && <HandWritten what="these answers" />}
            </article>
          );
        })}
        {info.summary && (
          <div className="pt-2.5">
            <h2 className="mb-3 text-heading font-semibold">This page, summarized</h2>
            <AnswerText raw={info.summary} checker={TRUST} onJump={jump} current={current as Source | null} />
            <HandWritten what="this summary" />
          </div>
        )}
        {info.cards && (
          <div className="pt-1">
            <Deck cards={info.cards.map((c) => ({ ...c, source: known(c.page, c.quote) }))} onJump={jump} title="Five cards from this page" />
            <HandWritten what="these cards" />
          </div>
        )}
        {info.quiz && (
          <div className="pt-2.5">
            <Quiz questions={info.quiz.map((q) => ({ ...q, source: known(q.page, q.quote) }))} onJump={jump} title="Three questions on this page" />
            <HandWritten what="this quiz" />
          </div>
        )}
      </div>
    </Panel>
  );
}

const HandWritten = ({ what }: { what: string }) => (
  <p className="mt-5 text-note text-quiet">We wrote {what} by hand. With your PDF, the AI writes and the code checks.</p>
);

function Footer() {
  return (
    <footer className="px-4 pt-12 pb-44 text-ui sm:px-6 lg:pb-14">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-8">
        <Logo />
        <nav aria-label="All pages" className="grid grid-cols-2 gap-x-10 gap-y-2.5 sm:grid-cols-4">
          {PAGES.map((p) => (
            <a key={p.path} href={p.path} className="text-quiet transition-colors hover:text-ink">
              {p.menu}
            </a>
          ))}
          <a href={REPO_URL} className="text-quiet transition-colors hover:text-ink">
            Source code
          </a>
        </nav>
      </div>
    </footer>
  );
}
