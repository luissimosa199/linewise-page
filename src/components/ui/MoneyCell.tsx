"use client";

import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";

export function MoneyCell({ amount, currency, className = "" }: {
  amount: number; currency: string; className?: string;
}) {
  const { locale } = useI18n();
  return <span className={"tabular-money block whitespace-nowrap " + className}>
    {formatMoney(amount, currency, locale)}
  </span>;
}
