export interface LineItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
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
  parse_result?: {
    page_count?: number;
    source_content_type?: string;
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
    items: { name: Field; quantity: Field; price: Field; total: Field }[];
    adjustments: { name: Field; total: Field }[];
  } | null;
}
