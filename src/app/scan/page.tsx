import Link from "next/link";
import { requireToken } from "@/utils/auth";
import ReceiptCapture from "./ReceiptCapture";

export default async function ScanPage() {
  await requireToken();
  return (
    <main className="min-h-screen bg-stone-100 text-stone-950">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/dashboard" className="text-sm font-semibold text-red-700">
            Volver a tickets
          </Link>
          <span className="text-sm font-bold">Linewise</span>
        </div>
      </header>
      <section className="mx-auto max-w-3xl px-5 pb-12 pt-8 sm:pt-12">
        <h1 className="text-4xl font-black tracking-tight sm:text-5xl">
          Fotografiar un ticket
        </h1>
        <p className="mb-7 mt-3 text-stone-600">
          Enfocá el ticket completo y asegurate de que se pueda leer.
        </p>
        <ReceiptCapture />
      </section>
    </main>
  );
}
