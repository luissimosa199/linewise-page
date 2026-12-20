import { proxyReceipt } from "@/utils/receiptProxy";
export async function GET(request: Request) { return proxyReceipt("", request); }
export async function POST(request: Request) { return proxyReceipt("", request); }
