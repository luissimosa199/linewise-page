// Upload images and multi-page PDFs as unified documents. Bound both compressed input and expanded data.
const bytes = 32 * 1024 * 1024;
const maxFiles = 20;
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
        if (files.length >= maxFiles) throw invalid();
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

export async function expandFiles(input: File[]): Promise<File[]> {
  if (input.length > maxFiles || input.reduce((sum, file) => sum + file.size, 0) > bytes) throw invalid();
  const documents: File[] = [];
  for (const source of input) {
    const batch = /\.zip$/i.test(source.name) ? await extractArchive(source) : [source];
    for (const file of batch) {
      if (documents.length >= maxFiles) throw invalid();
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        // Keep PDFs unified as a single multi-page document; the worker extracts all pages together.
        documents.push(
          file.type === "application/pdf"
            ? file
            : new File([file], file.name, { type: "application/pdf" }),
        );
      } else if (file.type.startsWith("image/")) {
        documents.push(file);
      } else {
        throw invalid();
      }
    }
  }
  return documents;
}
