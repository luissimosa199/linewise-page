import { cookies } from "next/headers";

async function proxyVendorRuleById(id: string, request: Request) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const headers = new Headers({ Authorization: `Bearer ${token}` });
  let body: string | undefined;
  if (request.method === "PATCH") {
    const raw = await request.text();
    if (raw.trim()) {
      headers.set("Content-Type", "application/json");
      body = raw;
    }
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/vendor-rules/${encodeURIComponent(id)}`,
      {
        method: request.method,
        headers,
        body,
        cache: "no-store",
        signal: request.signal,
      },
    );
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") || "application/json" },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    return Response.json({ error: "Service unavailable" }, { status: 502 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyVendorRuleById(id, request);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyVendorRuleById(id, request);
}
