import { cookies } from "next/headers";

export async function proxyReceipt(path: string, request?: Request) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const idempotencyKey = request?.headers.get("idempotency-key");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);

  let body: BodyInit | undefined;
  if (request && request.method === "POST" && path === "") {
    body = await request.formData();
  } else if (request && (path.endsWith("/save") || path.endsWith("/resolve-duplicate"))) {
    const raw = await request.text();
    if (raw.trim()) {
      headers.set("Content-Type", "application/json");
      body = raw;
    }
  }

  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/receipt-uploads${path}`, {
      method: request?.method ?? "GET",
      headers,
      body,
      cache: "no-store",
      signal: request?.signal,
    });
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
