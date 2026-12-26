"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useLocal } from "@/lib/adapters/workspace";
import { useI18n } from "@/lib/i18n";
import {
  matchVendorRule,
  vendorRulesQueryKey,
  type VendorMemoryRule,
  type VendorRulePayload,
} from "@/lib/vendor-rules";
import {
  analyticsDocumentsKey,
  annotateExactDuplicates,
  buildTicketsApiUrl,
  computeInboxSummary,
  DEFAULT_INBOX_STATE,
  hasInFlightUploads,
  inboxQueryKey,
  inboxScopeKey,
  isInFlightUploadStatus,
  itemsSearchKey,
  mergeInboxPage,
  statsQueryKey,
  ticketQueryKey,
  uploadsQueryKey,
  type InboxQueryState,
  type InboxSummary,
} from "@/lib/inbox-query";
import {
  evaluateDocumentMath,
  parseChunkSummary,
  parseMathOverrideAudit,
  parseMathReconciliationReport,
  parseTaxBreakdownLines,
} from "@/lib/math-reconciliation";
import type { Ticket, TicketsRequest } from "@/types";
import type { LineWiseDocument, ReceiptStatus } from "@/types/linewise";

export const documentKey = ["documents"] as const;
const pending: string[] = [];
const cents = (amount: number) => Math.round((amount + Math.sign(amount) * Number.EPSILON) * 100);

export function reconcile(doc: LineWiseDocument) {
  return evaluateDocumentMath(doc).computed_total;
}

type SavedTicket = Ticket;

