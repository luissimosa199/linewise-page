import { formatDate } from "@/lib/format";
import type { LineWiseDocument } from "@/types/linewise";

export const delimiter = (locale: string) => (/-(US|MX)$/i.test(locale) ? "," : ";");

export async function downloadDigest(
  type: "xlsx" | "csv",
  headers: string[],
  docs: LineWiseDocument[],
  locale: string,
) {
  const rows = docs.map((doc) => [
    formatDate(doc.date, locale),
    doc.vendor,
    doc.category,
    doc.currency,
    doc.discounts,
    doc.total,
  ]);
  if (type === "xlsx") {
    const { default: workbook } = await import("write-excel-file/browser");
    await workbook(
      [
        headers.map((value) => ({ value, fontWeight: "bold" as const })),
        ...rows.map((row) =>
          row.map((value) =>
            typeof value === "number" ? { value, type: Number, format: "#,##0.00" } : value,
          ),
        ),
      ],
      { columns: [22, 36, 25, 14, 18, 18].map((width) => ({ width })) },
    ).toFile("LineWise.xlsx");
    return;
  }
  const number = new Intl.NumberFormat(locale, {
    useGrouping: false,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  function cell(value: string | number) {
    if (typeof value === "number") return number.format(value);
    // Prevent vendor names and imported labels being interpreted as formulas.
    const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const content = [headers, ...rows].map((row) => row.map(cell).join(delimiter(locale))).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "LineWise.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
