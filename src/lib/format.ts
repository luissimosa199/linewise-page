export function formatMoney(amount: number, currency = "ARS", locale = "es-AR") {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return "—";
  const symbol = new Intl.NumberFormat(locale, {
    style: "currency", currency: code, currencyDisplay: "narrowSymbol",
  }).formatToParts(0).find(part => part.type === "currency")?.value;
  return code + " " + (amount < 0 ? "−" : "") + (symbol === code ? "" : symbol) +
    new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(amount));
}

export function formatQuantity(value: number, locale = "es-AR") {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value);
}

export function formatDate(date: string, locale = "es-AR") {
  if (!date) return "—";
  // Preserve the printed calendar date across time zones.
  const dayFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(date);
  const calendar = dayFirst
    ? [dayFirst[3], dayFirst[2].padStart(2, "0"), dayFirst[1].padStart(2, "0")].join("-")
    : date.slice(0, 10);
  const parsed = new Date(calendar + "T00:00:00Z");
  return Number.isNaN(parsed.valueOf()) ? date :
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}
