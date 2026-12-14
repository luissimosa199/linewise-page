"use client";
import { Plus, Trash2 } from "lucide-react";
import { useRules } from "@/lib/adapters/workspace";
import { useDocuments } from "@/lib/api-adapter";
import { useLabels } from "../settings/shared";

export default function Rules() {
  const [rules, setRules] = useRules();
  const { data } = useDocuments();
  const l = useLabels();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="lw-title">{l.rulesTitle}</h1>
        <span className="lw-muted text-xs">{l.demo}</span>
      </div>
      <form
        className="lw-card flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const vendor = String(values.get("vendor")).trim();
          const category = String(values.get("category")).trim();
          const existing = rules.find((r) => r.vendor.toLowerCase() === vendor.toLowerCase());
          setRules([
            { autoApprove: false, retroactive: false, ...existing, vendor, category },
            ...rules.filter((r) => r !== existing),
          ]);
          e.currentTarget.reset();
        }}
      >
        <label className="grid min-w-0 flex-1 basis-48 gap-1">
          {l.vendor}
          <input className="lw-input" required pattern=".*\S.*" name="vendor" list="vendors" />
        </label>
        <datalist id="vendors">
          {Array.from(new Set(data?.map((doc) => doc.vendor).filter(Boolean))).map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <label className="grid min-w-0 flex-1 basis-48 gap-1">
          {l.category}
          <input className="lw-input" required pattern=".*\S.*" name="category" />
        </label>
        <button className="lw-primary">
          <Plus size={16} />
          {l.saveRule}
        </button>
      </form>
      <section className="lw-card overflow-x-auto">
        {!rules.length ? (
          <p className="lw-muted p-8 text-center">{l.emptyRules}</p>
        ) : (
          <table className="lw-table">
            <thead>
              <tr>
                <th>{l.vendor}</th>
                <th>{l.category}</th>
                <th>{l.apply}</th>
                <th>{l.auto}</th>
                <th>
                  <span className="sr-only">{l.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.vendor}>
                  <td className="font-medium">{rule.vendor}</td>
                  <td>{rule.category}</td>
                  {(["retroactive", "autoApprove"] as const).map((key) => (
                    <td key={key}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={rule[key]}
                        aria-label={(key === "retroactive" ? l.apply : l.auto) + " · " + rule.vendor}
                        onChange={() =>
                          setRules(rules.map((r) => (r === rule ? { ...rule, [key]: !rule[key] } : r)))
                        }
                      />
                    </td>
                  ))}
                  <td>
                    <button
                      className="lw-btn"
                      aria-label={l.remove + " " + rule.vendor}
                      onClick={() => setRules(rules.filter((r) => r !== rule))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
