import { proxyReceipt } from "@/utils/receiptProxy";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = new URL(request.url).searchParams.get("page");
  const suffix = page && /^\d+$/.test(page) ? `?page=${page}` : "";
  const response = await proxyReceipt(`/${encodeURIComponent(id)}/preview${suffix}`);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}
