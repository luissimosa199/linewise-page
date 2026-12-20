import { useState, type ComponentProps } from "react";
import { ArrowLeft, LoaderCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  invalidateAccountDocuments,
  reconcile,
  saveDocument,
  useUpsertVendorRule,
} from "@/lib/api-adapter";
import { reconcileWorkbenchDraft } from "@/lib/inbox-query";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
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

// Allow an empty numeric field while typing without feeding NaN into reconciliation.
function LineInput({ value, onChange, ...props }: ComponentProps<"input">) {
  const [blank, setBlank] = useState(false);
  return <input {...props} value={blank && value === 0 ? "" : value}
    onFocus={e => { if (props.type === "number") e.currentTarget.select(); }}
    onBlur={() => setBlank(false)}
    onChange={event => {
      setBlank(!event.currentTarget.value);
      onChange?.(event);
    }}/>;
}

export default function Editor({ doc, close }: { doc: LineWiseDocument; close: () => void }) {
  const s = useDocumentStrings();
  const { account, locale } = useI18n();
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

  function patch(change: Partial<LineWiseDocument>) {
    setOverride(false);
    setLocalDraft((old) => ({ ...(old ?? doc), ...change }));
  }
  function updateItem(index: number, key: keyof LineItem, value: string) {
    const items = draft.items.slice();
    const item = { ...items[index], [key]: key === "name" ? value : Number(value) };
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
    <p className="lw-muted text-xs">{s.reviewHint}</p>
    <div className="lw-card space-y-3 p-4">
      <div className="grid min-w-0 grid-cols-1 gap-3 text-xs font-semibold sm:grid-cols-2">
        {(["vendor","category","taxId","date","currency"] as const).map(key =>
          <label key={key} className="min-w-0 space-y-1">{s[key]}
            <input className={"lw-input block w-full font-normal " + (key === "taxId" ? "font-mono" : "")}
              required={key === "vendor" || key === "date" || key === "currency"}
              pattern={key === "currency" ? "[A-Z]{3}" : key === "vendor" ? ".*\\S.*" : undefined}
              title={key === "currency" ? s.currencyHint : undefined}
              maxLength={key === "currency" ? 3 : undefined}
              type={key === "date" ? "date" : "text"} value={key === "date" ? calendarDay(draft.date) : draft[key]}
              onChange={event => {
                if (key === "category" || key === "vendor") setRuleState(null);
                patch({ [key]: key === "currency" ? event.target.value.toUpperCase() : event.target.value });
              }}/>
            {key === "taxId" && <span className={"block font-normal " + (validId(draft.taxId) ? "lw-muted" : "text-[var(--status-warning-fg)]")}>{s.taxHint}</span>}
          </label>)}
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
          return <div key={key} className={"min-w-0 " + (key === "name" ? "" : "text-right")}>
            <label htmlFor={path} className="lw-muted mb-1 block text-xs">{name}</label>
            <div className="flex items-center gap-1">
              <LineInput id={path} required aria-label={name + " " + (i+1)}
                className={"lw-input w-full px-1.5 " + (draft.imputed.includes(path) ? "border-[var(--status-imputed-fg)]" : "")}
                type={key === "name" ? "text" : "number"} step={key === "quantity" ? 0.001 : key === "name" ? undefined : 0.01}
                value={row[key]} onChange={e => updateItem(i,key,e.target.value)}/>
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
              <LineInput id={key} type="number" required step={0.01} min={key === "discounts" ? 0 : undefined} className="lw-input w-full px-1.5"
                value={draft[key]} onChange={event => patch({[key]:Number(event.target.value)})}/>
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
