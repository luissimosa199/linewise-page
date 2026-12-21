export function getLocaleDecimalSeparator(locale = "es-AR"): "." | "," {
  const part = new Intl.NumberFormat(locale)
    .formatToParts(1.1)
    .find((entry) => entry.type === "decimal")?.value;
  return part === "," ? "," : ".";
}

export function formatDecimal(value: number, locale = "es-AR", fractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(safe);
}

export function formatEditableNumber(
  value: number,
  locale = "es-AR",
  fractionDigits = 2,
  trimTrailingZeros = false,
): string {
  const safe = Number.isFinite(value) ? value : 0;
  let fixed = safe.toFixed(fractionDigits);
  if (trimTrailingZeros && fixed.includes(".")) {
    fixed = fixed.replace(/\.?0+$/, "");
  }
  const decimalSep = getLocaleDecimalSeparator(locale);
  return decimalSep === "," ? fixed.replace(".", ",") : fixed;
}

export function parseLocalizedNumber(
  raw: string,
  locale = "es-AR",
  options?: { maxDecimals?: number },
): number | null {
  const cleaned = raw.trim().replace(/\u2212/g, "-").replace(/[\s$]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === ",") return null;
  if (!/^[+-]?[\d.,]+$/.test(cleaned)) return null;

  const hasDot = cleaned.includes(".");
  const hasComma = cleaned.includes(",");
  const decimalSep = getLocaleDecimalSeparator(locale);
  let normalized = cleaned;

  if (hasDot && hasComma) {
    const lastDot = cleaned.lastIndexOf(".");
    const lastComma = cleaned.lastIndexOf(",");
    normalized =
      lastComma > lastDot
        ? cleaned.replaceAll(".", "").replace(",", ".")
        : cleaned.replaceAll(",", "");
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) ?? []).length;
    if (commaCount > 1) {
      normalized = cleaned.replaceAll(",", "");
    } else if (decimalSep === "." && /^[+-]?\d{1,3},\d{3}$/.test(cleaned) && options?.maxDecimals !== 3) {
      normalized = cleaned.replace(",", "");
    } else {
      normalized = cleaned.replace(",", ".");
    }
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) ?? []).length;
    if (dotCount > 1) {
      normalized = cleaned.replaceAll(".", "");
    } else if (decimalSep === "," && /^[+-]?\d{1,3}\.\d{3}$/.test(cleaned) && options?.maxDecimals !== 3) {
      normalized = cleaned.replace(".", "");
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  if (options?.maxDecimals !== undefined) {
    return Number(parsed.toFixed(options.maxDecimals));
  }
  return parsed;
}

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