export function normalizeDocument(raw: ReceiptStatus | SavedTicket): LineWiseDocument {
  const ticket = "ticket_items" in raw ? raw : undefined;
  const upload = "status" in raw ? raw : undefined;
  const parsed = upload?.parse_result;
  const header = ticket ?? parsed?.tickets?.[0];
  const uploadId =
    upload?.id ??
    ticket?.receipt_upload_id ??
    /^receipt-upload:([0-9a-f-]+)$/i.exec(ticket?.og_ticket_url ?? "")?.[1] ??
    undefined;
  const ticketId = ticket?.id ?? upload?.ticket_id ?? undefined;
  const imputed: string[] = [];
  const originalExtraction =
    (ticket?.original_extraction as ReceiptStatus["parse_result"]) ?? parsed ?? null;
  const items = (ticket?.ticket_items ?? parsed?.items ?? []).map((line, index) => {
    for (const field of ["name", "quantity", "price", "total"] as const) {
      if (line[field] == null || line[field] === "") imputed.push(`items.${index}.${field}`);
    }
    const quantity = Number(line.quantity ?? 1);
    const total = Number(line.total ?? quantity * Number(line.price));
    const price = Number(line.price ?? (quantity ? total / quantity : 0));
    const rawProvenance =
      "chunk_provenance" in line
        ? line.chunk_provenance
        : originalExtraction?.items?.[index]?.chunk_provenance;
    return {
      name: line.name ?? "",
      quantity,
      total,
      price,
      ...(rawProvenance ? { chunkProvenance: rawProvenance } : {}),
    };
  });
  const adjustments = ticket
    ? (ticket.discount?.desc_items ?? []).map((row) => ({
        name: row.desc_name,
        total: -Math.abs(Number(row.desc_amount)),
      }))
    : (parsed?.adjustments ?? []).map((row) => ({ name: row.name ?? "", total: Number(row.total) }));
  const discounts = adjustments.reduce((sum, row) => sum - Math.min(0, cents(row.total)), 0) / 100;
  const taxes =
    ticket && ticket.taxes !== undefined
      ? Number(ticket.taxes)
      : adjustments.reduce((sum, row) => sum + Math.max(0, cents(row.total)), 0) / 100;
  const perceptions = ticket && ticket.perceptions !== undefined ? Number(ticket.perceptions) : 0;
  const provenance =
    ticket?.provenance && typeof ticket.provenance === "object"
      ? (ticket.provenance as {
          page_count?: unknown;
          source_content_type?: unknown;
          chunk_summary?: unknown;
          math_reconciliation?: unknown;
          tax_lines?: unknown;
        })
      : undefined;
  const reviewDecisions =
    ticket?.review_decisions && typeof ticket.review_decisions === "object"
      ? (ticket.review_decisions as { math_override?: unknown })
      : undefined;
  const rawPageCount = Number(
    parsed?.page_count ?? originalExtraction?.page_count ?? provenance?.page_count ?? 1,
  );
  const pageCount = Number.isFinite(rawPageCount) && rawPageCount >= 1 ? Math.floor(rawPageCount) : 1;
  const sourceContentType =
    upload?.content_type ??
    parsed?.source_content_type ??
    originalExtraction?.source_content_type ??
    (typeof provenance?.source_content_type === "string" ? provenance.source_content_type : undefined);
  const chunkSummary = parseChunkSummary(
    parsed?.chunk_summary ?? originalExtraction?.chunk_summary ?? provenance?.chunk_summary,
  );
  const mathReconciliation = parseMathReconciliationReport(
    ticket?.math_reconciliation ??
      provenance?.math_reconciliation ??
      parsed?.math_reconciliation ??
      originalExtraction?.math_reconciliation,
  );
  const mathOverride =
    parseMathOverrideAudit(reviewDecisions?.math_override) ?? mathReconciliation?.override ?? null;
  const taxLines = parseTaxBreakdownLines(provenance?.tax_lines);

  const doc: LineWiseDocument = {
    id: raw.id,
    ticketId,
    uploadId,
    synced: Boolean(ticketId),
    duplicateOfUploadId: upload?.duplicate_of_upload_id ?? null,
    duplicateOfTicketId: upload?.duplicate_of_ticket_id ?? null,
    duplicateReason: upload?.duplicate_reason ?? null,
    duplicateDistance: upload?.duplicate_distance ?? null,
    duplicateResolution: upload?.duplicate_resolution ?? null,
    raw,
    revision: ticket?.revision,
    originalExtraction,
    previewUrl: uploadId ? `/api/receipt-uploads/${uploadId}/preview` : undefined,
    originalUrl: uploadId ? `/api/receipt-uploads/${uploadId}/original` : undefined,
    pageCount,
    sourceContentType,
    chunkSummary,
    mathReconciliation,
    mathOverride,
    taxLines,
    vendor: header?.supermarket ?? "",
    taxId: header?.tax_id ?? "",
    address: header?.address ?? "",
    paymentMethod: header?.payment_method ?? "",
    date: header?.date ?? "",
    category: ticket?.category ?? parsed?.tickets?.[0]?.category ?? "",
    // Legacy Argentine supermarket tickets carry no currency field.
    currency: header?.currency || "ARS",
    items,
    imputed,
    adjustments,
    discounts,
    taxes,
    perceptions,
    total: Number(header?.total_amount ?? 0),
    status: "VERIFIED",
  };
  if (upload && upload.status !== "saved") {
    doc.status = upload.status === "failed" ? "FAILED" : "PROCESSING";
    return doc;
  }
  if (header?.total_amount == null || header.total_amount === "") {
    doc.total = Math.max(0, reconcile(doc));
    imputed.push("total");
  }
  const liveMath = evaluateDocumentMath(doc);
  if (
    !items.length ||
    !doc.vendor ||
    !doc.date ||
    imputed.length ||
    liveMath.status === "mismatch" ||
    parsed?.review_status === "needs_review" ||
    ticket?.review_status === "needs_review"
  ) {
    doc.status = "NEEDS_REVIEW";
  }
  return doc;
}

