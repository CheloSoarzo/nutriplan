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
