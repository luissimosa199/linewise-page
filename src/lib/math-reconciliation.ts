import type {
  ChunkExtractionSummary,
  LineItem,
  LineWiseDocument,
  MathOverrideAudit,
  MathReconciliationFlag,
  MathReconciliationReport,
  MathReconciliationStatus,
  MathTaxMode,
  MismatchedLineItem,
  TaxBreakdownLine,
} from "@/types/linewise";

export const LATAM_PERCEPTION_CURRENCIES = new Set([
  "ARS",
  "MXN",
  "COP",
  "CLP",
  "PEN",
]);

export const OVERRIDE_REASON_TAGS = [
  "Rounding",
  "Tip",
  "Shipping",
  "Tax Adjustment",
  "Other",
] as const;

export type OverrideReasonTag = (typeof OVERRIDE_REASON_TAGS)[number];

export interface RegionalTaxPreset {
  label: string;
  category: "tax" | "perception";
  rate: number | null;
  currencies?: string[];
}

export const REGIONAL_TAX_PRESETS: readonly RegionalTaxPreset[] = [
  { label: "IVA 21%", category: "tax", rate: 21, currencies: ["ARS"] },
  { label: "IVA 10.5%", category: "tax", rate: 10.5, currencies: ["ARS"] },
  { label: "Percepción IIBB CABA", category: "perception", rate: 3, currencies: ["ARS"] },
  { label: "Percepción IIBB PBA", category: "perception", rate: 3.5, currencies: ["ARS"] },
  { label: "Percepción Ganancias", category: "perception", rate: null, currencies: ["ARS"] },
  { label: "No Gravado", category: "tax", rate: 0, currencies: ["ARS"] },
  { label: "IVA 16%", category: "tax", rate: 16, currencies: ["MXN"] },
  { label: "IVA 19%", category: "tax", rate: 19, currencies: ["COP", "CLP"] },
  { label: "IGV 18%", category: "tax", rate: 18, currencies: ["PEN"] },
  { label: "Sales Tax", category: "tax", rate: null, currencies: ["USD"] },
  { label: "VAT", category: "tax", rate: null, currencies: ["EUR", "GBP"] },
];

export function shouldExposePerceptionsByDefault(currency: string | undefined): boolean {
  return LATAM_PERCEPTION_CURRENCIES.has((currency ?? "ARS").trim().toUpperCase());
}

export function getTaxPresetsForCurrency(currency: string | undefined): RegionalTaxPreset[] {
  const code = (currency ?? "ARS").trim().toUpperCase();
  const specific = REGIONAL_TAX_PRESETS.filter((preset) => preset.currencies?.includes(code));
  if (specific.length > 0) return specific;
  return [
    { label: "Sales Tax / VAT", category: "tax", rate: null },
    { label: "Percepción / Withholding", category: "perception", rate: null },
  ];
}

export function toMinorUnits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Math.sign(value) * Number.EPSILON) * 100);
}

export function fromMinorUnits(cents: number): number {
  return Math.round(cents) / 100;
}

export function expectedLineTotalCents(quantity: number, unitPrice: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return 0;
  const qtyMilli = Math.round(quantity * 1000);
  const priceCents = toMinorUnits(unitPrice);
  return Math.round((qtyMilli * priceCents) / 1000);
}

export function summarizeTaxLines(lines: readonly TaxBreakdownLine[]): {
  taxes: number;
  perceptions: number;
} {
  let taxCents = 0;
  let perceptionCents = 0;
  for (const line of lines) {
    const cents = toMinorUnits(line.amount);
    if (line.category === "perception") {
      perceptionCents += cents;
    } else {
      taxCents += cents;
    }
  }
  return {
    taxes: fromMinorUnits(taxCents),
    perceptions: fromMinorUnits(perceptionCents),
  };
}

