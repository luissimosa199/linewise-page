"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Inbox, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useDocuments } from "@/lib/api-adapter";
import { useCorrections } from "@/lib/adapters/workspace";
import { useI18n } from "@/lib/i18n";
import type { SearchResultItem } from "@/types";
import type { LineWiseDocument } from "@/types/linewise";
import { UploadModal } from "@/components/upload/UploadModal";
import { BulkActions } from "./BulkActions";
import { DocumentRows, documentHref } from "./DocumentRows";
import { useInboxMessages } from "./messages";

const tabs = ["all", "needs_review", "duplicate", "synced"] as const;
type Tab = typeof tabs[number];
function belongs(doc: LineWiseDocument, tab: Tab) {
  switch (tab) {
    case "all": return true;
    case "needs_review": return doc.status === "NEEDS_REVIEW" || doc.status === "FAILED";
    case "duplicate": return doc.status === "DUPLICATE";
    case "synced": return doc.synced;
  }
}

function Metrics({ docs }: { docs: LineWiseDocument[] }) {
  const { locale } = useI18n();
  const m = useInboxMessages();
  const [edits] = useCorrections();
  const done = docs.filter(d => d.status !== "PROCESSING");
  const verified = done.filter(d => d.status === "VERIFIED" && !edits[d.id] && !(d.uploadId && edits[d.uploadId]));
  const now = new Date();
  const saved = docs.filter(d => {
    if (!d.synced) return false;
    const timestamp = (d.raw as { created_at?: string })?.created_at;
    if (!timestamp) return false;
    const date = new Date(timestamp);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  });
  const metrics = [
    { label: m.touchless, hint: m.touchlessNote, value: done.length
      ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(verified.length / done.length) : "—" },
    { label: m.exceptions, value: docs.filter(d => belongs(d, "needs_review")).length },
    { label: m.month, hint: m.monthNote, value: saved.length },
  ];
  return <dl className="grid grid-cols-3 gap-2 sm:gap-4">
    {metrics.map(metric => <div key={metric.label} title={metric.hint}
      className="lw-card flex min-w-0 flex-col justify-between gap-1.5 p-2.5 sm:p-4">
      <dt className="lw-muted text-[11px] font-medium leading-4 [overflow-wrap:anywhere] sm:text-xs">{metric.label}</dt>
      <dd className="text-lg font-bold tabular-nums sm:text-2xl">{metric.value}</dd>
    </div>)}
  </dl>;
}

function useItemMatches(term: string) {
  const [delayed, setDelayed] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(term), 300);
    return () => clearTimeout(timer);
  }, [term]);
  // The legacy item endpoint can supply an extra match. Local search also includes pending uploads.
  const { data } = useQuery({
    queryKey: ["items", delayed],
    enabled: delayed.length >= 2 && delayed === term,
    retry: false,
    queryFn: async ({ signal }): Promise<SearchResultItem[]> => {
      const response = await fetch("/api/items?term=" + encodeURIComponent(delayed), { signal, cache: "no-store" });
      if (!response.ok) return [];
      return response.json();
    },
  });
  return new Map((term === delayed && data || []).map(item => [item.ticketId, item.name]));
}