async function request<T>(
  url: string,
  options?: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    signal?: AbortSignal;
  },
): Promise<T | null> {
  const method = options?.method ?? "GET";
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) headers["Content-Type"] = "application/json";
  if (options?.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  const res = await fetch(url, {
    cache: "no-store",
    method,
    headers,
    signal: options?.signal,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 404 || res.status === 405 || res.status === 204) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export function buildTicketPayload(doc: LineWiseDocument) {
  const discountItems = doc.adjustments
    .filter((adj) => adj.total < 0)
    .map((adj) => ({ desc_name: adj.name || "Discount", desc_amount: Math.abs(adj.total) }));
  const totalAdjustmentsDiscount = discountItems.reduce((sum, d) => sum + d.desc_amount, 0);
  if (doc.discounts > 0 && Math.abs(totalAdjustmentsDiscount - doc.discounts) > 0.01) {
    discountItems.push({
      desc_name: "Discounts",
      desc_amount: Number(Math.max(0, doc.discounts - totalAdjustmentsDiscount).toFixed(2)),
    });
  }
  const liveMath = evaluateDocumentMath(doc);
  return {
    supermarket: doc.vendor.trim(),
    address: doc.address.trim(),
    date: doc.date.trim(),
    payment_method: doc.paymentMethod.trim(),
    tax_id: doc.taxId.trim(),
    currency: (doc.currency || "ARS").trim().toUpperCase(),
    category: doc.category.trim(),
    total_amount: doc.total,
    taxes: doc.taxes,
    perceptions: doc.perceptions,
    ...(doc.taxLines && doc.taxLines.length > 0 ? { tax_lines: doc.taxLines } : {}),
    ...(doc.mathOverride?.reason?.trim()
      ? {
          math_override: {
            reason: doc.mathOverride.reason.trim(),
            note: doc.mathOverride.note?.trim() || null,
            delta_accepted: liveMath.delta,
          },
        }
      : doc.mathOverride === null
      ? { math_override: null }
      : {}),
    review_status: doc.status === "VERIFIED" ? "verified" : "needs_review",
    review_decisions: {
      imputed: doc.imputed,
      reconciled_total: liveMath.computed_total,
    },
    ticket_items: doc.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      total: item.total,
    })),
    discounts: discountItems,
  };
}

export async function resolveDuplicateUpload(
  id: string,
  action: "keep_both" | "discard" | "replace",
) {
  const response = await request<ReceiptStatus>(
    `/api/receipt-uploads/${encodeURIComponent(id)}/resolve-duplicate`,
    { method: "POST", body: { action } },
  );
  if (!response?.id) throw new Error("Failed to resolve duplicate");
  return response;
}

export async function saveUpload(id: string, doc?: LineWiseDocument, idempotencyKey?: string) {
  const response = await request<{ ticket_id: string; already_saved: boolean }>(
    `/api/receipt-uploads/${encodeURIComponent(id)}/save`,
    {
      method: "POST",
      body: doc ? buildTicketPayload(doc) : undefined,
      idempotencyKey,
    },
  );
  if (!response?.ticket_id) throw new Error("Missing ticket");
  return response;
}

export async function saveDocument(doc: LineWiseDocument, idempotencyKey?: string) {
  if (doc.ticketId) {
    const updated = await request<SavedTicket>(`/api/tickets/${encodeURIComponent(doc.ticketId)}`, {
      method: "PATCH",
      body: buildTicketPayload(doc),
      idempotencyKey,
    });
    if (!updated?.id) throw new Error("Missing ticket");
    return { ticket_id: updated.id, already_saved: false };
  }
  if (doc.uploadId) {
    return saveUpload(doc.uploadId, doc, idempotencyKey);
  }
  throw new Error("Document has no ticketId or uploadId");
}

