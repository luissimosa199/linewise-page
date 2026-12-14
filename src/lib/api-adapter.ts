"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useLocal, useRules } from "@/lib/adapters/workspace";
import type { Ticket, TicketsRequest } from "@/types";
import type { LineWiseDocument, ReceiptStatus } from "@/types/linewise";

export const documentKey = ["documents"] as const;
const pending: string[] = [];
const cents = (amount: number) => Math.round(amount * 100);
export function reconcile(doc: LineWiseDocument) {
  return (doc.items.reduce((sum, row) => sum + cents(row.total), 0)
    + cents(doc.taxes) + cents(doc.perceptions) - cents(doc.discounts)) / 100;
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
  const items = (ticket?.ticket_items ?? parsed?.items ?? []).map((line, index) => {
    for (const field of ["name", "quantity", "price", "total"] as const) {
      if (line[field] == null || line[field] === "") imputed.push(`items.${index}.${field}`);
    }
    const quantity = Number(line.quantity ?? 1);
    const total = Number(line.total ?? quantity * Number(line.price));
    const price = Number(line.price ?? (quantity ? total / quantity : 0));
    return { name: line.name ?? "", quantity, total, price };
  });
  const adjustments = ticket
    ? (ticket.discount?.desc_items ?? []).map(row => ({ name: row.desc_name, total: -Math.abs(Number(row.desc_amount)) }))
    : (parsed?.adjustments ?? []).map(row => ({ name: row.name ?? "", total: Number(row.total) }));
  const discounts = adjustments.reduce((sum, row) => sum - Math.min(0, cents(row.total)), 0) / 100;
  const taxes =
    ticket && ticket.taxes !== undefined
      ? Number(ticket.taxes)
      : adjustments.reduce((sum, row) => sum + Math.max(0, cents(row.total)), 0) / 100;
  const perceptions = ticket && ticket.perceptions !== undefined ? Number(ticket.perceptions) : 0;
  const doc: LineWiseDocument = {
    id: raw.id, ticketId, uploadId, synced: Boolean(ticketId), raw,
    revision: ticket?.revision,
    originalExtraction: (ticket?.original_extraction as ReceiptStatus["parse_result"]) ?? parsed ?? null,
    previewUrl: uploadId ? `/api/receipt-uploads/${uploadId}/preview` : undefined,
    originalUrl: uploadId ? `/api/receipt-uploads/${uploadId}/original` : undefined,
    vendor: header?.supermarket ?? "", taxId: header?.tax_id ?? "",
    address: header?.address ?? "", paymentMethod: header?.payment_method ?? "",
    date: header?.date ?? "", category: ticket?.category ?? "",
    // Legacy Argentine supermarket tickets carry no currency field.
    currency: header?.currency || "ARS",
    items, imputed, adjustments, discounts, taxes, perceptions,
    total: Number(header?.total_amount ?? 0), status: "VERIFIED",
  };
  if (upload && upload.status !== "saved") {
    doc.status = upload.status === "failed" ? "FAILED" : "PROCESSING";
    return doc;
  }
  if (header?.total_amount == null || header.total_amount === "") {
    doc.total = reconcile(doc);
    imputed.push("total");
  }
  if (
    !items.length ||
    !doc.vendor ||
    !doc.date ||
    imputed.length ||
    cents(reconcile(doc)) !== cents(doc.total) ||
    ticket?.review_status === "needs_review"
  ) {
    doc.status = "NEEDS_REVIEW";
  }
  return doc;
}

async function request<T>(
  url: string,
  method = "GET",
  body?: unknown,
  idempotencyKey?: string,
): Promise<T | null> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const res = await fetch(url, {
    cache: "no-store",
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404 || res.status === 405 || res.status === 204) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export function buildTicketPayload(doc: LineWiseDocument) {
  const discountItems = doc.adjustments
    .filter(adj => adj.total < 0)
    .map(adj => ({ desc_name: adj.name || "Discount", desc_amount: Math.abs(adj.total) }));
  const totalAdjustmentsDiscount = discountItems.reduce((sum, d) => sum + d.desc_amount, 0);
  if (doc.discounts > 0 && Math.abs(totalAdjustmentsDiscount - doc.discounts) > 0.01) {
    discountItems.push({
      desc_name: "Discounts",
      desc_amount: Number(Math.max(0, doc.discounts - totalAdjustmentsDiscount).toFixed(2)),
    });
  }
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
    review_status: doc.status === "VERIFIED" ? "verified" : "needs_review",
    review_decisions: {
      imputed: doc.imputed,
      reconciled_total: reconcile(doc),
    },
    ticket_items: doc.items.map(item => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      total: item.total,
    })),
    discounts: discountItems,
  };
}

