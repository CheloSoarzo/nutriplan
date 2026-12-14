import { describe, expect, it, vi } from "vitest";
import { magicLinkMessage, sendWithResend } from "./mail";

describe("correo con Resend", () => {
  it("envía el enlace a la API de Resend", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    await sendWithResend(
      "a@b.cl",
      "https://eat4fun.cl/api/auth/magic-link/verify?token=x",
      { RESEND_API_KEY: "re_test", MAIL_FROM: "eat4fun <hola@eat4fun.cl>" },
      fetchImpl as unknown as typeof fetch,
    );
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    const body = JSON.parse(String(init.body));
    expect(body.to).toEqual(["a@b.cl"]);
    expect(body.from).toBe("eat4fun <hola@eat4fun.cl>");
    expect(body.text).toContain("token=x");
  });

  it("falla sin clave o remitente", async () => {
    await expect(sendWithResend("a@b.cl", "https://x", {}, vi.fn() as unknown as typeof fetch)).rejects.toThrow(
      /RESEND_API_KEY/,
    );
  });

  it("falla si Resend responde error, sin incluir el enlace", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 403 }));
    await expect(
      sendWithResend("a@b.cl", "https://secreto", { RESEND_API_KEY: "k", MAIL_FROM: "f" }, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("Resend respondió 403");
  });

  it("escapa el enlace en el HTML", () => {
    expect(magicLinkMessage('https://x/?a="b"').html).toContain("&quot;b&quot;");
  });
});

import { parseFrom, sendWithBrevo } from "./mail";

describe("correo con Brevo", () => {
  it("envía el enlace a la API de Brevo", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 201 }));
    await sendWithBrevo(
      "a@b.cl",
      "https://eat4fun.cl/api/auth/magic-link/verify?token=y",
      { BREVO_API_KEY: "xkeysib-test", MAIL_FROM: "eat4fun <hola@eat4fun.cl>" },
      fetchImpl as unknown as typeof fetch,
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("xkeysib-test");
    const body = JSON.parse(String(init.body));
    expect(body.sender).toEqual({ name: "eat4fun", email: "hola@eat4fun.cl" });
    expect(body.to).toEqual([{ email: "a@b.cl" }]);
    expect(body.textContent).toContain("token=y");
  });

  it("falla si Brevo responde error o falta la clave", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 401 }));
    await expect(
      sendWithBrevo("a@b.cl", "https://x", { BREVO_API_KEY: "k", MAIL_FROM: "f@x.cl" }, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("Brevo respondió 401");
    await expect(sendWithBrevo("a@b.cl", "https://x", {}, fetchImpl as unknown as typeof fetch)).rejects.toThrow(/BREVO_API_KEY/);
  });

  it("separa nombre y correo del remitente", () => {
    expect(parseFrom("hola@eat4fun.cl")).toEqual({ name: undefined, email: "hola@eat4fun.cl" });
  });
});

describe("buzón de desarrollo (corrección fase B)", () => {
  it("/dev/correos nunca existe en producción, sea cual sea MAIL_MODE", async () => {
    const { devMailPageAllowed } = await import("./mail");
    for (const MAIL_MODE of ["local", "brevo", undefined])
      expect(devMailPageAllowed({ NODE_ENV: "production", MAIL_MODE, BETTER_AUTH_URL: "http://localhost:3000" })).toBe(false);
    expect(devMailPageAllowed({ NODE_ENV: "development" })).toBe(true);
  });
});
