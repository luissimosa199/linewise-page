import type { TicketsSummary } from "@/types";
import type { LineWiseDocument, ReceiptStatus } from "@/types/linewise";

export const INBOX_TABS = ["all", "needs_review", "duplicate", "synced"] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

export const INBOX_SORTS = ["date_desc", "date_asc", "total_desc", "total_asc"] as const;
export type InboxSort = (typeof INBOX_SORTS)[number];

export const INBOX_SOURCES = ["", "photo", "ticket"] as const;
export type InboxSource = (typeof INBOX_SOURCES)[number];

export const DEFAULT_INBOX_LIMIT = 20;
export const ALLOWED_INBOX_LIMITS = [10, 20, 50] as const;

export interface InboxQueryState {
  page: number;
  limit: number;
  q: string;
  status: InboxTab;
  source: InboxSource;
  currency: string;
  sort: InboxSort;
}

export const DEFAULT_INBOX_STATE: InboxQueryState = {
  page: 1,
  limit: DEFAULT_INBOX_LIMIT,
  q: "",
  status: "all",
  source: "",
  currency: "",
  sort: "date_desc",
};

export interface InboxSummary {
  totalAll: number;
  needsReviewCount: number;
  duplicateCount: number;
  touchlessRate: number | null;
  syncedThisMonth: number;
  currencies: string[];
  hasInFlightUploads: boolean;
}

export function inboxScopeKey(account: string) {
  return ["inbox", account] as const;
}

export function inboxQueryKey(account: string, state: InboxQueryState) {
  return [
    "inbox",
    account,
    {
      page: state.page,
      limit: state.limit,
      q: state.q,
      status: state.status,
      source: state.source,
      currency: state.currency,
      sort: state.sort,
    },
  ] as const;
}

export function uploadsQueryKey(account: string) {
  return ["receipt-uploads", account] as const;
}

export function ticketQueryKey(account: string, id: string) {
  return ["ticket", account, id] as const;
}

export function statsQueryKey(account: string) {
  return ["stats", account] as const;
}

export function itemsSearchKey(account: string, term: string) {
  return ["items", account, term] as const;
}

export function analyticsDocumentsKey(account: string) {
  return ["analytics-documents", account] as const;
}

export function isInFlightUploadStatus(status: ReceiptStatus["status"] | string): boolean {
  return status === "uploading" || status === "awaiting_parser" || status === "processing" || status === "queued";
}

export function hasInFlightUploads(uploads: readonly Pick<ReceiptStatus, "status">[] | undefined): boolean {
  return Boolean(uploads?.some((job) => isInFlightUploadStatus(job.status)));
}

export function parseInboxSearchParams(
  params: Pick<URLSearchParams, "get"> | Record<string, string | null | undefined>,
): InboxQueryState {
  const read = (key: string) => {
    if (typeof (params as Pick<URLSearchParams, "get">).get === "function") {
      return (params as Pick<URLSearchParams, "get">).get(key) ?? "";
    }
    return (params as Record<string, string | null | undefined>)[key] ?? "";
  };

  const rawPage = Number(read("page"));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : DEFAULT_INBOX_STATE.page;

  const rawLimit = Number(read("limit"));
  const limit =
    Number.isSafeInteger(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, 100)
      : DEFAULT_INBOX_STATE.limit;

  const rawStatus = read("status").trim().toLowerCase();
  const status = (INBOX_TABS.find((t) => t === rawStatus) ?? DEFAULT_INBOX_STATE.status) as InboxTab;

  const rawSource = read("source").trim().toLowerCase();
  const source = (INBOX_SOURCES.find((s) => s === rawSource) ?? DEFAULT_INBOX_STATE.source) as InboxSource;

  const rawSort = read("sort").trim().toLowerCase();
  const sort = (INBOX_SORTS.find((s) => s === rawSort) ?? DEFAULT_INBOX_STATE.sort) as InboxSort;

  const q = read("q").trim();
  const currency = read("currency").trim().toUpperCase();

  return { page, limit, q, status, source, currency, sort };
}

export function serializeInboxSearchParams(
  state: Partial<InboxQueryState>,
  extra?: { upload?: boolean },
): string {
  const merged: InboxQueryState = { ...DEFAULT_INBOX_STATE, ...state };
  const sp = new URLSearchParams();
  if (merged.status !== DEFAULT_INBOX_STATE.status) sp.set("status", merged.status);
  if (merged.q.trim()) sp.set("q", merged.q.trim());
  if (merged.source) sp.set("source", merged.source);
  if (merged.currency.trim()) sp.set("currency", merged.currency.trim().toUpperCase());
  if (merged.sort !== DEFAULT_INBOX_STATE.sort) sp.set("sort", merged.sort);
  if (merged.limit !== DEFAULT_INBOX_STATE.limit) sp.set("limit", String(merged.limit));
  if (merged.page > 1) sp.set("page", String(merged.page));
  if (extra?.upload) sp.set("upload", "true");
  const query = sp.toString();
  return query ? `/inbox?${query}` : "/inbox";
}