export function evaluateDocumentMath(
  doc: Pick<
    LineWiseDocument,
    "items" | "taxes" | "perceptions" | "discounts" | "total" | "currency" | "mathReconciliation" | "mathOverride"
  > &
    Partial<Pick<LineWiseDocument, "imputed">>,
  options?: {
    rowToleranceCents?: number;
    grandTotalToleranceCents?: number;
  },
): MathReconciliationReport {
  const rowToleranceCents = options?.rowToleranceCents ?? 1;
  const grandTotalToleranceCents = options?.grandTotalToleranceCents ?? 0;

  const flags = new Set<MathReconciliationFlag>();
  const mismatchedLines: MismatchedLineItem[] = [];

  let computedSubtotalCents = 0;
  doc.items.forEach((item: LineItem, index: number) => {
    const lineTotalCents = toMinorUnits(item.total);
    computedSubtotalCents += lineTotalCents;

    if (item.quantity > 0 && item.price > 0) {
      const expectedCents = expectedLineTotalCents(item.quantity, item.price);
      const rowDeltaCents = lineTotalCents - expectedCents;
      if (Math.abs(rowDeltaCents) > rowToleranceCents) {
        flags.add("LINE_MATH_MISMATCH");
        const denom = Math.max(Math.abs(expectedCents), 100);
        const confidence = Number(
          Math.max(0.1, Math.min(1, 1 - (Math.abs(rowDeltaCents) / denom) * 0.5)).toFixed(2),
        );
        mismatchedLines.push({
          index,
          expected_total: fromMinorUnits(expectedCents),
          extracted_total: fromMinorUnits(lineTotalCents),
          delta: fromMinorUnits(rowDeltaCents),
          confidence,
        });
      }
    }
  });

  const taxCents = Math.max(0, toMinorUnits(doc.taxes));
  const perceptionCents = Math.max(0, toMinorUnits(doc.perceptions));
  const discountCents = Math.max(0, toMinorUnits(doc.discounts));
  const totalCents = toMinorUnits(doc.total);

  const exclusiveTotalCents =
    computedSubtotalCents + taxCents + perceptionCents - discountCents;
  const inclusiveTotalCents = computedSubtotalCents - discountCents;
  const inclusiveWithPerceptionsCents =
    computedSubtotalCents + perceptionCents - discountCents;

  const exclusiveDeltaCents = totalCents - exclusiveTotalCents;
  const inclusiveDeltaCents = totalCents - inclusiveTotalCents;
  const inclusivePercepDeltaCents = totalCents - inclusiveWithPerceptionsCents;

  let taxMode: MathTaxMode = "unknown";
  let computedTotalCents = exclusiveTotalCents;
  let deltaCents = exclusiveDeltaCents;

  if (doc.items.length === 0 && totalCents !== 0) {
    flags.add("NO_LINE_ITEMS");
  }

  if (taxCents === 0 && perceptionCents === 0) {
    computedTotalCents = exclusiveTotalCents;
    deltaCents = exclusiveDeltaCents;
    if (
      Math.abs(deltaCents) <= grandTotalToleranceCents &&
      doc.mathReconciliation?.tax_mode === "inclusive"
    ) {
      taxMode = "inclusive";
      flags.add("TAX_INCLUSIVE_MATCH");
    }
  } else if (Math.abs(exclusiveDeltaCents) <= grandTotalToleranceCents) {
    taxMode = "exclusive";
    computedTotalCents = exclusiveTotalCents;
    deltaCents = exclusiveDeltaCents;
  } else if (Math.abs(inclusiveDeltaCents) <= grandTotalToleranceCents) {
    taxMode = "inclusive";
    computedTotalCents = inclusiveTotalCents;
    deltaCents = inclusiveDeltaCents;
    flags.add("TAX_INCLUSIVE_MATCH");
  } else if (
    perceptionCents > 0 &&
    Math.abs(inclusivePercepDeltaCents) <= grandTotalToleranceCents
  ) {
    taxMode = "inclusive";
    computedTotalCents = inclusiveWithPerceptionsCents;
    deltaCents = inclusivePercepDeltaCents;
    flags.add("TAX_INCLUSIVE_MATCH");
  } else {
    computedTotalCents = exclusiveTotalCents;
    deltaCents = exclusiveDeltaCents;
    taxMode = "unknown";
  }

  const totalMissing = Boolean(doc.imputed?.includes("total"));
  if (totalMissing) {
    flags.add("MISSING_EXTRACTED_TOTAL");
  }

  if (Math.abs(deltaCents) > grandTotalToleranceCents) {
    flags.add("GRAND_TOTAL_MISMATCH");
    if (deltaCents > grandTotalToleranceCents) {
      flags.add("POSSIBLE_MISSING_ITEM");
    } else if (deltaCents < -grandTotalToleranceCents) {
      flags.add("POSSIBLE_OVERCOUNT_OR_DUPLICATE");
    }
  } else if (totalCents < 0 || computedTotalCents < 0) {
    flags.add("GRAND_TOTAL_MISMATCH");
  }

  const hasMismatch =
    mismatchedLines.length > 0 ||
    flags.has("GRAND_TOTAL_MISMATCH") ||
    flags.has("NO_LINE_ITEMS") ||
    flags.has("MISSING_EXTRACTED_TOTAL");

  const activeOverride =
    doc.mathOverride ?? (hasMismatch ? doc.mathReconciliation?.override : undefined) ?? undefined;

  let status: MathReconciliationStatus = hasMismatch ? "mismatch" : "verified";
  if (hasMismatch && activeOverride?.reason?.trim()) {
    status = "overridden";
  }

  return {
    status,
    tax_mode: taxMode,
    computed_subtotal: fromMinorUnits(computedSubtotalCents),
    computed_total: fromMinorUnits(computedTotalCents),
    extracted_total: totalMissing ? null : fromMinorUnits(totalCents),
    delta: fromMinorUnits(deltaCents),
    mismatched_line_indices: mismatchedLines,
    flags: Array.from(flags),
    currency: (doc.currency || "ARS").trim().toUpperCase(),
    tolerance_cents: grandTotalToleranceCents,
    ...(activeOverride && status === "overridden" ? { override: activeOverride } : {}),
  };
}

