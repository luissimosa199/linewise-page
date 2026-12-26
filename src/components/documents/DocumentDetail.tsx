"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, Check, GitCompareArrows, Layers, LoaderCircle, Pencil, ScanLine, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  deleteDocument,
  getInboxReturnHref,
  invalidateAccountDocuments,
  normalizeDocument,
  resolveDuplicateUpload,
  saveUpload,
  useAllSavedDocuments,
  useDocument,
  useUntrackUploads,
} from "@/lib/api-adapter";
import { annotateExactDuplicates, getDocumentReviewReasons, inboxScopeKey } from "@/lib/inbox-query";
import { evaluateDocumentMath } from "@/lib/math-reconciliation";
import { useDestinations } from "@/lib/adapters/workspace";
import { useI18n } from "@/lib/i18n";
import { formatDate, formatQuantity } from "@/lib/format";
import { MoneyCell } from "@/components/ui/MoneyCell";
import { StatusBadge } from "@/components/ui/status-badges";
import type { Ticket, TicketsRequest } from "@/types";
import type { LineWiseDocument } from "@/types/linewise";
import ReceiptViewer from "./ReceiptViewer";
import DeveloperDrawer from "./DeveloperDrawer";
import Editor, { reviewReasonText } from "./Editor";
import { useDocumentStrings } from "./strings";

function DeleteDocumentButton({ doc, backHref }: { doc: LineWiseDocument; backHref: string }) {
  const s = useDocumentStrings();
  const { account } = useI18n();
  const client = useQueryClient();
  const router = useRouter();
  const untrackUploads = useUntrackUploads();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setFailed(false);
    try {
      await deleteDocument(doc);
      untrackUploads([doc.uploadId ?? (!doc.ticketId ? doc.id : "")].filter(Boolean));
      await invalidateAccountDocuments(client, account, doc.id);
      router.replace(backHref);
    } catch {
      setFailed(true);
      setDeleting(false);
    }
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      {confirming ? (
        <>
          <button
            type="button"
            disabled={deleting}
            className="lw-btn border-[var(--status-error-fg)] bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
            onClick={() => void remove()}
          >
            {deleting ? <LoaderCircle size={15} className="animate-spin"/> : <Trash2 size={15}/>}
            {deleting ? s.deleting : s.confirmDelete}
          </button>
          <button type="button" disabled={deleting} className="lw-btn" onClick={() => setConfirming(false)}>
            {s.cancelDelete}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="lw-btn text-[var(--status-error-fg)]"
          onClick={() => {
            setFailed(false);
            setConfirming(true);
          }}
        >
          <Trash2 size={15}/>
          {s.delete}
        </button>
      )}
      {failed && <span role="alert" className="text-xs text-[var(--status-error-fg)]">{s.deleteError}</span>}
    </div>
  );
}

