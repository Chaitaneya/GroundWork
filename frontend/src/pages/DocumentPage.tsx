import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { chatWithDocument, fetchDocumentFile, getDocument, type ChatSource, type Document } from "../api";
import { Icon, Reading } from "../brand";
import ChatPanel from "../components/ChatPanel";
import { ArrowLeftIcon } from "../components/icons";
import { clearFind, readFind } from "../find";
import { locatorLabel, youtubeEmbedUrl, youtubeId } from "../format";
import Panel, { type PanelHandle } from "../tool/Panel";
import PdfPane, { type Target } from "../tool/PdfPane";
import Split from "../tool/Split";
import { QuoteChecker, type Source } from "../tool/lib/citations";
import { openPdf, type OpenPdf } from "../tool/lib/pdf";
import type { Range } from "../tool/lib/text";

const WORDS = {
  pdf: { title: "Ask this file.", hint: "Answers come from this file alone, with a link to each passage. You can also select text and ask about that.", box: "Ask about this file", waiting: "Reading the pages that match", starters: ["What is this file about?", "Explain the hardest idea here in simple words.", "What could an exam ask about this?"] },
  text: { title: "Ask this file.", hint: "Answers come from this file alone, with a link to each passage.", box: "Ask about this file", waiting: "Reading the parts that match", starters: ["What is this file about?", "Explain the hardest idea here in simple words."] },
  youtube: { title: "Ask this video.", hint: "Answers come from what was said in it. Tap a time to play that moment.", box: "Ask about this video", waiting: "Reading the transcript", starters: ["Summarize this lecture.", "What does the speaker say to remember?"] },
};

/** A text file, with the passage an answer came from marked in it. */
function TextPane({ text, target, name }: { text: string; target: Target | null; name: string }) {
  const first = useRef<HTMLElement>(null);
  useEffect(() => first.current?.scrollIntoView({ block: "center", behavior: "smooth" }), [target]);
  const parts: { text: string; marked: boolean }[] = [];
  let at = 0;
  for (const { start, end } of target?.source.ranges ?? []) {
    if (start < at) continue;
    parts.push({ text: text.slice(at, start), marked: false }, { text: text.slice(start, end), marked: true });
    at = end;
  }
  parts.push({ text: text.slice(at), marked: false });
  return (
    <div className="relative min-h-0 min-w-0">
      <div tabIndex={0} role="region" aria-label={name} className="absolute inset-0 overflow-y-auto overscroll-contain px-2 over:pb-[62dvh] beside:px-0">
        <div className="page mx-auto min-h-full max-w-[56rem] bg-sheet px-6 py-8 font-doc text-[1.0625rem] leading-[1.75] whitespace-pre-wrap text-ink [overflow-wrap:anywhere] sm:px-14 sm:py-12">
          {parts.map((p, i) =>
            p.marked ? (
              <mark key={`${target?.id}-${i}`} ref={i === 1 ? first : undefined} className="mark draw">
                {p.text}
              </mark>
            ) : (
              p.text
            ),
          )}
        </div>
      </div>
    </div>
  );
}

/** One file from the library, laid out like the open tool: the document on the
 *  left, answers on the right, and every source marked on its page. */
