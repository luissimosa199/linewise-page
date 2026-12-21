"use client";

import Link from "next/link";
import { Camera, Files } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

// Vercel Functions cap request bodies at 4.5 MB; keep uploads comfortably under that limit.
const maxUploadBytes = 4 * 1024 * 1024;
const compressThresholdBytes = 3.2 * 1024 * 1024;
const maxCanvasEdge = 2400;
const acceptedTypes = "image/jpeg,image/png,image/webp,application/pdf";

type SelectedPhoto = { file: File; url: string; id: string };

type ParsedReceipt = {
  tickets: Array<{
    supermarket: string | null;
    address: string | null;
    date: string | null;
    payment_method: string | null;
    total_amount: string | null;
  }>;
  items: Array<{
    name: string | null;
    quantity: string | null;
    price: string | null;
    total: string | null;
  }>;
  adjustments: Array<{
    name: string | null;
    total: string | null;
  }>;
};

type UploadStatusResponse = {
  id: string;
  status: string;
  parse_result?: ParsedReceipt | null;
  parse_error?: string | null;
  ticket_id?: string | null;
};

async function prepareForUpload(file: File): Promise<File> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (file.size > maxUploadBytes) {
      throw new Error("TOO_LARGE");
    }
    return file.type === "application/pdf"
      ? file
      : new File([file], file.name, { type: "application/pdf" });
  }
  const isSupportedType = acceptedTypes.split(",").includes(file.type);
  if (isSupportedType && file.size <= compressThresholdBytes) {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxCanvasEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    for (const quality of [0.88, 0.78, 0.65]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      );
      if (blob && blob.size <= maxUploadBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
        return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
      }
    }
    throw new Error("La imagen sigue superando 4 MB luego de comprimirla.");
  } finally {
    bitmap.close();
  }
}

const quantityFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });

function formatQuantity(item: ParsedReceipt["items"][number]) {
  if (!item.quantity?.trim()) return "—";
  const quantity = Number(item.quantity);
  if (!Number.isFinite(quantity)) return "—";
  const formatted = quantityFormat.format(quantity);
  const weighted = !Number.isInteger(quantity) && /(?:^|[^a-z])kgs?\b/i.test(item.name ?? "");
  return weighted ? `${formatted} kg` : formatted;
}

