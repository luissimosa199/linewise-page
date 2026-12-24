import { useEffect, useState, type ComponentProps } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  LoaderCircle,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  invalidateAccountDocuments,
  saveDocument,
  useUpsertVendorRule,
} from "@/lib/api-adapter";
import {
  getDocumentReviewReasons,
  reconcileWorkbenchDraft,
  type DocumentReviewReason,
} from "@/lib/inbox-query";
import {
  evaluateDocumentMath,
  getTaxPresetsForCurrency,
  OVERRIDE_REASON_TAGS,
  shouldExposePerceptionsByDefault,
  summarizeTaxLines,
  type OverrideReasonTag,
} from "@/lib/math-reconciliation";
import { useI18n } from "@/lib/i18n";
import {
  formatDecimal,
  formatEditableNumber,
  formatMoney,
  formatQuantity,
  parseLocalizedNumber,
} from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badges";
import type { LineItem, LineWiseDocument, TaxBreakdownLine } from "@/types/linewise";
import { useDocumentStrings } from "./strings";
import styles from "./Editor.module.css";

function nextIdempotencyKey() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Math.random().toString(36).slice(2)}-${performance.now()}`;
}

function calendarDay(date: string) {
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(date);
  if (!local) return date.slice(0,10);
  return [local[3], local[2].padStart(2,"0"), local[1].padStart(2,"0")].join("-");
}

function validId(value: string) {
  const id = value.toUpperCase().replace(/[\s-]/g, "");
  return !value || /^(\d{11}|\d{9}|[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})$/.test(id);
}

type DecimalInputProps = Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: number;
  locale: string;
  decimals: 2 | 3;
  trimTrailingZeros?: boolean;
  minValue?: number;
  onValueChange: (next: number) => void;
};

// Display locale-standardized decimals at rest and allow flexible "." or "," typing while focused.
function DecimalInput({
  value,
  locale,
  decimals,
  trimTrailingZeros = false,
  minValue,
  onValueChange,
  className = "",
  ...props
}: DecimalInputProps) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState("");
  const formatted =
    decimals === 3 ? formatQuantity(value, locale) : formatDecimal(value, locale, 2);

  function clamp(num: number) {
    return minValue !== undefined && num < minValue ? minValue : num;
  }

  return (
    <input
      {...props}
      type="text"
      inputMode="decimal"
      className={"tabular-nums text-right " + className}
      value={focused ? text : formatted}
      onFocus={(event) => {
        const editable = formatEditableNumber(value, locale, decimals, trimTrailingZeros);
        setText(editable);
        setFocused(true);
        const target = event.currentTarget;
        requestAnimationFrame(() => target.select());
      }}
      onBlur={() => {
        const parsed = parseLocalizedNumber(text, locale, { maxDecimals: decimals });
        if (parsed !== null) {
          onValueChange(clamp(parsed));
        }
        setFocused(false);
      }}
      onChange={(event) => {
        const raw = event.currentTarget.value;
        setText(raw);
        if (!raw.trim()) {
          onValueChange(clamp(0));
          return;
        }
        const parsed = parseLocalizedNumber(raw, locale, { maxDecimals: decimals });
        if (parsed !== null) {
          onValueChange(clamp(parsed));
        }
      }}
    />
  );
}

export function reviewReasonText(
  reason: DocumentReviewReason,
  s: ReturnType<typeof useDocumentStrings>,
): string {
  switch (reason.code) {
    case "math_mismatch":
      return reason.details?.includes("POSSIBLE_MISSING_ITEM")
        ? `${s.reasonMathMismatch} ${s.reasonMissingItemHint}`
        : s.reasonMathMismatch;
    case "row_math_mismatch":
      return reason.details?.length
        ? `${s.reasonRowMathMismatch} (${reason.details.join(", ")})`
        : s.reasonRowMathMismatch;
    case "imputed_fields":
      return s.reasonImputed;
    case "missing_items":
      return s.reasonMissingItems;
    case "missing_vendor":
      return s.reasonMissingVendor;
    case "missing_date":
      return s.reasonMissingDate;
    case "validation_errors":
      return reason.details?.length
        ? `${s.reasonValidationErrors} (${reason.details.join("; ")})`
        : s.reasonValidationErrors;
    case "missing_tax_id":
      return s.reasonMissingTaxId;
    case "missing_category":
      return s.reasonMissingCategory;
    case "pending_approval":
      return s.reasonPendingApproval;
  }
}

function overrideReasonLabel(
  tag: OverrideReasonTag,
  s: ReturnType<typeof useDocumentStrings>,
): string {
  switch (tag) {
    case "Rounding":
      return s.overrideReasonRounding;
    case "Tip":
      return s.overrideReasonTip;
    case "Shipping":
      return s.overrideReasonShipping;
    case "Tax Adjustment":
      return s.overrideReasonTax;
    case "Other":
      return s.overrideReasonOther;
  }
}

export default function Editor({ doc, close }: { doc: LineWiseDocument; close: () => void }) {
  const s = useDocumentStrings();
  const { account, locale, t } = useI18n();
  const router = useRouter();
  const client = useQueryClient();
  const upsertRule = useUpsertVendorRule();
  const [localDraft, setLocalDraft] = useState<LineWiseDocument | null>(null);
  const isDirty = localDraft !== null;
  const draft = reconcileWorkbenchDraft({
    currentDraft: localDraft ?? doc,
    incomingDoc: doc,
    isDirty,
  });
  const [override, setOverride] = useState(Boolean(doc.mathOverride?.reason));
  const [overrideReason, setOverrideReason] = useState<OverrideReasonTag>(
    (OVERRIDE_REASON_TAGS.find((tag) => tag === doc.mathOverride?.reason) ??
      "Rounding") as OverrideReasonTag,
  );
  const [overrideNote, setOverrideNote] = useState(doc.mathOverride?.note ?? "");
  const [taxDrawerOpen, setTaxDrawerOpen] = useState(
    () =>
      shouldExposePerceptionsByDefault(doc.currency) ||
      (doc.taxLines?.length ?? 0) > 0 ||
      doc.perceptions > 0,
  );
  const [barExpanded, setBarExpanded] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [ruleState, setRuleState] = useState<"saved" | "dismissed" | null>(null);
  const [popover, setPopover] = useState("");
  const liveMath = evaluateDocumentMath({
    ...draft,
    mathOverride: override
      ? {
          reason: overrideReason,
          note: overrideNote.trim() || null,
          delta_accepted: draft.mathOverride?.delta_accepted ?? 0,
          overridden_by: account,
          overridden_at: draft.mathOverride?.overridden_at ?? new Date().toISOString(),
        }
      : null,
  });
  const calculated = liveMath.computed_total;
  const difference = liveMath.delta;
  const grandTotalMismatch =
    Math.round(difference * 100) !== 0 ||
    liveMath.flags.includes("MISSING_EXTRACTED_TOTAL") ||
    liveMath.flags.includes("GRAND_TOTAL_MISMATCH");
  const rowErrorMap = new Map(
    liveMath.mismatched_line_indices.map((entry) => [entry.index, entry]),
  );
  const mismatch = grandTotalMismatch || rowErrorMap.size > 0;
  const money = (amount: number) => formatMoney(amount, draft.currency, locale);
  const signedDelta = (amount: number) =>
    `${amount >= 0 ? "+" : ""}${formatMoney(amount, draft.currency, locale)}`;
  const imputed = draft.imputed.length > 0;
  const reviewReasons = getDocumentReviewReasons(
    {
      ...draft,
      mathOverride: override
        ? {
            reason: overrideReason,
            note: overrideNote.trim() || null,
            delta_accepted: difference,
            overridden_by: account,
            overridden_at: new Date().toISOString(),
          }
        : null,
    },
    calculated,
  );
  const hasBlockingError = reviewReasons.some((reason) => reason.severity === "error");
  const flaggedFields = new Map(
    reviewReasons
      .filter((reason): reason is DocumentReviewReason & { field: NonNullable<DocumentReviewReason["field"]> } =>
        Boolean(reason.field),
      )
      .map((reason) => [reason.field, reason]),
  );
  const taxLines = draft.taxLines ?? [];
  const taxPresets = getTaxPresetsForCurrency(draft.currency);
  const showPerceptionsField =
    shouldExposePerceptionsByDefault(draft.currency) ||
    draft.perceptions > 0 ||
    taxLines.some((line) => line.category === "perception");

  function focusField(field: NonNullable<DocumentReviewReason["field"]>) {
    const el = document.getElementById(`field-${field}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
    }
  }

  function patch(change: Partial<LineWiseDocument>) {
    setOverride(false);
    setLocalDraft((old) => ({ ...(old ?? doc), ...change }));
  }
  function updateTaxLines(nextLines: TaxBreakdownLine[]) {
    const sums = summarizeTaxLines(nextLines);
    patch({
      taxLines: nextLines,
      taxes: sums.taxes,
      perceptions: sums.perceptions,
    });
  }
  function addTaxLine(preset?: { label: string; category: "tax" | "perception"; rate: number | null }) {
    setTaxDrawerOpen(true);
    updateTaxLines([
      ...taxLines,
      {
        label: preset?.label ?? (showPerceptionsField ? "Percepción IIBB" : "Sales Tax"),
        category: preset?.category ?? (showPerceptionsField ? "perception" : "tax"),
        rate: preset?.rate ?? null,
        amount: 0,
        gl_account: null,
      },
    ]);
  }
  function updateTaxLine(index: number, change: Partial<TaxBreakdownLine>) {
    const next = taxLines.slice();
    next[index] = { ...next[index], ...change };
    updateTaxLines(next);
  }
  function removeTaxLine(index: number) {
    updateTaxLines(taxLines.filter((_, idx) => idx !== index));
  }
  function updateItem(index: number, key: keyof LineItem, value: string | number) {
    const items = draft.items.slice();
    const item = { ...items[index], [key]: key === "name" ? String(value) : Number(value) };
    if (key === "price" || key === "quantity") {
      item.total = Math.round((Math.round(item.quantity * 1000) * Math.round(item.price * 100)) / 1000) / 100;
    }
    items[index] = item;
    patch({ items });
  }
  function removeItem(index: number) {
    setPopover("");
    patch({
      items: draft.items.filter((_, i) => i !== index),
      imputed: draft.imputed.filter(key => !key.startsWith(`items.${index}.`)).map(key =>
        key.replace(/^items\.(\d+)\./, (match, row) => Number(row) > index ? `items.${Number(row)-1}.` : match)),
    });
  }
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "r" &&
        grandTotalMismatch &&
        !saving
      ) {
        event.preventDefault();
        setOverride(false);
        setLocalDraft((old) => {
          const base = old ?? doc;
          return {
            ...base,
            total: Math.max(0, calculated),
            imputed: base.imputed.filter((key) => key !== "total"),
          };
        });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [calculated, doc, grandTotalMismatch, saving]);
  function flag(path: string) {
    if (!draft.imputed.includes(path)) return null;
    return <div className="relative">
      <button type="button" aria-expanded={popover === path} className="rounded-md bg-[var(--status-imputed-bg)] p-1.5 text-[var(--status-imputed-fg)]"
        aria-label={s.aiHelp} onClick={() => setPopover(popover === path ? "" : path)}>
        <Sparkles size={15}/>
      </button>
      {popover === path && <div className={"absolute z-10 mt-1 w-44 rounded-lg border border-[var(--status-imputed-border)] bg-[var(--status-imputed-bg)] p-3 text-left font-sans text-xs text-[var(--status-imputed-fg)] shadow-md " +
        (path.endsWith(".quantity") || path.endsWith(".total") ? "left-0 sm:left-auto sm:right-0" : "right-0")}>
        <p>{s.aiHelp}</p>
        <button type="button" className="mt-2 font-semibold underline" onClick={() => {
          patch({ imputed: draft.imputed.filter(key => key !== path) });
          setPopover("");
        }}>{s.confirm}</button>
      </div>}
    </div>;
  }
  async function saveRule() {
    const vendor = draft.vendor.trim();
    const taxId = draft.taxId.trim();
    const category = draft.category.trim();
    if (!vendor && !taxId) return;
    try {
      await upsertRule.mutateAsync({
        vendor: vendor || null,
        tax_id: taxId || null,
        category: category || null,
        retroactive: false,
        auto_approve: false,
      });
      setRuleState("saved");
    } catch {
      setSaveError(true);
    }
  }
  const canSave =
    !!draft.items.length &&
    !imputed &&
    (!mismatch || (override && Boolean(overrideReason))) &&
    !saving;
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(false);
    const activeOverride =
      mismatch && override
        ? {
            reason: overrideReason,
            note: overrideNote.trim() || null,
            delta_accepted: difference,
            overridden_by: account || "reviewer",
            overridden_at: new Date().toISOString(),
          }
        : null;
    const corrected: LineWiseDocument = {
      ...draft,
      vendor: draft.vendor.trim(),
      category: draft.category.trim(),
      raw: doc.raw,
      mathOverride: activeOverride,
      status: !mismatch || Boolean(activeOverride) ? "VERIFIED" : "NEEDS_REVIEW",
    };
    const key = nextIdempotencyKey();
    try {
      const saved = await saveDocument(corrected, key);
      setLocalDraft(null);
      await invalidateAccountDocuments(client, account, saved.ticket_id);
      if (!doc.ticketId && saved.ticket_id && saved.ticket_id !== doc.id) {
        router.replace(`/documents/${saved.ticket_id}`);
      }
      close();
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }
  return <form className="min-w-0 space-y-4" data-dirty={isDirty ? "true" : "false"} onSubmit={handleSubmit}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="lw-title">{s.adjust}</h1>
      <button type="button" className="lw-btn" onClick={close}><ArrowLeft size={15}/>{s.cancel}</button>
    </header>
    {reviewReasons.length > 0 && (
      <div
        role="alert"
        className={
          "rounded-xl border p-3.5 text-xs space-y-2 " +
          (hasBlockingError
            ? "border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
            : "border-[var(--status-warning-fg)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]")
        }
      >
        <div className="flex flex-wrap items-center gap-2 font-semibold">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{mismatch ? s.reviewBannerMathTitle : s.reviewBannerTitle}</span>
          <span className="ml-auto">
            <StatusBadge status={mismatch ? "error" : "warning"}>
              {mismatch ? undefined : t("review")}
            </StatusBadge>
          </span>
        </div>
        <ul className="list-disc space-y-1 pl-5">
          {reviewReasons.map((reason) => (
            <li key={reason.code} className="leading-relaxed">
              <span>{reviewReasonText(reason, s)}</span>
              {reason.field && (
                <button
                  type="button"
                  className="ml-2 font-semibold underline hover:opacity-80"
                  onClick={() => focusField(reason.field!)}
                >
                  {s.jumpToField}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    )}
    <p className="lw-muted text-xs">{s.reviewHint}</p>
    <div className="lw-card space-y-3 p-4">
      <div className="grid min-w-0 grid-cols-1 gap-3 text-xs font-semibold sm:grid-cols-2">
        {(["vendor","category","taxId","date","currency"] as const).map(key => {
          const flagged = key !== "currency" ? flaggedFields.get(key) : undefined;
          const borderClass = flagged
            ? flagged.severity === "error"
              ? "border-[var(--status-error-fg)]"
              : "border-[var(--status-warning-fg)]"
            : "";
          return <label key={key} className="min-w-0 space-y-1">{s[key]}
            <input
              id={`field-${key}`}
              className={
                "lw-input block w-full font-normal " +
                (key === "taxId" ? "font-mono " : "") +
                borderClass
              }
              aria-invalid={flagged ? true : undefined}
              required={key === "vendor" || key === "date" || key === "currency"}
              pattern={key === "currency" ? "[A-Z]{3}" : key === "vendor" ? ".*\\S.*" : undefined}
              title={key === "currency" ? s.currencyHint : undefined}
              maxLength={key === "currency" ? 3 : undefined}
              type={key === "date" ? "date" : "text"} value={key === "date" ? calendarDay(draft.date) : draft[key]}
              onChange={event => {
                if (key === "category" || key === "vendor") setRuleState(null);
                patch({ [key]: key === "currency" ? event.target.value.toUpperCase() : event.target.value });
              }}/>
            {flagged && key !== "taxId" && (
              <span
                className={
                  "block font-normal " +
                  (flagged.severity === "error"
                    ? "text-[var(--status-error-fg)]"
                    : "text-[var(--status-warning-fg)]")
                }
              >
                {s.missingFieldHint}
              </span>
            )}
            {key === "taxId" && (
              <span
                className={
                  "block font-normal " +
                  (flagged || !validId(draft.taxId)
                    ? "text-[var(--status-warning-fg)]"
                    : "lw-muted")
                }
              >
                {flagged ? `${s.missingFieldHint} ${s.taxHint}` : s.taxHint}
              </span>
            )}
          </label>;
        })}
      </div>
      {draft.category.trim() && draft.vendor.trim() && draft.category !== doc.category && !ruleState &&
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-xs">
          <span className="mr-auto">{s.remember}</span>
          <button type="button" className="lw-btn" onClick={() => setRuleState("dismissed")}>{s.later}</button>
          <button type="button" className="lw-primary" disabled={upsertRule.isPending} onClick={() => void saveRule()}>{s.saveRule}</button>
        </div>}
      {ruleState === "saved" && <p role="status">{s.ruleSaved}</p>}
    </div>
    <section className={"lw-card space-y-3 p-4 " + styles.grid}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">{s.items}</h2>
          {draft.chunkSummary && draft.chunkSummary.chunk_count > 1 && (
            <span className="lw-badge text-[11px] font-medium">
              <Layers size={12} />
              {draft.chunkSummary.chunk_count} {s.chunkPages}
              {draft.chunkSummary.boundary_duplicates_removed > 0 &&
                ` · ${draft.chunkSummary.boundary_duplicates_removed} ${s.chunkDeduped}`}
            </span>
          )}
        </div>
        <button type="button" className="lw-btn" onClick={() => patch({ items:[...draft.items, { name:"", quantity:1, price:0, total:0 }] })}>
          <Plus size={14}/>{s.add}
        </button>
      </div>
      {imputed && <div className="flex flex-wrap items-center gap-2 text-xs"><StatusBadge status="imputed"/>{s.reviewBefore}</div>}
      {!draft.items.length && <p className="lw-muted">{s.addRequired}</p>}
      {draft.items.map((row,i) => {
        const rowErr = rowErrorMap.get(i);
        const pageTag = row.chunkProvenance?.page_numbers?.length
          ? `${s.chunkPageTag}${row.chunkProvenance.page_numbers.join("–")}`
          : row.chunkProvenance?.chunk_indices?.length && (draft.chunkSummary?.chunk_count ?? 1) > 1
          ? `#${row.chunkProvenance.chunk_indices.join("–")}`
          : null;
        return (
          <div
            key={i}
            className={
              "space-y-1.5 border-t pt-3 " +
              (rowErr
                ? "rounded-lg border border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)]/40 p-2.5"
                : "")
            }
          >
            <div className={"grid items-end gap-2 " + styles.row}>
              {(["name","quantity","price","total"] as const).map(key => {
                const name = key === "name" ? s.description : key === "quantity" ? s.qty : key === "price" ? s.price : s.lineTotal;
                const path = `items.${i}.${key}`;
                const inputClass =
                  "lw-input w-full px-1.5 " +
                  (rowErr && key === "total"
                    ? "border-[var(--status-error-fg)] "
                    : draft.imputed.includes(path)
                    ? "border-[var(--status-imputed-fg)] "
                    : "");
                return <div key={key} className={"min-w-0 " + (key === "name" ? "" : "text-right")}>
                  <label htmlFor={path} className="lw-muted mb-1 flex items-center justify-between gap-1 text-xs">
                    <span>{name}</span>
                    {key === "name" && pageTag && (
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                        {pageTag}
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-1">
                    {key === "name" ? (
                      <input
                        id={path}
                        required
                        aria-label={name + " " + (i+1)}
                        className={inputClass}
                        type="text"
                        value={row.name}
                        onChange={e => updateItem(i, "name", e.target.value)}
                      />
                    ) : (
                      <DecimalInput
                        id={path}
                        required
                        aria-label={name + " " + (i+1)}
                        className={inputClass}
                        locale={locale}
                        decimals={key === "quantity" ? 3 : 2}
                        trimTrailingZeros={key === "quantity"}
                        value={row[key]}
                        onValueChange={next => updateItem(i, key, next)}
                      />
                    )}
                    {flag(path)}
                  </div>
                </div>;
              })}
              <button aria-label={s.remove + " " + (i+1)} type="button" className="lw-btn justify-self-end px-2" onClick={() => removeItem(i)}><Trash2 size={15}/></button>
            </div>
            {rowErr && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--status-error-fg)]">
                <span className="tabular-nums">
                  {s.rowMathError}: <strong>{money(rowErr.expected_total)}</strong> (Δ{" "}
                  {signedDelta(rowErr.delta)})
                </span>
                <button
                  type="button"
                  className="font-semibold underline hover:opacity-80"
                  onClick={() => updateItem(i, "total", rowErr.expected_total)}
                >
                  {s.fixRowMath}
                </button>
              </div>
            )}
          </div>
        );
      })}
      <div className="space-y-2 border-t pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-link hover:underline"
            aria-expanded={taxDrawerOpen}
            onClick={() => setTaxDrawerOpen((open) => !open)}
          >
            {taxDrawerOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {taxDrawerOpen || showPerceptionsField ? s.taxDrawerTitle : `+ ${s.taxDrawerAdd}`}
            {taxLines.length > 0 && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-foreground">
                {taxLines.length}
              </span>
            )}
          </button>
          {taxDrawerOpen && (
            <button type="button" className="lw-btn text-xs" onClick={() => addTaxLine()}>
              <Plus size={13} />
              {s.taxDrawerAdd}
            </button>
          )}
        </div>
        {taxDrawerOpen && (
          <div className="space-y-2.5 rounded-lg border bg-muted/40 p-3">
            <div className="flex flex-wrap gap-1.5">
              {taxPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                  onClick={() => addTaxLine(preset)}
                >
                  + {preset.label}
                </button>
              ))}
            </div>
            {taxLines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2 rounded-lg border bg-card p-2.5 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
              >
                <label className="min-w-0 text-[11px] font-medium">
                  <span className="lw-muted mb-1 block">{s.taxLineLabel}</span>
                  <input
                    type="text"
                    className="lw-input w-full px-2 py-1 text-xs"
                    value={line.label}
                    onChange={(e) => updateTaxLine(idx, { label: e.target.value })}
                  />
                </label>
                <label className="min-w-0 text-[11px] font-medium">
                  <span className="lw-muted mb-1 block">{s.taxLineType}</span>
                  <select
                    className="lw-input w-full px-2 py-1 text-xs"
                    value={line.category}
                    onChange={(e) =>
                      updateTaxLine(idx, {
                        category: e.target.value === "perception" ? "perception" : "tax",
                      })
                    }
                  >
                    <option value="tax">{s.taxLineTypeTax}</option>
                    <option value="perception">{s.taxLineTypePerception}</option>
                  </select>
                </label>
                <label className="min-w-0 text-right text-[11px] font-medium">
                  <span className="lw-muted mb-1 block">{s.taxLineRate}</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    className="lw-input w-full px-2 py-1 text-right text-xs"
                    value={line.rate ?? ""}
                    onChange={(e) =>
                      updateTaxLine(idx, {
                        rate: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
                <div className="min-w-0 text-right text-[11px] font-medium">
                  <label htmlFor={`tax-line-amount-${idx}`} className="lw-muted mb-1 block">
                    {s.taxLineAmount}
                  </label>
                  <DecimalInput
                    id={`tax-line-amount-${idx}`}
                    className="lw-input w-full px-2 py-1 text-xs"
                    locale={locale}
                    decimals={2}
                    minValue={0}
                    value={line.amount}
                    onValueChange={(next) => updateTaxLine(idx, { amount: next })}
                  />
                </div>
                <label className="min-w-0 text-[11px] font-medium">
                  <span className="lw-muted mb-1 block">{s.taxLineGl}</span>
                  <input
                    type="text"
                    className="lw-input w-full px-2 py-1 text-xs"
                    placeholder="e.g. 1105 / 5102"
                    value={line.gl_account ?? ""}
                    onChange={(e) =>
                      updateTaxLine(idx, { gl_account: e.target.value || null })
                    }
                  />
                </label>
                <button
                  type="button"
                  aria-label={`${s.remove} ${line.label}`}
                  className="lw-btn justify-self-end px-2 py-1"
                  onClick={() => removeTaxLine(idx)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className={"grid gap-2 border-t pt-3 " + styles.amounts}>
        {(showPerceptionsField
          ? (["taxes", "perceptions", "discounts", "total"] as const)
          : (["taxes", "discounts", "total"] as const)
        ).map(key =>
          <div key={key} className="min-w-0 text-right">
            <label htmlFor={key} className="lw-muted mb-1 block text-xs">{s[key]}</label>
            <div className="flex items-center gap-1">
              <DecimalInput
                id={key}
                required
                className="lw-input w-full px-1.5"
                locale={locale}
                decimals={2}
                minValue={key === "discounts" ? 0 : undefined}
                value={draft[key]}
                onValueChange={next =>
                  patch({
                    [key]: next,
                    ...(key === "total"
                      ? { imputed: draft.imputed.filter((entry) => entry !== "total") }
                      : {}),
                  })
                }
              />
              {flag(key)}
            </div>
          </div>)}
      </div>
    </section>
    <section
      aria-label={s.calculated}
      className={
        "lw-card sticky bottom-2 z-20 space-y-3 p-4 shadow-lg " +
        (liveMath.status === "mismatch"
          ? "border-[var(--status-error-fg)]/50 bg-[var(--status-error-bg)]"
          : liveMath.status === "overridden"
          ? "border-[var(--status-warning-fg)]/50 bg-[var(--status-warning-bg)]"
          : "border-[var(--status-verified-border)]")
      }
    >
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        {liveMath.status === "overridden" ? (
          <StatusBadge status="warning">{s.overrideBadge}</StatusBadge>
        ) : (
          <StatusBadge status={mismatch ? "error" : "verified"} />
        )}
        {liveMath.tax_mode === "inclusive" && (
          <span className="lw-badge text-[11px] font-medium">{s.taxInclusiveBadge}</span>
        )}
        <div className="ml-auto flex items-center gap-3 text-right text-xs tabular-nums">
          <div>
            <div>{s.calculated} <strong>{money(calculated)}</strong></div>
            <div>
              Δ{" "}
              <strong
                className={
                  mismatch && !override
                    ? "text-[var(--status-error-fg)]"
                    : override
                    ? "text-[var(--status-warning-fg)]"
                    : "text-[var(--status-verified-fg)]"
                }
              >
                {signedDelta(difference)}
              </strong>
            </div>
          </div>
          <button
            type="button"
            className="lw-btn px-2 py-1 sm:hidden"
            aria-expanded={barExpanded}
            aria-label={s.more}
            onClick={() => setBarExpanded((v) => !v)}
          >
            {barExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>
      <div className={(barExpanded ? "block" : "hidden sm:block") + " space-y-3"}>
        <div className="lw-muted break-words text-right text-xs tabular-nums">
          {liveMath.tax_mode === "inclusive" ? (
            <>
              {money(liveMath.computed_subtotal)} − {money(draft.discounts)} ={" "}
              {money(calculated)}
            </>
          ) : (
            <>
              {money(liveMath.computed_subtotal)} + {money(draft.taxes)} +{" "}
              {money(draft.perceptions)} − {money(draft.discounts)} = {money(calculated)}
            </>
          )}
        </div>
        {mismatch && override && (
          <div className="space-y-2 rounded-lg border border-[var(--status-warning-fg)]/40 bg-card/80 p-3 text-xs">
            <div className="font-semibold text-[var(--status-warning-fg)]">
              {s.overrideReasonLabel}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {OVERRIDE_REASON_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={overrideReason === tag}
                  className={
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors " +
                    (overrideReason === tag
                      ? "border-[var(--status-warning-fg)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                      : "bg-card hover:bg-muted")
                  }
                  onClick={() => setOverrideReason(tag)}
                >
                  {overrideReasonLabel(tag, s)}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="lw-input w-full text-xs"
              placeholder={s.overrideNotePlaceholder}
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
            />
            <p role="status" className="text-[var(--status-warning-fg)]">
              {s.overrideMessage}
            </p>
          </div>
        )}
        {saveError && <p role="alert" className="text-xs text-[var(--status-error-fg)]">{s.saveError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="lw-btn"
            disabled={!grandTotalMismatch || saving}
            title="Cmd+Shift+R"
            onClick={() =>
              patch({
                total: Math.max(0, calculated),
                imputed: draft.imputed.filter((entry) => entry !== "total"),
              })
            }
          >
            {s.recalcFromLines}
            <kbd className="hidden rounded bg-muted px-1.5 py-0.5 text-[10px] sm:inline">
              ⌘⇧R
            </kbd>
          </button>
          <button
            type="button"
            className="lw-btn"
            disabled={!mismatch || saving}
            aria-pressed={override}
            onClick={() => setOverride(!override)}
          >
            {s.overrideAction}
          </button>
          <button type="submit" className="lw-primary" disabled={!canSave}>
            {saving && <LoaderCircle size={14} className="animate-spin"/>}{s.save}
          </button>
        </div>
      </div>
    </section>
  </form>;
}
