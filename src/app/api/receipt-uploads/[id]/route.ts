import { proxyReceipt } from "@/utils/receiptProxy";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return proxyReceipt(`/${encodeURIComponent((await params).id)}`);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return proxyReceipt(`/${encodeURIComponent((await params).id)}`, request);
}
