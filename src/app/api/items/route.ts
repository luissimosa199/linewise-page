import { cookies } from "next/headers";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const token = (await cookies()).get("token")?.value;
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const term = request.nextUrl.searchParams.get("term");

  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_LINEWISE_APP_URL}/items?term=${encodeURIComponent(term ?? "")}`,
      { cache: "no-store", headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await response.json();
    if (!response.ok) return Response.json(data, { status: response.status });
    return Response.json(data);
  } catch (error) {
    console.log(error);
    return Response.json({ error: String(error) }, { status: 502 });
  }
}