export async function deleteDocument(doc: Pick<LineWiseDocument, "id" | "ticketId" | "uploadId">) {
  if (doc.ticketId) {
    const res = await fetch(`/api/tickets/${encodeURIComponent(doc.ticketId)}`, {
      method: "DELETE",
      cache: "no-store",
    });
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
    if (doc.uploadId) {
      // Best-effort cleanup of linked upload so it does not reappear as an unsaved draft.
      await fetch(`/api/receipt-uploads/${encodeURIComponent(doc.uploadId)}`, {
        method: "DELETE",
        cache: "no-store",
      }).catch(() => undefined);
    }
    return;
  }
  const uploadId = doc.uploadId ?? doc.id;
  const res = await fetch(`/api/receipt-uploads/${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
    cache: "no-store",
  });
  if (!res.ok && res.status !== 404) throw new Error(String(res.status));
}

export function useUntrackUploads() {
  const [, setIds] = useLocal("uploads", pending);
  return useCallback(
    (removedIds: string[]) => {
      if (!removedIds.length) return;
      const drop = new Set(removedIds);
      setIds((ids) => ids.filter((id) => !drop.has(id)));
    },
    [setIds],
  );
}

export async function invalidateAccountDocuments(
  client: QueryClient,
  account: string,
  documentId?: string,
) {
  const tasks: Promise<unknown>[] = [
    client.invalidateQueries({ queryKey: inboxScopeKey(account) }),
    client.invalidateQueries({ queryKey: uploadsQueryKey(account) }),
    client.invalidateQueries({ queryKey: statsQueryKey(account) }),
    client.invalidateQueries({ queryKey: analyticsDocumentsKey(account) }),
    client.invalidateQueries({ queryKey: ["items", account] }),
  ];
  if (documentId) {
    tasks.push(client.invalidateQueries({ queryKey: ticketQueryKey(account, documentId) }));
  }
  await Promise.all(tasks);
}

const INBOX_RETURN_PREFIX = "linewise:v1:inbox-return:";

export function rememberInboxReturnHref(account: string, href: string) {
  if (typeof window === "undefined" || !href.startsWith("/inbox")) return;
  try {
    sessionStorage.setItem(INBOX_RETURN_PREFIX + account, href);
  } catch {
    // Ignore storage failures in private browsing modes.
  }
}

export function getInboxReturnHref(account: string): string {
  if (typeof window === "undefined") return "/inbox";
  try {
    const saved = sessionStorage.getItem(INBOX_RETURN_PREFIX + account);
    return saved && saved.startsWith("/inbox") ? saved : "/inbox";
  } catch {
    return "/inbox";
  }
}

const readUpload = (id: string, signal?: AbortSignal) =>
  request<ReceiptStatus>("/api/receipt-uploads/" + encodeURIComponent(id), { signal });

async function readUploads(ids: string[], signal?: AbortSignal): Promise<ReceiptStatus[]> {
  const uploads = await request<ReceiptStatus[]>("/api/receipt-uploads", { signal });
  if (uploads) return uploads;
  const fallback = await Promise.all(ids.map((id) => readUpload(id, signal)));
  return fallback.filter((job): job is ReceiptStatus => Boolean(job));
}

async function readTicketPage(state: InboxQueryState, signal?: AbortSignal): Promise<TicketsRequest> {
  const result = await request<TicketsRequest>(buildTicketsApiUrl(state), { signal });
  if (!result || !Array.isArray(result.tickets)) {
    return {
      tickets: [],
      total: Number(result?.total ?? 0),
      page: state.page,
      limit: state.limit,
      hasNextPage: false,
      summary: result?.summary,
    };
  }
  return result;
}

export async function fetchAllFilteredDocuments(
  state: InboxQueryState,
  uploads: LineWiseDocument[],
  signal?: AbortSignal,
): Promise<LineWiseDocument[]> {
  const seen = new Set<string>();
  const tickets: LineWiseDocument[] = [];
  const exportLimit = 100;

  for (let page = 1; ; page++) {
    const result = await readTicketPage({ ...state, page, limit: exportLimit }, signal);
    if (!result.tickets.length) break;
    let added = 0;
    for (const ticket of result.tickets) {
      if (seen.has(ticket.id)) continue;
      seen.add(ticket.id);
      tickets.push(normalizeDocument(ticket));
      added++;
    }
    const fetchedTotal = result.total || 0;
    if (!result.hasNextPage || (fetchedTotal > 0 && tickets.length >= fetchedTotal) || added === 0) {
      break;
    }
  }

  return mergeInboxPage({
    tickets: annotateExactDuplicates(tickets),
    uploads,
    page: 1,
    state: { ...state, page: 1, limit: exportLimit },
  });
}

export function useVendorRules() {
  const { account } = useI18n();
  return useQuery({
    queryKey: vendorRulesQueryKey(account),
    queryFn: async ({ signal }) => {
      const rules = await request<VendorMemoryRule[]>("/api/vendor-rules", { signal });
      return rules ?? [];
    },
    refetchInterval: false,
    retry: 1,
  });
}

export function useUpsertVendorRule() {
  const { account } = useI18n();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (payload: VendorRulePayload) => {
      const created = await request<VendorMemoryRule>("/api/vendor-rules", {
        method: "POST",
        body: payload,
      });
      if (!created) throw new Error("Failed to save vendor rule");
      return created;
    },
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: vendorRulesQueryKey(account) });
      if (saved.retroactive || (saved.updated_tickets ?? 0) > 0) {
        await invalidateAccountDocuments(client, account);
      }
    },
  });
}

export function useUpdateVendorRule() {
  const { account } = useI18n();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: VendorRulePayload }) => {
      const updated = await request<VendorMemoryRule>(
        `/api/vendor-rules/${encodeURIComponent(id)}`,
        { method: "PATCH", body: patch },
      );
      if (!updated) throw new Error("Failed to update vendor rule");
      return updated;
    },
    onSuccess: async (updated) => {
      await client.invalidateQueries({ queryKey: vendorRulesQueryKey(account) });
      if (updated.retroactive || (updated.updated_tickets ?? 0) > 0) {
        await invalidateAccountDocuments(client, account);
      }
    },
  });
}

export function useDeleteVendorRule() {
  const { account } = useI18n();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await request<{ deleted: true; id: string }>(
        `/api/vendor-rules/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      return id;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: vendorRulesQueryKey(account) });
    },
  });
}

