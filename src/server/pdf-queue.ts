// Cola de generación de PDF (fase E3). Generar un PDF ocupa la CPU del proceso (pdfkit es síncrono por tramos): con
// 50 descargas a la vez la prueba de carga llegó a 14 s por PDF y a errores al pedir conexiones a la base, porque el
// proceso no atendía nada más. Se generan pocos a la vez y el resto espera su turno; si la fila es muy larga, se
// responde «ocupado» en vez de colgar el servidor.
const MAX = Math.max(1, Number(process.env.PDF_CONCURRENCY) || 2);
const QUEUE = Math.max(1, Number(process.env.PDF_QUEUE) || 60);

let running = 0;
const waiting: (() => void)[] = [];

export class PdfBusy extends Error {
  constructor() {
    super("Hay muchas descargas en curso. Intenta de nuevo en un momento.");
  }
}

export async function withPdfSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX) {
    if (waiting.length >= QUEUE) throw new PdfBusy();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else running++;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** Para pruebas. */
export const pdfQueueState = () => ({ running, waiting: waiting.length });

/** Toma un turno y devuelve cómo liberarlo (para rutas que preparan datos y PDF dentro del mismo turno). */
export async function acquirePdfSlot(): Promise<() => void> {
  if (running >= MAX) {
    if (waiting.length >= QUEUE) throw new PdfBusy();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else running++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const next = waiting.shift();
    if (next) next();
    else running--;
  };
}
