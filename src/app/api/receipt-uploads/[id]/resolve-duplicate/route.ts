import { proxyReceipt } from "@/utils/receiptProxy";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return proxyReceipt(`/${encodeURIComponent((await params).id)}/resolve-duplicate`, request);
}
