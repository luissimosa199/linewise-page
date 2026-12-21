"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CloudUpload, FileText, LoaderCircle, X } from "lucide-react";
import ReceiptCapture, { uploadPhoto } from "@/app/scan/ReceiptCapture";
import { useTrackUpload } from "@/lib/api-adapter";
import { useI18n } from "@/lib/i18n";
import { expandFiles } from "@/lib/receipt-files";
import { useInboxMessages } from "@/components/inbox/messages";

type Entry = { file: File; id: string; url: string };
type Issue = "session" | "sendError" | "invalid" | "tooLarge";

export function UploadModal({ close }: { close: () => void }) {
  const m = useInboxMessages();
  const { t } = useI18n();
  const track = useTrackUpload();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const urls = useRef(new Set<string>());
  const [queue, setQueue] = useState<Entry[]>([]);
  const [sent, setSent] = useState(0);
  const [phase, setPhase] = useState<"preparing" | "sending" | null>(null);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    const element = dialog.current!;
    const previews = urls.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      previews.forEach(url => URL.revokeObjectURL(url));
      document.body.style.overflow = overflow;
    };
  }, []);

  async function add(files: File[]) {
    if (phase || !files.length) return;
    setIssue(null);
    setPhase("preparing");
    try {
      const photos = await expandFiles(files);
      if (!dialog.current) return;
      if (queue.length + photos.length > 20 ||
          [...queue.map(entry => entry.file), ...photos].reduce((sum, file) => sum + file.size, 0) > 32 * 1024 * 1024) {
        setIssue("invalid");
        return;
      }
      const entries = photos.map(file => {
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        const url = isPdf ? "" : URL.createObjectURL(file);
        if (url) urls.current.add(url);
        return { file, url, id: crypto.randomUUID() };
      });
      setQueue(current => [...current, ...entries]);
    } catch {
      setIssue("invalid");
    } finally {
      setPhase(null);
    }
  }

  function remove(entry: Entry) {
    if (entry.url) {
      URL.revokeObjectURL(entry.url);
      urls.current.delete(entry.url);
    }
    setQueue(current => current.filter(item => item.id !== entry.id));
    setIssue(null);
  }

  async function submit() {
    if (phase || !queue.length) return;
    setPhase("sending");
    setIssue(null);
    let first = "";
    try {
      // Keep failed entries and their original idempotency keys for safe retries.
      for (const entry of queue) {
        if (!dialog.current) return;
        const response = await uploadPhoto(entry.file, entry.id);
        if (!response.ok) {
          setIssue(response.status === 401 ? "session" : response.status === 413 ? "tooLarge" : "sendError");
          return;
        }
        const { id } = await response.json();
        if (id !== entry.id) throw new Error("Unexpected upload ID");
        track(id);
        if (!first) first = id;
        remove(entry);
        setSent(count => count + 1);
      }
      if (dialog.current) router.replace("/documents/" + first);
    } catch (error) {
      setIssue(
        error instanceof Error && error.message === "TOO_LARGE"
          ? "tooLarge"
          : error instanceof Error && error.message === "INVALID_IMAGE"
            ? "invalid"
            : "sendError",
      );
    } finally {
      setPhase(null);
    }
  }

  return <dialog ref={dialog} aria-labelledby="upload-title"
    onCancel={event => { event.preventDefault(); if (!phase) close(); }}
    onClick={event => { if (event.target === event.currentTarget && !phase) close(); }}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl border shadow-xl">
    <div className="space-y-4 p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3">
        <h2 id="upload-title" className="text-lg font-semibold">{m.uploadTitle}</h2>
        <button disabled={!!phase} className="rounded-lg p-2 hover:bg-muted" aria-label={t("close")} onClick={close}><X size={18}/></button>
      </header>
      <div onDragOver={event => { event.preventDefault(); if (!phase) setHover(true); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover(false); }}
        onDrop={event => { event.preventDefault(); setHover(false); void add(Array.from(event.dataTransfer.files)); }}
        className={"space-y-4 rounded-xl border-2 border-dashed px-3 py-6 text-center " + (hover ? "border-primary bg-muted" : "bg-background")}>
        <CloudUpload className="mx-auto text-link" size={30}/>
        <div>
          <p className="font-semibold">{m.drop}</p>
          <p className="lw-muted mx-auto mt-1 max-w-xs text-xs leading-5">{m.limits}</p>
        </div>
        <ReceiptCapture disabled={!!phase} onFiles={add} cameraLabel={m.camera} galleryLabel={m.gallery}/>
      </div>
      <p className="lw-muted text-xs leading-5">{m.separate}</p>
      {!!queue.length && <ul className="max-h-48 divide-y divide-border overflow-y-auto">
        {queue.map(entry => <li key={entry.id} className="flex items-center gap-3 py-2">
          {entry.url ? (
            /* Local blob previews are never sent to the image optimizer. */
            /* eslint-disable-next-line @next/next/no-img-element */
            <img alt="" className="h-14 w-12 rounded border bg-muted object-contain" src={entry.url}/>
          ) : (
            <div className="flex h-14 w-12 flex-col items-center justify-center rounded border bg-muted text-[10px] font-semibold text-muted-foreground">
              <FileText size={16}/>
              <span>PDF</span>
            </div>
          )}
          <span className="min-w-0 flex-1 break-all text-xs">{entry.file.name}</span>
          <button disabled={!!phase} aria-label={m.remove + " " + entry.file.name} onClick={() => remove(entry)} className="rounded-lg p-2 hover:bg-muted"><X size={16}/></button>
        </li>)}
      </ul>}
      {issue && <p role="alert" className="text-sm text-[var(--status-error-fg)]">{m[issue]} {issue === "session" && <Link className="underline" href="/login">{m.signIn}</Link>}</p>}
      <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {!!sent && <span>{m.inInbox} · {sent}</span>}
        {phase && <span className="flex items-center gap-2"><LoaderCircle className="animate-spin" size={16}/>{m[phase]}</span>}
        {!!queue.length && <button className="lw-primary ml-auto" disabled={!!phase} onClick={submit}>
          {m.submit} ({queue.length})
        </button>}
      </div>
    </div>
  </dialog>;
}