function useApplyEdits() {
  const { data: rules = [] } = useVendorRules();
  return useCallback(
    (doc: LineWiseDocument) => {
      if (doc.status === "PROCESSING" || doc.status === "FAILED") return doc;
      // Saved tickets already carry persisted backend values; preview learned defaults on unfiled uploads or blank categories.
      if (doc.ticketId && doc.category) return doc;
      const rule = matchVendorRule(rules, { taxId: doc.taxId, vendor: doc.vendor });
      if (!rule) return doc;
      if (doc.ticketId && !rule.retroactive) return doc;
      return {
        ...doc,
        vendor: !doc.ticketId && rule.canonical_vendor_name ? rule.canonical_vendor_name : doc.vendor,
        category: rule.default_category || doc.category,
      };
    },
    [rules],
  );
}

export function useTrackUpload() {
  const { account } = useI18n();
  const [, setIds] = useLocal("uploads", pending);
  const client = useQueryClient();
  return useCallback(
    (id: string) => {
      setIds((ids) => [id, ...ids.filter((other) => other !== id)].slice(0, 100));
      void invalidateAccountDocuments(client, account, id);
    },
    [account, client, setIds],
  );
}

export function useReceiptUploads() {
  const { account } = useI18n();
  const [ids] = useLocal("uploads", pending);
  const client = useQueryClient();
  const prevInFlight = useRef<Set<string>>(new Set());

  const query = useQuery({
    queryKey: uploadsQueryKey(account),
    queryFn: ({ signal }) => readUploads(ids, signal),
    // Poll only while at least one upload is still in a non-terminal state.
    refetchInterval: (q) => (hasInFlightUploads(q.state.data) ? 5000 : false),
    retry: 1,
  });

  // When an in-flight upload reaches a terminal state, refresh inbox & stats once.
  useEffect(() => {
    const current = new Set(
      (query.data ?? [])
        .filter((job) => isInFlightUploadStatus(job.status))
        .map((job) => job.id),
    );
    const finished = Array.from(prevInFlight.current).some((id) => !current.has(id));
    prevInFlight.current = current;
    if (finished) {
      void Promise.all([
        client.invalidateQueries({ queryKey: inboxScopeKey(account) }),
        client.invalidateQueries({ queryKey: statsQueryKey(account) }),
      ]);
    }
  }, [account, client, query.data]);

  return query;
}

