"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  LoaderCircle,
  Mail,
  RefreshCw,
  Tag,
  Unplug,
} from "lucide-react";
import { useI18n, useMessages } from "@/lib/i18n";

type GmailConfig = {
  connected: boolean;
  status: "connected" | "needs_reauth" | "error" | "disconnected";
  mailbox_email: string | null;
  watch_label_id: string | null;
  watch_label_name: string | null;
  post_action: "keep" | "add_processed_label" | "remove_watch_label";
  processed_label_id: string | null;
  processed_label_name: string | null;
  is_active: boolean;
  has_modify_scope: boolean;
  last_synced_at: string | null;
  last_error: string | null;
};

type GmailLabel = {
  id: string;
  name: string;
  type: "user" | "system";
};

type GmailSyncLog = {
  id: string;
  provider_message_id: string;
  thread_id: string | null;
  from_address: string;
  subject: string | null;
  received_at: string | null;
  status: "queued" | "no_attachments" | "failed";
  attachment_count: number;
  receipt_upload_ids: string[];
  error_message: string | null;
  synced_at: string;
};

type GmailSyncSummary = {
  fetched: number;
  queued: number;
  skipped: number;
  no_attachments: number;
  failed: number;
};

function formatRelativeTime(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "—";
  const diffSec = Math.round((ts - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 60) return rtf.format(diffSec, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), "day");
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(ts));
}

function GmailLabelBadge({ label }: { label: string }) {
  return (
    <span className="lw-badge inline-flex items-center gap-1 font-mono text-[11px]">
      <Tag size={11} />
      label:{label}
    </span>
  );
}

