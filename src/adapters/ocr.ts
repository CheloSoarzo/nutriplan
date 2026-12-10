// OCR local en el navegador (tesseract.js, Apache-2.0). Los archivos se sirven desde /ocr (ver scripts/copy-ocr-assets.mjs):
// no se usa ningún CDN ni servicio externo, así que la foto del informe no sale del teléfono.

export type OcrProgress = (pct: number) => void;

/** Escala la imagen al doble y la pasa a escala de grises: el OCR lee mucho mejor los decimales chicos. */
async function prepare(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(2, 2400 / Math.max(bmp.width, bmp.height)) || 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "grayscale(1)";
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo preparar la imagen"))), "image/png"));
}

export async function readImageText(file: Blob, onProgress?: OcrProgress): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("spa", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr/lang",
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(Math.round(m.progress * 100));
    },
  });
  try {
    const { data } = await worker.recognize(await prepare(file));
    return data.text;
  } finally {
    await worker.terminate();
  }
}
