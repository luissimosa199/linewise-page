import { cookies } from "next/headers";

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/schemas/${id}`,
      {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const text = await response.text();
    const data = text.trim() ? JSON.parse(text) : null;
    return Response.json(data, { status: response.status });
  } catch {
    return Response.json({ error: "Upstream unavailable" }, { status: 502 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const body = await request.text();
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/schemas/${id}`,
      {
        method: "PATCH",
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

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/schemas/${id}`,
      {
        method: "DELETE",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    const text = await response.text();
    const data = text.trim() ? JSON.parse(text) : null;
    return Response.json(data, { status: response.status });
  } catch {
    return Response.json({ error: "Upstream unavailable" }, { status: 502 });
  }
}