export function GmailInboxCard() {
  const { account, locale } = useI18n();
  const g = useMessages("gmail");
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const configKey = ["gmail-inbox-config", account] as const;
  const labelsKey = ["gmail-inbox-labels", account] as const;
  const logsKey = ["gmail-inbox-logs", account] as const;

  const [banner, setBanner] = useState<{
    kind: "success" | "error" | "info";
    text: string;
  } | null>(() => {
    const gmailResult = searchParams.get("gmail");
    if (!gmailResult) return null;
    if (gmailResult === "connected") {
      return { kind: "success", text: g.connectedBanner };
    }
    const reason = searchParams.get("reason");
    return {
      kind: "error",
      text: reason ? `${g.errorBanner} (${reason})` : g.errorBanner,
    };
  });
  const [labelSearch, setLabelSearch] = useState("");
  const [draftLabelId, setDraftLabelId] = useState<string | null>(null);
  const [draftActive, setDraftActive] = useState<boolean | null>(null);
  const [editingLabel, setEditingLabel] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [startingOAuth, setStartingOAuth] = useState(false);
  const handledCallbackRef = useRef(false);

  const configQuery = useQuery<GmailConfig>({
    queryKey: configKey,
    queryFn: async () => {
      const res = await fetch("/api/channels/gmail/config", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    retry: 1,
  });

  const config = configQuery.data;
  const isConnected = Boolean(config?.connected);
  const needsReauth = config?.status === "needs_reauth";

  const labelsQuery = useQuery<GmailLabel[]>({
    queryKey: labelsKey,
    enabled: isConnected && !needsReauth,
    queryFn: async () => {
      const res = await fetch("/api/channels/gmail/labels", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    retry: 1,
  });

  const logsQuery = useQuery<GmailSyncLog[]>({
    queryKey: logsKey,
    enabled: isConnected,
    queryFn: async () => {
      const res = await fetch("/api/channels/gmail/logs?limit=25", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const selectedLabelId = draftLabelId ?? config?.watch_label_id ?? "";
  const selectedActive = draftActive ?? Boolean(config?.is_active);

  useEffect(() => {
    if (handledCallbackRef.current) return;
    const gmailResult = searchParams.get("gmail");
    if (!gmailResult) return;
    handledCallbackRef.current = true;

    if (gmailResult === "connected") {
      void queryClient.invalidateQueries({ queryKey: ["gmail-inbox-config", account] });
      void queryClient.invalidateQueries({ queryKey: ["gmail-inbox-labels", account] });
      void queryClient.invalidateQueries({ queryKey: ["gmail-inbox-logs", account] });
    }

    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.delete("gmail");
    nextParams.delete("reason");
    const qs = nextParams.toString();
    router.replace(qs ? `/channels?${qs}` : "/channels", { scroll: false });
  }, [account, queryClient, router, searchParams]);

  const filteredLabels = useMemo(() => {
    const all = labelsQuery.data ?? [];
    const term = labelSearch.trim().toLowerCase();
    return term ? all.filter((l) => l.name.toLowerCase().includes(term)) : all;
  }, [labelsQuery.data, labelSearch]);

  const saveConfigMutation = useMutation({
    mutationFn: async (patch: {
      watch_label_id?: string | null;
      watch_label_name?: string | null;
      is_active?: boolean;
    }) => {
      const res = await fetch("/api/channels/gmail/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || String(res.status));
      }
      return (await res.json()) as GmailConfig;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(configKey, updated);
      setDraftLabelId(null);
      setDraftActive(null);
      setEditingLabel(false);
      setBanner({ kind: "success", text: g.savedBanner });
    },
    onError: (err) => {
      setBanner({
        kind: "error",
        text: err instanceof Error && err.message ? err.message : g.loadError,
      });
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/channels/gmail/sync", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || String(res.status));
      }
      return (await res.json()) as GmailSyncSummary;
    },
    onSuccess: (summary) => {
      setBanner({
        kind: "info",
        text: g.syncSummary
          .replace("{queued}", String(summary.queued))
          .replace("{noAttachments}", String(summary.no_attachments))
          .replace("{skipped}", String(summary.skipped))
          .replace("{failed}", String(summary.failed)),
      });
      void queryClient.invalidateQueries({ queryKey: configKey });
      void queryClient.invalidateQueries({ queryKey: logsKey });
    },
    onError: (err) => {
      setBanner({
        kind: "error",
        text: err instanceof Error && err.message ? err.message : g.syncError,
      });
      void queryClient.invalidateQueries({ queryKey: configKey });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/channels/gmail/connection", { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
    onSuccess: () => {
      setConfirmDisconnect(false);
      setEditingLabel(false);
      setDraftLabelId(null);
      setDraftActive(null);
      setBanner({ kind: "info", text: g.disconnectedBanner });
      void queryClient.invalidateQueries({ queryKey: configKey });
      void queryClient.removeQueries({ queryKey: labelsKey });
      void queryClient.removeQueries({ queryKey: logsKey });
    },
    onError: () => {
      setBanner({ kind: "error", text: g.disconnectError });
    },
  });

  async function handleStartOAuth() {
    setStartingOAuth(true);
    setBanner(null);
    try {
      const res = await fetch("/api/channels/gmail/oauth/start", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { authUrl?: string };
      if (!data.authUrl) throw new Error("Missing authUrl");
      window.location.assign(data.authUrl);
    } catch {
      setBanner({ kind: "error", text: g.oauthStartError });
      setStartingOAuth(false);
    }
  }

  function statusLabel(status: GmailSyncLog["status"]) {
    switch (status) {
      case "queued":
        return g.statusQueued;
      case "no_attachments":
        return g.statusNoAttachments;
      case "failed":
        return g.statusFailed;
    }
  }

  const showPicker =
    isConnected && !needsReauth && (!config?.watch_label_id || editingLabel);

  return (
    <section className="lw-card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-3 font-semibold">
          <Mail size={20} />
          {g.title}
        </h2>
        {config && (
          <span
            className={
              "lw-badge " +
              (needsReauth || config.status === "error"
                ? "!bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
                : "")
            }
          >
            {needsReauth
              ? g.badgeNeedsReauth
              : isConnected && config.is_active
                ? g.badgeActive
                : isConnected
                  ? g.badgePaused
                  : g.badgeDisconnected}
          </span>
        )}
      </div>

      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs " +
            (banner.kind === "error"
              ? "border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
              : "bg-muted")
          }
        >
          <span>{banner.text}</span>
          <button
            type="button"
            className="underline opacity-80 hover:opacity-100"
            onClick={() => setBanner(null)}
          >
            {g.dismiss}
          </button>
        </div>
      )}

      {configQuery.isPending ? (
        <p className="lw-muted flex items-center gap-2 text-xs" role="status">
          <LoaderCircle size={14} className="animate-spin" />
          {g.loading}
        </p>
      ) : configQuery.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-xs">
          <span>{g.loadError}</span>
          <button className="lw-btn" onClick={() => void configQuery.refetch()}>
            {g.retry}
          </button>
        </div>
      ) : !isConnected ? (
        <div className="space-y-3">
          <p className="text-sm">{g.disconnectedIntro}</p>
          <p className="lw-muted text-xs">{g.privacyNote}</p>
          <button
            type="button"
            className="lw-primary"
            disabled={startingOAuth}
            onClick={() => void handleStartOAuth()}
          >
            {startingOAuth ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <Mail size={15} />
            )}
            {g.connectCta}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {(needsReauth || config?.last_error) && (
            <div
              role="alert"
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)] p-3 text-xs text-[var(--status-error-fg)]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    {needsReauth ? g.reauthTitle : g.errorTitle}
                  </p>
                  <p>{config?.last_error || g.reauthBody}</p>
                </div>
              </div>
              <button
                type="button"
                className="lw-btn shrink-0"
                disabled={startingOAuth}
                onClick={() => void handleStartOAuth()}
              >
                {startingOAuth ? (
                  <LoaderCircle size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                {g.reconnectCta}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{config?.mailbox_email}</span>
              {config?.watch_label_name && (
                <GmailLabelBadge label={config.watch_label_name} />
              )}
              <span className="lw-muted">
                {g.lastSynced}: {formatRelativeTime(config?.last_synced_at ?? null, locale)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {config?.watch_label_id && !needsReauth && (
                <>
                  <label className="flex cursor-pointer items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={Boolean(config.is_active)}
                      disabled={saveConfigMutation.isPending}
                      onChange={(e) =>
                        saveConfigMutation.mutate({ is_active: e.target.checked })
                      }
                    />
                    {g.activeToggle}
                  </label>
                  <button
                    type="button"
                    className="lw-btn"
                    disabled={syncMutation.isPending}
                    onClick={() => syncMutation.mutate()}
                  >
                    <RefreshCw
                      size={14}
                      className={syncMutation.isPending ? "animate-spin" : ""}
                    />
                    {g.syncNow}
                  </button>
                  <button
                    type="button"
                    className="lw-btn"
                    onClick={() => {
                      setDraftLabelId(null);
                      setDraftActive(null);
                      setEditingLabel((v) => !v);
                    }}
                  >
                    <Tag size={14} />
                    {editingLabel ? g.cancel : g.changeLabel}
                  </button>
                </>
              )}
              <button
                type="button"
                className="lw-btn text-[var(--status-error-fg)]"
                onClick={() => setConfirmDisconnect(true)}
              >
                <Unplug size={14} />
                {g.disconnect}
              </button>
            </div>
          </div>

          {confirmDisconnect && (
            <div
              role="dialog"
              aria-label={g.disconnectConfirmTitle}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-error-fg)]/40 bg-[var(--status-error-bg)] p-3 text-xs"
            >
              <p className="text-[var(--status-error-fg)]">{g.disconnectConfirmBody}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="lw-btn"
                  disabled={disconnectMutation.isPending}
                  onClick={() => setConfirmDisconnect(false)}
                >
                  {g.cancel}
                </button>
                <button
                  type="button"
                  className="lw-btn border-[var(--status-error-fg)] text-[var(--status-error-fg)]"
                  disabled={disconnectMutation.isPending}
                  onClick={() => disconnectMutation.mutate()}
                >
                  {disconnectMutation.isPending && (
                    <LoaderCircle size={13} className="animate-spin" />
                  )}
                  {g.confirmDisconnect}
                </button>
              </div>
            </div>
          )}

          {showPicker && (
            <form
              className="space-y-3 rounded-lg border p-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedLabelId) return;
                const picked = (labelsQuery.data ?? []).find((l) => l.id === selectedLabelId);
                saveConfigMutation.mutate({
                  watch_label_id: selectedLabelId,
                  watch_label_name: picked?.name ?? selectedLabelId,
                  is_active: selectedActive,
                });
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{g.pickerTitle}</h3>
                <button
                  type="button"
                  className="lw-btn"
                  disabled={labelsQuery.isFetching}
                  onClick={() => void labelsQuery.refetch()}
                >
                  <RefreshCw
                    size={13}
                    className={labelsQuery.isFetching ? "animate-spin" : ""}
                  />
                  {g.refreshLabels}
                </button>
              </div>
              <p className="lw-muted text-xs">{g.pickerHint}</p>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-xs">
                  {g.filterLabels}
                  <input
                    type="search"
                    className="lw-input"
                    value={labelSearch}
                    onChange={(e) => setLabelSearch(e.target.value)}
                    placeholder={g.filterPlaceholder}
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  {g.watchLabel}
                  <select
                    className="lw-input"
                    required
                    value={selectedLabelId}
                    onChange={(e) => setDraftLabelId(e.target.value)}
                    disabled={labelsQuery.isPending}
                  >
                    <option value="">{g.selectLabelPlaceholder}</option>
                    {filteredLabels.map((label) => (
                      <option key={label.id} value={label.id}>
                        {label.name}
                        {label.type === "system" ? ` (${g.systemLabel})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {labelsQuery.isError && (
                <p role="alert" className="text-xs text-[var(--status-error-fg)]">
                  {g.labelsError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={selectedActive}
                    onChange={(e) => setDraftActive(e.target.checked)}
                  />
                  {g.activeToggle}
                </label>
                <button
                  type="submit"
                  className="lw-primary"
                  disabled={!selectedLabelId || saveConfigMutation.isPending}
                >
                  {saveConfigMutation.isPending ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : (
                    <Check size={14} />
                  )}
                  {g.save}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{g.logsTitle}</h3>
              <button
                type="button"
                className="lw-btn"
                onClick={() => void logsQuery.refetch()}
                disabled={logsQuery.isFetching}
              >
                <RefreshCw
                  size={14}
                  className={logsQuery.isFetching ? "animate-spin" : ""}
                />
                {g.refresh}
              </button>
            </div>

            {!logsQuery.data?.length ? (
              <p className="lw-muted text-xs">{g.logsEmpty}</p>
            ) : (
              <div className="divide-y rounded-lg border">
                {logsQuery.data.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          title={log.error_message ?? undefined}
                          className={
                            "lw-badge " +
                            (log.status === "failed"
                              ? "!bg-[var(--status-error-bg)] text-[var(--status-error-fg)]"
                              : "")
                          }
                        >
                          {statusLabel(log.status)}
                        </span>
                        <span className="truncate font-medium">
                          {log.subject || g.noSubject}
                        </span>
                      </div>
                      <p className="lw-muted break-all">
                        {log.from_address}
                        {log.attachment_count > 0
                          ? ` · ${log.attachment_count} ${g.attachments}`
                          : ""}
                      </p>
                      {log.error_message && (
                        <p className="text-[var(--status-error-fg)]">
                          {log.error_message}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <time
                        className="lw-muted tabular-nums"
                        title={log.received_at ?? log.synced_at}
                      >
                        {formatRelativeTime(log.received_at ?? log.synced_at, locale)}
                      </time>
                      {log.receipt_upload_ids.map((uploadId, index) => (
                        <Link
                          key={uploadId}
                          href={`/documents/${encodeURIComponent(uploadId)}`}
                          className="lw-btn text-link"
                        >
                          {g.inspect}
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
        </div>
      )}
    </section>
  );
}
