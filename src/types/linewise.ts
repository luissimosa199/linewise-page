export type MathReconciliationStatus = "verified" | "mismatch" | "overridden";
export type MathTaxMode = "inclusive" | "exclusive" | "unknown";

export type MathReconciliationFlag =
  | "LINE_MATH_MISMATCH"
  | "SUBTOTAL_MISMATCH"
  | "GRAND_TOTAL_MISMATCH"
  | "POSSIBLE_MISSING_ITEM"
  | "POSSIBLE_OVERCOUNT_OR_DUPLICATE"
  | "MISSING_EXTRACTED_TOTAL"
  | "NO_LINE_ITEMS"
  | "TAX_INCLUSIVE_MATCH";

export interface MismatchedLineItem {
  index: number;
  expected_total: number;
  extracted_total: number;
  delta: number;
  confidence: number;
}

export interface MathOverrideAudit {
  reason: string;
  note?: string | null;
  delta_accepted: number;
  overridden_by: string;
  overridden_at: string;
}

export interface TaxBreakdownLine {
  label: string;
  category: "tax" | "perception";
  rate?: number | null;
  amount: number;
  gl_account?: string | null;
}

export interface ItemChunkProvenance {
  chunk_indices: number[];
  page_numbers?: number[];
  deduplicated?: boolean;
}

export interface ChunkExtractionSummary {
  chunk_count: number;
  boundary_duplicates_removed: number;
  strategy: "single_pass" | "page_chunks" | "overlapping_transcript_chunks";
}

export interface MathReconciliationReport {
  status: MathReconciliationStatus;
  tax_mode: MathTaxMode;
  computed_subtotal: number;
  computed_total: number;
  extracted_total: number | null;
  delta: number;
  mismatched_line_indices: MismatchedLineItem[];
  flags: MathReconciliationFlag[];
  currency?: string;
  tolerance_cents?: number;
  override?: MathOverrideAudit;
}

export interface LineItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
  chunkProvenance?: ItemChunkProvenance;
}

export interface Adjustment {
  name: string;
  total: number;
}

export type DocumentStatus = "VERIFIED" | "NEEDS_REVIEW" | "PROCESSING" | "FAILED" | "DUPLICATE";

export interface LineWiseDocument {
  id: string;
  uploadId?: string;
  ticketId?: string;
  originalUrl?: string;
  previewUrl?: string;
  pageCount?: number;
  sourceContentType?: string;
  chunkSummary?: ChunkExtractionSummary;
  mathReconciliation?: MathReconciliationReport;
  mathOverride?: MathOverrideAudit | null;
  taxLines?: TaxBreakdownLine[];
  vendor: string;
  date: string;
  address: string;
  paymentMethod: string;
  taxId: string;
  currency: string;
  category: string;
  items: LineItem[];
  adjustments: Adjustment[];
  total: number;
  taxes: number;
  perceptions: number;
  discounts: number;
  status: DocumentStatus;
  imputed: string[];
  duplicateOf?: string;
  duplicateOfUploadId?: string | null;
  duplicateOfTicketId?: string | null;
  duplicateReason?: "exact_hash" | "perceptual_hash" | "composite_key" | null;
  duplicateDistance?: number | null;
  duplicateResolution?: "pending" | "kept_both" | "discarded" | "merged" | "replaced" | null;
  synced: boolean;
  revision?: number;
  originalExtraction?: ReceiptStatus["parse_result"];
  raw: unknown;
}

type Field = string | null;
export interface ReceiptStatus {
  id: string;
  status: "uploading" | "awaiting_parser" | "processing" | "saved" | "failed";
  content_type?: string;
  parse_error?: Field;
  ticket_id?: Field;
  duplicate_of_upload_id?: Field;
  duplicate_of_ticket_id?: Field;
  duplicate_reason?: "exact_hash" | "perceptual_hash" | "composite_key" | null;
  duplicate_distance?: number | null;
  duplicate_resolution?: "pending" | "kept_both" | "discarded" | "merged" | "replaced" | null;
  parse_result?: {
    page_count?: number;
    source_content_type?: string;
    chunk_summary?: ChunkExtractionSummary;
    math_reconciliation?: MathReconciliationReport;
    review_status?: "verified" | "needs_review";
    validation_errors?: Array<{ path?: string; message?: string; code?: string }>;
    tickets: {
      supermarket: Field;
      address: Field;
      date: Field;
      payment_method: Field;
      total_amount: Field;
      currency?: Field;
      tax_id?: Field;
      category?: Field;
    }[];
    items: {
      name: Field;
      quantity: Field;
      price: Field;
      total: Field;
      chunk_provenance?: ItemChunkProvenance;
    }[];
    adjustments: { name: Field; total: Field }[];
  } | null;
}
