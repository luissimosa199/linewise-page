import { cookies } from "next/headers";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { ticketId } = await params;
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const raw = await request.text();
  let body: string | undefined;
  if (raw.trim()) {
    headers.set("Content-Type", "application/json");
    body = raw;
  }

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/vendor-rules/learn-from-ticket/${encodeURIComponent(ticketId)}`,
      {
        method: "POST",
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
