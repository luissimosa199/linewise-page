import { cookies } from "next/headers";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const requested = Number(request.nextUrl.searchParams.get("page"));
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/tickets?page=${page}&limit=10`,
      { cache: "no-store", headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await response.json();
    if (!response.ok) return Response.json(data, { status: response.status });

    const totalTickets = data.total;

    const hasNextPage = page * 10 < totalTickets;

    // Include the hasNextPage property in the response
    return Response.json({ ...data, hasNextPage });
  } catch (error) {
    console.log(error);
    return Response.json({ error: String(error) }, { status: 502 });
  }
}
