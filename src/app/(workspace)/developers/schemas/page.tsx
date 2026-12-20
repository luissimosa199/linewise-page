"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CheckCircle2, Play, Plus, Trash2, XCircle } from "lucide-react";
import { Snippet, Tabs, useDev } from "@/components/developers/Shared";
import { useI18n } from "@/lib/i18n";

const types = ["string", "number", "boolean", "items"] as const;
type Kind = (typeof types)[number];
type ScopeType = "tenant" | "inbox" | "api_key";
type Field = { name: string; type: Kind; required: boolean };

interface PersistedSchema {
  id: string;
  name: string;
  scope_type: ScopeType;
  scope_id: string | null;
  version: number;
  json_schema: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface ValidationResponse {
  valid: boolean;
  errors: Array<{ path: string; message: string; code: string }>;
  schema_id?: string;
  version?: number;
}

const field = (name: string, type: Kind = "string", required = true): Field => ({
  name,
  type,
  required,
});

const receipt: Field[] = [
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

const templateNames = Object.keys(templates);
const line = { name: "string", quantity: "number", price: "number", total: "number" };

function buildJsonSchema(fields: Field[], title: string): Record<string, unknown> {
  const items = {
    type: "array",
    items: {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(line).map(([key, type]) => [key, { type }]),
      ),
      required: Object.keys(line),
      additionalProperties: false,
    },
  };
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title,
    type: "object",
    properties: Object.fromEntries(
      fields.map((f) => [f.name, f.type === "items" ? items : { type: f.type }]),
    ),
    required: fields.filter((f) => f.required).map((f) => f.name),
    additionalProperties: false,
  };
}

function fieldsFromJsonSchema(jsonSchema: Record<string, unknown>): Field[] {
  const props = jsonSchema?.properties;
  if (!props || typeof props !== "object" || Array.isArray(props)) {
    return [field("field_1")];
  }
  const required = new Set(
    Array.isArray(jsonSchema.required)
      ? jsonSchema.required.filter((k): k is string => typeof k === "string")
      : [],
  );
  const entries = Object.entries(props as Record<string, Record<string, unknown>>);
  if (!entries.length) return [field("field_1")];
  return entries.map(([name, spec]) => {
    const rawType = spec?.type;
    const type: Kind =
      rawType === "array"
        ? "items"
        : rawType === "number" || rawType === "integer"
          ? "number"
          : rawType === "boolean"
            ? "boolean"
            : "string";
    return { name, type, required: required.has(name) };
  });
}

