import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const ALLOWED_SORTS = new Set(["date_desc", "date_asc", "total_desc", "total_asc"]);
const ALLOWED_STATUSES = new Set(["all", "needs_review", "verified", "duplicate", "synced"]);
const ALLOWED_SOURCES = new Set(["photo", "ticket"]);

export async function GET(request: NextRequest) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const requestedPage = Number(sp.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const requestedLimit = Number(sp.get("limit"));
  const limit =
    Number.isSafeInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, 100)
      : 10;

  const upstream = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const q = sp.get("q")?.trim();
  if (q) upstream.set("q", q);
  const status = sp.get("status")?.trim().toLowerCase();
  if (status && ALLOWED_STATUSES.has(status) && status !== "all") {
    upstream.set("status", status);
  }
  const source = sp.get("source")?.trim().toLowerCase();
  if (source && ALLOWED_SOURCES.has(source)) upstream.set("source", source);
  const currency = sp.get("currency")?.trim().toUpperCase();
  if (currency) upstream.set("currency", currency);
  const sort = sp.get("sort")?.trim().toLowerCase();
  if (sort && ALLOWED_SORTS.has(sort) && sort !== "date_desc") {
    upstream.set("sort", sort);
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets?${upstream.toString()}`,
      {
        cache: "no-store",
        signal: request.signal,
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const data = await response.json();
    if (!response.ok) return Response.json(data, { status: response.status });

    if (!Array.isArray(data.tickets)) {
      return Response.json({
        tickets: [],
        total: Number(data.total ?? 0),
        page,
        limit,
        hasNextPage: false,
        ...(data.summary ? { summary: data.summary } : {}),
      });
    }

    const totalTickets = Number(data.total ?? data.tickets.length);
    const effectiveLimit = Number(data.limit ?? limit) || limit;
    const hasNextPage =
      typeof data.hasNextPage === "boolean"
        ? data.hasNextPage
        : page * effectiveLimit < totalTickets;

    return Response.json({
      ...data,
      total: totalTickets,
      page: Number(data.page ?? page),
      limit: effectiveLimit,
      hasNextPage,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    console.log(error);
    return Response.json({ error: String(error) }, { status: 502 });
  }
}
