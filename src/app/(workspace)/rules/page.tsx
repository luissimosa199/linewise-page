"use client";

import { useState } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import {
  useDeleteVendorRule,
  useInboxSummary,
  useUpdateVendorRule,
  useUpsertVendorRule,
  useVendorRules,
} from "@/lib/api-adapter";
import { useLabels } from "../settings/shared";

export default function Rules() {
  const { data: rules = [], isPending, isError, refetch } = useVendorRules();
  const upsertRule = useUpsertVendorRule();
  const updateRule = useUpdateVendorRule();
  const deleteRule = useDeleteVendorRule();
  const { recentVendors } = useInboxSummary();
  const l = useLabels();
  const [actionError, setActionError] = useState(false);

  const busy = upsertRule.isPending || updateRule.isPending || deleteRule.isPending;

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const vendor = String(values.get("vendor") ?? "").trim();
    const taxId = String(values.get("tax_id") ?? "").trim();
    const category = String(values.get("category") ?? "").trim();
    if (!vendor && !taxId) return;
    setActionError(false);
    try {
      await upsertRule.mutateAsync({
        vendor: vendor || null,
        tax_id: taxId || null,
        category: category || null,
      });
      form.reset();
    } catch {
      setActionError(true);
    }
  }

  async function handleToggle(id: string, key: "retroactive" | "auto_approve", current: boolean) {
    setActionError(false);
    try {
      await updateRule.mutateAsync({ id, patch: { [key]: !current } });
    } catch {
      setActionError(true);
    }
  }

  async function handleDelete(id: string) {
    setActionError(false);
    try {
      await deleteRule.mutateAsync(id);
    } catch {
      setActionError(true);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="lw-title">{l.rulesTitle}</h1>
        <span className="lw-muted text-xs">{l.rulesHint}</span>
      </div>
      <form className="lw-card flex flex-wrap items-end gap-3 p-4" onSubmit={handleCreate}>
        <label className="grid min-w-0 flex-1 basis-44 gap-1">
          {l.vendor}
          <input className="lw-input" required pattern=".*\S.*" name="vendor" list="vendors" />
        </label>
        <datalist id="vendors">
          {recentVendors.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <label className="grid min-w-0 flex-1 basis-40 gap-1">
          {l.taxIdOptional}
          <input className="lw-input font-mono" name="tax_id" placeholder="30-54808315-6" />
        </label>
        <label className="grid min-w-0 flex-1 basis-44 gap-1">
          {l.category}
          <input className="lw-input" required pattern=".*\S.*" name="category" />
        </label>
        <button className="lw-primary" disabled={busy}>
          {upsertRule.isPending ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />}
          {l.saveRule}
        </button>
      </form>
      {(isError || actionError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-xs text-[var(--status-error-fg)]">
          <span>{l.ruleError}</span>
          {isError && (
            <button type="button" className="lw-btn" onClick={() => void refetch()}>
              {l.retry}
            </button>
          )}
        </div>
      )}
      <section className="lw-card overflow-x-auto">
        {isPending ? (
          <p role="status" className="lw-muted p-8 text-center">
            {l.loading}
          </p>
        ) : !rules.length ? (
          <p className="lw-muted p-8 text-center">{l.emptyRules}</p>
        ) : (
          <table className="lw-table">
            <thead>
              <tr>
                <th>{l.vendor}</th>
                <th>{l.taxId}</th>
                <th>{l.category}</th>
                <th>{l.apply}</th>
                <th>{l.auto}</th>
                <th className="text-right">{l.hits}</th>
                <th>
                  <span className="sr-only">{l.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => {
                const label = rule.canonical_vendor_name || rule.match_vendor_normalized || rule.match_tax_id || "—";
                return (
                  <tr key={rule.id}>
                    <td className="font-medium">{label}</td>
                    <td className="lw-muted font-mono text-xs">{rule.match_tax_id || "—"}</td>
                    <td>{rule.default_category || "—"}</td>
                    <td>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        disabled={busy}
                        checked={rule.retroactive}
                        aria-label={l.apply + " · " + label}
                        onChange={() => void handleToggle(rule.id, "retroactive", rule.retroactive)}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        disabled={busy}
                        checked={rule.auto_approve}
                        aria-label={l.auto + " · " + label}
                        onChange={() => void handleToggle(rule.id, "auto_approve", rule.auto_approve)}
                      />
                    </td>
                    <td className="text-right tabular-nums">{rule.hit_count}</td>
                    <td>
                      <button
                        type="button"
                        className="lw-btn"
                        disabled={busy}
                        aria-label={l.remove + " " + label}
                        onClick={() => void handleDelete(rule.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
