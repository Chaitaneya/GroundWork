import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { RenderTask, TextLayer } from "pdfjs-dist";
import { MinusIcon, PlusIcon } from "../components/icons";
import type { Source } from "./lib/citations";
import { boxesFor, loadPdfLibrary, type OpenPdf, type PdfPage } from "./lib/pdf";

export interface Target {
  source: Source;
  /** Changes on every click, so the same line can be marked twice. */
  id: number;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const MAX_PIXELS = 16_000_000; // Safari on a phone draws nothing above this

function PageView({ pdf, page, target }: { pdf: OpenPdf; page: PdfPage; target: Target | null }) {
  const holder = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const boxes = useMemo(() => (target ? boxesFor(page, target.source.ranges) : []), [page, target]);

  // Draw only the pages close to view. A 500-page book would fill memory otherwise.
  useEffect(() => {
    const el = holder.current!;
    const watcher = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: el.closest(".pdf-scroll"), rootMargin: "900px 0px" });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    const host = surface.current!;
    const text = words.current!;
    let gone = false;
    let task: RenderTask | null = null;
    let layer: TextLayer | null = null;
    let timer = 0;
    let drawn = 0;

    const draw = async () => {
      const width = host.clientWidth;
      if (gone || !width || Math.abs(width - drawn) < 2) return;
      drawn = width;
      task?.cancel();
      const [pdfjs, pdfPage] = await Promise.all([loadPdfLibrary(), pdf.doc.getPage(page.page)]);
      if (gone || drawn !== width) return;
      const wanted = (width / page.width) * Math.min(devicePixelRatio || 1, 2.5);
      const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (page.width * page.height)));
      const viewport = pdfPage.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `Page ${page.page}`);
      const mine = (task = pdfPage.render({ canvas, viewport }));
      try {
        await mine.promise;
      } catch {
        return; // cancelled by a resize or a scroll away
      }
      if (gone) return;
      // Swap in the finished drawing, so a resize never flashes white.
      const old = host.firstElementChild as HTMLCanvasElement | null;
      host.replaceChildren(canvas);
      if (old) old.width = old.height = 0;
      if (!layer) {
        layer = new pdfjs.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: text, viewport: pdfPage.getViewport({ scale: 1 }) });
        layer.render().catch(() => {});
      }
    };
    const resized = () => {
      text.style.setProperty("--total-scale-factor", String(host.clientWidth / page.width));
      clearTimeout(timer);
      timer = window.setTimeout(() => void draw(), drawn ? 140 : 0);
    };
    const size = new ResizeObserver(resized);
    size.observe(host);
    return () => {
      gone = true;
      clearTimeout(timer);
      size.disconnect();
      task?.cancel();
      layer?.cancel();
      const canvas = host.firstElementChild as HTMLCanvasElement | null;
      if (canvas) canvas.width = canvas.height = 0; // hand the memory back
      host.replaceChildren();
      text.replaceChildren();
    };
  }, [near, pdf, page]);

  return (
    <div ref={holder} data-page={page.page} className="page pdf-page" style={{ aspectRatio: `${page.width} / ${page.height}`, viewTransitionName: page.page === 1 ? "first-page" : undefined }}>
      <div ref={surface} className="absolute inset-0 overflow-hidden rounded-page [&>canvas]:h-full [&>canvas]:w-full" />
      {boxes.map((b, i) => (
        <span
          key={`${target!.id}-${i}`}
          className="stroke pdf-stroke"
          style={
            {
              left: `${b.left * 100}%`,
              top: `${b.top * 100}%`,
              width: `${b.width * 100}%`,
              height: `${b.height * 100}%`,
              fontSize: `${b.height * (page.height / page.width) * 100}cqw`,
              "--delay": `${i * 240}ms`,
            } as CSSProperties
          }
        />
      ))}
      <div ref={words} className="textLayer" />
    </div>
  );
}