export function parseMathOverrideAudit(raw: unknown): MathOverrideAudit | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.reason !== "string" || !rec.reason.trim()) return undefined;
  const deltaAccepted = Number(rec.delta_accepted ?? 0);
  return {
    reason: rec.reason.trim(),
    note: typeof rec.note === "string" ? rec.note : null,
    delta_accepted: Number.isFinite(deltaAccepted) ? deltaAccepted : 0,
    overridden_by: typeof rec.overridden_by === "string" ? rec.overridden_by : "",
    overridden_at: typeof rec.overridden_at === "string" ? rec.overridden_at : "",
  };
}

export function parseMathReconciliationReport(
  raw: unknown,
): MathReconciliationReport | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  const status = rec.status;
  if (status !== "verified" && status !== "mismatch" && status !== "overridden") {
    return undefined;
  }
  const taxMode = rec.tax_mode;
  const validTaxMode: MathTaxMode =
    taxMode === "inclusive" || taxMode === "exclusive" || taxMode === "unknown"
      ? taxMode
      : "unknown";
  const computedSubtotal = Number(rec.computed_subtotal);
  const computedTotal = Number(rec.computed_total);
  const delta = Number(rec.delta);
  if (
    !Number.isFinite(computedSubtotal) ||
    !Number.isFinite(computedTotal) ||
    !Number.isFinite(delta)
  ) {
    return undefined;
  }
  const extractedTotal =
    rec.extracted_total === null || rec.extracted_total === undefined
      ? null
      : Number.isFinite(Number(rec.extracted_total))
      ? Number(rec.extracted_total)
      : null;

  const mismatchedLineIndices: MismatchedLineItem[] = Array.isArray(rec.mismatched_line_indices)
    ? rec.mismatched_line_indices
        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
        .map((entry) => ({
          index: Number(entry.index ?? 0),
          expected_total: Number(entry.expected_total ?? 0),
          extracted_total: Number(entry.extracted_total ?? 0),
          delta: Number(entry.delta ?? 0),
          confidence: Number(entry.confidence ?? 0.5),
        }))
        .filter(
          (entry) =>
            Number.isInteger(entry.index) &&
            entry.index >= 0 &&
            Number.isFinite(entry.expected_total) &&
            Number.isFinite(entry.extracted_total),
        )
    : [];

  const flags: MathReconciliationFlag[] = Array.isArray(rec.flags)
    ? rec.flags.filter((f): f is MathReconciliationFlag => typeof f === "string")
    : [];

  const override = parseMathOverrideAudit(rec.override);

  return {
    status,
    tax_mode: validTaxMode,
    computed_subtotal: computedSubtotal,
    computed_total: computedTotal,
    extracted_total: extractedTotal,
    delta,
    mismatched_line_indices: mismatchedLineIndices,
    flags,
    ...(typeof rec.currency === "string" ? { currency: rec.currency } : {}),
    ...(typeof rec.tolerance_cents === "number"
      ? { tolerance_cents: rec.tolerance_cents }
      : {}),
    ...(override ? { override } : {}),
  };
}

export function parseChunkSummary(raw: unknown): ChunkExtractionSummary | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const rec = raw as Record<string, unknown>;
  const chunkCount = Number(rec.chunk_count);
  const removed = Number(rec.boundary_duplicates_removed ?? 0);
  if (!Number.isInteger(chunkCount) || chunkCount < 1) return undefined;
  const strategy =
    rec.strategy === "single_pass" ||
    rec.strategy === "page_chunks" ||
    rec.strategy === "overlapping_transcript_chunks"
      ? rec.strategy
      : "page_chunks";
  return {
    chunk_count: chunkCount,
    boundary_duplicates_removed: Number.isInteger(removed) && removed >= 0 ? removed : 0,
    strategy,
  };
}

export function parseTaxBreakdownLines(raw: unknown): TaxBreakdownLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: TaxBreakdownLine[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === "string" ? rec.label.trim() : "";
    const amount = Number(rec.amount);
    if (!label || !Number.isFinite(amount)) continue;
    const category = rec.category === "perception" ? "perception" : "tax";
    const rate =
      rec.rate === null || rec.rate === undefined || rec.rate === ""
        ? null
        : Number.isFinite(Number(rec.rate))
        ? Number(rec.rate)
        : null;
    const glAccount =
      typeof rec.gl_account === "string" && rec.gl_account.trim()
        ? rec.gl_account.trim()
        : null;
    lines.push({ label, category, rate, amount, gl_account: glAccount });
  }
  return lines;
}
