import http from "node:http";

const LOOPBACK_HOST = "127.0.0.1";
export const MOCK_API_PORT = Number(process.env.E2E_API_PORT || 43171);
export const MOCK_API_URL = `http://${LOOPBACK_HOST}:${MOCK_API_PORT}`;
export const DEFAULT_SESSION_TOKEN = "test-session";

export const SEED_TICKET_ID = "11111111-1111-4111-8111-111111111111";
export const SEED_UPLOAD_LINKED_ID = "22222222-2222-4222-8222-222222222222";
export const SEED_JOB_ID = "33333333-3333-4333-8333-333333333333";
export const SEED_TICKET_USD_ID = "44444444-4444-4444-8444-444444444444";

export const SAMPLE_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2/4AAAAASUVORK5CYII=",
  "base64",
);

export interface MockTicket {
  id: string;
  supermarket: string;
  date: string;
  total_amount: number;
  currency: string;
  og_ticket_url: string;
  address: string;
  payment_method: string;
  category?: string;
  tax_id?: string;
  taxes?: number;
  perceptions?: number;
  review_status?: string;
  revision?: number;
  receipt_upload_id?: string | null;
  provenance?: Record<string, unknown>;
  review_decisions?: Record<string, unknown>;
  original_extraction?: Record<string, unknown> | null;
  discount: {
    desc_items: Array<{ desc_name: string; desc_amount: number }>;
    desc_total: number;
  };
  ticket_items: Array<{
    name: string;
    quantity: number;
    price: number;
    total: number;
  }>;
}

export interface MockReceiptJob {
  id: string;
  status: "uploading" | "awaiting_parser" | "processing" | "saved" | "failed";
  content_type?: string;
  parse_error?: string | null;
  ticket_id?: string | null;
  duplicate_of_upload_id?: string | null;
  duplicate_of_ticket_id?: string | null;
  duplicate_reason?: string | null;
  duplicate_distance?: number | null;
  duplicate_resolution?: string | null;
  parse_result: {
    tickets: Array<{
      supermarket: string | null;
      address?: string | null;
      date: string | null;
      payment_method?: string | null;
      total_amount: string | null;
      currency?: string | null;
      tax_id?: string | null;
      category?: string | null;
    }>;
    items: Array<{
      name: string | null;
      quantity: string | null;
      price: string | null;
      total: string | null;
    }>;
    adjustments: Array<{ name: string | null; total: string | null }>;
    [key: string]: unknown;
  } | null;
}

export interface MockVendorRule {
  id: string;
  match_tax_id: string | null;
  match_vendor_normalized: string | null;
  canonical_vendor_name: string | null;
  default_category: string | null;
  default_gl_account: string | null;
  default_tax_code: string | null;
  field_overrides: Record<string, unknown>;
  auto_approve: boolean;
  retroactive: boolean;
  hit_count: number;
  is_active: boolean;
  updated_tickets: number;
}

