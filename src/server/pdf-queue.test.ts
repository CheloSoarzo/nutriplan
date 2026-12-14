import { describe, expect, it } from "vitest";
import { PdfBusy, pdfQueueState, withPdfSlot } from "./pdf-queue";

describe("cola de PDF (fase E3)", () => {
  it("no genera más de 2 a la vez, atiende a todos en orden y libera al terminar o fallar", async () => {
    let now = 0;
    let peak = 0;
    const job = (fail = false) =>
      withPdfSlot(async () => {
        now++;
        peak = Math.max(peak, now);
        await new Promise((r) => setTimeout(r, 5));
        now--;
        if (fail) throw new Error("x");
        return 1;
      });
    const out = await Promise.allSettled([job(), job(true), job(), job(), job(true), job()]);
    expect(peak).toBe(2);
    expect(out.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    expect(pdfQueueState()).toEqual({ running: 0, waiting: 0 });
  });

  it("con la fila llena responde «ocupado» en vez de esperar sin fin", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const jobs = Array.from({ length: 62 }, () => withPdfSlot(() => gate));
    const extra = withPdfSlot(async () => 1);
    await expect(extra).rejects.toBeInstanceOf(PdfBusy);
    release();
    await Promise.all(jobs);
    expect(pdfQueueState()).toEqual({ running: 0, waiting: 0 });
  });
});
