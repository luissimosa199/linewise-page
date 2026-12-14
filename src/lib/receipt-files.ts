// The upload service accepts one image per job. Bound both compressed input and expanded data.
const bytes = 32 * 1024 * 1024;
const maxImages = 20;
const invalid = () => new Error("INVALID_BATCH");

async function extractArchive(file: File) {
  const { Unzip, UnzipInflate } = await import("fflate");
  let remaining = bytes;
  let entries = 0;
  const files: File[] = [];
  const archive = new Unzip((entry) => {
    if (++entries > 100) throw invalid();
    if (!/\.(jpe?g|png|webp|pdf)$/i.test(entry.name) || entry.name.startsWith("__MACOSX/")) return;
    if ((entry.originalSize ?? 0) > remaining) throw invalid();
    const parts: BlobPart[] = [];
    entry.ondata = (error, chunk, final) => {
      if (error || (remaining -= chunk.length) < 0) throw invalid();
      parts.push(new Uint8Array(chunk));
      if (final) {
        if (files.length >= maxImages) throw invalid();
        const name = entry.name.split("/").pop()!;
        const ext = name.split(".").pop()!.toLowerCase();
        const type = ext === "pdf" ? "application/pdf" : "image/" + (ext === "jpg" ? "jpeg" : ext);
        files.push(new File(parts, name, { type }));
      }
    };
    entry.start();
  });
  archive.register(UnzipInflate);
  const input = new Uint8Array(await file.arrayBuffer());
  for (let i = 0; i < input.length; i += 8192) {
    archive.push(input.subarray(i, i + 8192), i + 8192 >= input.length);
  }
  if (!files.length) throw invalid();
  return files;
}

async function renderPages(file: File, available: number) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
  const task = pdf.getDocument({ data: await file.arrayBuffer(), maxImageSize: 32000000 });
  const pages: File[] = [];
  try {
    const documentPdf = await task.promise;
    if (documentPdf.numPages > available) throw invalid();
    const canvas = document.createElement("canvas");
    for (let n = 1; n <= documentPdf.numPages; n++) {
      const page = await documentPdf.getPage(n);
      const box = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 2200 / Math.max(box.width, box.height) });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw invalid();
      pages.push(new File([blob], file.name + "-" + n + ".jpg", { type: blob.type }));
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

export async function expandFiles(input: File[]): Promise<File[]> {
  if (input.length > maxImages || input.reduce((sum, file) => sum + file.size, 0) > bytes) throw invalid();
  const photos: File[] = [];
  for (const source of input) {
    const batch = /\.zip$/i.test(source.name) ? await extractArchive(source) : [source];
    for (const file of batch) {
      if (photos.length >= maxImages) throw invalid();
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        photos.push(...(await renderPages(file, maxImages - photos.length)));
      } else if (file.type.startsWith("image/")) photos.push(file);
      else throw invalid();
    }
  }
  return photos;
}
