"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Download } from "lucide-react";
import { MoneyCell } from "@/components/ui/MoneyCell";
import { useI18n } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { useAllSavedDocuments } from "@/lib/api-adapter";
import { statsQueryKey } from "@/lib/inbox-query";
import { Region, useLabels } from "../settings/shared";
import { delimiter, downloadDigest } from "./export";

async function readStats(signal?: AbortSignal) {
  const res = await fetch("/api/stats", { cache: "no-store", signal });
  if (!res.ok) throw new Error(String(res.status));
  const stats: Array<{ id: string; data: unknown }> = await res.json();
  const data = (key: string) => stats.find((stat) => stat.id === key)?.data;
  const first = data("FIRST_SCAN_DATE");
  const common = data("MOST_FREQUENTLY_BOUGHT_ITEM");
  const spent = data("TOTAL_SPENT");
  const byCurrency = Array.isArray(spent)
    ? (spent as Array<{ currency: string; total: number }>)
        .filter((row) => typeof row?.currency === "string" && Number.isFinite(Number(row?.total)))
        .map((row) => [row.currency, Math.round(Number(row.total) * 100)] as const)
    : [];
  return {
    count: Number(data("TOTAL_COUNT") ?? 0),
    first: typeof first === "string" ? first : "",
    common: Array.isArray(common) ? String(common[0]?.name ?? "") : "",
    byCurrency,
  };
}

export default function Analytics() {
  const { account, locale } = useI18n();
  const l = useLabels();
  const docs = useAllSavedDocuments();
  const stats = useQuery({
    queryKey: statsQueryKey(account),
    queryFn: ({ signal }) => readStats(signal),
    retry: 1,
  });
  const [currency, choose] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const saved = (docs.data ?? []).filter((doc) => doc.ticketId);
  const totals = new Map<string, number>(stats.data?.byCurrency ?? []);
  if (!totals.size) {
    for (const doc of saved) {
      totals.set(doc.currency, (totals.get(doc.currency) ?? 0) + Math.round(doc.total * 100));
    }
  }
  const rows = saved.filter((doc) => !currency || doc.currency === currency);
  const headers = [l.date, l.vendor, l.category, l.currency, l.discounts, l.total];
  async function download(type: "xlsx" | "csv") {
    setError(false);
    setBusy(true);
    try {
      await downloadDigest(type, headers, rows, locale);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <h1 className="lw-title">{l.spend}</h1>
      {(stats.isError || docs.isError) && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          {l.problem}
          <button
            className="lw-btn"
            onClick={() => {
              void stats.refetch();
              void docs.refetch();
            }}
          >
            {l.retry}
          </button>
        </div>
      )}
      {stats.data && (
        <dl className="grid gap-3 lg:grid-cols-3">
          {[
            [l.count, stats.data.count],
            [l.first, formatDate(stats.data.first, locale)],
            [l.common, stats.data.common || "—"],
          ].map(([label, value]) => (
            <div key={label} className="lw-card p-4">
              <dt className="lw-muted text-xs">{label}</dt>
              <dd className="mt-2 break-words text-right text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        {Array.from(totals, ([code, cents]) => (
          <div className="lw-card p-4" key={code}>
            <p className="lw-muted text-xs">
              {l.spend} · {code}
            </p>
            <MoneyCell className="mt-2 text-xl font-bold" currency={code} amount={cents / 100} />
          </div>
        ))}
      </div>
      {docs.isPending && <p role="status">{l.loading}</p>}
      {docs.isSuccess && !saved.length && (
        <div className="lw-card space-y-4 p-5">
          <p>{l.noData}</p>
          <Link href="/inbox" className="lw-primary">
            {l.review}
          </Link>
        </div>
      )}
      <section className="lw-card overflow-hidden">
        <div className="space-y-3 p-4">
          <h2 className="font-semibold">{l.digest}</h2>
          <p className="lw-muted text-xs">{l.formatHint}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Region />
            <select
              className="lw-input"
              aria-label={l.currency}
              value={currency}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">{l.all}</option>
              {Array.from(totals.keys(), (code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
            {(["xlsx", "csv"] as const).map((type) => (
              <button
                key={type}
                disabled={busy || !rows.length}
                className={type === "xlsx" ? "lw-primary" : "lw-btn"}
                onClick={() => void download(type)}
              >
                <Download size={15} />
                {l.download} {type === "xlsx" ? "Excel (.xlsx)" : "CSV (" + delimiter(locale) + ")"}
              </button>
            ))}
          </div>
          {error && <p role="alert">{l.exportFailed}</p>}
        </div>
        {!!rows.length && (
          <div className="overflow-x-auto">
            <table className="lw-table">
              <thead>
                <tr>
                  {headers.map((label, i) => (
                    <th key={label} className={i === 0 || i >= 4 ? "text-right" : ""}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((doc) => (
                  <tr key={doc.id}>
                    <td className="text-right">{formatDate(doc.date, locale)}</td>
                    <td>
                      <Link className="font-medium text-link" href={"/documents/" + doc.id}>
                        {doc.vendor}
                      </Link>
                    </td>
                    <td>{doc.category || "—"}</td>
                    <td>{doc.currency}</td>
                    <td>
                      <MoneyCell amount={doc.discounts} currency={doc.currency} />
                    </td>
                    <td>
                      <MoneyCell amount={doc.total} currency={doc.currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
