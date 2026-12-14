import { useEffect, useRef, useState } from "react";
import { Copy, X } from "lucide-react";
import { useDeliveries } from "@/lib/adapters/deliveries";
import { useI18n } from "@/lib/i18n";
import type { LineWiseDocument } from "@/types/linewise";
import { useDocumentStrings } from "./strings";

export default function DeveloperDrawer({ doc }: { doc: LineWiseDocument }) {
  const { t, locale } = useI18n();
  const s = useDocumentStrings();
  const [logs, setLogs] = useState(false);
  const [copy, setCopy] = useState<"copy" | "copied" | "copyError">("copy");
  const menu = useRef<HTMLDetailsElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const [events] = useDeliveries();
  const deliveries = events.filter(event => [doc.id, doc.ticketId, doc.uploadId].includes(event.documentId));
  const raw = JSON.stringify(doc.raw, null, 2);
  function open() {
    if (menu.current) menu.current.open = false;
    setLogs(false);
    setCopy("copy");
    drawer.current?.showModal();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape" && menu.current) menu.current.open = false;
      if (e.key.toLowerCase() !== "j" || e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
        (e.target as Element)?.closest?.("input, select, textarea, [contenteditable=true]")) return;
      if (drawer.current?.open) drawer.current.close();
      else if (!document.querySelector("dialog[open], [aria-modal=true]")) open();
    }
    function outside(e: PointerEvent) {
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false;
    }
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", outside);
    };
  }, []);
  return <>
    <details ref={menu} className="relative">
      <summary aria-label={s.more} className="lw-btn cursor-pointer list-none px-2">
        <span aria-hidden="true" className="text-lg leading-none">•••</span>
      </summary>
      <button className="lw-card absolute right-0 z-10 mt-1 flex w-60 max-w-[80vw] items-center justify-between gap-2 p-3 text-left text-sm hover:bg-muted" onClick={open}>
        {s.developer} <kbd>J</kbd>
      </button>
    </details>
    <dialog ref={drawer} aria-label={s.developer} className="m-0 ml-auto h-[100dvh] max-h-full w-full max-w-xl border-l p-0 shadow-xl open:animate-[drawer_160ms_ease-out]"
      onClick={e => { if (e.clientX < e.currentTarget.getBoundingClientRect().left) drawer.current?.close(); }}>
      <style>{'@keyframes drawer { from { transform: translateX(100%); } }'}</style>
      <div className="flex items-center justify-between border-b p-5">
        <h2 className="font-semibold">{s.developer}</h2>
        <button className="lw-btn" aria-label={t("close")} onClick={() => drawer.current?.close()}><X size={16}/></button>
      </div>
      <div className="flex flex-wrap gap-2 p-5">
        {[s.raw,s.logs].map((label, i) => <button key={i} aria-pressed={logs === !!i}
          className="lw-btn aria-pressed:bg-muted aria-pressed:text-link" onClick={() => setLogs(!!i)}>{label}</button>)}
      </div>
      {logs ? <div className="space-y-3 px-5">
        {!deliveries.length && <p className="lw-muted">{s.empty}</p>}
        {deliveries.map(event => <div key={event.id} className="lw-card space-y-1 break-all p-4 font-mono text-xs">
          <div>{event.status} · {event.event}</div><div>{event.endpoint}</div>
          <time className="block text-right">{new Date(event.timestamp).toLocaleString(locale)}</time>
        </div>)}
      </div> : <div className="space-y-3 px-5 pb-5">
        <button className="lw-btn" onClick={async () => {
          try { await navigator.clipboard.writeText(raw); setCopy("copied"); }
          catch { setCopy("copyError"); }
        }}><Copy size={15}/>{s[copy]}</button>
        <pre className="overflow-auto rounded-lg bg-muted p-4 text-xs leading-5">{raw}</pre>
      </div>}
    </dialog>
  </>;
}
