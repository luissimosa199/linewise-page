import { useRef, useState } from "react";
import { ImageOff, Maximize, Minus, Plus } from "lucide-react";
import type { LineWiseDocument } from "@/types/linewise";
import { useDocumentStrings } from "./strings";

export default function ReceiptViewer({ doc }: { doc: LineWiseDocument }) {
  const s = useDocumentStrings();
  const [zoom, setZoom] = useState(100);
  const [original, setOriginal] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const sources = [doc.previewUrl, doc.originalUrl].map(url => url && !missing.includes(url) ? url : undefined);
  const index = (original && sources[1]) || !sources[0] ? 1 : 0;
  const src = sources[index];
  function reset() {
    setZoom(100);
    viewport.current?.scrollTo(0, 0);
  }
  return <section className="lw-card min-w-0 overflow-hidden self-start lg:sticky lg:top-20">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b p-2.5">
      <div className="flex rounded-lg bg-muted p-0.5">
        {[s.rectified, s.original].map((label, i) =>
          <button key={i} disabled={!sources[i]} aria-pressed={index === i && !!src}
            className="rounded-md px-2.5 py-1.5 text-xs font-medium aria-pressed:bg-card aria-pressed:text-link aria-pressed:shadow-sm"
            onClick={() => { reset(); setOriginal(i === 1); }}>{label}</button>)}
      </div>
      <div className="flex items-center gap-1">
        <button className="rounded-md p-2 hover:bg-muted" aria-label={s.zoomOut} disabled={!src || zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus size={15}/></button>
        <span className="text-xs tabular-nums">{zoom}%</span>
        <button className="rounded-md p-2 hover:bg-muted" aria-label={s.zoomIn} disabled={!src || zoom >= 400} onClick={() => setZoom(zoom + 25)}><Plus size={15}/></button>
        <button className="rounded-md p-2 hover:bg-muted" aria-label={s.reset} disabled={!src} onClick={reset}><Maximize size={15}/></button>
      </div>
    </div>
    {src ? <div ref={viewport} tabIndex={0} aria-label={s.summary}
      className="h-[34vh] cursor-grab overflow-auto overscroll-contain bg-muted p-4 active:cursor-grabbing lg:h-[calc(100dvh-11rem)] xl:p-7"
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
