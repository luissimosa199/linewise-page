import { cookies } from "next/headers";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json(null, { status: 401 });
  const { id } = await params;
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
    return Response.json(null, { status: 404 });
  }
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets/${id}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
    });
    if (!response.ok) return Response.json(null, { status: response.status });
    const body = await response.text();
    return Response.json(body.trim() ? JSON.parse(body) : null);
  } catch {
    return Response.json(null, { status: 502 });
  }
}
