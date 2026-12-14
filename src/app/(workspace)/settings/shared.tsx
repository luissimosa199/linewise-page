"use client";
import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { useI18n, useMessages } from "@/lib/i18n";
export function useLabels() {
  return useMessages("business");
}

export function CopyButton({ value }: { value: string }) {
  const labels = useLabels();
  const [copied, setCopied] = useState<"copied" | "copyFail" | "copy">("copy");
  return (
    <button
      type="button"
      className="lw-btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied("copied");
        } catch {
          setCopied("copyFail");
        }
        setTimeout(() => setCopied("copy"), 2200);
      }}
    >
      {copied === "copied" ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{labels[copied]}</span>
    </button>
  );
}

export function Region() {
  const labels = useLabels();
  const { locale, setLocale, lang } = useI18n();
  const names = new Intl.DisplayNames(lang, { type: "region" });
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      {labels.region}
      <select className="lw-input" value={locale} onChange={(event) => setLocale(event.target.value)}>
        {["es-AR", "es-CL", "es-CO", "es-MX", "es-ES", "en-US"].map((id) => (
          <option key={id} value={id}>
            {names.of(id.slice(-2))}
          </option>
        ))}
      </select>
    </label>
  );
}