export default function DocumentDetail({ id, diff }: { id: string; diff: boolean }) {
  const s = useDocumentStrings();
  const { account } = useI18n();
  const client = useQueryClient();
  const backHref = getInboxReturnHref(account);
  const { data, isPending, refetch } = useDocument(id);

  // Check already-cached account-scoped inbox pages without triggering a full-history fetch.
  const cachedDocs = client
    .getQueriesData<TicketsRequest>({ queryKey: inboxScopeKey(account) })
    .flatMap(([, page]) => page?.tickets ?? [])
    .filter((t): t is Ticket => Boolean(t?.id));
  const cachedUnique = Array.from(new Map(cachedDocs.map((t) => [t.id, normalizeDocument(t)])).values());
  const cachedAnnotated = annotateExactDuplicates(cachedUnique);
  const cachedMatchId = cachedAnnotated.find((doc) => doc.id === id)?.duplicateOf;

  // Only load saved documents when explicitly viewing the side-by-side duplicate diff without a cache hit.
  const diffLookup = useAllSavedDocuments(diff && !cachedMatchId);
  const diffAnnotated = diff && !cachedMatchId && diffLookup.data ? annotateExactDuplicates(diffLookup.data) : [];
  const otherId = cachedMatchId ?? diffAnnotated.find((doc) => doc.id === id)?.duplicateOf;
  const other =
    cachedAnnotated.find((doc) => doc.id === otherId) ??
    diffAnnotated.find((doc) => doc.id === otherId);

  const processing = data?.status === "PROCESSING";
  if (!data || processing || data.status === "FAILED") return <div role="status" className="lw-card mx-auto max-w-xl space-y-4 p-8 text-center">
    {isPending || processing ? <LoaderCircle className="mx-auto animate-spin text-link"/> : <ScanLine className="mx-auto"/>}
    <h1 className="font-semibold">{isPending ? s.loading : processing ? s.processing : data ? s.failed : s.unavailable}</h1>
    {processing && <p className="lw-muted">{s.background}</p>}
    {data && <DuplicateResolutionBanner doc={data} backHref={backHref}/>}
    <div className="flex flex-wrap justify-center gap-2">
      <Link href={backHref} className="lw-btn">{s.back}</Link>
      {!isPending && !data && <button className="lw-primary" onClick={() => refetch()}>{s.retry}</button>}
      {data && !processing && <Link href="/inbox?upload=true" className="lw-primary">{s.scan}</Link>}
      {data && <DeleteDocumentButton doc={data} backHref={backHref}/>}
    </div>
  </div>;
  if (diff) return <div className="space-y-4">
    <Link className="lw-btn" href={`/documents/${id}`}><ArrowLeft size={16}/>{s.summary}</Link>
    <h1 className="lw-title">{s.compare}</h1>
    {other ? <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {[data, other].map((doc,i) => <div key={doc.id} className="min-w-0 space-y-2">
        <Link className="font-semibold text-link" href={`/documents/${doc.id}`}>{i ? s.previous : s.current}</Link>
        <ReceiptSummary doc={doc} compare={i ? data : other}/>
      </div>)}
    </div> : <p>{diffLookup.isPending ? s.loading : s.noDuplicate}</p>}
  </div>;
  return <Workbench doc={data} duplicate={!!other} backHref={backHref}/>;
}

