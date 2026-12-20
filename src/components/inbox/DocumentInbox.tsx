"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  LoaderCircle,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  fetchAllFilteredDocuments,
  rememberInboxReturnHref,
  useInboxPage,
  useItemsSearch,
} from "@/lib/api-adapter";
import {
  ALLOWED_INBOX_LIMITS,
  INBOX_SORTS,
  INBOX_TABS,
  parseInboxSearchParams,
  serializeInboxSearchParams,
  type InboxQueryState,
  type InboxSort,
  type InboxSource,
  type InboxSummary,
  type InboxTab,
} from "@/lib/inbox-query";
import { useI18n } from "@/lib/i18n";
import { UploadModal } from "@/components/upload/UploadModal";
import { BulkActions, exportDocumentsCsv } from "./BulkActions";
import { DocumentRows, documentHref } from "./DocumentRows";
import { useInboxMessages } from "./messages";

function Metrics({ summary }: { summary: InboxSummary }) {
  const { locale } = useI18n();
  const m = useInboxMessages();
  const metrics = [
    {
      label: m.touchless,
      hint: m.touchlessNote,
      value:
        summary.touchlessRate !== null
          ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(
              summary.touchlessRate,
            )
          : "—",
    },
    { label: m.exceptions, value: summary.needsReviewCount },
    { label: m.month, hint: m.monthNote, value: summary.syncedThisMonth },
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 sm:gap-4">
      {metrics.map((metric) => (
        <div
          key={metric.label}
          title={metric.hint}
          className="lw-card flex min-w-0 flex-col justify-between gap-1.5 p-2.5 sm:p-4"
        >
          <dt className="lw-muted text-[11px] font-medium leading-4 [overflow-wrap:anywhere] sm:text-xs">
            {metric.label}
          </dt>
          <dd className="text-lg font-bold tabular-nums sm:text-2xl">{metric.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DocumentInbox() {
  const m = useInboxMessages();
  const { account, locale, t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const upload = params.get("upload") === "true";

  const state = useMemo(() => parseInboxSearchParams(params), [params]);
  const [searchEdit, setSearchEdit] = useState<{ base: string; value: string } | null>(null);
  const searchInput = searchEdit && searchEdit.base === state.q ? searchEdit.value : state.q;
  const [selected, setSelected] = useState(new Set<string>());
  const [cursor, setCursor] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  const updateState = useCallback(
    (patch: Partial<InboxQueryState>, options?: { keepPage?: boolean; upload?: boolean }) => {
      const next: InboxQueryState = {
        ...state,
        ...patch,
        page: options?.keepPage ? (patch.page ?? state.page) : (patch.page ?? 1),
      };
      setCursor("");
      setSelected(new Set());
      router.replace(serializeInboxSearchParams(next, { upload: options?.upload }), {
        scroll: false,
      });
    },
    [router, state],
  );

  // Debounce search input into the URL `q` query param.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === state.q) return;
    const timer = setTimeout(() => {
      updateState({ q: trimmed });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, state.q, updateState]);

  // Persist current inbox URL per account so "Back to inbox" from detail restores filters & page.
  useEffect(() => {
    rememberInboxReturnHref(account, serializeInboxSearchParams(state));
  }, [account, state]);

  const term = state.q.toLowerCase();
  const itemMatchesQuery = useItemsSearch(term);
  const matches = useMemo(
    () => new Map((itemMatchesQuery.data ?? []).map((item) => [item.ticketId, item.name])),
    [itemMatchesQuery.data],
  );

  const {
    rows,
    uploads,
    totalPages,
    hasNextPage,
    summary,
    isPending,
    isPlaceholderData,
    isError,
    refetch,
  } = useInboxPage(state, matches);

  const enrichedMatches = useMemo(() => {
    if (!term) return matches;
    const map = new Map(matches);
    for (const doc of rows) {
      if (!map.has(doc.id)) {
        const line = doc.items.find((item) => item.name.toLowerCase().includes(term));
        if (line) map.set(doc.id, line.name);
      }
    }
    return map;
  }, [matches, rows, term]);

  const chosen = rows.filter((doc) => selected.has(doc.id));
  const allChecked = !!rows.length && chosen.length === rows.length;
  const hasFilters = Boolean(
    state.q || state.status !== "all" || state.source || state.currency || state.sort !== "date_desc",
  );

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  async function handleExportFiltered() {
    if (exporting) return;
    setExporting(true);
    setExportError(false);
    try {
      const allMatching = await fetchAllFilteredDocuments(state, uploads);
      exportDocumentsCsv(allMatching, locale, m);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        !rows.length ||
        upload ||
        document.querySelector("dialog[open], [aria-modal=true]")
      ) {
        return;
      }
      const target = event.target as HTMLElement;
      if (target.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (!["j", "k", "enter", "x"].includes(key)) return;
      if (key === "enter" && target.closest?.("a,button")) return;
      event.preventDefault();
      const current = rows.findIndex((doc) => doc.id === cursor);
      if (key === "j" || key === "k") {
        const index =
          current === -1
            ? key === "j"
              ? 0
              : rows.length - 1
            : Math.max(0, Math.min(rows.length - 1, current + (key === "j" ? 1 : -1)));
        const id = rows[index].id;
        setCursor(id);
        const row = document.querySelector<HTMLElement>('[data-document="' + CSS.escape(id) + '"]');
        row?.querySelector("a")?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: "nearest" });
      } else if (!event.repeat) {
        const doc = rows[Math.max(0, current)];
        if (key === "x") {
          toggle(doc.id);
          setCursor(doc.id);
        } else {
          router.push(documentHref(doc));
        }
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [cursor, rows, router, toggle, upload]);

  const sortLabels: Record<InboxSort, string> = {
    date_desc: m.sortDateDesc,
    date_asc: m.sortDateAsc,
    total_desc: m.sortTotalDesc,
    total_asc: m.sortTotalAsc,
  };

  return (
    <div className="space-y-5">
      <h1 className="sr-only">{t("inbox")}</h1>
      {isPending ? (
        <p role="status">{m.loading}</p>
      ) : isError ? (
        <div className="lw-card space-y-3 p-6">
          <p role="alert" className="text-[var(--status-error-fg)]">
            {m.fetchError}
          </p>
          <button className="lw-btn" onClick={() => void refetch()}>
            {m.retry}
          </button>
        </div>
      ) : (
        <>
          <Metrics summary={summary} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label={m.filters}
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border bg-muted p-1"
            >
              {INBOX_TABS.map((key: InboxTab) => {
                const badgeCount =
                  key === "needs_review"
                    ? summary.needsReviewCount
                    : key === "duplicate"
                      ? summary.duplicateCount
                      : null;
                return (
                  <button
                    key={key}
                    aria-pressed={key === state.status}
                    onClick={() => updateState({ status: key })}
                    className={
                      "rounded-lg px-3 py-2 text-xs font-semibold transition " +
                      (state.status === key ? "bg-card shadow-sm" : "lw-muted hover:text-foreground")
                    }
                  >
                    {m[key]}{" "}
                    {badgeCount !== null && <span className="tabular-nums">({badgeCount})</span>}
                  </button>
                );
              })}
            </div>
            {summary.totalAll > 0 && (
              <button
                type="button"
                className="lw-btn text-xs"
                disabled={exporting || !rows.length}
                onClick={() => void handleExportFiltered()}
              >
                {exporting ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                {exporting ? m.exporting : m.exportFiltered}
              </button>
            )}
          </div>
          {exportError && (
            <p role="alert" className="text-xs text-[var(--status-error-fg)]">
              {m.exportError}
            </p>
          )}
          <section
            className={"lw-card overflow-hidden transition-opacity " + (isPlaceholderData ? "opacity-75" : "")}
          >
            <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
              <label className="lw-input flex min-w-0 basis-full items-center gap-2 sm:basis-56 sm:grow">
                <Search className="lw-muted shrink-0" size={16} />
                <input
                  type="search"
                  aria-label={m.search}
                  placeholder={m.search}
                  value={searchInput}
                  className="min-w-0 flex-1 text-[13px]"
                  onChange={(event) => setSearchEdit({ base: state.q, value: event.target.value })}
                />
              </label>
              <SlidersHorizontal aria-hidden className="lw-muted ml-1 hidden sm:block" size={15} />
              <select
                className="lw-input grow text-xs sm:grow-0"
                aria-label={m.source}
                value={state.source}
                onChange={(event) => updateState({ source: event.target.value as InboxSource })}
              >
                <option value="">{m.source}</option>
                <option value="photo">{m.photo}</option>
                <option value="ticket">{m.ticket}</option>
              </select>
              <select
                className="lw-input grow text-xs sm:grow-0"
                aria-label={m.currency}
                value={state.currency}
                onChange={(event) => updateState({ currency: event.target.value })}
              >
                <option value="">{m.currency}</option>
                {summary.currencies.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
              <select
                className="lw-input grow text-xs sm:grow-0"
                aria-label={m.sort}
                value={state.sort}
                onChange={(event) => updateState({ sort: event.target.value as InboxSort })}
              >
                {INBOX_SORTS.map((sortKey) => (
                  <option key={sortKey} value={sortKey}>
                    {sortLabels[sortKey]}
                  </option>
                ))}
              </select>
            </div>
            {!!rows.length && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 text-xs">
                <label className="lw-muted flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    className="h-4 w-4 accent-[var(--primary)]"
                    ref={(el) => {
                      if (el) el.indeterminate = !!chosen.length && !allChecked;
                    }}
                    onChange={() => setSelected(new Set(allChecked ? [] : rows.map((doc) => doc.id)))}
                  />
                  {m.selectAll} ({rows.length})
                </label>
                <span className="lw-muted hidden text-[11px] lg:inline">
                  <kbd>J/K</kbd> {m.move} · <kbd>Enter</kbd> {m.open} · <kbd>X</kbd> {m.toggle}
                </span>
              </div>
            )}
            {!!chosen.length && <BulkActions docs={chosen} clear={() => setSelected(new Set())} />}
            {rows.length ? (
              <DocumentRows
                rows={rows}
                cursor={cursor}
                selected={selected}
                toggle={toggle}
                matches={enrichedMatches}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
                <Inbox size={30} className="lw-muted" />
                {!summary.totalAll && !hasFilters ? (
                  <>
                    <h2 className="text-lg font-semibold">{m.empty}</h2>
                    <p className="lw-muted max-w-sm">{m.start}</p>
                    <Link className="lw-primary mt-1" href="/inbox?upload=true">
                      <Plus size={16} />
                      {t("upload")}
                    </Link>
                  </>
                ) : (
                  <>
                    <h2 className="font-semibold">{m.noResults}</h2>
                    <button
                      className="lw-btn"
                      onClick={() => {
                        setSearchEdit(null);
                        updateState({
                          q: "",
                          status: "all",
                          source: "",
                          currency: "",
                          sort: "date_desc",
                          page: 1,
                        });
                      }}
                    >
                      {m.reset}
                    </button>
                  </>
                )}
              </div>
            )}
            {(totalPages > 1 || state.page > 1 || summary.totalAll > ALLOWED_INBOX_LIMITS[0]) && (
              <nav
                aria-label="Pagination"
                className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="lw-muted tabular-nums">
                    {m.page} {state.page} {m.of} {totalPages}
                  </span>
                  <select
                    aria-label={m.perPage}
                    className="lw-input py-1 text-xs"
                    value={state.limit}
                    onChange={(event) => updateState({ limit: Number(event.target.value), page: 1 })}
                  >
                    {ALLOWED_INBOX_LIMITS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="lw-btn"
                    disabled={state.page <= 1}
                    onClick={() => updateState({ page: Math.max(1, state.page - 1) }, { keepPage: true })}
                  >
                    <ChevronLeft size={14} />
                    {m.previous}
                  </button>
                  <button
                    type="button"
                    className="lw-btn"
                    disabled={!hasNextPage && state.page >= totalPages}
                    onClick={() => updateState({ page: state.page + 1 }, { keepPage: true })}
                  >
                    {m.next}
                    <ChevronRight size={14} />
                  </button>
                </div>
              </nav>
            )}
          </section>
        </>
      )}
      {upload && <UploadModal close={() => updateState({}, { keepPage: true, upload: false })} />}
    </div>
  );
}