export function useInboxPage(
  state: InboxQueryState,
  matchedTicketIds?: ReadonlyMap<string, string>,
) {
  const { account } = useI18n();
  const apply = useApplyEdits();
  const uploadsQuery = useReceiptUploads();

  const ticketsQuery = useQuery({
    queryKey: inboxQueryKey(account, state),
    queryFn: ({ signal }) => readTicketPage(state, signal),
    placeholderData: keepPreviousData,
    refetchInterval: false,
    retry: 1,
  });

  const normalizedUploads = useMemo(
    () => (uploadsQuery.data ?? []).map((job) => apply(normalizeDocument(job))),
    [uploadsQuery.data, apply],
  );

  const normalizedTickets = useMemo(() => {
    const raw = ticketsQuery.data?.tickets ?? [];
    const unique = new Map<string, LineWiseDocument>();
    for (const ticket of raw) {
      if (!unique.has(ticket.id)) {
        unique.set(ticket.id, apply(normalizeDocument(ticket)));
      }
    }
    return annotateExactDuplicates(Array.from(unique.values()));
  }, [ticketsQuery.data?.tickets, apply]);

  const rows = useMemo(
    () =>
      mergeInboxPage({
        tickets: normalizedTickets,
        uploads: normalizedUploads,
        page: state.page,
        state,
        matchedTicketIds,
      }),
    [normalizedTickets, normalizedUploads, state, matchedTicketIds],
  );

  const totalTickets = Number(ticketsQuery.data?.total ?? normalizedTickets.length);
  const effectiveLimit = Number(ticketsQuery.data?.limit ?? state.limit) || state.limit;
  const totalPages = Math.max(1, Math.ceil(totalTickets / effectiveLimit));
  const hasNextPage =
    typeof ticketsQuery.data?.hasNextPage === "boolean"
      ? ticketsQuery.data.hasNextPage
      : state.page < totalPages;

  const summary: InboxSummary = useMemo(
    () =>
      computeInboxSummary({
        serverSummary: ticketsQuery.data?.summary,
        pageTickets: normalizedTickets,
        totalTickets,
        uploads: normalizedUploads,
      }),
    [ticketsQuery.data?.summary, normalizedTickets, totalTickets, normalizedUploads],
  );

  const refetch = useCallback(
    () => Promise.all([ticketsQuery.refetch(), uploadsQuery.refetch()]),
    [ticketsQuery, uploadsQuery],
  );

  return {
    rows,
    uploads: normalizedUploads,
    totalTickets,
    totalPages,
    page: state.page,
    limit: effectiveLimit,
    hasNextPage,
    summary,
    isPending: ticketsQuery.isPending && !ticketsQuery.data,
    isPlaceholderData: ticketsQuery.isPlaceholderData,
    isFetching: ticketsQuery.isFetching || uploadsQuery.isFetching,
    isError: ticketsQuery.isError,
    refetch,
  };
}

