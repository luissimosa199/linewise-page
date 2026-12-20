import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const ALLOWED_SCOPES = new Set(["tenant", "inbox", "api_key"]);

export async function GET(request: NextRequest) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const scopeType = request.nextUrl.searchParams.get("scope_type")?.trim();
  const qs =
    scopeType && ALLOWED_SCOPES.has(scopeType)
      ? `?scope_type=${encodeURIComponent(scopeType)}`
      : "";

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/schemas${qs}`,
      {
        cache: "no-store",
        signal: request.signal,
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const text = await response.text();
    const data = text.trim() ? JSON.parse(text) : [];
    return Response.json(data, { status: response.status });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    return Response.json({ error: "Upstream unavailable" }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await request.text();
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/schemas`,
      {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body,
      },
    );
    const text = await response.text();
    const data = text.trim() ? JSON.parse(text) : null;
    return Response.json(data, { status: response.status });
  } catch {
    return Response.json({ error: "Upstream unavailable" }, { status: 502 });
  }
}
