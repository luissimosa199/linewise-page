"use client";
import { useState } from "react";
import { Plus, KeyRound } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useLocal } from "@/lib/adapters/workspace";
import {
  Heading,
  Snippet,
  Tabs,
  Time,
  Modal,
  CopyButton,
  token,
  useDev,
} from "@/components/developers/Shared";

const scopes = ["ingest:write", "documents:read", "webhooks:admin"] as const;
type Scope = (typeof scopes)[number];
type Key = { name: string; prefix: string; scopes: Scope[]; created: string };
type RequestLog = { id: string; date: string; prefix: string; status: number };
const defaults: Key[] = [];
const initial: RequestLog[] = [
  { id: "req_demo_61", date: "2026-05-14T15:30:00Z", prefix: "lw_demo_0000", status: 202 },
];
const examples = {
  cURL: `curl https://api.linewise.app/v1/extract \\
  -H "Authorization: Bearer $LINEWISE_API_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -F "photo=@receipt.jpg"`,
  TypeScript: `import { readFile } from "node:fs/promises";

const body = new FormData();
body.append("photo", new Blob([await readFile("receipt.jpg")]), "receipt.jpg");
await fetch("https://api.linewise.app/v1/extract", {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + process.env.LINEWISE_API_KEY,
    "Idempotency-Key": crypto.randomUUID()
  },
  body
});`,
  Python: `import os, uuid, requests

with open("receipt.jpg", "rb") as photo:
    requests.post("https://api.linewise.app/v1/extract",
        headers={
            "Authorization": "Bearer " + os.environ["LINEWISE_API_KEY"],
            "Idempotency-Key": str(uuid.uuid4())
        },
        files={"photo": photo}, timeout=30)`,
};
type Language = keyof typeof examples;
export default function Keys() {
  const m = useDev();
  const { t } = useI18n();
  const [keys, save] = useLocal("keys", defaults);
  const [logs, record] = useLocal("requests", initial);
  const [language, choose] = useState<Language>("cURL");
  const [secret, display] = useState("");
  const [pending, revoke] = useState("");
  const [name, setName] = useState("");
  const [selected, set] = useState<Scope[]>(["ingest:write"]);
  const active = keys.find((key) => key.scopes.includes("ingest:write"));
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Heading title={t("keys")} />
      <section className="lw-card space-y-4 p-4 sm:p-5">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !selected.length) return;
            const generated = "lw_demo_" + token();
            save([
              {
                name: name.trim(),
                prefix: generated.slice(0, 16),
                scopes: selected,
                created: new Date().toISOString(),
              },
              ...keys,
            ]);
            display(generated);
            setName("");
            set(["ingest:write"]);
          }}
        >
          <label className="block space-y-2 font-semibold">
            <span>{m.name}</span>
            <input
              maxLength={64}
              required
              className="lw-input block w-full font-normal"
              placeholder="ERP · Sandbox"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <fieldset className="min-w-0">
              <legend className="mb-2 font-semibold">{m.scopes}</legend>
              <div className="flex flex-wrap gap-2">
                {scopes.map((scope) => (
                  <label
                    key={scope}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border bg-muted px-2.5 py-2 font-mono text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(scope)}
                      onChange={(e) =>
                        set(
                          e.target.checked ? [...selected, scope] : selected.filter((item) => item !== scope),
                        )
                      }
                    />
                    {scope}
                  </label>
                ))}
              </div>
            </fieldset>
            <button className="lw-primary" disabled={!selected.length || !name.trim()}>
              <Plus size={16} />
              {m.newKey}
            </button>
          </div>
        </form>
        {!keys.length && <p className="lw-muted border-t pt-4 text-xs">{m.noKeys}</p>}
        {keys.map((key) => (
          <article key={key.prefix} className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <KeyRound size={16} />
              <strong className="break-all">{key.name}</strong>
              <code className="text-xs">{key.prefix}…</code>
              <Time value={key.created} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {key.scopes.map((scope) => (
                <code className="lw-badge" key={scope}>
                  {scope}
                </code>
              ))}
              <button className="lw-btn ml-auto" onClick={() => revoke(key.prefix)}>
                {m.revoke}
              </button>
            </div>
          </article>
        ))}
      </section>
      {secret && (
        <Modal title={m.newKey} close={() => display("")}>
          <p>{m.once}</p>
          <code className="block break-all rounded-lg bg-muted p-3">{secret}</code>
          <div className="flex flex-wrap justify-between gap-2">
            <CopyButton value={secret} />
            <button className="lw-primary" onClick={() => display("")}>
              {m.close}
            </button>
          </div>
        </Modal>
      )}
      {pending && (
        <Modal title={m.confirm} close={() => revoke("")}>
          <code>{pending}…</code>
          <div className="flex flex-wrap justify-end gap-2">
            <button className="lw-btn" onClick={() => revoke("")}>
              {m.cancel}
            </button>
            <button
              className="lw-primary"
              onClick={() => {
                save(keys.filter((key) => key.prefix !== pending));
                revoke("");
              }}
            >
              {m.revoke}
            </button>
          </div>
        </Modal>
      )}
      <section className="lw-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{m.quick}</h2>
          <Tabs choices={Object.keys(examples) as Language[]} value={language} choose={choose} />
        </div>
        <Snippet value={examples[language]} />
      </section>
      <section className="lw-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{m.requests}</h2>
          <button
            disabled={!active}
            title="ingest:write"
            className="lw-btn"
            onClick={() => {
              if (active)
                record(
                  [
                    {
                      id: "req_" + token().slice(0, 10),
                      date: new Date().toISOString(),
                      prefix: active.prefix,
                      status: 202,
                    },
                    ...logs,
                  ].slice(0, 100),
                );
            }}
          >
            {m.request}
          </button>
        </div>
        {logs.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
            <code className="lw-badge">{row.status}</code>
            <code>POST /v1/extract</code>
            <code>{row.prefix}…</code>
            <code className="lw-muted">{row.id}</code>
            <Time value={row.date} />
          </div>
        ))}
      </section>
    </div>
  );
}