export function buildTicketsApiUrl(state: InboxQueryState): string {
  const sp = new URLSearchParams({
    page: String(state.page),
    limit: String(state.limit),
  });
  if (state.q.trim()) sp.set("q", state.q.trim());
  if (state.status !== "all") sp.set("status", state.status);
  if (state.source) sp.set("source", state.source);
  if (state.currency.trim()) sp.set("currency", state.currency.trim().toUpperCase());
  if (state.sort !== "date_desc") sp.set("sort", state.sort);
  return `/api/tickets?${sp.toString()}`;
}

export function documentMatchesTab(doc: LineWiseDocument, tab: InboxTab): boolean {
  switch (tab) {
    case "all":
      return true;
    case "needs_review":
      return doc.status === "NEEDS_REVIEW" || doc.status === "FAILED";
    case "duplicate":
      return doc.status === "DUPLICATE";
    case "synced":
      return doc.synced;
  }
}

export function documentMatchesFilters(
  doc: LineWiseDocument,
  state: Pick<InboxQueryState, "q" | "status" | "source" | "currency">,
  matchedTicketIds?: ReadonlyMap<string, string>,
): boolean {
  if (!documentMatchesTab(doc, state.status)) return false;
  if (state.currency && doc.currency.toUpperCase() !== state.currency.toUpperCase()) return false;
  if (state.source && state.source !== (doc.uploadId ? "photo" : "ticket")) return false;
  const term = state.q.trim().toLowerCase();
  if (!term) return true;
  if (matchedTicketIds?.has(doc.id)) return true;
  if (doc.items.some((line) => line.name.toLowerCase().includes(term))) return true;
  return [doc.vendor, doc.id, doc.taxId, doc.category, doc.address].some((value) =>
    value.toLowerCase().includes(term),
  );
}

export function compareDocuments(a: LineWiseDocument, b: LineWiseDocument, sort: InboxSort): number {
  const byDateDesc = () => (b.date || "").localeCompare(a.date || "");
  const byIdDesc = () => b.id.localeCompare(a.id);

  switch (sort) {
    case "date_asc":
      return (a.date || "").localeCompare(b.date || "") || byIdDesc();
    case "total_desc":
      return b.total - a.total || byDateDesc() || byIdDesc();
    case "total_asc":
      return a.total - b.total || byDateDesc() || byIdDesc();
    case "date_desc":
    default:
      return byDateDesc() || byIdDesc();
  }
}

export function annotateExactDuplicates(docs: LineWiseDocument[]): LineWiseDocument[] {
  // Never drop or collapse distinct receipts; only flag identical line-item copies for side-by-side diff.
  const seen = new Map<string, string>();
  return docs
    .slice()
    .reverse()
    .map((doc) => {
      if (!doc.vendor || !doc.date || !doc.total || !doc.items.length) return doc;
      const key = JSON.stringify([doc.vendor.toLowerCase(), doc.date, doc.currency, doc.total, doc.items]);
      const duplicateOf = seen.get(key);
      if (duplicateOf && duplicateOf !== doc.id) {
        return { ...doc, duplicateOf, status: "DUPLICATE" as const };
      }
      seen.set(key, doc.id);
      return doc;
    })
    .reverse();
}

export function mergeInboxPage({
  tickets,
  uploads,
  page,
  state,
  matchedTicketIds,
}: {
  tickets: LineWiseDocument[];
  uploads: LineWiseDocument[];
  page: number;
  state: InboxQueryState;
  matchedTicketIds?: ReadonlyMap<string, string>;
}): LineWiseDocument[] {
  // Deduplicate strictly by unique record id (and skip an unfiled draft once its saved ticket is present).
  const seenIds = new Set<string>();
  const seenUploadIds = new Set<string>();
  const saved: LineWiseDocument[] = [];

  for (const doc of tickets) {
    if (seenIds.has(doc.id)) continue;
    seenIds.add(doc.id);
    if (doc.uploadId) seenUploadIds.add(doc.uploadId);
    saved.push(doc);
  }

  const drafts: LineWiseDocument[] = [];
  if (page === 1 && state.status !== "synced") {
    for (const doc of uploads) {
      if (doc.ticketId || seenIds.has(doc.id) || seenUploadIds.has(doc.id)) continue;
      seenIds.add(doc.id);
      if (documentMatchesFilters(doc, state, matchedTicketIds)) {
        drafts.push(doc);
      }
    }
    drafts.sort((a, b) => compareDocuments(a, b, state.sort));
  }

  const filteredSaved = saved.filter((doc) => documentMatchesFilters(doc, state, matchedTicketIds));
  return [...drafts, ...filteredSaved];
}

