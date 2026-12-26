import { cookies } from "next/headers";

export async function GET(request: Request) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const scope = url.searchParams.get("scope");
  const query = scope ? `?scope=${encodeURIComponent(scope)}` : "";

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/channels/gmail/oauth/start${query}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: request.signal,
      },
    );
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("content-type") || "application/json",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new Response(null, { status: 499 });
    }
    return Response.json({ error: "Service unavailable" }, { status: 502 });
  }
}