export function useInboxSummary() {
  const { account } = useI18n();
  const apply = useApplyEdits();
  const uploadsQuery = useReceiptUploads();
  const summaryState: InboxQueryState = useMemo(
    () => ({ ...DEFAULT_INBOX_STATE, page: 1, limit: 1 }),
    [],
  );

  const ticketsQuery = useQuery({
    queryKey: inboxQueryKey(account, summaryState),
    queryFn: ({ signal }) => readTicketPage(summaryState, signal),
    refetchInterval: false,
    retry: 1,
  });

  const normalizedUploads = useMemo(
    () => (uploadsQuery.data ?? []).map((job) => apply(normalizeDocument(job))),
    [uploadsQuery.data, apply],
  );

  const pageTickets = useMemo(
    () => (ticketsQuery.data?.tickets ?? []).map((t) => apply(normalizeDocument(t))),
    [ticketsQuery.data?.tickets, apply],
  );

  const summary = useMemo(
    () =>
      computeInboxSummary({
        serverSummary: ticketsQuery.data?.summary,
        pageTickets,
        totalTickets: Number(ticketsQuery.data?.total ?? pageTickets.length),
        uploads: normalizedUploads,
      }),
    [ticketsQuery.data?.summary, ticketsQuery.data?.total, pageTickets, normalizedUploads],
  );

  return {
    summary,
    recentVendors: useMemo(
      () =>
        Array.from(
          new Set(
            [...normalizedUploads, ...pageTickets].map((doc) => doc.vendor).filter(Boolean),
          ),
        ),
      [normalizedUploads, pageTickets],
    ),
    isPending: ticketsQuery.isPending,
  };
}

export function useAllSavedDocuments(enabled = true) {
  const { account } = useI18n();
  const apply = useApplyEdits();
  return useQuery({
    queryKey: analyticsDocumentsKey(account),
    enabled,
    queryFn: async ({ signal }) => {
      const seen = new Set<string>();
      const saved: LineWiseDocument[] = [];
      for (let page = 1; ; page++) {
        const result = await readTicketPage(
          { ...DEFAULT_INBOX_STATE, page, limit: 100 },
          signal,
        );
        if (!result.tickets.length) break;
        let added = 0;
        for (const ticket of result.tickets) {
          if (seen.has(ticket.id)) continue;
          seen.add(ticket.id);
          saved.push(normalizeDocument(ticket));
          added++;
        }
        if (!result.hasNextPage || (result.total > 0 && saved.length >= result.total) || added === 0) {
          break;
        }
      }
      return saved;
    },
    select: useCallback((docs: LineWiseDocument[]) => docs.map(apply), [apply]),
    refetchInterval: false,
    retry: 1,
  });
}

export function useDocument(id: string) {
  const { account } = useI18n();
  const apply = useApplyEdits();
  const client = useQueryClient();
  return useQuery({
    queryKey: ticketQueryKey(account, id),
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const cachedUploads = client.getQueryData<ReceiptStatus[]>(uploadsQueryKey(account)) ?? [];
      const isKnownUpload = cachedUploads.some((job) => job.id === id && !job.ticket_id);
      const raw = isKnownUpload
        ? await readUpload(id, signal)
        : (await request<SavedTicket>("/api/tickets/" + encodeURIComponent(id), { signal })) ??
          (await readUpload(id, signal));
      if (!raw) throw new Error("404");
      return normalizeDocument(raw);
    },
    select: apply,
    retry: 1,
    refetchInterval: (query) => (query.state.data?.status === "PROCESSING" ? 3000 : false),
  });
}

export function useItemsSearch(term: string) {
  const { account } = useI18n();
  return useQuery({
    queryKey: itemsSearchKey(account, term),
    enabled: term.length >= 2,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/items?term=" + encodeURIComponent(term), {
        signal,
        cache: "no-store",
      });
      if (!response.ok) return [] as Array<{ ticketId: string; name: string }>;
      return response.json() as Promise<Array<{ ticketId: string; name: string }>>;
    },
  });
}