export async function saveUpload(id: string, doc?: LineWiseDocument, idempotencyKey?: string) {
  const response = await request<{ ticket_id: string; already_saved: boolean }>(
    `/api/receipt-uploads/${encodeURIComponent(id)}/save`,
    "POST",
    doc ? buildTicketPayload(doc) : undefined,
    idempotencyKey,
  );
  if (!response?.ticket_id) throw new Error("Missing ticket");
  return response;
}

export async function saveDocument(doc: LineWiseDocument, idempotencyKey?: string) {
  if (doc.ticketId) {
    const updated = await request<SavedTicket>(
      `/api/tickets/${encodeURIComponent(doc.ticketId)}`,
      "PATCH",
      buildTicketPayload(doc),
      idempotencyKey,
    );
    if (!updated?.id) throw new Error("Missing ticket");
    return { ticket_id: updated.id, already_saved: false };
  }
  if (doc.uploadId) {
    return saveUpload(doc.uploadId, doc, idempotencyKey);
  }
  throw new Error("Document has no ticketId or uploadId");
}

const readUpload = (id: string) => request<ReceiptStatus>("/api/receipt-uploads/" + encodeURIComponent(id));

async function readUploads(ids: string[]) {
  const uploads = await request<ReceiptStatus[]>("/api/receipt-uploads");
  if (uploads) return uploads;
  return (await Promise.all(ids.map(readUpload))).filter((job): job is ReceiptStatus => Boolean(job));
}

async function readTickets() {
  const tickets: SavedTicket[] = [];
  for (let page = 1; ; page++) {
    const result = await request<TicketsRequest>("/api/tickets?page=" + page);
    if (!result?.tickets?.length) break;
    tickets.push(...result.tickets);
    if (tickets.length >= result.total || !result.total) break;
  }
  return tickets;
}

function useApplyEdits() {
  const [rules] = useRules();
  return useCallback((doc: LineWiseDocument) => {
    if (doc.status === "PROCESSING" || doc.status === "FAILED") return doc;
    const rule = rules.find(r => r.retroactive && r.vendor.toLowerCase() === doc.vendor.toLowerCase());
    return rule ? { ...doc, category: rule.category } : doc;
  }, [rules]);
}

export function useTrackUpload() {
  const [, setIds] = useLocal("uploads", pending);
  const client = useQueryClient();
  return useCallback((id: string) => {
    setIds(ids => [id, ...ids.filter(other => other !== id)].slice(0, 100));
    void client.invalidateQueries({ queryKey: documentKey });
  }, [client, setIds]);
}

export function useDocuments() {
  const [ids] = useLocal("uploads", pending);
  const apply = useApplyEdits();
  return useQuery({
    queryKey: [...documentKey, "inbox", ids],
    queryFn: async () => {
      const [tickets, uploads] = await Promise.all([readTickets(), readUploads(ids)]);
      // Pages can overlap when a ticket is saved mid-fetch. Keep one row per
      // identity before matching similar receipts or aggregating spend.
      const known = new Set<string>();
      const saved: LineWiseDocument[] = [];
      for (const ticket of tickets) {
        if (known.has(ticket.id)) continue;
        known.add(ticket.id);
        saved.push(normalizeDocument(ticket));
      }
      for (const doc of saved) if (doc.uploadId) known.add(doc.uploadId);
      const drafts: LineWiseDocument[] = [];
      for (const job of uploads) {
        if (job.ticket_id || known.has(job.id)) continue;
        known.add(job.id);
        drafts.push(normalizeDocument(job));
      }
      return [...drafts, ...saved];
    },
    select: useCallback((docs: LineWiseDocument[]) => {
      const seen = new Map<string, string>();
      return docs.map(apply).reverse().map(doc => {
        if (!doc.vendor || !doc.date || !doc.total || !doc.items.length) return doc;
        const key = JSON.stringify([doc.vendor.toLowerCase(), doc.date, doc.currency, doc.total, doc.items]);
        const duplicateOf = seen.get(key);
        if (duplicateOf) return { ...doc, duplicateOf, status: "DUPLICATE" as const };
        seen.set(key, doc.id);
        return doc;
      }).reverse();
    }, [apply]),
    refetchInterval: query => query.state.data?.some(doc => doc.status === "PROCESSING") ? 5000 : 60000,
    retry: 1,
  });
}

export function useDocument(id: string) {
  const apply = useApplyEdits();
  const client = useQueryClient();
  return useQuery({
    queryKey: [...documentKey, "detail", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const known = client.getQueriesData<LineWiseDocument[]>({ queryKey: [...documentKey, "inbox"] })
        .flatMap(([, docs]) => docs ?? []).find(doc => doc.id === id);
      const raw = (known?.uploadId === id ? await readUpload(id) :
        await request<SavedTicket>("/api/tickets/" + encodeURIComponent(id)) ?? await readUpload(id));
      if (!raw) throw new Error("404");
      return normalizeDocument(raw);
    },
    select: apply, retry: 1,
    refetchInterval: query => query.state.data?.status === "PROCESSING" ? 3000 : false,
  });
}
