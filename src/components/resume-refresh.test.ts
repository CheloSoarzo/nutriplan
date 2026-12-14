import { describe, expect, it } from "vitest";
import { shouldRefresh } from "./resume-refresh";

describe("recargar al volver", () => {
  it("recarga si cambió el día en Chile o si pasó mucho tiempo; no por una pausa corta", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    expect(shouldRefresh("2026-12-13", now.getTime() - 60_000, now)).toBe(true);
    expect(shouldRefresh("2026-12-14", now.getTime() - 60_000, now)).toBe(false);
    expect(shouldRefresh("2026-12-14", now.getTime() - 5 * 3600_000, now)).toBe(true);
    expect(shouldRefresh("2026-12-14", null, now)).toBe(false);
  });
});