interface Props {
  pdf: OpenPdf;
  target: Target | null;
  /** Every line the latest answer leans on, shown as ticks beside the pages. */
  evidence: Source[];
  onJump: (s: Source) => void;
  onAskAbout: (text: string) => void;
  /** The reader moved the document on their own. */
  onTouch: () => void;
  /** Top edge of whatever covers the document, or null. */
  coveredFrom: () => number | null;
  /** Say, once, that you can select text and ask about it. */
  tip?: boolean;
}

export default function PdfPane({ pdf, target, evidence, onJump, onAskAbout, onTouch, coveredFrom, tip }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(1);
  const [typed, setTyped] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [selection, setSelection] = useState<{ text: string; x: number; y: number } | null>(null);

  const pageEl = useCallback((n: number) => scroller.current?.querySelector<HTMLElement>(`[data-page="${n}"]`), []);

  // Go to the line an answer came from.
  useEffect(() => {
    const el = target && pageEl(target.source.page);
    const root = scroller.current;
    if (!el || !root) return;
    const box = boxesFor(pdf.pages[target.source.page - 1], target.source.ranges)[0];
    const frame = root.getBoundingClientRect();
    const visible = Math.min(frame.bottom, coveredFrom() ?? Infinity) - frame.top;
    // A line goes a third of the way down. A page with no line starts at its top.
    const top = box ? el.offsetTop + box.top * el.offsetHeight - visible * 0.36 : el.offsetTop - 12;
    const left = box ? el.offsetLeft + (box.left + box.width / 2) * el.offsetWidth - root.clientWidth / 2 : 0;
    // Glide to a nearby line. Jump to a far one, or a long PDF takes seconds.
    const far = Math.abs(top - root.scrollTop) > root.clientHeight * 2;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top, left, behavior: far || calm ? "auto" : "smooth" });
  }, [target, pdf, pageEl, coveredFrom]);

  // The page crossing the middle of the screen is the one you're on.
  useEffect(() => {
    const root = scroller.current!;
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(Number((e.target as HTMLElement).dataset.page));
      },
      { root, rootMargin: "-40% 0px -59% 0px" },
    );
    root.querySelectorAll("[data-page]").forEach((el) => watcher.observe(el));
    return () => watcher.disconnect();
  }, [pdf]);

  // Select text in the document to ask about it.
  useEffect(() => {
    let timer = 0;
    const read = () => {
      const picked = getSelection();
      const text = picked?.toString().replace(/\s+/g, " ").trim() ?? "";
      const inside = picked?.anchorNode && scroller.current?.contains(picked.anchorNode);
      if (!inside || text.length < 3 || !picked.rangeCount) return setSelection(null);
      const rects = picked.getRangeAt(0).getClientRects();
      const last = rects[rects.length - 1];
      if (last) setSelection({ text, x: Math.min(innerWidth - 90, Math.max(90, last.left + last.width / 2)), y: last.bottom + 10 });
    };
    const changed = () => {
      clearTimeout(timer);
      timer = window.setTimeout(read, 180);
    };
    document.addEventListener("selectionchange", changed);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", changed);
    };
  }, []);

  // Zoom around the middle of the view, so your place stays put.
  const zoomTo = useCallback((next: number) => {
    const root = scroller.current!;
    const middle = (root.scrollTop + root.clientHeight / 2) / root.scrollHeight;
    setZoom(next);
    requestAnimationFrame(() => {
      root.scrollTop = middle * root.scrollHeight - root.clientHeight / 2;
      root.scrollLeft = (root.scrollWidth - root.clientWidth) / 2;
    });
  }, []);
  const step = (by: 1 | -1) => zoomTo(by > 0 ? (ZOOMS.find((z) => z > zoom + 0.01) ?? 3) : (ZOOMS.findLast((z) => z < zoom - 0.01) ?? 0.5));

  // Pinch on a trackpad arrives as a wheel event with Ctrl held.
  const live = useRef(zoom);
  live.current = zoom;
  useEffect(() => {
    const root = scroller.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomTo(Math.min(3, Math.max(0.5, live.current * Math.exp(-e.deltaY / 160))));
    };
    root.addEventListener("wheel", wheel, { passive: false });
    return () => root.removeEventListener("wheel", wheel);
  }, [zoomTo]);

  function goTo(value: string) {
    setTyped(null);
    const n = Math.min(pdf.pages.length, Math.max(1, Math.round(Number(value))));
    const el = Number.isFinite(n) && pageEl(n);
    if (el) scroller.current!.scrollTo({ top: el.offsetTop - 12 });
  }

  // How far down the whole document each line sits.
  const ticks = useMemo(() => {
    const starts: number[] = [];
    let total = 0;
    for (const p of pdf.pages) {
      starts.push(total);
      total += p.height / p.width;
    }
    return evidence.flatMap((source) => {
      const p = pdf.pages[source.page - 1];
      const box = p && boxesFor(p, source.ranges)[0];
      return box ? [{ source, at: (starts[source.page - 1] + box.top * (p.height / p.width)) / total }] : [];
    });
  }, [evidence, pdf]);

  return (
    <div className="relative min-h-0 min-w-0">
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label={pdf.name}
        className="pdf-scroll"
        style={{ "--zoom": zoom } as CSSProperties}
        onWheel={onTouch}
        onPointerDown={onTouch}
        onScroll={() => selection && setSelection(null)}
      >
        {pdf.pages.map((page) => (
          <PageView key={page.page} pdf={pdf} page={page} target={target?.source.page === page.page ? target : null} />
        ))}
      </div>

      {ticks.length > 0 && pdf.pages.length > 1 && (
        <div className="absolute inset-y-4 right-3 w-3 max-lg:hidden" aria-hidden="true">
          {ticks.map(({ source, at }, i) => (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              onClick={() => onJump(source)}
              title={`p. ${source.page}`}
              className="rise absolute right-0 h-[7px] w-3 rounded-[2px] bg-marker shadow-[0_0_0_1px_rgb(14_17_22/0.55)] transition-transform duration-200 after:absolute after:-inset-1.5 hover:scale-125"
              style={{ top: `${at * 100}%`, "--delay": `${300 + i * 80}ms` } as CSSProperties}
            />
          ))}
        </div>
      )}

      <p className="material absolute top-2 right-4 z-10 rounded-full px-2.5 py-1 text-note font-semibold text-ink lg:hidden" aria-hidden="true">
        {current} <span className="font-medium text-quiet">of {pdf.pages.length}</span>
      </p>
      <div className="material absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center rounded-full p-1 text-ui font-medium text-ink max-lg:hidden">
        <button type="button" onClick={() => step(-1)} disabled={zoom <= 0.5} className="btn-icon !h-9 !w-9" aria-label="Zoom out">
          <MinusIcon />
        </button>
        <button type="button" onClick={() => zoomTo(1)} className="h-9 w-14 rounded-full text-note font-semibold" title="Fit to width">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={() => step(1)} disabled={zoom >= 3} className="btn-icon !h-9 !w-9" aria-label="Zoom in">
          <PlusIcon className="h-4 w-4" />
        </button>
        <span className="mx-1.5 h-4 w-px bg-line" />
        <label className="flex items-center gap-1 pr-4 pl-2">
          <span className="sr-only">Page</span>
          <input
            inputMode="numeric"
            value={typed ?? current}
            onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => typed !== null && goTo(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="w-[var(--w)] rounded bg-transparent text-right font-semibold outline-none focus:bg-well"
            style={{ "--w": `${String(pdf.pages.length).length + 0.6}ch` } as CSSProperties}
          />
          <span className="text-quiet">of {pdf.pages.length}</span>
        </label>
      </div>

      {tip && !selection && (
        <p role="status" className="tip material pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-2 text-note font-medium whitespace-nowrap text-ink max-lg:top-2 lg:bottom-19">
          Select any text to ask about it
        </p>
      )}

      {selection && (
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            onAskAbout(selection.text);
            getSelection()?.removeAllRanges();
            setSelection(null);
          }}
          className="btn btn-sm rise fixed z-40 -translate-x-1/2 bg-[#0e1116] text-white shadow-[var(--shadow-float)]"
          style={{ left: selection.x, top: selection.y }}
        >
          Ask about this
        </button>
      )}
    </div>
  );
}
