"use client";

import { useState } from "react";
import { Download, Save, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { documentKey, saveUpload } from "@/lib/api-adapter";
import { useCorrections } from "@/lib/adapters/workspace";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatMoney } from "@/lib/format";
import type { LineWiseDocument } from "@/types/linewise";
import { useInboxMessages, type InboxMessages } from "./messages";

function exportSelection(docs: LineWiseDocument[], locale: string, m: InboxMessages) {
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
  const { locale } = useI18n();
  const client = useQueryClient();
  const [corrections] = useCorrections();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  // /save persists the original extraction. Never silently discard local edits.
  const eligible = docs.filter(doc => doc.uploadId && !doc.synced && doc.status === "VERIFIED" && !corrections[doc.uploadId]);

  async function save() {
    setSaving(true);
    setError(false);
    try {
      for (const doc of eligible) await saveUpload(doc.uploadId!);
      clear();
    } catch {
      setError(true);
    } finally {
      await client.invalidateQueries({ queryKey: documentKey });
      setSaving(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2 border-b bg-muted px-4 py-3">
    <span className="mr-auto text-xs font-semibold tabular-nums">{m.selected} · {docs.length}</span>
    <button className="lw-btn" onClick={() => exportSelection(docs, locale, m)}><Download size={15}/>{m.download}</button>
    {!!eligible.length && <button className="lw-primary" disabled={saving} onClick={save}><Save size={15}/>{m.save} ({eligible.length})</button>}
    <button aria-label={m.clear} className="rounded-lg p-2 hover:bg-card" disabled={saving} onClick={clear}><X size={16}/></button>
    {error && <p role="alert" className="w-full text-[var(--status-error-fg)]">{m.saveError}</p>}
  </div>;
}