function formatMoney(value: string | null | undefined) {
  if (!value) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return `$${num.toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function ReceiptPreview({ photo, completed }: { photo: SelectedPhoto; completed: boolean }) {
  const [processed, setProcessed] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const previewUrl = `/api/receipt-uploads/${photo.id}/preview`;
  const imageClass = "max-h-[28rem] w-auto max-w-full rounded-md object-contain";

  return (
    <figure className="grid min-w-0 place-items-center gap-3">
      {!processed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt="Vista previa del ticket" className={imageClass} />
      )}
      {completed && !unavailable && (
        <a href={previewUrl} target="_blank" rel="noopener noreferrer"
          className={processed ? "grid min-w-0 cursor-zoom-in place-items-center gap-3" : "hidden"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt="Ticket procesado" className={imageClass}
            onLoad={() => setProcessed(true)}
            onError={() => setUnavailable(true)} />
          <span className="text-sm font-medium text-white underline underline-offset-4">
            Ampliar ticket procesado
          </span>
        </a>
      )}
      {unavailable && (
        <figcaption className="text-sm text-stone-300">
          No pudimos mostrar el ticket procesado. Estás viendo la foto original.
        </figcaption>
      )}
    </figure>
  );
}

type PickerProps = {
  onFiles: (files: File[]) => void;
  cameraLabel: string;
  galleryLabel: string;
  disabled?: boolean;
};

// Both capture surfaces use the same compression, idempotency and multipart contract.
export function postPhoto(file: File, id: string) {
  const form = new FormData();
  form.append("photo", file);
  return fetch("/api/receipt-uploads", {
    method: "POST",
    headers: { "Idempotency-Key": id },
    body: form,
  });
}

export async function uploadPhoto(raw: File, id: string) {
  const file = await prepareForUpload(raw);
  if (!acceptedTypes.split(",").includes(file.type) || file.size > maxUploadBytes) {
    throw new Error("INVALID_IMAGE");
  }
  return postPhoto(file, id);
}

export default function ReceiptCapture(props: Partial<PickerProps> = {}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  if (!props.onFiles) return <StandaloneCapture />;
  function select(input: HTMLInputElement) {
    if (input.files?.length) props.onFiles?.(Array.from(input.files));
    input.value = "";
  }
  return <div className="flex flex-wrap justify-center gap-2">
    <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e => select(e.currentTarget)} />
    <input hidden ref={gallery} type="file" accept="image/*,.pdf,.zip" multiple onChange={e => select(e.currentTarget)} />
    <button className="lw-btn lw-primary" type="button" disabled={props.disabled} onClick={() => camera.current?.click()}><Camera size={16} />{props.cameraLabel}</button>
    <button className="lw-btn" type="button" disabled={props.disabled} onClick={() => gallery.current?.click()}><Files size={16} />{props.galleryLabel}</button>
  </div>;
}

function StandaloneCapture() {
  const [photo, setPhoto] = useState<SelectedPhoto>();
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingTicket, setSavingTicket] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [status, setStatus] = useState("awaiting_parser");
  const [parseResult, setParseResult] = useState<ParsedReceipt | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const currentUrl = useRef<string | undefined>(undefined);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
  }, []);

  useEffect(() => {
    if (!savedId || status === "saved" || status === "failed") return;

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch("/api/receipt-uploads/" + savedId, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setError("No pudimos consultar el estado de la carga.");
          return;
        }
        if (response.ok) {
          const result: UploadStatusResponse = await response.json();
          if (controller.signal.aborted) return;
          setStatus(result.status);
          if (result.parse_result) setParseResult(result.parse_result);
          if (result.parse_error) setParseError(result.parse_error);
          if (result.ticket_id) setTicketId(result.ticket_id);
          if (result.status === "saved" || result.status === "failed") {
            return;
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      timer = setTimeout(refresh, 5000);
    }
    timer = setTimeout(refresh, 5000);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [savedId, status]);

  async function selectPhoto(rawFile?: File) {
    if (!rawFile) return;
    setPreparing(true);
    setError("");
    try {
      const file = await prepareForUpload(rawFile);
      if (!acceptedTypes.split(",").includes(file.type) || file.size > maxUploadBytes) {
        setError("Elegí una imagen JPEG, PNG o WebP de hasta 4 MB.");
        return;
      }
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
      const url = URL.createObjectURL(file);
      currentUrl.current = url;
      setPhoto({ file, url, id: crypto.randomUUID() });
      setSavedId("");
      setStatus("awaiting_parser");
      setParseResult(null);
      setParseError(null);
      setTicketId(null);
    } catch {
      setError("No pudimos preparar la foto. Probá con otra imagen JPEG, PNG o WebP.");
    } finally {
      setPreparing(false);
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo || sending || savedId) return;
    setSending(true);
    setError("");

    try {
      const response = await postPhoto(photo.file, photo.id);
      if (!response.ok) {
        if (response.status === 401) {
          setError("Tu sesión ha vencido. Ingresá nuevamente.");
        } else if (response.status === 413) {
          setError("La imagen supera el tamaño máximo permitido (4 MB).");
        } else if (response.status === 503) {
          setError("La carga no está disponible en este momento. Intentá nuevamente.");
        } else {
          setError("No pudimos guardar la foto. Intentá nuevamente.");
        }
        return;
      }
      const result: UploadStatusResponse = await response.json();
      setSavedId(result.id);
      setStatus(result.status);
      setParseResult(result.parse_result ?? null);
      setParseError(result.parse_error ?? null);
      setTicketId(result.ticket_id ?? null);
    } catch {
      setError("No pudimos conectarnos. Intentá nuevamente.");
    } finally {
      setSending(false);
    }
  }

  async function saveToTickets() {
    if (!savedId || savingTicket || ticketId) return;

    setSavingTicket(true);
    setError("");
    try {
      const response = await fetch(`/api/receipt-uploads/${savedId}/save`, {
        method: "POST",
      });
      if (!response.ok) {
        if (response.status === 401) {
          setError("Tu sesión ha vencido. Ingresá nuevamente.");
        } else {
          setError("No pudimos guardar el ticket en el dashboard.");
        }
        return;
      }
      const result: { ticket_id: string } = await response.json();
      setTicketId(result.ticket_id);
    } catch {
      setError("No pudimos conectarnos para guardar el ticket.");
    } finally {
      setSavingTicket(false);
    }
  }

  const header = parseResult?.tickets?.[0];
  const incomplete = !header?.total_amount || !parseResult?.items.length ||
    parseResult.items.some((item) => !item.quantity || !item.price || !item.total);

  return (
    <form onSubmit={upload} className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <div className="grid min-h-64 place-items-center bg-stone-900 p-5 sm:min-h-80">
        {photo ? (
          <ReceiptPreview key={photo.id} photo={photo} completed={status === "saved" && savedId === photo.id} />
        ) : (
          <div className="grid min-h-48 w-48 place-items-center border border-dashed border-stone-400 text-center text-sm font-medium text-stone-300">
            Vista previa del ticket
          </div>
        )}
      </div>

      <input
        ref={camera}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => {
          void selectPhoto(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <input
        ref={gallery}
        hidden
        type="file"
        accept="image/*"
        onChange={(event) => {
          void selectPhoto(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />

      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={sending || preparing}
            onClick={() => camera.current?.click()}
            className="rounded-full bg-red-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {preparing ? "Preparando…" : photo ? "Tomar otra foto" : "Tomar foto"}
          </button>
          <button
            type="button"
            disabled={sending || preparing}
            onClick={() => gallery.current?.click()}
            className="rounded-full border border-stone-300 px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            Elegir imagen
          </button>
        </div>

        {photo && !savedId && (
          <div className="flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:items-end">
            <button
              type="submit"
              disabled={sending}
              className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {sending ? "Subiendo…" : "Subir y procesar"}
            </button>
          </div>
        )}

        {error && <p role="alert" className="text-sm font-semibold text-red-800">{error}</p>}

        {savedId && (
          <div role="status" className="space-y-4 rounded-xl bg-stone-100 p-4 text-sm">
            <div>
              <p className="font-bold">
                {status === "saved" && (incomplete
                  ? "Lectura incompleta. Faltan cantidades o importes. Revisá el ticket antes de guardarlo."
                  : "Ticket procesado correctamente.")}
                {status === "failed" && "No pudimos procesar el ticket."}
                {status === "processing" && "Procesando el ticket…"}
                {(status === "awaiting_parser" || status === "uploading") &&
                  "Foto guardada. Esperando procesamiento…"}
              </p>
              {parseError && <p className="mt-1 text-red-800">{parseError}</p>}
              <p className="mt-1 break-all text-xs text-stone-500">ID de carga: {savedId}</p>
            </div>

            {status === "saved" && parseResult && header && (
              <div className="space-y-4 rounded-lg border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-3">
                  <div>
                    <h2 className="text-lg font-black">{header.supermarket || "Supermercado"}</h2>
                    {header.address && <p className="text-xs text-stone-600">{header.address}</p>}
                    {header.date && <p className="text-xs text-stone-500">{header.date}</p>}
                    {header.payment_method && (
                      <p className="text-xs text-stone-500">{header.payment_method}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="block text-xs uppercase tracking-wide text-stone-500">Total</span>
                    <span className="text-xl font-black text-red-700">
                      {formatMoney(header.total_amount)}
                    </span>
                  </div>
                </div>

                {parseResult.items.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-stone-500">
                      Productos ({parseResult.items.length})
                    </h3>
                    <ul className="divide-y divide-stone-100">
                      {parseResult.items.map((item, index) => (
                        <li key={index} className="flex items-start justify-between gap-3 py-1.5">
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.name || "Producto"}</p>
                            <p className="text-xs text-stone-500">
                              {formatQuantity(item)} × {formatMoney(item.price)}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold">{formatMoney(item.total)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {parseResult.adjustments.length > 0 && (
                  <div className="border-t border-stone-200 pt-3">
                    <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-stone-500">
                      Descuentos / Ajustes
                    </h3>
                    <ul className="space-y-1">
                      {parseResult.adjustments.map((adj, index) => (
                        <li key={index} className="flex justify-between gap-3 text-emerald-700">
                          <span className="truncate">{adj.name || "Descuento"}</span>
                          <span className="shrink-0 font-semibold">{formatMoney(adj.total)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-3">
                  {ticketId ? (
                    <>
                      <Link
                        href={`/ticket/${ticketId}`}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
                      >
                        Ver ticket guardado
                      </Link>
                      <Link
                        href="/dashboard"
                        className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold"
                      >
                        Ir al dashboard
                      </Link>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={savingTicket}
                      onClick={() => void saveToTickets()}
                      className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {savingTicket ? "Guardando ticket…" : "Guardar en mis tickets"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
