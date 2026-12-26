"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Cloud,
  FileSpreadsheet,
  FolderOpen,
  Landmark,
  Webhook,
  Download,
  ArrowUpRight,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useLocal, useDestinations } from "@/lib/adapters/workspace";
import { DESTINATIONS_ENABLED } from "@/lib/feature-flags";
import { useLabels } from "../settings/shared";

const cards = [
  ["sheets", "Google Sheets", FileSpreadsheet],
  ["drive", "Google Drive", FolderOpen],
  ["s3", "Amazon S3", Cloud],
  ["qbo", "QuickBooks Online", BookOpen],
  ["netsuite", "Oracle NetSuite", Landmark],
  ["webhook", "HMAC Webhooks", Webhook],
] as const;
const fields = {
  Date: "2026-05-04",
  Vendor: "Cafe-Central",
  Total: "116.00",
  Currency: "MXN",
  TaxID: "XAXX010101000",
  DocType: "Receipt",
};

export default function DestinationsPage() {
  const l = useLabels();
  const { t } = useI18n();
  const [destinations, save] = useDestinations();
  const [pattern, setPattern] = useLocal("filename", "{Date}_{Vendor}_{Currency}_{Total}");
  const [tested, test] = useState("");
  const preview = Object.entries(fields)
    .reduce((name, [field, value]) => name.replaceAll("{" + field + "}", value), pattern)
    .replace(/[^a-z0-9_.-]/gi, "_");
  if (!DESTINATIONS_ENABLED) {
    return (
      <section className="lw-card mx-auto max-w-xl space-y-3 p-6 text-center">
        <h1 className="lw-title">{t("destinations")}</h1>
        <p className="lw-muted text-sm">{l.destinationsDisabled}</p>
        <Link href="/inbox" className="lw-primary inline-flex">
          {t("inbox")}
        </Link>
      </section>
    );
  }
  const steps = [
    [l.sources, "WhatsApp · @in.linewise.app · " + t("upload")],
    [l.gate, "Σ + " + l.tax + " − " + l.discounts + " = " + l.total],
    [l.active, String(Object.values(destinations).filter(Boolean).length) + " / " + cards.length],
  ];
  return (
    <div className="space-y-5">
      <section className="lw-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-semibold">{l.router}</h1>
          <span className="lw-muted text-xs">{l.demo}</span>
        </div>
        <ol className="mt-4 grid gap-3 lg:grid-cols-3">
          {steps.map(([title, body], index) => (
            <li key={title} className="flex items-center gap-3 rounded-lg bg-muted p-3 text-xs">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border bg-card font-semibold">
                {index + 1}
              </span>
              <div>
                <strong>{title}</strong>
                <p className="lw-muted mt-1">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        {cards.map(([id, title, Icon]) => (
          <section key={id} className="lw-card flex min-w-0 flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <Icon size={20} />
              <h2 className="font-semibold">{title}</h2>
              <label className="ml-auto flex items-center gap-2 text-xs">
                {destinations[id] ? l.enabled : l.disabled}
                <input
                  className="h-4 w-4 accent-primary"
                  type="checkbox"
                  aria-label={title}
                  checked={destinations[id]}
                  onChange={() => {
                    save({ ...destinations, [id]: !destinations[id] });
                    test("");
                  }}
                />
              </label>
            </div>
            <p className="lw-muted text-[13px]">{l[id]}</p>
            {(id === "drive" || id === "sheets") && (
              <code className="lw-badge self-start">drive.file</code>
            )}
            {id === "drive" && (
              <>
                <label className="grid gap-1 text-xs">
                  {l.filename}
                  <input
                    className="lw-input"
                    value={pattern}
                    maxLength={120}
                    onChange={(e) => setPattern(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {Object.keys(fields).map((k) => (
                    <button
                      key={k}
                      className="lw-badge"
                      onClick={() => setPattern((value) => (value + "{" + k + "}").slice(0, 120))}
                    >
                      +{k}
                    </button>
                  ))}
                </div>
              </>
            )}
            {(id === "drive" || id === "s3") && (
              <code className="break-all rounded-lg bg-muted p-3 text-xs">
                2026/05/{preview || "Receipt"}.pdf
              </code>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <button disabled={!destinations[id]} className="lw-btn" onClick={() => test(id)}>
                {l.test}
              </button>
              {tested === id && (
                <span role="status" className="lw-muted text-xs">
                  {l.tested}
                </span>
              )}
              {id === "webhook" && (
                <Link className="inline-flex items-center gap-1 text-link" href="/developers/webhooks">
                  {t("webhooks")}
                  <ArrowUpRight size={16} />
                </Link>
              )}
            </div>
          </section>
        ))}
      </div>
      <Link href="/analytics" className="lw-card flex items-center gap-3 p-4 font-semibold text-link">
        <Download size={17} />
        {l.digest}
        <ArrowUpRight className="ml-auto" size={16} />
      </Link>
    </div>
  );
}
