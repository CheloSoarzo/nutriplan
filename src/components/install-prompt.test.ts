import { describe, expect, it } from "vitest";
import { detectPlatform, shouldOffer } from "./install-prompt";

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
const IPHONE_IG = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";

describe("invitación a instalar", () => {
  it("detecta la plataforma, incluido el navegador dentro de otras apps y el iPad con escritorio", () => {
    expect(detectPlatform(IPHONE_SAFARI)).toBe("ios-safari");
    expect(detectPlatform(IPHONE_CHROME)).toBe("ios-otro");
    expect(detectPlatform(IPHONE_IG)).toBe("ios-app");
    expect(detectPlatform(ANDROID)).toBe("android");
    expect(detectPlatform(DESKTOP)).toBe("otro");
    expect(detectPlatform(DESKTOP, true)).toBe("ios-safari");
  });
  it("no insiste: primera visita sí; luego solo tras 30 días y como máximo 2 veces; nunca instalada ni en escritorio", () => {
    const now = Date.UTC(2026, 11, 14);
    expect(shouldOffer({ times: 0, last: 0 }, now, "android", false)).toBe(true);
    expect(shouldOffer({ times: 0, last: 0 }, now, "otro", false)).toBe(false);
    expect(shouldOffer({ times: 0, last: 0 }, now, "ios-safari", true)).toBe(false);
    expect(shouldOffer({ times: 1, last: now - 5 * 86_400_000 }, now, "android", false)).toBe(false);
    expect(shouldOffer({ times: 1, last: now - 31 * 86_400_000 }, now, "android", false)).toBe(true);
    expect(shouldOffer({ times: 2, last: 0 }, now, "android", false)).toBe(false);
    expect(shouldOffer({ times: 0, last: 0, never: true }, now, "android", false)).toBe(false);
    expect(shouldOffer({ times: 0, last: 0, installed: true }, now, "android", false)).toBe(false);
  });
});