function DuplicateResolutionBanner({ doc, backHref }: { doc: LineWiseDocument; backHref: string }) {
  const s = useDocumentStrings();
  const { account } = useI18n();
  const client = useQueryClient();
  const router = useRouter();
  const untrackUploads = useUntrackUploads();
  const [busy, setBusy] = useState<"keep_both" | "replace" | "discard" | null>(null);
  const [failed, setFailed] = useState(false);
  if (!doc.uploadId || doc.ticketId || doc.duplicateResolution !== "pending") return null;
  const targetId = doc.duplicateOfTicketId || doc.duplicateOfUploadId;
  const canReplace = Boolean(targetId) && (!doc.duplicateOfTicketId || doc.status !== "PROCESSING");
  async function run(action: "keep_both" | "replace" | "discard") {
    if (!doc.uploadId || busy) return;
    setBusy(action);
    setFailed(false);
    try {
      const result = await resolveDuplicateUpload(doc.uploadId, action);
      if (action === "discard") {
        untrackUploads([doc.uploadId]);
      }
      await invalidateAccountDocuments(client, account, result.ticket_id ?? doc.uploadId);
      if (action === "discard") {
        router.replace(backHref);
      } else if (action === "replace" && result.ticket_id) {
        router.replace(`/documents/${encodeURIComponent(result.ticket_id)}`);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }
  return (
    <div role="alert" className="lw-card flex flex-wrap items-center justify-between gap-3 border-[var(--status-warning-fg)]/40 bg-[var(--status-warning-bg)] p-4 text-xs text-[var(--status-warning-fg)]">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{s.duplicatePendingTitle}</p>
        <p>
          {s.duplicatePendingHint}
          {targetId && (
            <> {" "}<Link className="underline" href={`/documents/${encodeURIComponent(targetId)}`}>{s.duplicateViewMatch}</Link></>
          )}
        </p>
        {failed && <p className="font-semibold text-[var(--status-error-fg)]">{s.duplicateResolveError}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="lw-btn" disabled={Boolean(busy)} onClick={() => void run("keep_both")}>
          {busy === "keep_both" && <LoaderCircle size={14} className="animate-spin"/>}
          {s.duplicateKeepBoth}
        </button>
        {canReplace && (
          <button type="button" className="lw-primary" disabled={Boolean(busy)} onClick={() => void run("replace")}>
            {busy === "replace" && <LoaderCircle size={14} className="animate-spin"/>}
            {s.duplicateReplace}
          </button>
        )}
        <button type="button" className="lw-btn text-[var(--status-error-fg)]" disabled={Boolean(busy)} onClick={() => void run("discard")}>
          {busy === "discard" && <LoaderCircle size={14} className="animate-spin"/>}
          {s.duplicateDiscard}
        </button>
      </div>
    </div>
  );
}

function Workbench({ doc, duplicate, backHref }: { doc: LineWiseDocument; duplicate: boolean; backHref: string }) {
  const s = useDocumentStrings();
  const { account } = useI18n();
  const [editing, setEditing] = useState(
    () =>
      doc.status === "NEEDS_REVIEW" ||
      !!doc.imputed.length ||
      evaluateDocumentMath(doc).status === "mismatch",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const client = useQueryClient();
  const originalDoc = doc.originalExtraction && doc.ticketId
    ? normalizeDocument({ id: doc.uploadId ?? doc.id, status: "saved", parse_result: doc.originalExtraction })
    : null;
  async function file() {
    if (!doc.uploadId || doc.ticketId || saving) return;
    setSaving(true);
    setError(false);
    try {
      const saved = await saveUpload(doc.uploadId, doc);
      await invalidateAccountDocuments(client, account, saved.ticket_id);
    } catch { setError(true); }
    finally { setSaving(false); }
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Link href={backHref} className="lw-muted inline-flex items-center gap-2 text-xs hover:text-link"><ArrowLeft size={15}/>{s.back}</Link>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {originalDoc && (
          <button type="button" className="lw-btn" aria-pressed={showOriginal} onClick={() => setShowOriginal(v => !v)}>
            <GitCompareArrows size={15}/>{s.compare}
          </button>
        )}
        {duplicate && <Link className="lw-btn" href={`/documents/${doc.id}?view=diff`}><GitCompareArrows size={15}/>{s.compare}</Link>}
        <DeleteDocumentButton doc={doc} backHref={backHref}/>
        <DeveloperDrawer doc={doc}/>
      </div>
    </div>
    <DuplicateResolutionBanner doc={doc} backHref={backHref}/>
    {showOriginal && originalDoc ? (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <span className="font-semibold text-link">{s.current}</span>
          <ReceiptSummary doc={doc} compare={originalDoc}/>
        </div>
        <div className="min-w-0 space-y-2">
          <span className="lw-muted font-semibold">{s.previous}</span>
          <ReceiptSummary doc={originalDoc} compare={doc}/>
        </div>
      </div>
    ) : (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ReceiptViewer doc={doc}/>
        {editing ? <Editor doc={doc} close={() => setEditing(false)}/> :
          <article className="lw-card min-w-0">
            <ReceiptSummary doc={doc} edit={() => setEditing(true)} duplicate={duplicate}/>
            <footer className="space-y-3 border-t p-4 sm:p-5">
              {error && <p role="alert" className="text-[var(--status-error-fg)]">{s.saveError}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                {doc.uploadId && !doc.ticketId && <button className="lw-btn mr-auto" disabled={saving} onClick={file}>
                  {saving ? <LoaderCircle size={16} className="animate-spin"/> : <Check size={16}/>}{s.saveTicket}
                </button>}
                <Link href={backHref} className="lw-btn">{s.done}</Link>
                <Link href="/inbox?upload=true" className="lw-primary"><Camera size={16}/>{s.scan}</Link>
              </div>
            </footer>
          </article>}
      </div>
    )}
  </div>;
}

function ReceiptSummary({ doc, edit, compare, duplicate }: {
  doc: LineWiseDocument;
  edit?: () => void;
  compare?: LineWiseDocument;
  duplicate?: boolean;
}) {
  const s = useDocumentStrings();
  const { locale, t } = useI18n();
  const [destinations] = useDestinations();
  const money = (amount: number) => <MoneyCell amount={amount} currency={doc.currency}/>;
  const liveMath = evaluateDocumentMath(doc);
  const subtotal = liveMath.computed_subtotal;
  const rowErrorMap = new Map(
    liveMath.mismatched_line_indices.map((entry) => [entry.index, entry]),
  );
  const hasMathMismatch = liveMath.status === "mismatch";
  const isOverridden = liveMath.status === "overridden";
  const reviewReasons = !compare ? getDocumentReviewReasons(doc, liveMath.computed_total) : [];
  const hasBlockingError = reviewReasons.some((r) => r.severity === "error");
  const names = { sheets: "Google Sheets", drive: "Google Drive", s3: "S3", qbo: "QuickBooks", netsuite: "NetSuite", webhook: "Webhook" };
  function highlight(field: keyof LineWiseDocument) {
    return compare && doc[field] !== compare[field] ? "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]" : "";
  }
  return <div className={compare ? "lw-card" : ""}>
    <div className="space-y-3 border-b p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {hasMathMismatch ? <StatusBadge status="error"/> :
            isOverridden ? <StatusBadge status="warning">{s.overrideBadge}</StatusBadge> :
            doc.imputed.length ? <StatusBadge status="imputed"/> :
            doc.status === "NEEDS_REVIEW" ? <StatusBadge status="warning">{t("review")}</StatusBadge> : <StatusBadge status="verified"/>}
          {liveMath.tax_mode === "inclusive" && (
            <span className="lw-badge text-[11px] font-medium">{s.taxInclusiveBadge}</span>
          )}
          {doc.chunkSummary && doc.chunkSummary.chunk_count > 1 && (
            <span className="lw-badge text-[11px] font-medium">
              <Layers size={12} />
              {doc.chunkSummary.chunk_count} {s.chunkPages}
              {doc.chunkSummary.boundary_duplicates_removed > 0 &&
                ` · ${doc.chunkSummary.boundary_duplicates_removed} ${s.chunkDeduped}`}
            </span>
          )}
          {duplicate && <StatusBadge status="warning"/>}
        </div>
        {edit && <button onClick={edit} className="lw-btn text-muted-foreground"><Pencil size={14}/>{s.edit}</button>}
      </div>
      {isOverridden && liveMath.override && (
        <div className="rounded-lg border border-[var(--status-warning-fg)]/40 bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning-fg)]">
          <strong>{s.overrideAuditPrefix}</strong> ({liveMath.override.reason})
          {liveMath.override.overridden_by ? ` · ${liveMath.override.overridden_by}` : ""}
          {" · Δ "}
          <span className="tabular-nums font-semibold">
            {liveMath.override.delta_accepted >= 0 ? "+" : ""}
            <MoneyCell amount={liveMath.override.delta_accepted} currency={doc.currency}/>
          </span>
          {liveMath.override.note ? ` — ${liveMath.override.note}` : ""}
        </div>
      )}
      {reviewReasons.length > 0 && (
        <div
          role="alert"
          className={
            "rounded-lg border p-3 text-xs space-y-1 " +
            (hasBlockingError
              ? "border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
              : "border-[var(--status-warning-fg)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]")
          }
        >
          <p className="font-semibold">
            {hasMathMismatch ? s.reviewBannerMathTitle : s.reviewBannerTitle}
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            {reviewReasons.map((reason) => (
              <li key={reason.code}>{reviewReasonText(reason, s)}</li>
            ))}
          </ul>
        </div>
      )}
      <h1 className={"lw-title break-words " + highlight("vendor")}>{doc.vendor || "—"}</h1>
      <div className="lw-muted flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={highlight("taxId")}>{s.taxId} <span className="break-all font-mono">{doc.taxId || "—"}</span></span>
        {doc.category && <span className={highlight("category")}>{doc.category}</span>}
        <time className={"ml-auto text-right " + highlight("date")}>{formatDate(doc.date, locale)}</time>
      </div>
      {(doc.address || doc.paymentMethod) && <p className="lw-muted break-words text-xs">{[doc.address,doc.paymentMethod].filter(Boolean).join(" · ")}</p>}
    </div>
    <div className="p-4 sm:p-5">
      <h2 className="lw-muted mb-2 text-[11px] font-semibold uppercase tracking-wider">{s.items} ({doc.items.length})</h2>
      <ul className="divide-y divide-border">
        {doc.items.map((item,i) => {
          const rowErr = rowErrorMap.get(i);
          const pageTag = item.chunkProvenance?.page_numbers?.length
            ? `${s.chunkPageTag}${item.chunkProvenance.page_numbers.join("–")}`
            : null;
          return <li key={i} className={"flex flex-wrap items-center justify-between gap-2 py-3 text-[13px] " + (rowErr ? "rounded-md bg-[var(--status-error-bg)]/50 px-2" : "")}>
            <div className="min-w-0 flex-1 basis-32">
              <div className="flex flex-wrap items-center gap-1.5 break-words font-medium">
                <span>{item.name || "—"}</span>
                {pageTag && (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {pageTag}
                  </span>
                )}
              </div>
              <div className="lw-muted mt-1 flex flex-wrap items-center gap-1 text-xs tabular-nums">{formatQuantity(item.quantity, locale)} × {money(item.price)}</div>
              {rowErr && (
                <div className="mt-1 text-xs font-medium text-[var(--status-error-fg)] tabular-nums">
                  {s.rowMathError}: {money(rowErr.expected_total)}
                </div>
              )}
            </div>
            <span className="ml-auto font-semibold">{money(item.total)}</span>
          </li>;
        })}
      </ul>
      <dl className="mt-2 space-y-2 border-t pt-4 text-[13px]">
        {([["subtotal",subtotal],["taxes",doc.taxes],["perceptions",doc.perceptions],["discounts",-doc.discounts],["total",doc.total]] as const).map(([key,value]) =>
          (value || key === "subtotal" || key === "total") ? <div key={key} className={"flex flex-wrap justify-between gap-1 " + (key === "total" ? "border-t pt-3 text-lg font-bold " + highlight("total") : "lw-muted")}>
            <dt>{s[key]}</dt><dd className="ml-auto">{money(value)}</dd>
          </div> : null)}
      </dl>
      {doc.taxLines && doc.taxLines.length > 0 && (
        <details className="lw-muted mt-3 text-xs" open>
          <summary className="cursor-pointer font-medium">{s.taxDrawerTitle}</summary>
          <div className="mt-2 space-y-1.5">
            {doc.taxLines.map((line, idx) => (
              <div key={idx} className="flex flex-wrap justify-between gap-2">
                <span className="break-words">
                  {line.label}
                  {line.rate !== null && line.rate !== undefined ? ` (${line.rate}%)` : ""}
                  {line.gl_account ? ` · ${line.gl_account}` : ""}
                </span>
                {money(line.amount)}
              </div>
            ))}
          </div>
        </details>
      )}
      {doc.adjustments.length > 0 && <details className="lw-muted mt-3 text-xs">
        <summary className="cursor-pointer">{s.discounts} · {s.taxes}</summary>
        {doc.adjustments.map((row,i) => <div key={i} className="mt-2 flex flex-wrap justify-between gap-2">
          <span className="break-words">{row.name}</span>{money(row.total)}
        </div>)}
      </details>}
      {!compare && <div className="mt-5 space-y-2">
        <h2 className="lw-muted text-[11px] font-semibold uppercase tracking-wider">{s.destinations}</h2>
        <div className="flex flex-wrap gap-2">
          <span className="lw-badge">{doc.ticketId && <Check size={14}/>}{doc.ticketId ? s.saved : s.unsaved}</span>
          {(Object.keys(names) as (keyof typeof names)[]).filter(key => destinations[key]).map(key =>
            <Link key={key} href="/destinations" className="lw-badge">{names[key]} · {s.preview}</Link>)}
        </div>
      </div>}
    </div>
  </div>;
}