export function computeInboxSummary({
  serverSummary,
  pageTickets,
  totalTickets,
  uploads,
  now = new Date(),
}: {
  serverSummary?: TicketsSummary;
  pageTickets: LineWiseDocument[];
  totalTickets: number;
  uploads: LineWiseDocument[];
  now?: Date;
}): InboxSummary {
  const ticketUploadIds = new Set(pageTickets.map((doc) => doc.uploadId).filter(Boolean));
  const seenDraftIds = new Set<string>();
  const unfiled = uploads.filter((doc) => {
    if (doc.ticketId || ticketUploadIds.has(doc.id) || seenDraftIds.has(doc.id)) return false;
    seenDraftIds.add(doc.id);
    return true;
  });

  const hasInFlightUploads = unfiled.some((doc) => doc.status === "PROCESSING");
  const unfiledDone = unfiled.filter((doc) => doc.status !== "PROCESSING");
  const unfiledNeedsReview = unfiled.filter(
    (doc) => doc.status === "NEEDS_REVIEW" || doc.status === "FAILED",
  ).length;
  const unfiledVerified = unfiledDone.filter((doc) => doc.status === "VERIFIED").length;
  const duplicateCount = [...unfiled, ...pageTickets].filter((doc) => doc.status === "DUPLICATE").length;

  const currencySet = new Set<string>();
  for (const doc of unfiled) if (doc.currency) currencySet.add(doc.currency);

  if (serverSummary) {
    for (const code of serverSummary.currencies) if (code) currencySet.add(code);
    const totalCompleted = serverSummary.total_all + unfiledDone.length;
    const totalTouchless = serverSummary.touchless_count + unfiledVerified;
    return {
      totalAll: serverSummary.total_all + unfiled.length,
      needsReviewCount: serverSummary.needs_review_count + unfiledNeedsReview,
      duplicateCount,
      touchlessRate: totalCompleted > 0 ? totalTouchless / totalCompleted : null,
      syncedThisMonth: serverSummary.synced_this_month,
      currencies: Array.from(currencySet).sort(),
      hasInFlightUploads,
    };
  }

  for (const doc of pageTickets) if (doc.currency) currencySet.add(doc.currency);
  const doneTickets = pageTickets.filter((doc) => doc.status !== "PROCESSING");
  const verifiedTickets = doneTickets.filter(
    (doc) =>
      doc.status === "VERIFIED" &&
      !(doc.raw as { review_decisions?: { reviewed_by?: string } })?.review_decisions?.reviewed_by,
  );
  const syncedThisMonth = pageTickets.filter((doc) => {
    if (!doc.synced) return false;
    const timestamp = (doc.raw as { created_at?: string })?.created_at;
    if (!timestamp) return false;
    const date = new Date(timestamp);
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
  }).length;
  const totalCompleted = doneTickets.length + unfiledDone.length;

  return {
    totalAll: Math.max(totalTickets, pageTickets.length) + unfiled.length,
    needsReviewCount:
      pageTickets.filter((doc) => doc.status === "NEEDS_REVIEW" || doc.status === "FAILED").length +
      unfiledNeedsReview,
    duplicateCount,
    touchlessRate:
      totalCompleted > 0 ? (verifiedTickets.length + unfiledVerified) / totalCompleted : null,
    syncedThisMonth,
    currencies: Array.from(currencySet).sort(),
    hasInFlightUploads,
  };
}

export function reconcileWorkbenchDraft<T>({
  currentDraft,
  incomingDoc,
  isDirty,
}: {
  currentDraft: T;
  incomingDoc: T;
  isDirty: boolean;
}): T {
  // Background refetches (focus/reconnect) must never overwrite unsaved form edits.
  return isDirty ? currentDraft : incomingDoc;
}

export type ReviewReasonCode =
  | "math_mismatch"
  | "row_math_mismatch"
  | "imputed_fields"
  | "missing_items"
  | "missing_vendor"
  | "missing_date"
  | "validation_errors"
  | "missing_tax_id"
  | "missing_category"
  | "pending_approval";

export interface DocumentReviewReason {
  code: ReviewReasonCode;
  severity: "error" | "warning" | "info";
  field?: "vendor" | "date" | "taxId" | "category";
  details?: string[];
}

