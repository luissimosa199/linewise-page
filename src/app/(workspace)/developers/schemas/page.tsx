"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useLocal } from "@/lib/adapters/workspace";
import { Heading, Snippet, Tabs, useDev } from "@/components/developers/Shared";

const types = ["string", "number", "boolean", "items"] as const;
type Kind = (typeof types)[number];
type Field = { name: string; type: Kind; required: boolean };
const field = (name: string, type: Kind = "string", required = true): Field => ({ name, type, required });
const receipt = [
  field("vendor"),
  field("date"),
  field("currency"),
  field("items", "items"),
  field("total", "number"),
];
const templates: Record<string, Field[]> = {
  "LineWise Standard Receipt v1": receipt,
  "LATAM Fiscal Invoice (IVA + Percepciones) v1": [
    field("tax_id"),
    field("invoice_number"),
    ...receipt.slice(0, 4),
    field("subtotal", "number"),
    field("iva", "number"),
    field("percepciones", "number"),
    receipt[4],
  ],
};
const line = { name: "string", quantity: "number", price: "number", total: "number" };
function schema(fields: Field[], title: string) {
  const items = {
    type: "array",
    items: {
      type: "object",
      properties: Object.fromEntries(Object.entries(line).map(([key, type]) => [key, { type }])),
      required: Object.keys(line),
      additionalProperties: false,
    },
  };
  return JSON.stringify(
    {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      title,
      type: "object",
      properties: Object.fromEntries(
        fields.map((f) => [f.name, f.type === "items" ? items : { type: f.type }]),
      ),
      required: fields.filter((f) => f.required).map((f) => f.name),
      additionalProperties: false,
    },
    null,
    2,
  );
}
function zod(fields: Field[]) {
  const items =
    "z.array(z.object({ " +
    Object.entries(line)
      .map(([key, type]) => key + ": z." + type + "()")
      .join(", ") +
    " }).strict())";
  return [
    'import { z } from "zod";',
    "",
    "export const Receipt = z.object({",
    ...fields.map(
      (f) =>
        "  " +
        f.name +
        ": " +
        (f.type === "items" ? items : "z." + f.type + "()") +
        (f.required ? "" : ".optional()") +
        ",",
    ),
    "}).strict();",
    "",
    "export type Receipt = z.infer<typeof Receipt>;",
  ].join("\n");
}
const names = Object.keys(templates);
export default function Studio() {
  const m = useDev();
  const [name, select] = useState(names[0]);
  const [saved, save] = useLocal("schemas", templates);
  const [drafts, set] = useState<Record<string, Field[]>>({});
  const [notice, show] = useState(false);
  const [view, switchTo] = useState(0);
  const tabs = [m.builder, "JSON Schema", "Zod TypeScript"];
  const fields = drafts[name] ?? saved[name];
  const valid =
    fields.every((f) => /^[a-zA-Z]\w*$/.test(f.name)) &&
    new Set(fields.map((f) => f.name)).size === fields.length;
  function edit(next: Field[]) {
    show(false);
    set({ ...drafts, [name]: next });
  }
  function change(index: number, next: Partial<Field>) {
    edit(fields.map((field, i) => (index === i ? { ...field, ...next } : field)));
  }
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Heading title={m.studio} />
      <section className="lw-card space-y-5 p-4 sm:p-6">
        <label className="block space-y-2 font-semibold">
          <span>{m.template}</span>
          <select
            className="lw-input block w-full font-medium"
            value={name}
            onChange={(e) => {
              show(false);
              select(e.target.value);
            }}
          >
            {names.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <Tabs choices={tabs} value={tabs[view]} choose={(k) => switchTo(tabs.indexOf(k))} />
        {!valid && (
          <p role="alert" className="text-[var(--status-error-fg)]">
            {m.invalid}
          </p>
        )}
        {view === 0 ? (
          <div className="space-y-3">
            {fields.map((row, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b pb-3">
                <input
                  aria-label={m.field + " " + (i + 1)}
                  className="lw-input w-full flex-auto font-mono text-xs sm:w-auto"
                  placeholder={m.field}
                  value={row.name}
                  onChange={(e) => change(i, { name: e.target.value })}
                />
                <select
                  className="lw-input max-w-full font-mono text-xs"
                  value={row.type}
                  aria-label={m.type + " " + (i + 1)}
                  onChange={(e) => change(i, { type: e.target.value as Kind })}
                >
                  {types.map((k) => (
                    <option key={k} value={k}>
                      {k === "items" ? "Item[]" : k}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={row.required}
                    onChange={(e) => change(i, { required: e.target.checked })}
                  />
                  {m.required}
                </label>
                <button
                  aria-label={m.remove + " " + row.name}
                  className="lw-btn"
                  disabled={fields.length === 1}
                  onClick={() => edit(fields.filter((_, index) => index !== i))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button className="lw-btn" onClick={() => edit([...fields, field("")])}>
              <Plus size={14} />
              {m.addField}
            </button>
          </div>
        ) : valid ? (
          <Snippet value={view === 1 ? schema(fields, name) : zod(fields)} />
        ) : null}
        <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
          <button className="lw-btn mr-auto" onClick={() => edit(templates[name])}>
            {m.reset}
          </button>
          {notice && (
            <span className="lw-muted text-xs" role="status">
              {m.saved}
            </span>
          )}
          <button
            className="lw-primary"
            disabled={!valid}
            onClick={() => {
              save({ ...saved, [name]: fields });
              show(true);
            }}
          >
            {m.save}
          </button>
        </footer>
      </section>
    </div>
  );
}
