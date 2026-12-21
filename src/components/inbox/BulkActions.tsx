"use client";

import { useState } from "react";
import { Download, LoaderCircle, Save, Trash2, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  deleteDocument,
  invalidateAccountDocuments,
  saveUpload,
  useUntrackUploads,
} from "@/lib/api-adapter";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/format";
import type { LineWiseDocument } from "@/types/linewise";
import { useInboxMessages, type InboxMessages } from "./messages";

export function exportDocumentsCsv(docs: LineWiseDocument[], locale: string, m: InboxMessages) {
  const delimiter = /-(US|MX)$/i.test(locale) ? "," : ";";
  const quote = (value: string) => {
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const rows = [
    ["ID", m.vendor, m.date, m.total],
    ...docs.map(doc => [doc.id, doc.vendor, formatDate(doc.date, locale),
      doc.status === "FAILED" || doc.status === "PROCESSING" ? "" : formatMoney(doc.total, doc.currency, locale)]),
  ];
  const csv = rows.map(row => row.map(quote).join(delimiter)).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "linewise.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BulkActions({ docs, clear }: { docs: LineWiseDocument[]; clear: () => void }) {
  const m = useInboxMessages();
  const { account, locale } = useI18n();
  const client = useQueryClient();
  const untrackUploads = useUntrackUploads();
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<"save" | "delete" | null>(null);
  const eligible = docs.filter(doc => doc.uploadId && !doc.synced && doc.status === "VERIFIED");
  const busy = saving || deleting;

  async function save() {
    setSaving(true);
    setConfirmDelete(false);
    setError(null);
    try {
      for (const doc of eligible) await saveUpload(doc.uploadId!, doc);
      clear();
    } catch {
      setError("save");
    } finally {
      await invalidateAccountDocuments(client, account);
      setSaving(false);
    }
  }

  async function removeSelected() {
    setDeleting(true);
    setError(null);
    const removedUploadIds: string[] = [];
    let failed = false;
    try {
      for (const doc of docs) {
        try {
          await deleteDocument(doc);
          if (doc.uploadId) removedUploadIds.push(doc.uploadId);
          else if (!doc.ticketId) removedUploadIds.push(doc.id);
        } catch {
          failed = true;
        }
      }
      untrackUploads(removedUploadIds);
      if (failed) {
        setError("delete");
      } else {
        setConfirmDelete(false);
        clear();
      }
    } finally {
      await invalidateAccountDocuments(client, account);
      setDeleting(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-3">
    <span className="mr-auto text-xs font-semibold tabular-nums">{m.selected} · {docs.length}</span>
    <button type="button" className="lw-btn" disabled={busy} onClick={() => exportDocumentsCsv(docs, locale, m)}><Download size={15}/>{m.download}</button>
    {!!eligible.length && <button type="button" className="lw-primary" disabled={busy} onClick={save}><Save size={15}/>{m.save} ({eligible.length})</button>}
    {confirmDelete ? (
      <>
        <button
          type="button"
          className="lw-btn border-[var(--status-error-fg)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
          disabled={busy}
          onClick={() => void removeSelected()}
        >
          {deleting ? <LoaderCircle size={15} className="animate-spin"/> : <Trash2 size={15}/>}
          {deleting ? m.deleting : `${m.confirmDelete} (${docs.length})`}
        </button>
        <button type="button" className="lw-btn" disabled={busy} onClick={() => setConfirmDelete(false)}>
          {m.cancelDelete}
        </button>
      </>
    ) : (
      <button
        type="button"
        className="lw-btn text-[var(--status-error-fg)]"
        disabled={busy}
        onClick={() => {
          setError(null);
          setConfirmDelete(true);
        }}
      >
        <Trash2 size={15}/>
        {m.delete} ({docs.length})
      </button>
    )}
    <button type="button" aria-label={m.clear} className="rounded-lg p-2 hover:bg-card" disabled={busy} onClick={() => { setConfirmDelete(false); clear(); }}><X size={16}/></button>
    {error && <p role="alert" className="w-full text-[var(--status-error-fg)]">{error === "delete" ? m.deleteError : m.saveError}</p>}
  </div>;
}