function extractValidationErrors(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  const rec = raw as {
    review_decisions?: { validation_errors?: Array<{ path?: string; message?: string }> };
    parse_result?: { validation_errors?: Array<{ path?: string; message?: string }> };
  };
  const list =
    rec.review_decisions?.validation_errors ??
    rec.parse_result?.validation_errors ??
    [];
  if (!Array.isArray(list)) return [];
  return list
    .map((err) => {
      if (!err || typeof err !== "object") return "";
      const path = typeof err.path === "string" && err.path ? err.path : "";
      const msg = typeof err.message === "string" && err.message ? err.message : "";
      return path && msg ? `${path}: ${msg}` : msg || path;
    })
    .filter(Boolean);
}

export function getDocumentReviewReasons(
  doc: Pick<
    LineWiseDocument,
    | "status"
    | "vendor"
    | "date"
    | "taxId"
    | "category"
    | "items"
    | "taxes"
    | "perceptions"
    | "discounts"
    | "total"
    | "imputed"
    | "raw"
  > &
    Partial<Pick<LineWiseDocument, "mathReconciliation" | "mathOverride">>,
  calculatedTotal?: number,
): DocumentReviewReason[] {
  if (doc.status === "PROCESSING" || doc.status === "FAILED") return [];

  const cents = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100);
  const itemsCents = doc.items.reduce((sum, row) => sum + cents(row.total), 0);
  const exclusiveComputed =
    (itemsCents + cents(doc.taxes) + cents(doc.perceptions) - cents(doc.discounts)) / 100;
  const inclusiveComputed = (itemsCents - cents(doc.discounts)) / 100;
  const isTaxInclusiveVerified =
    (doc.taxes > 0 && cents(inclusiveComputed) === cents(doc.total)) ||
    (doc.mathReconciliation?.tax_mode === "inclusive" &&
      cents(inclusiveComputed) === cents(doc.total));
  const computed =
    calculatedTotal ?? (isTaxInclusiveVerified ? inclusiveComputed : exclusiveComputed);

  const rowErrorIndices: number[] = [];
  doc.items.forEach((row, index) => {
    if (row.quantity > 0 && row.price > 0) {
      const expectedCents = Math.round((Math.round(row.quantity * 1000) * cents(row.price)) / 1000);
      if (Math.abs(cents(row.total) - expectedCents) > 1) {
        rowErrorIndices.push(index + 1);
      }
    }
  });

  const isOverridden =
    Boolean(doc.mathOverride?.reason?.trim()) ||
    doc.mathReconciliation?.status === "overridden";

  const reasons: DocumentReviewReason[] = [];
  if (
    !isOverridden &&
    (cents(computed) !== cents(doc.total) ||
      doc.imputed.includes("total") ||
      cents(doc.total) < 0 ||
      cents(computed) < 0)
  ) {
    const details: string[] = [];
    if (doc.imputed.includes("total")) {
      details.push("MISSING_EXTRACTED_TOTAL");
    }
    if (doc.mathReconciliation?.flags?.includes("POSSIBLE_MISSING_ITEM")) {
      details.push("POSSIBLE_MISSING_ITEM");
    }
    if (doc.mathReconciliation?.flags?.includes("POSSIBLE_OVERCOUNT_OR_DUPLICATE")) {
      details.push("POSSIBLE_OVERCOUNT_OR_DUPLICATE");
    }
    reasons.push({
      code: "math_mismatch",
      severity: "error",
      ...(details.length ? { details } : {}),
    });
  }
  if (!isOverridden && rowErrorIndices.length > 0) {
    reasons.push({
      code: "row_math_mismatch",
      severity: "error",
      details: rowErrorIndices.map((n) => `#${n}`),
    });
  }
  if (doc.imputed.length > 0) {
    reasons.push({ code: "imputed_fields", severity: "warning" });
  }
  if (doc.items.length === 0) {
    reasons.push({ code: "missing_items", severity: "error" });
  }
  if (!doc.vendor.trim()) {
    reasons.push({ code: "missing_vendor", severity: "error", field: "vendor" });
  }
  if (!doc.date.trim()) {
    reasons.push({ code: "missing_date", severity: "error", field: "date" });
  }

  const validationErrors = extractValidationErrors(doc.raw);
  if (validationErrors.length > 0) {
    reasons.push({
      code: "validation_errors",
      severity: "error",
      details: validationErrors,
    });
  }

  const hasBlockingReason = reasons.length > 0;
  if (doc.status === "NEEDS_REVIEW") {
    if (!doc.taxId.trim()) {
      reasons.push({ code: "missing_tax_id", severity: "warning", field: "taxId" });
    }
    if (!doc.category.trim()) {
      reasons.push({ code: "missing_category", severity: "warning", field: "category" });
    }
    if (!hasBlockingReason) {
      reasons.push({ code: "pending_approval", severity: "info" });
    }
  }

  return reasons;
}