export default function DocumentPage() {
  const id = Number(useParams().documentId);
  const [params] = useSearchParams();
  // A page for files, a second for videos. A link with no number means the start.
  const asked = params.get("page");
  const at = asked === null || !Number.isFinite(Number(asked)) ? null : Number(asked);

  const [doc, setDoc] = useState<Document | null>(null);
  const [pdf, setPdf] = useState<OpenPdf | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [evidence, setEvidence] = useState<Source[]>([]);
  const [second, setSecond] = useState(at ?? 0);
  const [about, setAbout] = useState<string | null>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [wanted] = useState(() => (at === null ? null : readFind(id, at)));
  const panel = useRef<PanelHandle>(null);
  const jumps = useRef(0);

  useEffect(() => clearFind(), []);
  useEffect(() => panel.current?.show("half"), []);

  useEffect(() => {
    let gone = false;
    let opened: OpenPdf | null = null;
    const load = async () => {
      // Both at once. A video has no file, so that failure waits for the details.
      const file = fetchDocumentFile(id).catch((err: Error) => err);
      const found = await getDocument(id);
      if (gone) return;
      setDoc(found);
      document.title = `${found.title} | GroundWork`;
      if (found.source_type === "youtube") return;
      const got = await file;
      if (got instanceof Error) throw got;
      if (/\.pdf$/i.test(found.original_filename)) {
        opened = await openPdf(new File([got], found.title), () => {});
        if (gone) return void opened.doc.loadingTask.destroy();
        setPdf(opened);
      } else {
        const words = await got.text();
        if (!gone) setText(words);
      }
    };
    load().catch((err: Error) => !gone && setError(err.message));
    return () => {
      gone = true;
      void opened?.doc.loadingTask.destroy();
    };
  }, [id]);

  const pages = useMemo(() => pdf?.pages ?? (text === null ? null : [{ page: 1, text }]), [pdf, text]);
  const checker = useMemo(() => pages && new QuoteChecker(pages), [pages]);
  /** Find a passage in the document. If its words moved, show the page. */
  const find = useCallback(
    (page: number, quote: string | null): Source => {
      const source = quote && checker?.check(page, quote);
      return source && source.found ? source : { quote: "", page, ranges: [] as Range[], found: true, exact: true };
    },
    [checker],
  );
  const mark = useCallback((source: Source) => {
    panel.current?.show("half");
    setTarget({ source, id: ++jumps.current });
  }, []);

  // Arriving from a page link somewhere else in the library.
  useEffect(() => {
    if (checker && at !== null) mark(find(at, wanted));
  }, [checker, at, wanted, find, mark]);

  const show = (s: ChatSource) => (doc?.source_type === "youtube" ? setSecond(s.page_number) : mark(find(s.page_number, s.snippet)));
  const kind = doc?.source_type ?? "pdf";
  const video = kind === "youtube" ? youtubeId(doc?.source_url ?? null) : null;
  const words = WORDS[kind];

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="topbar flat !gap-3 max-sm:!px-3">
        <Link to="/dashboard" aria-label="GroundWork library" className="flex transition-transform duration-300 ease-quick active:scale-95 max-sm:hidden">
          <Icon />
        </Link>
        <Link to={doc ? `/topics/${doc.topic_id}` : "/subjects"} className="btn-icon sm:-ml-1" aria-label="Back to the topic" title="Back to the topic">
          <ArrowLeftIcon className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-ui font-semibold" title={doc?.title}>
            {doc?.title ?? "Opening"}
          </h1>
          {doc && (
            <p className="text-note text-quiet max-sm:hidden">
              {kind === "youtube" ? "YouTube video" : kind === "text" ? "Text file" : `${doc.page_count} ${doc.page_count === 1 ? "page" : "pages"}`}, in your library
            </p>
          )}
        </div>
      </header>

      <Split>
        {pdf ? (
          <PdfPane pdf={pdf} target={target} evidence={evidence} onJump={mark} onAskAbout={setAbout} onTouch={() => {}} coveredFrom={() => panel.current?.edge() ?? null} />
        ) : text !== null ? (
          <TextPane text={text} target={target} name={doc?.title ?? "Document"} />
        ) : video ? (
          <div className="flex min-h-0 min-w-0 flex-col px-2 beside:px-0">
            <iframe
              key={second}
              src={`${youtubeEmbedUrl(video, second)}`}
              title={doc?.title ?? "Video"}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
              allowFullScreen
              className="aspect-video w-full rounded-box bg-black shadow-[var(--shadow-page)]"
            />
          </div>
        ) : (
          <div className="flex min-h-0 items-center justify-center px-8 text-center over:pb-[50dvh]">
            {error ? (
              <p role="alert" className="max-w-sm text-body">{error}</p>
            ) : doc && kind === "youtube" ? (
              <p className="max-w-sm text-body">This link doesn’t name a video we can play. You can still ask about what was said in it.</p>
            ) : (
              <Reading />
            )}
          </div>
        )}
        <Panel ref={panel} label="Answers" under={kind === "youtube" ? "video" : "file"} tabs={<p className="sr-only">{words.title}</p>} foot={<div ref={setFoot} />}>
          <ChatPanel
            title={words.title}
            hint={words.hint}
            starters={words.starters}
            placeholder={words.box}
            waiting={words.waiting}
            foot={foot}
            about={about}
            onAbout={setAbout}
            onSend={(question, history) => chatWithDocument(id, question, history)}
            onReply={(sources) => {
              if (kind === "youtube") return;
              const found = sources.map((s) => find(s.page_number, s.snippet));
              setEvidence(found.filter((s) => s.ranges.length > 0));
              if (found[0]) setTarget({ source: found[0], id: ++jumps.current });
            }}
            link={(s) => (
              <button type="button" onClick={() => show(s)} title={s.snippet} className="chip">
                {kind === "text" ? "this passage" : locatorLabel(s.source_type, s.page_number)}
              </button>
            )}
          />
        </Panel>
      </Split>
    </div>
  );
}
