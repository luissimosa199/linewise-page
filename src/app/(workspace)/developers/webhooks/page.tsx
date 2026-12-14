"use client";
import { useEffect, useState } from "react";
import { Plus, RotateCw, ShieldCheck, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useLocal } from "@/lib/adapters/workspace";
import { useDeliveries, type Delivery } from "@/lib/adapters/deliveries";
import { CopyButton, Heading, Modal, Time, token, useDev } from "@/components/developers/Shared";

type Endpoint = { url: string; secret: string; previous?: string; expiry?: number };
const defaults: Endpoint[] = [
  { url: "https://example.com/receipts", secret: "whsec_demo_8f9a2c4e7b1d6a3f9e0c5b8a9f8a" },
];
// TODO(linewise-api): validate DNS and redirects on the server before allowing outbound requests.
function publicURL(input: string) {
  try {
    const url = new URL(input);
    const host = url.hostname;
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host) ||
      /\.(localhost|internal|local|home|lan|test|invalid)$/i.test(host)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
function diagnostics(log: Delivery) {
  return [
    "## LineWise Webhook",
    "POST " + new URL(log.endpoint).origin,
    "HMAC-SHA256",
    "HTTP " + log.status,
    "Payload",
    "\x60\x60\x60json",
    JSON.stringify(
      {
        id: log.id,
        document_id: log.documentId,
        event: log.event,
        attempt: log.attempt,
        timestamp: log.timestamp,
      },
      null,
      2,
    ),
    "\x60\x60\x60",
  ].join("\n");
}
function Signing({ item, save }: { item: Endpoint; save: (next: Endpoint) => void }) {
  const m = useDev();
  const [visible, reveal] = useState(false);
  const [modal, open] = useState(false);
  const [expired, setExpired] = useState(false);
  const expiry = item.expiry;
  useEffect(() => {
    if (!expiry) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [expiry]);
  const active = expiry && !expired;
  return (
    <div className="space-y-3 rounded-lg border bg-muted p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
        <ShieldCheck size={16} />
        {m.secret}
        <code className="ml-auto">HMAC-SHA256</code>
      </div>
      <code className="block break-all text-xs">
        {visible ? item.secret : "whsec_••••••••••••••" + item.secret.slice(-4)}
      </code>
      {active && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {m.previous}
          <Time value={new Date(expiry).toISOString()} />
          {visible && <code className="w-full break-all">{item.previous}</code>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="lw-btn" onClick={() => reveal(!visible)}>
          {visible ? m.hide : m.show}
        </button>
        <CopyButton value={item.secret} />
        <button className="lw-btn" disabled={!!active} onClick={() => open(true)}>
          <RotateCw size={14} />
          {m.rotate}
        </button>
      </div>
      {modal && (
        <Modal title={m.rotate} close={() => open(false)}>
          <p>{m.period}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button className="lw-btn" onClick={() => open(false)}>
              {m.cancel}
            </button>
            <button
              className="lw-primary"
              onClick={() => {
                save({
                  url: item.url,
                  secret: "whsec_demo_" + token(),
                  previous: item.secret,
                  expiry: Date.now() + 86400000,
                });
                open(false);
              }}
            >
              {m.rotate}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
export default function Webhooks() {
  const { t } = useI18n();
  const m = useDev();
  const [items, setItems] = useLocal("webhooks", defaults);
  const [logs, setLogs] = useDeliveries();
  const [url, setUrl] = useState("");
  const [bad, error] = useState(false);
  const [filter, status] = useState("all");
  const [endpoint, select] = useState("");
  const [term, search] = useState("");
  const [feedback, setFeedback] = useState("");
  function emit(log: Delivery) {
    setLogs((old) => [log, ...old].slice(0, 250));
    setFeedback(log.id);
    status("all");
    select(log.endpoint);
    search("");
  }
  const matches = logs.filter(
    (log) =>
      (!endpoint || endpoint === log.endpoint) &&
      (filter === "all" || (filter === "success") === log.status < 300) &&
      (log.id + " " + log.event + " " + log.documentId).toLowerCase().includes(term.toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Heading title={t("webhooks")} />
      <section className="lw-card space-y-4 p-4 sm:p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value = publicURL(url);
            if (!value || items.some((row) => row.url === value)) {
              error(true);
              return;
            }
            setItems([{ url: value, secret: "whsec_demo_" + token() }, ...items]);
            setUrl("");
            error(false);
          }}
        >
          <label className="text-sm font-semibold" htmlFor="endpoint">
            Endpoint URL
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              id="endpoint"
              className="lw-input w-full flex-auto font-mono text-xs sm:w-auto"
              placeholder="https://example.com/receipts"
              required
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                error(false);
              }}
            />
            <button className="lw-primary">
              <Plus size={16} />
              {m.add}
            </button>
          </div>
          <p className="lw-muted mt-2 text-xs">{m.url}</p>
          {bad && (
            <p className="text-[var(--status-error-fg)]" role="alert">
              {m.bad}
            </p>
          )}
        </form>
        {items.map((item) => (
          <div key={item.url} className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <code className="mr-auto break-all text-xs">{item.url}</code>
              <button
                className="lw-btn"
                onClick={() =>
                  emit({
                    id: "evt_" + token().slice(0, 8),
                    endpoint: item.url,
                    attempt: 1,
                    documentId: "doc_demo_01",
                    event: "document.verified",
                    status: 200,
                    timestamp: new Date().toISOString(),
                  })
                }
              >
                {m.send}
              </button>
              <button
                className="lw-btn"
                title={m.remove}
                aria-label={m.remove}
                onClick={() => setItems(items.filter((e) => e.url !== item.url))}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <Signing
              key={item.secret}
              item={item}
              save={(next) => setItems(items.map((row) => (row.url === next.url ? next : row)))}
            />
          </div>
        ))}
      </section>
      <section className="lw-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-4">
          <h2 className="mr-auto font-semibold">{m.logs}</h2>
          <input
            aria-label={m.filter}
            className="lw-input max-w-full"
            placeholder={m.filter}
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="lw-input max-w-full"
            aria-label={m.endpoints}
            value={endpoint}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{m.endpoints}</option>
            {Array.from(new Set(logs.map((log) => log.endpoint))).map((href) => (
              <option key={href}>{href}</option>
            ))}
          </select>
          <select
            className="lw-input max-w-full"
            aria-label={m.logs}
            value={filter}
            onChange={(e) => status(e.target.value)}
          >
            {(["all", "success", "failed"] as const).map((k) => (
              <option key={k} value={k}>
                {m[k]}
              </option>
            ))}
          </select>
        </div>
        {feedback && (
          <p className="lw-muted px-4 pb-3 text-xs" role="status">
            {m.replayed} · {feedback}
          </p>
        )}
        {!matches.length && <p className="lw-muted p-4">{m.empty}</p>}
        {matches.map((log) => (
          <article key={log.id + ":" + log.attempt} className="space-y-2 border-t p-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <code
                className={
                  log.status >= 400
                    ? "lw-badge !bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
                    : "lw-badge"
                }
              >
                {log.status}
              </code>
              <code>{log.event}</code>
              <Time value={log.timestamp} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="lw-muted mr-auto min-w-0 break-all">
                <code>{log.endpoint}</code>
                <p>
                  {log.id} · {m.attempt} {log.attempt}
                </p>
              </div>
              <CopyButton value={diagnostics(log)} label={m.ai} />
              <button
                className="lw-btn"
                disabled={!items.some((e) => e.url === log.endpoint)}
                onClick={() =>
                  emit({
                    ...log,
                    status: 200,
                    attempt:
                      1 + Math.max(...logs.filter((row) => row.id === log.id).map((row) => row.attempt)),
                    timestamp: new Date().toISOString(),
                  })
                }
              >
                <RotateCw size={14} />
                {m.replay}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
