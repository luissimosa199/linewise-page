"use client";

import { LanguageThemeControls, useI18n } from "@/lib/i18n";
import { formatMoney, formatDate } from "@/lib/format";
import { logout } from "@/utils/login";
import { Region, useLabels } from "../shared";

export default function Account() {
  const { t, locale } = useI18n();
  const l = useLabels();
  return (
    <section className="lw-card max-w-xl space-y-5 p-5">
      <h1 className="lw-title">{t("account")}</h1>
      <LanguageThemeControls />
      <Region />
      <p className="lw-muted">{l.regionHint}</p>
      <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-3">
        {l.example}
        <span className="tabular-money">
          {formatDate("2026-12-15", locale)} · {formatMoney(12345.67, "USD", locale)}
        </span>
      </div>
      <form action={logout}>
        <button className="lw-btn">{t("logout")}</button>
      </form>
    </section>
  );
}