export function DocumentInbox() {
  const m = useInboxMessages();
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const upload = params.get("upload") === "true";
  const tab = tabs.find(key => key === params.get("status")) ?? "all";
  const { data: docs = [], isPending, isError, refetch } = useDocuments();
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [currency, setCurrency] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [cursor, setCursor] = useState("");
  const term = search.trim().toLowerCase();
  const matches = useItemMatches(term);
  const rows = docs.filter(doc => {
    if (!belongs(doc, tab) || (currency && doc.currency !== currency)) return false;
    if (source && source !== (doc.uploadId ? "photo" : "ticket")) return false;
    if (!term || matches.has(doc.id)) return true;
    const item = doc.items.find(line => line.name.toLowerCase().includes(term));
    if (item) matches.set(doc.id, item.name);
    return item || [doc.vendor, doc.id, doc.taxId, doc.category, doc.address].some(value => value.toLowerCase().includes(term));
  });
  const chosen = rows.filter(doc => selected.has(doc.id));
  const allChecked = !!rows.length && chosen.length === rows.length;
  function changeTab(next: Tab) {
    setCursor("");
    setSelected(new Set());
    router.replace(next === "all" ? "/inbox" : "/inbox?status=" + next, { scroll: false });
  }

  function toggle(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
          !rows.length || upload || document.querySelector("dialog[open], [aria-modal=true]")) return;
      const target = event.target as HTMLElement;
      if (target.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (!["j", "k", "enter", "x"].includes(key)) return;
      if (key === "enter" && target.closest?.("a,button")) return;
      event.preventDefault();
      const current = rows.findIndex(doc => doc.id === cursor);
      if (key === "j" || key === "k") {
        const index = current === -1 ? (key === "j" ? 0 : rows.length - 1) :
          Math.max(0, Math.min(rows.length - 1, current + (key === "j" ? 1 : -1)));
        const id = rows[index].id;
        setCursor(id);
        const row = document.querySelector<HTMLElement>('[data-document="' + CSS.escape(id) + '"]');
        row?.querySelector("a")?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "nearest" });
      } else if (!event.repeat) {
        const doc = rows[Math.max(0, current)];
        if (key === "x") { toggle(doc.id); setCursor(doc.id); }
        else router.push(documentHref(doc));
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [cursor, rows, router, upload]);

  return <div className="space-y-5">
    <h1 className="sr-only">{t("inbox")}</h1>
    {isPending ? <p role="status">{m.loading}</p> : isError ? <div className="lw-card space-y-3 p-6">
      <p role="alert" className="text-[var(--status-error-fg)]">{m.fetchError}</p>
      <button className="lw-btn" onClick={() => void refetch()}>{m.retry}</button>
    </div> : <>
      <Metrics docs={docs}/>
      <div role="group" aria-label={m.filters} className="inline-flex flex-wrap items-center gap-1 rounded-xl border bg-muted p-1">
        {tabs.map(key => {
          const count = docs.filter(doc => belongs(doc, key)).length;
          return <button key={key} aria-pressed={key === tab} onClick={() => changeTab(key)}
            className={"rounded-lg px-3 py-2 text-xs font-semibold transition " + (tab === key ? "bg-card shadow-sm" : "lw-muted hover:text-foreground")}>
            {m[key]} {key !== "all" && key !== "synced" && <span className="tabular-nums">({count})</span>}
          </button>;
        })}
      </div>
      <section className="lw-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
          <label className="lw-input flex min-w-0 basis-full items-center gap-2 sm:basis-56 sm:grow">
            <Search className="lw-muted shrink-0" size={16}/>
            <input type="search" aria-label={m.search} placeholder={m.search} value={search} className="min-w-0 flex-1 text-[13px]"
              onChange={event => setSearch(event.target.value)}/>
          </label>
          <SlidersHorizontal aria-hidden className="lw-muted ml-1 hidden sm:block" size={15}/>
          <select className="lw-input grow text-xs sm:grow-0" aria-label={m.source} value={source} onChange={event => setSource(event.target.value)}>
            <option value="">{m.source}</option><option value="photo">{m.photo}</option><option value="ticket">{m.ticket}</option>
          </select>
          <select className="lw-input grow text-xs sm:grow-0" aria-label={m.currency} value={currency} onChange={event => setCurrency(event.target.value)}>
            <option value="">{m.currency}</option>
            {Array.from(new Set(docs.map(doc => doc.currency))).sort().map(value => <option key={value}>{value}</option>)}
          </select>
        </div>
        {!!rows.length && <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-xs">
          <label className="lw-muted flex cursor-pointer items-center gap-3">
            <input type="checkbox" checked={allChecked} className="h-4 w-4 accent-[var(--primary)]"
              ref={el => { if (el) el.indeterminate = !!chosen.length && !allChecked; }}
              onChange={() => setSelected(new Set(allChecked ? [] : rows.map(doc => doc.id)))}/>
            {m.selectAll} ({rows.length})
          </label>
          <span className="lw-muted hidden text-[11px] lg:inline"><kbd>J/K</kbd> {m.move} · <kbd>Enter</kbd> {m.open} · <kbd>X</kbd> {m.toggle}</span>
        </div>}
        {!!chosen.length && <BulkActions docs={chosen} clear={() => setSelected(new Set())}/>}
        {rows.length ? <DocumentRows rows={rows} cursor={cursor} selected={selected} toggle={toggle} matches={matches}/> :
          <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
            <Inbox size={30} className="lw-muted"/>
            {!docs.length ? <>
              <h2 className="text-lg font-semibold">{m.empty}</h2>
              <p className="lw-muted max-w-sm">{m.start}</p>
              <Link className="lw-primary mt-1" href="/inbox?upload=true"><Plus size={16}/>{t("upload")}</Link>
            </> : <>
              <h2 className="font-semibold">{m.noResults}</h2>
              <button className="lw-btn" onClick={() => { setSearch(""); setSource(""); setCurrency(""); changeTab("all"); }}>{m.reset}</button>
            </>}
          </div>}
      </section>
    </>}
    {upload && <UploadModal close={() => changeTab(tab)}/>}
  </div>;
}
