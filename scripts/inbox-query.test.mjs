import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  annotateExactDuplicates,
  buildTicketsApiUrl,
  compareDocuments,
  computeInboxSummary,
  DEFAULT_INBOX_STATE,
  getDocumentReviewReasons,
  hasInFlightUploads,
  inboxQueryKey,
  isInFlightUploadStatus,
  mergeInboxPage,
  parseInboxSearchParams,
  reconcileWorkbenchDraft,
  serializeInboxSearchParams,
  statsQueryKey,
  ticketQueryKey,
  uploadsQueryKey,
} from "../src/lib/inbox-query.ts";

import {
  matchVendorRule,
  normalizeTaxId,
  normalizeVendorName,
  vendorRulesQueryKey,
} from "../src/lib/vendor-rules.ts";

import {
  formatDecimal,
  formatEditableNumber,
  getLocaleDecimalSeparator,
  parseLocalizedNumber,
} from "../src/lib/format.ts";

import {
  evaluateDocumentMath,
  parseChunkSummary,
  parseMathReconciliationReport,
  parseTaxBreakdownLines,
  shouldExposePerceptionsByDefault,
  summarizeTaxLines,
} from "../src/lib/math-reconciliation.ts";

function makeDoc(overrides = {}) {
  const id = overrides.id ?? "11111111-1111-4111-8111-111111111111";
  return {
    id,
    ticketId: "ticketId" in overrides ? overrides.ticketId : id,
    uploadId: overrides.uploadId,
    vendor: overrides.vendor ?? "Mercado Norte",
    date: overrides.date ?? "2026-12-10T12:00:00.000Z",
    address: overrides.address ?? "Centro",
    paymentMethod: overrides.paymentMethod ?? "Visa",
    taxId: overrides.taxId ?? "",
    currency: overrides.currency ?? "ARS",
    category: overrides.category ?? "",
    items: overrides.items ?? [{ name: "Cafe", quantity: 1, price: 100, total: 100 }],
    adjustments: overrides.adjustments ?? [],
    total: overrides.total ?? 100,
    taxes: overrides.taxes ?? 0,
    perceptions: overrides.perceptions ?? 0,
    discounts: overrides.discounts ?? 0,
    status: overrides.status ?? "VERIFIED",
    imputed: overrides.imputed ?? [],
    duplicateOf: overrides.duplicateOf,
    mathReconciliation: overrides.mathReconciliation,
    mathOverride: overrides.mathOverride,
    taxLines: overrides.taxLines,
    chunkSummary: overrides.chunkSummary,
    synced: overrides.synced ?? true,
    raw: overrides.raw ?? { created_at: "2026-12-10T12:00:00.000Z" },
  };
}

describe("account-scoped query keys", () => {
  it("isolates inbox, uploads, ticket, and stats keys per account and query params", () => {
    const state = { ...DEFAULT_INBOX_STATE, page: 2, q: "disco", sort: "total_desc" };
    assert.notDeepEqual(inboxQueryKey("alice@example.com", state), inboxQueryKey("bob@example.com", state));
    assert.notDeepEqual(uploadsQueryKey("alice@example.com"), uploadsQueryKey("bob@example.com"));
    assert.notDeepEqual(ticketQueryKey("alice@example.com", "t1"), ticketQueryKey("bob@example.com", "t1"));
    assert.notDeepEqual(statsQueryKey("alice@example.com"), statsQueryKey("bob@example.com"));

    assert.deepEqual(inboxQueryKey("alice@example.com", state), [
      "inbox",
      "alice@example.com",
      {
        page: 2,
        limit: 20,
        q: "disco",
        status: "all",
        source: "",
        currency: "",
        sort: "total_desc",
      },
    ]);
  });
});

