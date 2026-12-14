import { describe, expect, it } from "vitest";
import { maintenanceBlocks } from "./proxy";

describe("modo mantenimiento", () => {
  it("bloquea solo escrituras y solo con E4F_MAINTENANCE=1", () => {
    const on = { E4F_MAINTENANCE: "1" };
    for (const m of ["POST", "PUT", "PATCH", "DELETE", "post"]) expect(maintenanceBlocks(m, on)).toBe(true);
    for (const m of ["GET", "HEAD", "OPTIONS"]) expect(maintenanceBlocks(m, on)).toBe(false);
    expect(maintenanceBlocks("POST", {})).toBe(false);
    expect(maintenanceBlocks("POST", { E4F_MAINTENANCE: "0" })).toBe(false);
  });
});
