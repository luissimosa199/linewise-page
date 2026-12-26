"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { GmailInboxCard } from "@/components/channels/gmail-inbox-card";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Mail, MessageCircle, Plus, QrCode, RefreshCw, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useLocal } from "@/lib/adapters/workspace";
import { CopyButton, useLabels } from "../settings/shared";

type Sender = { name: string; phone: string; language: "Auto" | "EN" | "ES" };
const team: Sender[] = [{ name: "Ana Silva", phone: "+12025550123", language: "Auto" }];

type InboundEmailConfig = {
  id: string;
  address: string;
  local_part: string;
  domain: string;
  allow_any_sender: boolean;
  allowed_senders: string[];
  is_active: boolean;
};

type InboundEmailLog = {
  id: string;
  resend_email_id: string;
  from_address: string;
  to_address: string;
  sub_address_tag: string | null;
  subject: string | null;
  status: "queued" | "rejected_allowlist" | "no_attachments" | "failed";
  attachment_count: number;
  receipt_upload_ids: string[];
  error_message: string | null;
  received_at: string;
};

const EMAIL_OR_DOMAIN_RE = /^(?:[^\s@]+@[^\s@]+\.[^\s@]+|@[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i;

function Invite({ token, replace }: { token: string; replace: () => void }) {
  const qr = useRef<HTMLCanvasElement>(null);
  const l = useLabels();
  useEffect(() => {
    let active = true;
    void import("qrcode").then(({ default: QR }) => {
      if (active && qr.current) return QR.toCanvas(qr.current, token, { width: 152, margin: 2 });
    });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <div className="flex flex-wrap items-center gap-4 border-t bg-muted p-4">
      <canvas ref={qr} aria-label={l.qr} />
      <div className="min-w-0 flex-1 space-y-2 basis-48">
        <p>{l.qr}</p>
        <code className="block break-all text-xs">{token}</code>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={token} />
          <button className="lw-btn" onClick={replace}>
            {l.newCode}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Channels() {
  const { t, account, locale } = useI18n();
  const l = useLabels();
  const queryClient = useQueryClient();

  const [senders, save] = useLocal("senders", team);
  const [token, setToken] = useLocal("invite", "");
  const [open, toggle] = useState(false);
  const [duplicate, setDuplicate] = useState("");
  const [emailError, setEmailError] = useState("");
  const renew = () => setToken("lw_demo_" + crypto.randomUUID());

  const configKey = ["inbound-email-config", account] as const;
  const logsKey = ["inbound-email-logs", account] as const;

  const emailConfig = useQuery<InboundEmailConfig>({
    queryKey: configKey,
    queryFn: async () => {
      const res = await fetch("/api/channels/email/config", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    retry: 1,
  });

  const emailLogs = useQuery<InboundEmailLog[]>({
    queryKey: logsKey,
    queryFn: async () => {
      const res = await fetch("/api/channels/email/logs?limit=20", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    refetchInterval: 10000,
    retry: 1,
  });

  const updateConfig = useMutation({
    mutationFn: async (patch: Partial<Pick<InboundEmailConfig, "allow_any_sender" | "allowed_senders" | "is_active">>) => {
      const res = await fetch("/api/channels/email/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || String(res.status));
      }
      return (await res.json()) as InboundEmailConfig;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(configKey, updated);
      setEmailError("");
    },
    onError: () => {
      setEmailError(l.inboundError);
    },
  });

  const allowed = emailConfig.data?.allowed_senders ?? [];
  const allowAny = emailConfig.data?.allow_any_sender ?? false;
  const address = emailConfig.data?.address ?? "";

  function statusLabel(status: InboundEmailLog["status"]) {
    switch (status) {
      case "queued":
        return l.statusQueued;
      case "rejected_allowlist":
        return l.statusRejected;
      case "no_attachments":
        return l.statusNoAttachments;
      case "failed":
        return l.statusFailed;
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="lw-title">{t("channels")}</h1>
      </div>

      <Suspense fallback={null}>
        <GmailInboxCard />
      </Suspense>

      <section className="lw-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-3 font-semibold">
            <Mail size={20} />
            {l.inbound}
          </h2>
          <span className="lw-badge">{l.inboundLive}</span>
        </div>

        {emailConfig.isPending ? (
          <p className="lw-muted text-xs" role="status">
            {l.working}
          </p>
        ) : emailConfig.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-xs">
            <span>{l.inboundError}</span>
            <button className="lw-btn" onClick={() => void emailConfig.refetch()}>
              {l.retry}
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3">
              <code className="break-all text-sm">{address}</code>
              <CopyButton value={address} />
            </div>
            <p className="lw-muted text-xs">{l.inboundHint}</p>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={allowAny}
                disabled={updateConfig.isPending}
                onChange={(e) =>
                  updateConfig.mutate({ allow_any_sender: e.target.checked })
                }
              />
              {l.allowAny}
            </label>

            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const entry = String(new FormData(e.currentTarget).get("email"))
                  .toLowerCase()
                  .trim();
                if (!EMAIL_OR_DOMAIN_RE.test(entry)) {
                  setEmailError(l.allowInvalid);
                  return;
                }
                if (allowed.includes(entry)) {
                  setDuplicate("email");
                  return;
                }
                setDuplicate("");
                setEmailError("");
                updateConfig.mutate({ allowed_senders: [...allowed, entry] });
                e.currentTarget.reset();
              }}
            >
              <label className="grid min-w-0 flex-1 basis-56 gap-1 text-xs">
                {l.allowlist}
                <input
                  type="text"
                  name="email"
                  required
                  className="lw-input"
                  placeholder={l.allowPlaceholder}
                />
              </label>
              <button className="lw-btn" disabled={updateConfig.isPending}>
                <Plus size={15} />
                {l.add}
              </button>
            </form>

            {duplicate === "email" && (
              <p role="alert" className="text-xs text-[var(--status-error-fg)]">
                {l.exists}
              </p>
            )}
            {emailError && (
              <p role="alert" className="text-xs text-[var(--status-error-fg)]">
                {emailError}
              </p>
            )}
            {!allowAny && !allowed.length && (
              <p className="lw-muted text-xs">{l.allowHint}</p>
            )}
            {allowed.map((entry) => (
              <div className="flex items-center justify-between gap-2 text-sm" key={entry}>
                <span className="break-all font-mono text-xs">{entry}</span>
                <button
                  className="lw-btn"
                  disabled={updateConfig.isPending}
                  onClick={() =>
                    updateConfig.mutate({
                      allowed_senders: allowed.filter((a) => a !== entry),
                    })
                  }
                >
                  {l.remove}
                </button>
              </div>
            ))}
          </>
        )}

        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{l.inboundLogs}</h3>
            <button
              className="lw-btn"
              onClick={() => void emailLogs.refetch()}
              disabled={emailLogs.isFetching}
            >
              <RefreshCw size={14} className={emailLogs.isFetching ? "animate-spin" : ""} />
              {l.refresh}
            </button>
          </div>

          {!emailLogs.data?.length ? (
            <p className="lw-muted text-xs">{l.inboundEmpty}</p>
          ) : (
            <div className="divide-y rounded-lg border">
              {emailLogs.data.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          "lw-badge " +
                          (log.status === "failed" || log.status === "rejected_allowlist"
                            ? "!bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
                            : "")
                        }
                      >
                        {statusLabel(log.status)}
                      </span>
                      <span className="font-medium break-all">{log.from_address}</span>
                      {log.sub_address_tag && (
                        <code className="lw-badge">+{log.sub_address_tag}</code>
                      )}
                    </div>
                    {log.subject && (
                      <p className="lw-muted truncate">{log.subject}</p>
                    )}
                    {log.error_message && (
                      <p className="text-[var(--status-error-fg)]">{log.error_message}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <time className="lw-muted tabular-nums">
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(log.received_at))}
                    </time>
                    {log.receipt_upload_ids.map((uploadId, index) => (
                      <Link
                        key={uploadId}
                        href={"/documents/" + encodeURIComponent(uploadId)}
                        className="lw-btn text-link"
                      >
                        {l.viewDocument}
                        {log.receipt_upload_ids.length > 1 ? ` #${index + 1}` : ""}
                        <ArrowUpRight size={13} />
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="lw-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <MessageCircle size={20} />
          <h2 className="font-semibold">{l.whats}</h2>
          <span className="lw-badge">{l.unlimited}</span>
          <span className="lw-muted text-xs">{l.demo}</span>
          <button
            className="lw-primary sm:ml-auto"
            aria-expanded={open}
            onClick={() => {
              if (!token) renew();
              toggle(!open);
            }}
          >
            <QrCode size={16} />
            {l.invite}
          </button>
        </div>
        {open && <Invite token={token} replace={renew} />}
        <div className="overflow-x-auto">
          <table className="lw-table">
            <thead>
              <tr>
                <th>{l.name}</th>
                <th>{l.phone}</th>
                <th>{l.language}</th>
                <th>
                  <span className="sr-only">{l.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {senders.map((row) => (
                <tr key={row.phone}>
                  <td>{row.name}</td>
                  <td className="tabular-nums">{row.phone}</td>
                  <td>
                    <select
                      aria-label={l.language + " · " + row.name}
                      className="lw-input"
                      value={row.language}
                      onChange={(e) =>
                        save(
                          senders.map((s) =>
                            s.phone === row.phone
                              ? { ...s, language: e.target.value as Sender["language"] }
                              : s,
                          ),
                        )
                      }
                    >
                      <option>Auto</option>
                      <option>EN</option>
                      <option>ES</option>
                    </select>
                  </td>
                  <td className="text-right">
                    <button
                      className="lw-btn"
                      aria-label={l.remove + " " + row.name}
                      onClick={() => save(senders.filter((s) => s.phone !== row.phone))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form
          className="flex flex-wrap items-end gap-3 border-t p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const phone = String(data.get("phone")).trim();
            if (senders.some((s) => s.phone === phone)) return setDuplicate("phone");
            save([...senders, { name: String(data.get("name")).trim(), phone, language: "Auto" }]);
            setDuplicate("");
            e.currentTarget.reset();
          }}
        >
          <label className="grid min-w-0 flex-1 basis-40 gap-1 text-xs">
            {l.name}
            <input className="lw-input" required pattern=".*\S.*" name="name" />
          </label>
          <label className="grid min-w-0 flex-1 basis-48 gap-1 text-xs">
            {l.phone}
            <input
              className="lw-input"
              required
              pattern="[+][0-9]{7,15}"
              placeholder="+12025550123"
              name="phone"
              type="tel"
            />
          </label>
          <button className="lw-btn">
            <Plus size={15} />
            {l.add}
          </button>
          {duplicate === "phone" && <p role="alert">{l.exists}</p>}
        </form>
      </section>
    </div>
  );
}
