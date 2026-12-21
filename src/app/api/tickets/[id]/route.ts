import { cookies } from "next/headers";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json(null, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) {
    return Response.json(null, { status: 404 });
  }
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) return Response.json(null, { status: response.status });
    const body = await response.text();
    return Response.json(body.trim() ? JSON.parse(body) : null);
  } catch {
    return Response.json(null, { status: 502 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json(null, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) {
    return Response.json(null, { status: 404 });
  }
  const headers = new Headers({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  });
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);

  try {
    const body = await request.text();
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets/${id}`, {
      method: "PATCH",
      headers,
      body,
      cache: "no-store",
    });
    if (!response.ok) return Response.json(null, { status: response.status });
    const text = await response.text();
    return Response.json(text.trim() ? JSON.parse(text) : null);
  } catch {
    return Response.json(null, { status: 502 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json(null, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) {
    return Response.json(null, { status: 404 });
  }
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) return Response.json(null, { status: response.status });
    const text = await response.text();
    return Response.json(text.trim() ? JSON.parse(text) : { deleted: true, id });
  } catch {
    return Response.json(null, { status: 502 });
  }
}
