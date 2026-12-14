"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import { useI18n, useMessages } from "@/lib/i18n";
export function useDev() { return useMessages("developers"); }
export const token = () => crypto.randomUUID().replaceAll("-", "");
export function CopyButton({ value, label }: { value: string; label?: string }) {
  const m = useDev();
  const [notice, set] = useState<"copied" | "denied" | null>(null);
  return (
    <button
      type="button"
      className="lw-btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("copied");
        } catch {
          set("denied");
        }
        setTimeout(() => set(null), 1800);
      }}
    >
      {notice === "copied" ? <Check size={14} /> : <Copy size={14} />}
      <span aria-live="polite">{notice ? m[notice] : label ?? m.copy}</span>
    </button>
  );
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const m = useDev();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label={title}
      className="lw-card m-auto max-h-[88vh] w-[min(92vw,30rem)] space-y-4 p-5 shadow-xl"
    >
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button aria-label={m.close} onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Heading({ title }: { title: string }) {
  const m = useDev();
  return (
    <header>
      <h1 className="lw-title">{title}</h1>
      <p className="lw-muted mt-1 text-xs">{m.demo}</p>
    </header>
  );
}
export function Snippet({ value }: { value: string }) {
  return (
    <section className="relative min-w-0 rounded-lg border bg-muted p-3">
      <div className="mb-2 flex justify-end">
        <CopyButton value={value} />
      </div>
      <pre className="max-h-[55vh] overflow-auto pb-2 text-xs leading-6" tabIndex={0}>
        {value}
      </pre>
    </section>
  );
}
export function Tabs<T extends string>({
  choices,
  value,
  choose,
}: {
  choices: readonly T[];
  value: T;
  choose: (v: T) => void;
}) {
  return (
    <div className="flex w-fit flex-wrap gap-1 rounded-xl border bg-muted p-1">
      {choices.map((name) => (
        <button
          key={name}
          aria-pressed={name === value}
          className="rounded-lg px-3 py-2 text-xs font-semibold aria-pressed:bg-card aria-pressed:text-link aria-pressed:shadow-sm"
          onClick={() => choose(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
const subscribeClock = () => () => {};
export function Time({ value }: { value: string }) {
  const { locale } = useI18n();
  // Server and browser can have different time zones and ICU calendars.
  const localTime = useSyncExternalStore(
    subscribeClock,
    () => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
    () => value,
  );
  return (
    <time dateTime={value} className="ml-auto text-right text-xs tabular-nums">
      {localTime}
    </time>
  );
}
