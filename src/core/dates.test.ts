import { describe, expect, it } from "vitest";
import { addDays, appTimeZone, daysBetween, isIsoDate, localDate } from "./dates";

describe("fechas locales (America/Santiago)", () => {
  it("medianoche: el día cambia a las 00:00 de Chile, no a las 00:00 UTC", () => {
    // Diciembre: horario de verano (UTC-3).
    expect(localDate(new Date("2026-12-13T02:59:00Z"))).toBe("2026-12-12");
    expect(localDate(new Date("2026-12-13T03:00:00Z"))).toBe("2026-12-13");
  });
  it("cambio de hora de septiembre (00:00 → 01:00) no salta ni repite días", () => {
    expect(localDate(new Date("2026-09-06T03:59:00Z"))).toBe("2026-09-05");
    expect(localDate(new Date("2026-09-06T04:00:00Z"))).toBe("2026-09-06");
  });
  it("cambio de hora de abril (la medianoche ocurre dos veces)", () => {
    expect(localDate(new Date("2026-04-05T02:30:00Z"))).toBe("2026-04-04");
    expect(localDate(new Date("2026-04-05T03:30:00Z"))).toBe("2026-04-04");
    expect(localDate(new Date("2026-04-05T04:00:00Z"))).toBe("2026-04-05");
  });
  it("sumar días es de calendario (inmune al horario de verano)", () => {
    expect(addDays("2026-09-05", 1)).toBe("2026-09-06");
    expect(addDays("2026-04-05", -1)).toBe("2026-04-04");
    expect(daysBetween("2026-09-01", "2026-09-30")).toBe(29);
  });
  it("fechas inválidas y zona configurable con respaldo seguro", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(appTimeZone("Zona/Inventada")).toBe("America/Santiago");
    expect(appTimeZone("America/Lima")).toBe("America/Lima");
    expect(localDate(new Date("2026-12-13T04:30:00Z"), "America/Lima")).toBe("2026-12-12");
  });
});