export interface MockSchema {
  id: string;
  user_email: string;
  scope_type: string;
  scope_id: string | null;
  name: string;
  version: number;
  json_schema: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MockInboundEmailConfig {
  id: string;
  address: string;
  local_part: string;
  domain: string;
  allow_any_sender: boolean;
  allowed_senders: string[];
  is_active: boolean;
}

export interface MockApiState {
  tickets: MockTicket[];
  inboundEmailConfig: MockInboundEmailConfig;
  inboundEmailLogs: Array<Record<string, unknown>>;
  jobs: MockReceiptJob[];
  vendorRules: MockVendorRule[];
  schemas: MockSchema[];
  repeatSeedJobInList: boolean;
  sessionToken: string;
}

export interface RecordedRequest {
  method: string;
  path: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  rawBody: string;
  jsonBody: () => Record<string, unknown>;
}

export type MockRouteHandler = (
  req: RecordedRequest,
  res: http.ServerResponse,
  state: MockApiState,
) => void | Promise<void>;

interface RouteOverride {
  method: string;
  match: string | RegExp;
  handler: MockRouteHandler;
}

export function createInitialSeed(): MockApiState {
  const baseTicket: MockTicket = {
    id: SEED_TICKET_ID,
    supermarket: "Mercado Norte",
    date: "2026-12-10 11:24:00",
    total_amount: 44.95,
    currency: "MXN",
    og_ticket_url: `receipt-upload:${SEED_UPLOAD_LINKED_ID}`,
    address: "Centro",
    payment_method: "Visa",
    discount: {
      desc_items: [{ desc_name: "Offer", desc_amount: 5 }],
      desc_total: 5,
    },
    ticket_items: [{ name: "Cafe", quantity: 1, price: 49.95, total: 49.95 }],
  };

  const usdTicket: MockTicket = {
    ...baseTicket,
    id: SEED_TICKET_USD_ID,
    supermarket: "Panaderia",
    currency: "USD",
    og_ticket_url: "",
    discount: {
      desc_items: [{ desc_name: "Offer", desc_amount: 5 }],
      desc_total: 5,
    },
    ticket_items: [{ name: "Cafe", quantity: 1, price: 49.95, total: 49.95 }],
  };

  const seedJob: MockReceiptJob = {
    id: SEED_JOB_ID,
    status: "saved",
    parse_result: {
      tickets: [
        { supermarket: "Papelera", date: "2026-12-11", total_amount: "16" },
      ],
      items: [{ name: "Tinta", price: "14", quantity: "1", total: "14" }],
      adjustments: [],
    },
  };

  return {
    tickets: [baseTicket, usdTicket],
    jobs: [seedJob],
    vendorRules: [],
    schemas: [],
    inboundEmailConfig: {
      id: "77777777-7777-4777-8777-777777777777",
      address: "test-receipts@in.linewise.app",
      local_part: "test-receipts",
      domain: "in.linewise.app",
      allow_any_sender: false,
      allowed_senders: ["test@example.com"],
      is_active: true,
    },
    inboundEmailLogs: [],
    repeatSeedJobInList: true,
    sessionToken: DEFAULT_SESSION_TOKEN,
  };
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function parseJsonBody(rawBody: string): Record<string, unknown> {
  if (!rawBody) return {};
  try {
    return JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export class MockApiServer {
  public state: MockApiState = createInitialSeed();
  public requests: RecordedRequest[] = [];
  private overrides: RouteOverride[] = [];
  private server: http.Server | null = null;

  constructor(private readonly port: number = MOCK_API_PORT) {}

  reset(seed?: Partial<MockApiState>): void {
    const fresh = createInitialSeed();
    this.state = { ...fresh, ...(seed ?? {}) };
    this.requests = [];
    this.overrides = [];
  }

  override(
    method: string,
    match: string | RegExp,
    handler: MockRouteHandler,
  ): void {
    this.overrides.unshift({
      method: method.toUpperCase(),
      match,
      handler,
    });
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = http.createServer((req, res) => {
      const fullUrl = req.url ?? "/";
      const pathname = fullUrl.split("?")[0];
      const method = (req.method ?? "GET").toUpperCase();
      const chunks: Buffer[] = [];

      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        const recorded: RecordedRequest = {
          method,
          path: pathname,
          url: fullUrl,
          headers: req.headers,
          rawBody,
          jsonBody: () => parseJsonBody(rawBody),
        };
        this.requests.push(recorded);
        void this.handleRequest(recorded, res);
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server?.once("error", reject);
      this.server?.listen(this.port, LOOPBACK_HOST, () => resolve());
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const target = this.server;
    this.server = null;
    await new Promise<void>((resolve) => target.close(() => resolve()));
  }

  private async handleRequest(
    req: RecordedRequest,
    res: http.ServerResponse,
  ): Promise<void> {
    const matchedOverride = this.overrides.find(
      (entry) =>
        (entry.method === "*" || entry.method === req.method) &&
        (typeof entry.match === "string"
          ? entry.match === req.path
          : entry.match.test(req.path)),
    );
    if (matchedOverride) {
      await matchedOverride.handler(req, res, this.state);
      return;
    }

    const { path, method } = req;
    const { state } = this;

    if (path === "/auth/login" && method === "POST") {
      return sendJson(res, 200, { access_token: state.sessionToken });
    }
    if (path === "/auth/register" && method === "POST") {
      return sendJson(res, 200, { ok: true });
    }

    if (req.headers.authorization !== `Bearer ${state.sessionToken}`) {
      return sendJson(res, 401, {});
    }

    if (path === "/channels/email/config" && method === "GET") {
      return sendJson(res, 200, state.inboundEmailConfig);
    }
    if (path === "/channels/email/config" && method === "PATCH") {
      Object.assign(state.inboundEmailConfig, req.jsonBody());
      return sendJson(res, 200, state.inboundEmailConfig);
    }
    if (path === "/channels/email/logs" && method === "GET") {
      return sendJson(res, 200, state.inboundEmailLogs);
    }

    if (path === "/profile" && method === "GET") {
      return sendJson(res, 200, { username: "test@example.com", userId: "test" });
    }

    if (path === "/vendor-rules" && method === "GET") {
      return sendJson(res, 200, state.vendorRules);
    }
    if (path === "/vendor-rules" && method === "POST") {
      const b = req.jsonBody();
      const rule: MockVendorRule = {
        id: `55555555-5555-4555-8555-${String(state.vendorRules.length + 1).padStart(12, "0")}`,
        match_tax_id: b.tax_id
          ? String(b.tax_id).replace(/[^0-9A-Za-z]/g, "").toUpperCase()
          : null,
        match_vendor_normalized: b.vendor
          ? String(b.vendor).toLowerCase().trim()
          : null,
        canonical_vendor_name: b.vendor ? String(b.vendor) : null,
        default_category: b.category ? String(b.category) : null,
        default_gl_account: null,
        default_tax_code: null,
        field_overrides: {},
        auto_approve: Boolean(b.auto_approve),
        retroactive: Boolean(b.retroactive),
        hit_count: 0,
        is_active: true,
        updated_tickets: 0,
      };
      state.vendorRules.unshift(rule);
      return sendJson(res, 200, rule);
    }
    if (path.startsWith("/vendor-rules/") && method === "PATCH") {
      const id = decodeURIComponent(path.slice("/vendor-rules/".length));
      const target = state.vendorRules.find((r) => r.id === id);
      if (!target) return sendJson(res, 404, {});
      Object.assign(target, req.jsonBody());
      return sendJson(res, 200, { ...target, updated_tickets: 0 });
    }
    if (path.startsWith("/vendor-rules/") && method === "DELETE") {
      const id = decodeURIComponent(path.slice("/vendor-rules/".length));
      const idx = state.vendorRules.findIndex((r) => r.id === id);
      if (idx === -1) return sendJson(res, 404, {});
      state.vendorRules.splice(idx, 1);
      return sendJson(res, 200, { deleted: true, id });
    }

    if (path === "/items" && method === "GET") {
      const firstTicket = state.tickets[0];
      const firstItem = firstTicket?.ticket_items[0];
      return sendJson(
        res,
        200,
        firstItem && firstTicket ? [{ ...firstItem, ticketId: firstTicket.id }] : [],
      );
    }

    if (path === "/schemas" && method === "GET") {
      return sendJson(res, 200, state.schemas);
    }
    if (path === "/schemas" && method === "POST") {
      const body = req.jsonBody();
      const now = new Date().toISOString();
      const created: MockSchema = {
        id: `66666666-6666-4666-8666-${String(state.schemas.length + 1).padStart(12, "0")}`,
        user_email: "test@example.com",
        scope_type: String(body.scope_type || "tenant"),
        scope_id: body.scope_id ? String(body.scope_id) : null,
        name: String(body.name || "Untitled"),
        version: 1,
        json_schema: (body.json_schema as Record<string, unknown>) ?? {},
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      state.schemas.push(created);
      return sendJson(res, 200, created);
    }
    if (path.startsWith("/schemas/") && path.endsWith("/validate") && method === "POST") {
      const firstSchema = state.schemas[0];
      return sendJson(res, 200, {
        valid: true,
        errors: [],
        schema_id: firstSchema?.id,
        version: firstSchema?.version ?? 1,
      });
    }
    if (path.startsWith("/schemas/") && method === "PATCH") {
      const id = decodeURIComponent(path.slice("/schemas/".length));
      const found = state.schemas.find((s) => s.id === id);
      if (!found) return sendJson(res, 404, {});
      Object.assign(found, req.jsonBody(), { version: found.version + 1 });
      return sendJson(res, 200, found);
    }
    if (path.startsWith("/schemas/") && method === "DELETE") {
      const id = decodeURIComponent(path.slice("/schemas/".length));
      const idx = state.schemas.findIndex((s) => s.id === id);
      if (idx >= 0) state.schemas.splice(idx, 1);
      return sendJson(res, 200, { id, deleted: true });
    }

    if (path === "/tickets" && method === "GET") {
      const sp = new URL(req.url, `http://${LOOPBACK_HOST}:${this.port}`).searchParams;
      const page = Number(sp.get("page") || 1);
      const limit = Number(sp.get("limit") || 10);
      const startIndex = (page - 1) * limit;
      const slice = state.tickets.slice(startIndex, startIndex + limit);
      const currencies = Array.from(
        new Set(state.tickets.map((t) => t.currency || "ARS")),
      ).sort();
      return sendJson(res, 200, {
        tickets: slice,
        total: state.tickets.length,
        limit,
        page,
        hasNextPage: startIndex + limit < state.tickets.length,
        summary: {
          total_all: state.tickets.length,
          needs_review_count: state.tickets.filter(
            (t) => t.review_status === "needs_review",
          ).length,
          verified_count: state.tickets.filter(
            (t) => t.review_status !== "needs_review",
          ).length,
          touchless_count: state.tickets.length,
          synced_this_month: state.tickets.length,
          currencies,
        },
      });
    }
    if (path.startsWith("/tickets/") && method === "GET") {
      const id = decodeURIComponent(path.slice("/tickets/".length));
      const hit = state.tickets.find((t) => t.id === id) ?? null;
      return sendJson(res, 200, hit);
    }
    if (path.startsWith("/tickets/") && method === "PATCH") {
      const id = decodeURIComponent(path.slice("/tickets/".length));
      const hit = state.tickets.find((t) => t.id === id);
      if (!hit) return sendJson(res, 404, {});
      Object.assign(hit, req.jsonBody(), { revision: (hit.revision ?? 1) + 1 });
      return sendJson(res, 200, hit);
    }
    if (path.startsWith("/tickets/") && method === "DELETE") {
      const id = decodeURIComponent(path.slice("/tickets/".length));
      const idx = state.tickets.findIndex((t) => t.id === id);
      if (idx === -1) return sendJson(res, 404, {});
      state.tickets.splice(idx, 1);
      return sendJson(res, 200, { deleted: true, id });
    }

    if (path === "/stats" && method === "GET") {
      return sendJson(res, 200, [
        { id: "TOTAL_COUNT", data: state.tickets.length },
        { id: "TOTAL_SPENT", data: 89.9 },
      ]);
    }

    if (path === "/receipt-uploads" && method === "POST") {
      const headerId = req.headers["idempotency-key"];
      const id = typeof headerId === "string" ? headerId : "";
      if (!id) return sendJson(res, 400, { message: "Missing idempotency-key" });
      const contentType = String(req.headers["content-type"] ?? "");
      if (!/^multipart\/form-data/.test(contentType)) {
        return sendJson(res, 400, { message: "Expected multipart/form-data" });
      }
      const created: MockReceiptJob = {
        id,
        status: "saved",
        parse_result: {
          tickets: [
            { supermarket: "Papelera", date: "2026-12-11", total_amount: "14" },
          ],
          items: [{ name: "Tinta", price: "14", quantity: "1", total: "14" }],
          adjustments: [],
        },
      };
      state.jobs.push(created);
      return sendJson(res, 200, { id, status: "processing" });
    }
    if (path === "/receipt-uploads" && method === "GET") {
      const visible = state.jobs.filter(
        (j) => j.duplicate_resolution !== "discarded",
      );
      if (state.repeatSeedJobInList && visible[0]) {
        return sendJson(res, 200, [
          ...visible,
          visible[0],
          { ...visible[0], id: SEED_UPLOAD_LINKED_ID },
        ]);
      }
      return sendJson(res, 200, visible);
    }
    if (
      path.startsWith("/receipt-uploads/") &&
      (path.endsWith("/preview") || path.endsWith("/original")) &&
      method === "GET"
    ) {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(SAMPLE_PNG_BYTES);
      return;
    }
    if (
      path.startsWith("/receipt-uploads/") &&
      path.endsWith("/save") &&
      method === "POST"
    ) {
      return sendJson(res, 200, {
        ticket_id: state.tickets[0]?.id ?? SEED_TICKET_ID,
        already_saved: false,
      });
    }
    if (path.startsWith("/receipt-uploads/") && method === "DELETE") {
      const id = decodeURIComponent(path.slice("/receipt-uploads/".length));
      const idx = state.jobs.findIndex((j) => j.id === id);
      if (idx === -1) return sendJson(res, 404, {});
      state.jobs.splice(idx, 1);
      return sendJson(res, 200, { deleted: true, id });
    }
    if (path.startsWith("/receipt-uploads/") && method === "GET") {
      const id = decodeURIComponent(path.slice("/receipt-uploads/".length));
      if (id === SEED_UPLOAD_LINKED_ID) {
        return sendJson(res, 200, {
          id: SEED_UPLOAD_LINKED_ID,
          status: "saved",
          ticket_id: SEED_TICKET_ID,
          parse_result: null,
        });
      }
      const found = state.jobs.find((j) => j.id === id);
      if (found) return sendJson(res, 200, found);
      return sendJson(res, 404, {});
    }

    return sendJson(res, 404, {});
  }
}