function buildZod(fields: Field[]) {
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

function buildSamplePayload(fields: Field[]): string {
  const sample: Record<string, unknown> = {};
  for (const f of fields) {
    if (!f.name) continue;
    if (f.type === "number") sample[f.name] = 100;
    else if (f.type === "boolean") sample[f.name] = true;
    else if (f.type === "items") {
      sample[f.name] = [{ name: "Item 1", quantity: 1, price: 100, total: 100 }];
    } else sample[f.name] = "sample";
  }
  return JSON.stringify(sample, null, 2);
}

async function fetchSchemas(signal?: AbortSignal): Promise<PersistedSchema[]> {
  const res = await fetch("/api/schemas", { cache: "no-store", signal });
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export default function Studio() {
  const m = useDev();
  const { account } = useI18n();
  const queryClient = useQueryClient();
  const queryKey = ["schemas", account] as const;

  const schemasQuery = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchSchemas(signal),
    retry: 1,
  });

  const persisted = schemasQuery.data ?? [];

  // Selection format: "saved:<uuid>" or "template:<name>"
  const [selection, setSelection] = useState<string>(`template:${templateNames[0]}`);
  const [schemaName, setSchemaName] = useState<string>(templateNames[0]);
  const [scopeType, setScopeType] = useState<ScopeType>("tenant");
  const [scopeId, setScopeId] = useState<string>("");
  const [fields, setFields] = useState<Field[]>(templates[templateNames[0]]);
  const [view, switchTo] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sampleText, setSampleText] = useState<string>(() =>
    buildSamplePayload(templates[templateNames[0]]),
  );
  const [validationResult, setValidationResult] = useState<ValidationResponse | null>(null);

  const selectedSaved = selection.startsWith("saved:")
    ? persisted.find((s) => s.id === selection.slice("saved:".length))
    : undefined;

  const tabs = [m.builder, "JSON Schema", "Zod TypeScript"];
  const validFields =
    fields.length > 0 &&
    fields.every((f) => /^[a-zA-Z]\w*$/.test(f.name)) &&
    new Set(fields.map((f) => f.name)).size === fields.length;
  const validScope = scopeType === "tenant" || scopeId.trim().length > 0;
  const valid = validFields && schemaName.trim().length > 0 && validScope;

  function loadSelection(nextSelection: string, latestList = persisted) {
    setSelection(nextSelection);
    setNotice(null);
    setErrorMsg(null);
    setValidationResult(null);
    if (nextSelection.startsWith("saved:")) {
      const id = nextSelection.slice("saved:".length);
      const found = latestList.find((s) => s.id === id);
      if (found) {
        const nextFields = fieldsFromJsonSchema(found.json_schema);
        setSchemaName(found.name);
        setScopeType(found.scope_type);
        setScopeId(found.scope_id ?? "");
        setFields(nextFields);
        setSampleText(buildSamplePayload(nextFields));
      }
      return;
    }
    const tplName = nextSelection.slice("template:".length);
    const tplFields = templates[tplName] ?? templates[templateNames[0]];
    setSchemaName(tplName);
    setScopeType("tenant");
    setScopeId("");
    setFields(tplFields);
    setSampleText(buildSamplePayload(tplFields));
  }

  function editFields(next: Field[]) {
    setNotice(null);
    setErrorMsg(null);
    setFields(next);
  }

  function changeField(index: number, next: Partial<Field>) {
    editFields(fields.map((row, i) => (i === index ? { ...row, ...next } : row)));
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const jsonSchema = buildJsonSchema(fields, schemaName.trim());
      const body = {
        name: schemaName.trim(),
        scope_type: scopeType,
        scope_id: scopeType === "tenant" ? null : scopeId.trim(),
        json_schema: jsonSchema,
      };
      const isUpdate = Boolean(selectedSaved);
      const url = isUpdate ? `/api/schemas/${selectedSaved!.id}` : "/api/schemas";
      const res = await fetch(url, {
        method: isUpdate ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          (data && typeof data.message === "string" && data.message) ||
          (data && typeof data.error === "string" && data.error) ||
          m.saveError;
        throw new Error(msg);
      }
      return data as PersistedSchema;
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey });
      setSelection(`saved:${saved.id}`);
      setSchemaName(saved.name);
      setScopeType(saved.scope_type);
      setScopeId(saved.scope_id ?? "");
      setNotice(`${m.savedServer} (v${saved.version})`);
      setErrorMsg(null);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || m.saveError);
      setNotice(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/schemas/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(m.saveError);
      return id;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      loadSelection(`template:${templateNames[0]}`, []);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || m.saveError);
    },
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!selectedSaved) throw new Error(m.saveError);
      let parsed: unknown;
      try {
        parsed = JSON.parse(sampleText);
      } catch {
        throw new Error("Invalid JSON sample payload.");
      }
      const res = await fetch(`/api/schemas/${selectedSaved.id}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: parsed }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message || m.saveError);
      return data as ValidationResponse;
    },
    onSuccess: (data) => {
      setValidationResult(data);
      setErrorMsg(null);
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
      setValidationResult(null);
    },
  });

  const schemaJson = validFields
    ? JSON.stringify(buildJsonSchema(fields, schemaName.trim() || "Schema"), null, 2)
    : "";

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="lw-title">{m.studio}</h1>
        <p className="lw-muted mt-1 text-xs">{m.schemaSubtitle}</p>
      </header>

      <section className="lw-card space-y-5 p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2 font-semibold">
            <span>{m.template}</span>
            <select
              className="lw-input block w-full font-medium"
              value={selection}
              onChange={(e) => loadSelection(e.target.value)}
            >
              {persisted.length > 0 && (
                <optgroup label={m.savedSchemas}>
                  {persisted.map((item) => (
                    <option key={item.id} value={`saved:${item.id}`}>
                      {item.name} (v{item.version} · {item.scope_type})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={m.templates}>
                {templateNames.map((k) => (
                  <option key={k} value={`template:${k}`}>
                    {k}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>

          <label className="block space-y-2 font-semibold">
            <span>{m.schemaName}</span>
            <input
              className="lw-input block w-full font-medium"
              value={schemaName}
              maxLength={128}
              onChange={(e) => {
                setNotice(null);
                setSchemaName(e.target.value);
              }}
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2 font-semibold">
            <span>{m.scope}</span>
            <select
              className="lw-input block w-full font-medium"
              value={scopeType}
              onChange={(e) => {
                setNotice(null);
                setScopeType(e.target.value as ScopeType);
              }}
            >
              <option value="tenant">{m.scopeTenant}</option>
              <option value="inbox">{m.scopeInbox}</option>
              <option value="api_key">{m.scopeApiKey}</option>
            </select>
          </label>

          {scopeType !== "tenant" && (
            <label className="block space-y-2 font-semibold">
              <span>{m.scopeId}</span>
              <input
                className="lw-input block w-full font-mono text-xs"
                value={scopeId}
                placeholder={scopeType === "inbox" ? "inbox-default" : "key-id"}
                onChange={(e) => {
                  setNotice(null);
                  setScopeId(e.target.value);
                }}
              />
            </label>
          )}
        </div>

        {schemasQuery.isError && (
          <p role="alert" className="text-xs text-[var(--status-error-fg)]">
            {m.loadError}
          </p>
        )}

        <Tabs choices={tabs} value={tabs[view]} choose={(k) => switchTo(tabs.indexOf(k))} />

        {!validFields && (
          <p role="alert" className="text-[var(--status-error-fg)]">
            {m.invalid}
          </p>
        )}
        {errorMsg && (
          <p role="alert" className="text-xs text-[var(--status-error-fg)]">
            {errorMsg}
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
                  onChange={(e) => changeField(i, { name: e.target.value })}
                />
                <select
                  className="lw-input max-w-full font-mono text-xs"
                  value={row.type}
                  aria-label={m.type + " " + (i + 1)}
                  onChange={(e) => changeField(i, { type: e.target.value as Kind })}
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
                    onChange={(e) => changeField(i, { required: e.target.checked })}
                  />
                  {m.required}
                </label>
                <button
                  type="button"
                  aria-label={m.remove + " " + row.name}
                  className="lw-btn"
                  disabled={fields.length === 1}
                  onClick={() => editFields(fields.filter((_, index) => index !== i))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="lw-btn"
              onClick={() => editFields([...fields, field("")])}
            >
              <Plus size={14} />
              {m.addField}
            </button>
          </div>
        ) : validFields ? (
          <Snippet value={view === 1 ? schemaJson : buildZod(fields)} />
        ) : null}

        <footer className="flex flex-wrap items-center gap-2 border-t pt-4">
          <button
            type="button"
            className="lw-btn"
            onClick={() => {
              const baseName = selection.startsWith("template:")
                ? selection.slice("template:".length)
                : templateNames[0];
              editFields(templates[baseName] ?? templates[templateNames[0]]);
            }}
          >
            {m.reset}
          </button>
          {selectedSaved && (
            <button
              type="button"
              className="lw-btn text-[var(--status-error-fg)]"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(selectedSaved.id)}
            >
              <Trash2 size={14} />
              {m.deleteSchema}
            </button>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {notice && (
              <span className="lw-muted text-xs" role="status">
                {notice}
              </span>
            )}
            <button
              type="button"
              className="lw-primary"
              disabled={!valid || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? m.saving : m.save}
            </button>
          </div>
        </footer>
      </section>

      {selectedSaved && (
        <section className="lw-card space-y-4 p-4 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{m.samplePayload}</h2>
            <button
              type="button"
              className="lw-btn"
              disabled={validateMutation.isPending}
              onClick={() => validateMutation.mutate()}
            >
              <Play size={14} />
              {validateMutation.isPending ? m.validating : m.validate}
            </button>
          </header>
          <textarea
            aria-label={m.samplePayload}
            className="lw-input min-h-[8rem] w-full font-mono text-xs"
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
          />
          {validationResult && (
            <div
              role="status"
              className="space-y-2 rounded-lg border bg-muted p-3 text-xs"
            >
              <p className="flex items-center gap-1.5 font-semibold">
                {validationResult.valid ? (
                  <>
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    {m.validationPass}
                  </>
                ) : (
                  <>
                    <XCircle size={15} className="text-[var(--status-error-fg)]" />
                    {m.validationFail}
                  </>
                )}
              </p>
              {validationResult.errors.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 font-mono">
                  {validationResult.errors.map((err, idx) => (
                    <li key={idx}>
                      {err.path}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
