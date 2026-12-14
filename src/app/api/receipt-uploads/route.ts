import { proxyReceipt } from "@/utils/receiptProxy";
export async function GET() { return proxyReceipt(""); }
export async function POST(request: Request) { return proxyReceipt("", request); }