describe("URL search param round-trip", () => {
  it("persists and restores page, limit, q, status, source, currency, and sort", () => {
    const state = {
      page: 3,
      limit: 50,
      q: "cafe",
      status: "needs_review",
      source: "photo",
      currency: "USD",
      sort: "total_asc",
    };
    const href = serializeInboxSearchParams(state);
    const parsed = parseInboxSearchParams(new URL(href, "http://localhost").searchParams);
    assert.deepEqual(parsed, state);

    const apiUrl = buildTicketsApiUrl(parsed);
    assert.equal(
      apiUrl,
      "/api/tickets?page=3&limit=50&q=cafe&status=needs_review&source=photo&currency=USD&sort=total_asc",
    );
  });

  it("omits default values for a clean /inbox URL", () => {
    assert.equal(serializeInboxSearchParams(DEFAULT_INBOX_STATE), "/inbox");
    assert.deepEqual(parseInboxSearchParams(new URLSearchParams()), DEFAULT_INBOX_STATE);
  });
});

describe("pagination, tied dates, and strict ID deduplication", () => {
  it("breaks date ties deterministically by id DESC across page boundaries", () => {
    const tied = [
      makeDoc({ id: "00000000-0000-4000-8000-000000000001", date: "2026-12-10" }),
      makeDoc({ id: "00000000-0000-4000-8000-000000000003", date: "2026-12-10" }),
      makeDoc({ id: "00000000-0000-4000-8000-000000000002", date: "2026-12-10" }),
    ];
    const sorted = tied.slice().sort((a, b) => compareDocuments(a, b, "date_desc"));
    assert.deepEqual(
      sorted.map((d) => d.id),
      [
        "00000000-0000-4000-8000-000000000003",
        "00000000-0000-4000-8000-000000000002",
        "00000000-0000-4000-8000-000000000001",
      ],
    );
  });

  it("keeps two distinct receipts with identical vendor, date, and total both visible and counted separately", () => {
    const receiptA = makeDoc({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      vendor: "DISCO",
      date: "2026-12-10",
      total: 49.95,
      items: [{ name: "Milk", quantity: 1, price: 49.95, total: 49.95 }],
    });
    const receiptB = makeDoc({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      vendor: "DISCO",
      date: "2026-12-10",
      total: 49.95,
      items: [{ name: "Milk", quantity: 1, price: 49.95, total: 49.95 }],
    });

    const annotated = annotateExactDuplicates([receiptA, receiptB]);
    const rows = mergeInboxPage({
      tickets: annotated,
      uploads: [],
      page: 1,
      state: DEFAULT_INBOX_STATE,
    });

    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.id).sort(), [receiptA.id, receiptB.id]);

    const summary = computeInboxSummary({
      pageTickets: rows,
      totalTickets: 2,
      uploads: [],
      now: new Date("2026-12-20T00:00:00Z"),
    });
    assert.equal(summary.totalAll, 2);
    assert.equal(summary.syncedThisMonth, 2);
  });

  it("deduplicates repeated ticket IDs and skips drafts already linked to a saved ticket", () => {
    const uploadId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const savedTicket = makeDoc({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", uploadId });
    const draftSameUpload = makeDoc({
      id: uploadId,
      ticketId: undefined,
      uploadId,
      synced: false,
    });
    const freshDraft = makeDoc({
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      ticketId: undefined,
      uploadId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      synced: false,
      status: "NEEDS_REVIEW",
    });

    const page1 = mergeInboxPage({
      tickets: [savedTicket, savedTicket],
      uploads: [draftSameUpload, freshDraft, freshDraft],
      page: 1,
      state: DEFAULT_INBOX_STATE,
    });
    assert.deepEqual(page1.map((d) => d.id), [freshDraft.id, savedTicket.id]);

    // Page 2 does not re-render unfiled drafts from page 1.
    const page2 = mergeInboxPage({
      tickets: [makeDoc({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff" })],
      uploads: [freshDraft],
      page: 2,
      state: { ...DEFAULT_INBOX_STATE, page: 2 },
    });
    assert.deepEqual(page2.map((d) => d.id), ["ffffffff-ffff-4fff-8fff-ffffffffffff"]);
  });
});

describe("scoped polling and full-dataset summary", () => {
  it("polls only while in-flight uploads exist and stops once terminal", () => {
    assert.equal(isInFlightUploadStatus("uploading"), true);
    assert.equal(isInFlightUploadStatus("awaiting_parser"), true);
    assert.equal(isInFlightUploadStatus("processing"), true);
    assert.equal(isInFlightUploadStatus("saved"), false);
    assert.equal(isInFlightUploadStatus("failed"), false);

    assert.equal(hasInFlightUploads([{ status: "saved" }, { status: "processing" }]), true);
    assert.equal(hasInFlightUploads([{ status: "saved" }, { status: "failed" }]), false);
    assert.equal(hasInFlightUploads([]), false);
  });

  it("uses full-dataset server summary rather than only the current page", () => {
    const pageTickets = [makeDoc({ id: "t1", currency: "ARS" })];
    const unfiledDraft = makeDoc({
      id: "u1",
      ticketId: undefined,
      uploadId: "u1",
      synced: false,
      status: "NEEDS_REVIEW",
      currency: "EUR",
    });

    const summary = computeInboxSummary({
      serverSummary: {
        total_all: 120,
        needs_review_count: 14,
        verified_count: 106,
        touchless_count: 96,
        synced_this_month: 22,
        currencies: ["ARS", "USD"],
      },
      pageTickets,
      totalTickets: 120,
      uploads: [unfiledDraft],
    });

    assert.equal(summary.totalAll, 121);
    assert.equal(summary.needsReviewCount, 15);
    assert.equal(summary.syncedThisMonth, 22);
    assert.deepEqual(summary.currencies, ["ARS", "EUR", "USD"]);
    assert.equal(summary.touchlessRate, 96 / 121);
  });
});

describe("unsaved edit preservation on background refetch", () => {
  it("keeps unsaved local edits when dirty and accepts server updates when clean", () => {
    const edited = makeDoc({ vendor: "Edited Locally", total: 125 });
    const refetched = makeDoc({ vendor: "Server Value", total: 100 });

    assert.equal(
      reconcileWorkbenchDraft({ currentDraft: edited, incomingDoc: refetched, isDirty: true }),
      edited,
    );
    assert.equal(
      reconcileWorkbenchDraft({ currentDraft: edited, incomingDoc: refetched, isDirty: false }),
      refetched,
    );
  });
});

describe("vendor rules matching and account scoping", () => {
  it("normalizes tax IDs and accented vendor names and prioritizes tax ID matches", () => {
    assert.equal(normalizeTaxId("30-54808315-6"), "30548083156");
    assert.equal(normalizeVendorName("COTO C.I.C.S.A."), "coto cicsa");
    assert.equal(normalizeVendorName("Café Martínez"), "cafe martinez");
    assert.notDeepEqual(vendorRulesQueryKey("a@example.com"), vendorRulesQueryKey("b@example.com"));

    const rules = [
      {
        id: "rule-vendor",
        match_tax_id: null,
        match_vendor_normalized: "coto cicsa",
        canonical_vendor_name: "Coto",
        default_category: "By Name",
        default_gl_account: null,
        default_tax_code: null,
        field_overrides: {},
        auto_approve: false,
        retroactive: false,
        hit_count: 0,
        is_active: true,
      },
      {
        id: "rule-tax",
        match_tax_id: "30548083156",
        match_vendor_normalized: "coto",
        canonical_vendor_name: "Coto CICSA",
        default_category: "By Tax ID",
        default_gl_account: null,
        default_tax_code: null,
        field_overrides: {},
        auto_approve: true,
        retroactive: false,
        hit_count: 2,
        is_active: true,
      },
    ];

    assert.equal(
      matchVendorRule(rules, { taxId: "30-54808315-6", vendor: "COTO C.I.C.S.A." })?.id,
      "rule-tax",
    );
    assert.equal(
      matchVendorRule(rules, { taxId: "", vendor: "COTO C.I.C.S.A." })?.id,
      "rule-vendor",
    );
  });
});

describe("locale decimal formatting and parsing", () => {
  it("formats currency amounts with consistent 2-decimal precision and editable strings", () => {
    assert.equal(getLocaleDecimalSeparator("es-AR"), ",");
    assert.equal(getLocaleDecimalSeparator("en-US"), ".");

    assert.equal(formatDecimal(13600, "es-AR", 2), "13.600,00");
    assert.equal(formatDecimal(79600.57, "es-AR", 2), "79.600,57");
    assert.equal(formatDecimal(13600, "en-US", 2), "13,600.00");
    assert.equal(formatDecimal(79600.57, "en-US", 2), "79,600.57");

    assert.equal(formatEditableNumber(13600, "es-AR", 2), "13600,00");
    assert.equal(formatEditableNumber(13600, "en-US", 2), "13600.00");
    assert.equal(formatEditableNumber(1, "es-AR", 3, true), "1");
    assert.equal(formatEditableNumber(1.576, "es-AR", 3, true), "1,576");
    assert.equal(formatEditableNumber(1.576, "en-US", 3, true), "1.576");
  });

  it("parses locale-formatted, dot-decimal, comma-decimal, and integer numbers reliably", () => {
    assert.equal(parseLocalizedNumber("13.600,00", "es-AR", { maxDecimals: 2 }), 13600);
    assert.equal(parseLocalizedNumber("79.600,57", "es-AR", { maxDecimals: 2 }), 79600.57);
    assert.equal(parseLocalizedNumber("14182.42", "es-AR", { maxDecimals: 2 }), 14182.42);
    assert.equal(parseLocalizedNumber("14182,42", "es-AR", { maxDecimals: 2 }), 14182.42);
    assert.equal(parseLocalizedNumber("13.600", "es-AR", { maxDecimals: 2 }), 13600);
    assert.equal(parseLocalizedNumber("1.576", "es-AR", { maxDecimals: 3 }), 1.576);
    assert.equal(parseLocalizedNumber("1,576", "es-AR", { maxDecimals: 3 }), 1.576);

    assert.equal(parseLocalizedNumber("13,600.00", "en-US", { maxDecimals: 2 }), 13600);
    assert.equal(parseLocalizedNumber("79,600.57", "en-US", { maxDecimals: 2 }), 79600.57);
    assert.equal(parseLocalizedNumber("13,600", "en-US", { maxDecimals: 2 }), 13600);
    assert.equal(parseLocalizedNumber("14182,42", "en-US", { maxDecimals: 2 }), 14182.42);
    assert.equal(parseLocalizedNumber("−250,50", "es-AR", { maxDecimals: 2 }), -250.5);

    assert.equal(parseLocalizedNumber("", "es-AR"), null);
    assert.equal(parseLocalizedNumber("-", "es-AR"), null);
    assert.equal(parseLocalizedNumber("abc", "es-AR"), null);
  });
});

describe("document review reasons", () => {
  it("returns no reasons for a verified, reconciled document", () => {
    const clean = makeDoc({
      status: "VERIFIED",
      taxId: "30590360763",
      category: "Groceries",
      total: 100,
    });
    assert.deepEqual(getDocumentReviewReasons(clean), []);
  });

  it("explains missing Tax ID, missing GL category, and pending approval on math-verified NEEDS_REVIEW uploads", () => {
    const disco = makeDoc({
      status: "NEEDS_REVIEW",
      vendor: "DISCO",
      date: "2026-12-11",
      taxId: "",
      category: "",
      total: 100,
    });
    const reasons = getDocumentReviewReasons(disco);
    assert.deepEqual(
      reasons.map((r) => r.code),
      ["missing_tax_id", "missing_category", "pending_approval"],
    );
    assert.equal(reasons[0].field, "taxId");
    assert.equal(reasons[1].field, "category");
  });

  it("flags math mismatch, imputed fields, missing vendor, and schema validation errors", () => {
    const broken = makeDoc({
      status: "NEEDS_REVIEW",
      vendor: "",
      date: "2026-12-11",
      taxId: "30590360763",
      category: "Groceries",
      total: 120,
      imputed: ["items.0.price"],
      raw: {
        review_decisions: {
          validation_errors: [{ path: "custom_fields.project", message: "is required" }],
        },
      },
    });
    const reasons = getDocumentReviewReasons(broken);
    assert.deepEqual(
      reasons.map((r) => r.code),
      ["math_mismatch", "imputed_fields", "missing_vendor", "validation_errors"],
    );
    assert.deepEqual(reasons[3].details, ["custom_fields.project: is required"]);
  });

  it("flags row-level qty * unit_price mismatches and suppresses math error when overridden or tax-inclusive", () => {
    const rowBroken = makeDoc({
      status: "NEEDS_REVIEW",
      taxId: "30548083156",
      category: "Groceries",
      items: [{ name: "Cafe", quantity: 2, price: 50, total: 120 }],
      total: 120,
    });
    const reasons = getDocumentReviewReasons(rowBroken);
    assert.deepEqual(
      reasons.map((r) => r.code),
      ["row_math_mismatch"],
    );
    assert.deepEqual(reasons[0].details, ["#1"]);

    const taxInclusive = makeDoc({
      status: "VERIFIED",
      taxId: "30548083156",
      category: "Groceries",
      items: [{ name: "Leche", quantity: 2, price: 1500, total: 3000 }],
      taxes: 520.66, // Informational IVA included in item prices
      discounts: 0,
      total: 3000,
    });
    assert.deepEqual(getDocumentReviewReasons(taxInclusive), []);

    const overridden = makeDoc({
      status: "VERIFIED",
      taxId: "30548083156",
      category: "Dining & Restaurants",
      items: [{ name: "Lunch", quantity: 1, price: 50, total: 50 }],
      total: 58,
      mathOverride: {
        reason: "Tip",
        note: "15% tip",
        delta_accepted: 8,
        overridden_by: "bookkeeper@example.com",
        overridden_at: "2026-12-22T20:00:00.000Z",
      },
    });
    assert.deepEqual(getDocumentReviewReasons(overridden), []);
  });
});

describe("client deterministic math reconciliation and regional tax breakdown", () => {
  it("evaluates tax-exclusive, tax-inclusive, row errors, and override states in integer cents", () => {
    // 1. Tax-exclusive with >=2 distinct Percepciones jurisdictions
    const taxLines = [
      { label: "IVA 21%", category: "tax", rate: 21, amount: 210, gl_account: "1105" },
      { label: "Percepción IIBB CABA", category: "perception", rate: 3, amount: 30, gl_account: "1106" },
      { label: "Percepción IIBB PBA", category: "perception", rate: 3.5, amount: 35, gl_account: "1107" },
    ];
    const sums = summarizeTaxLines(taxLines);
    assert.deepEqual(sums, { taxes: 210, perceptions: 65 });

    const exclusiveDoc = makeDoc({
      currency: "ARS",
      items: [{ name: "Insumos", quantity: 2, price: 500, total: 1000 }],
      taxes: sums.taxes,
      perceptions: sums.perceptions,
      discounts: 50,
      total: 1225,
    });
    const exclusiveReport = evaluateDocumentMath(exclusiveDoc);
    assert.equal(exclusiveReport.status, "verified");
    assert.equal(exclusiveReport.tax_mode, "exclusive");
    assert.equal(exclusiveReport.delta, 0);

    // 2. Tax-inclusive LATAM supermarket receipt
    const inclusiveReport = evaluateDocumentMath(
      makeDoc({
        currency: "ARS",
        items: [{ name: "Leche", quantity: 2, price: 1500, total: 3000 }],
        taxes: 520.66,
        perceptions: 0,
        discounts: 300,
        total: 2700,
      }),
    );
    assert.equal(inclusiveReport.status, "verified");
    assert.equal(inclusiveReport.tax_mode, "inclusive");
    assert.equal(inclusiveReport.delta, 0);

    // 3. Single-row mismatch + grand-total mismatch -> overridden when reason is provided
    const mismatchDoc = makeDoc({
      currency: "USD",
      items: [
        { name: "Coffee", quantity: 2, price: 4.5, total: 10 },
      ],
      total: 14,
    });
    const mismatchReport = evaluateDocumentMath(mismatchDoc);
    assert.equal(mismatchReport.status, "mismatch");
    assert.equal(mismatchReport.delta, 4);
    assert.equal(mismatchReport.mismatched_line_indices.length, 1);
    assert.equal(mismatchReport.mismatched_line_indices[0].expected_total, 9);

    const overriddenReport = evaluateDocumentMath({
      ...mismatchDoc,
      mathOverride: {
        reason: "Tip",
        note: null,
        delta_accepted: 4,
        overridden_by: "user@example.com",
        overridden_at: "2026-12-22T20:00:00.000Z",
      },
    });
    assert.equal(overriddenReport.status, "overridden");
    assert.equal(overriddenReport.override?.reason, "Tip");
  });

  it("exposes perceptions by default for LATAM currencies and parses backend payloads safely", () => {
    assert.equal(shouldExposePerceptionsByDefault("ARS"), true);
    assert.equal(shouldExposePerceptionsByDefault("MXN"), true);
    assert.equal(shouldExposePerceptionsByDefault("COP"), true);
    assert.equal(shouldExposePerceptionsByDefault("CLP"), true);
    assert.equal(shouldExposePerceptionsByDefault("PEN"), true);
    assert.equal(shouldExposePerceptionsByDefault("USD"), false);
    assert.equal(shouldExposePerceptionsByDefault("EUR"), false);

    assert.deepEqual(
      parseChunkSummary({ chunk_count: 3, boundary_duplicates_removed: 2, strategy: "page_chunks" }),
      { chunk_count: 3, boundary_duplicates_removed: 2, strategy: "page_chunks" },
    );
    assert.equal(parseChunkSummary({ chunk_count: 0 }), undefined);

    const parsedReport = parseMathReconciliationReport({
      status: "mismatch",
      tax_mode: "unknown",
      computed_subtotal: 100,
      computed_total: 100,
      extracted_total: 120,
      delta: 20,
      mismatched_line_indices: [{ index: 0, expected_total: 90, extracted_total: 100, delta: 10, confidence: 0.7 }],
      flags: ["LINE_MATH_MISMATCH", "GRAND_TOTAL_MISMATCH"],
    });
    assert.equal(parsedReport?.status, "mismatch");
    assert.equal(parsedReport?.mismatched_line_indices.length, 1);

    const parsedLines = parseTaxBreakdownLines([
      { label: "IVA 21%", category: "tax", rate: 21, amount: 210, gl_account: "1105" },
      { label: "", category: "tax", amount: 10 },
    ]);
    assert.equal(parsedLines.length, 1);
    assert.equal(parsedLines[0].label, "IVA 21%");
  });

  it("never marks an imputed/missing total or negative computed total as Math Verified", () => {
    const missingTotalDoc = makeDoc({
      currency: "ARS",
      items: [{ name: "Producto", quantity: 1, price: 0, total: 0 }],
      discounts: 47563.21,
      total: 0,
      imputed: ["total", "items.0.price", "items.0.total"],
    });
    const report = evaluateDocumentMath(missingTotalDoc);
    assert.equal(report.status, "mismatch");
    assert.equal(report.extracted_total, null);
    assert.ok(report.flags.includes("MISSING_EXTRACTED_TOTAL"));
    assert.ok(report.flags.includes("GRAND_TOTAL_MISMATCH"));

    const reasons = getDocumentReviewReasons(missingTotalDoc, report.computed_total);
    assert.ok(reasons.some((r) => r.code === "math_mismatch"));

    // Even if total happens to equal computed_total numerically, imputed total stays mismatch.
    const equalImputedDoc = makeDoc({
      currency: "ARS",
      items: [{ name: "Producto", quantity: 1, price: 100, total: 100 }],
      total: 100,
      imputed: ["total"],
    });
    const equalImputedReport = evaluateDocumentMath(equalImputedDoc);
    assert.equal(equalImputedReport.status, "mismatch");
    assert.ok(equalImputedReport.flags.includes("MISSING_EXTRACTED_TOTAL"));
  });
});
