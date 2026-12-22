import { useState, type ComponentProps } from "react";
import { AlertTriangle, ArrowLeft, LoaderCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  invalidateAccountDocuments,
  reconcile,
  saveDocument,
  useUpsertVendorRule,
} from "@/lib/api-adapter";
import {
  getDocumentReviewReasons,
  reconcileWorkbenchDraft,
  type DocumentReviewReason,
} from "@/lib/inbox-query";
import { useI18n } from "@/lib/i18n";
import {
  formatDecimal,
  formatEditableNumber,
  formatMoney,
  formatQuantity,
  parseLocalizedNumber,
} from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badges";
import type { LineItem, LineWiseDocument } from "@/types/linewise";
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
      return s.reasonMathMismatch;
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
  const [override, setOverride] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [ruleState, setRuleState] = useState<"saved" | "dismissed" | null>(null);
  const [popover, setPopover] = useState("");
  const calculated = reconcile(draft);
  const difference = (Math.round(draft.total * 100) - Math.round(calculated * 100)) / 100;
  const mismatch = difference !== 0;
  const money = (amount: number) => formatMoney(amount, draft.currency, locale);
  const imputed = draft.imputed.length > 0;
  const reviewReasons = getDocumentReviewReasons(draft, calculated);
  const hasBlockingError = reviewReasons.some((reason) => reason.severity === "error");
  const flaggedFields = new Map(
    reviewReasons
      .filter((reason): reason is DocumentReviewReason & { field: NonNullable<DocumentReviewReason["field"]> } =>
        Boolean(reason.field),
      )
      .map((reason) => [reason.field, reason]),
  );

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
  function updateItem(index: number, key: keyof LineItem, value: string | number) {
    const items = draft.items.slice();
    const item = { ...items[index], [key]: key === "name" ? String(value) : Number(value) };
    if (key === "price" || key === "quantity") {
      item.total = Math.round(Math.round(item.quantity * 1000) * Math.round(item.price * 100) / 1000) / 100;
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
  const canSave = !!draft.items.length && !imputed && (!mismatch || override) && !saving;
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setSaveError(false);
    const corrected: LineWiseDocument = {
      ...draft,
      vendor: draft.vendor.trim(),
      category: draft.category.trim(),
      raw: doc.raw,
      status: mismatch ? "NEEDS_REVIEW" : "VERIFIED",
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
        <h2 className="font-semibold">{s.items}</h2>
        <button type="button" className="lw-btn" onClick={() => patch({ items:[...draft.items, { name:"", quantity:1, price:0, total:0 }] })}>
          <Plus size={14}/>{s.add}
        </button>
      </div>
      {imputed && <div className="flex flex-wrap items-center gap-2 text-xs"><StatusBadge status="imputed"/>{s.reviewBefore}</div>}
      {!draft.items.length && <p className="lw-muted">{s.addRequired}</p>}
      {draft.items.map((row,i) => <div key={i} className={"grid items-end gap-2 border-t pt-3 " + styles.row}>
        {(["name","quantity","price","total"] as const).map(key => {
          const name = key === "name" ? s.description : key === "quantity" ? s.qty : key === "price" ? s.price : s.lineTotal;
          const path = `items.${i}.${key}`;
          const inputClass =
            "lw-input w-full px-1.5 " +
            (draft.imputed.includes(path) ? "border-[var(--status-imputed-fg)]" : "");
          return <div key={key} className={"min-w-0 " + (key === "name" ? "" : "text-right")}>
            <label htmlFor={path} className="lw-muted mb-1 block text-xs">{name}</label>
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
      </div>)}
      <div className={"grid gap-2 border-t pt-3 " + styles.amounts}>
        {(["taxes","perceptions","discounts","total"] as const).map(key =>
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
                onValueChange={next => patch({ [key]: next })}
              />
              {flag(key)}
            </div>
          </div>)}
      </div>
    </section>
    <section className="lw-card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <StatusBadge status={mismatch ? "error" : "verified"}/>
        <div className="ml-auto text-right text-xs tabular-nums">
          <div>{s.calculated} <strong>{money(calculated)}</strong></div>
          {mismatch && <div>{s.difference} <strong>{money(difference)}</strong></div>}
        </div>
      </div>
      <div className="lw-muted break-words text-right text-xs tabular-nums">
        {money(draft.items.reduce((sum,row) => sum + Math.round(row.total * 100),0)/100)} + {money(draft.taxes)} + {money(draft.perceptions)} − {money(draft.discounts)} = {money(calculated)}
      </div>
      {override && <p role="status" className="text-xs text-[var(--status-warning-fg)]">{s.overrideMessage}</p>}
      {saveError && <p role="alert" className="text-xs text-[var(--status-error-fg)]">{s.saveError}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="lw-btn" disabled={!mismatch || saving} onClick={() => patch({total:calculated})}>{s.recalc}</button>
        <button type="button" className="lw-btn" disabled={!mismatch || saving} aria-pressed={override} onClick={() => setOverride(!override)}>{s.override}</button>
        <button type="submit" className="lw-primary" disabled={!canSave}>
          {saving && <LoaderCircle size={14} className="animate-spin"/>}{s.save}
        </button>
      </div>
    </section>
  </form>;
}
