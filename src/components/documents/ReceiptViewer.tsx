import { useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  ImageOff,
  Maximize,
  Minus,
  Plus,
} from "lucide-react";
import type { LineWiseDocument } from "@/types/linewise";
import { useDocumentStrings } from "./strings";

export default function ReceiptViewer({ doc }: { doc: LineWiseDocument }) {
  const s = useDocumentStrings();
  const [zoom, setZoom] = useState(100);
  const [original, setOriginal] = useState(false);
  const [pageState, setPageState] = useState<{ docId: string; page: number }>({
    docId: doc.id,
    page: 1,
  });
  const [missing, setMissing] = useState<string[]>([]);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const pageCount = Math.max(1, doc.pageCount ?? 1);
  const currentPage =
    pageState.docId === doc.id ? Math.min(pageCount, Math.max(1, pageState.page)) : 1;
  const isPdf = doc.sourceContentType === "application/pdf";

  const pagedPreviewUrl = doc.previewUrl
    ? currentPage > 1
      ? `${doc.previewUrl}?page=${currentPage}`
      : doc.previewUrl
    : undefined;

  const sources = [pagedPreviewUrl, doc.originalUrl].map((url) =>
    url && !missing.includes(url) ? url : undefined,
  );
  const index = (original && sources[1]) || !sources[0] ? 1 : 0;
  const src = sources[index];
  const showingOriginalPdf = index === 1 && isPdf && Boolean(src);

  function reset() {
    setZoom(100);
    viewport.current?.scrollTo(0, 0);
  }

  function goToPage(nextPage: number) {
    const clamped = Math.min(pageCount, Math.max(1, nextPage));
    setPageState({ docId: doc.id, page: clamped });
    setOriginal(false);
    reset();
  }

  return <section className="lw-card min-w-0 overflow-hidden self-start lg:sticky lg:top-20">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b p-2.5">
      <div className="flex rounded-lg bg-muted p-0.5">
        {[s.rectified, isPdf ? "PDF" : s.original].map((label, i) =>
          <button key={i} type="button" disabled={!sources[i]} aria-pressed={index === i && !!src}
            className="rounded-md px-2.5 py-1.5 text-xs font-medium aria-pressed:bg-card aria-pressed:text-link aria-pressed:shadow-sm"
            onClick={() => { reset(); setOriginal(i === 1); }}>{label}</button>)}
      </div>
      {pageCount > 1 && !showingOriginalPdf && (
        <div className="flex items-center gap-1" role="group" aria-label={s.pageNav}>
          <button
            type="button"
            className="rounded-md p-1.5 hover:bg-muted disabled:opacity-40"
            aria-label={s.prevPage}
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
          >
            <ChevronLeft size={15}/>
          </button>
          <span className="px-1 text-xs font-medium tabular-nums">
            {currentPage} / {pageCount}
          </span>
          <button
            type="button"
            className="rounded-md p-1.5 hover:bg-muted disabled:opacity-40"
            aria-label={s.nextPage}
            disabled={currentPage >= pageCount}
            onClick={() => goToPage(currentPage + 1)}
          >
            <ChevronRight size={15}/>
          </button>
        </div>
      )}
      {showingOriginalPdf ? (
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="lw-btn text-xs"
        >
          <ExternalLink size={14}/>
          {s.openPdf}
        </a>
      ) : (
        <div className="flex items-center gap-1">
          <button type="button" className="rounded-md p-2 hover:bg-muted" aria-label={s.zoomOut} disabled={!src || zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus size={15}/></button>
          <span className="text-xs tabular-nums">{zoom}%</span>
          <button type="button" className="rounded-md p-2 hover:bg-muted" aria-label={s.zoomIn} disabled={!src || zoom >= 400} onClick={() => setZoom(zoom + 25)}><Plus size={15}/></button>
          <button type="button" className="rounded-md p-2 hover:bg-muted" aria-label={s.reset} disabled={!src} onClick={reset}><Maximize size={15}/></button>
        </div>
      )}
    </div>
    {showingOriginalPdf ? (
      <div className="h-[44vh] bg-muted lg:h-[calc(100dvh-11rem)]">
        <object data={src} type="application/pdf" className="h-full w-full">
          <div className="lw-muted flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <FileText size={28}/>
            <a href={src} target="_blank" rel="noopener noreferrer" className="lw-primary">
              <ExternalLink size={15}/>
              {s.openPdf}
            </a>
          </div>
        </object>
      </div>
    ) : src ? <div ref={viewport} tabIndex={0} aria-label={s.summary}
      className="h-[34vh] cursor-grab overflow-auto overscroll-contain bg-muted p-4 active:cursor-grabbing lg:h-[calc(100dvh-11rem)] xl:p-7"
      onKeyDown={e => {
        if (pageCount <= 1) return;
        if (e.key === "ArrowLeft" && currentPage > 1) {
          e.preventDefault();
          goToPage(currentPage - 1);
        } else if (e.key === "ArrowRight" && currentPage < pageCount) {
          e.preventDefault();
          goToPage(currentPage + 1);
        }
      }}
      onPointerDown={e => {
        if (e.pointerType !== "mouse" || e.button !== 0) return;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
      }}
      onPointerMove={e => {
        if (drag.current) e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY);
      }}
      onLostPointerCapture={() => { drag.current = null; }}>
      {/* The authenticated image route already serves the receipt at full resolution. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={src} alt={doc.vendor || s.summary} draggable={false} src={src} style={{ width: zoom + "%" }}
        className="mx-auto max-w-none select-none shadow-md" onError={() => setMissing(old => [...old, src])}/>
    </div> : <div className="lw-muted flex flex-col items-center justify-center gap-3 bg-muted p-6 xl:min-h-[330px]">
      <ImageOff size={24}/>{s.noImage}
    </div>}
  </section>;
}
