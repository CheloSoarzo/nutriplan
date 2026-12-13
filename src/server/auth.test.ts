import { describe, expect, it } from "vitest";
import { isAdmin, signupAllowed } from "./auth";

describe("signupAllowed (prueba cerrada)", () => {
  it("sin lista, el registro queda abierto", () => {
    expect(signupAllowed("cualquiera@ejemplo.cl", {})).toBe(true);
  });
  it("con lista, solo entran esos correos (sin importar mayúsculas)", () => {
    const env = { ALLOWED_EMAILS: "ana@ejemplo.cl, Beto@Ejemplo.cl" };
    expect(signupAllowed("ANA@ejemplo.cl", env)).toBe(true);
    expect(signupAllowed("beto@ejemplo.cl", env)).toBe(true);
    expect(signupAllowed("otro@ejemplo.cl", env)).toBe(false);
  });
  it("acepta dominios y siempre deja entrar a los administradores", () => {
    const env = { ALLOWED_EMAILS: "@equipo.cl", ADMIN_EMAILS: "jefa@otro.cl" };
    expect(signupAllowed("x@equipo.cl", env)).toBe(true);
    expect(signupAllowed("jefa@otro.cl", env)).toBe(true);
    expect(signupAllowed("x@equipo.cl.falso.com", env)).toBe(false);
  });
});

describe("isAdmin", () => {
  it("solo correos completos: un dominio, aunque sea propio, ya no da administración (fase E)", () => {
    const env = { ADMIN_EMAILS: "@eat4fun.cl, Chelo@eat4fun.cl, eat4fun.cl, mal@" };
    expect(isAdmin({ id: "1", email: "hola@eat4fun.cl", name: "" }, env)).toBe(false);
    expect(isAdmin({ id: "2", email: "chelo@EAT4FUN.cl ", name: "" }, env)).toBe(true);
    expect(isAdmin({ id: "3", email: "hola@otro.cl", name: "" }, env)).toBe(false);
    expect(isAdmin(null, env)).toBe(false);
  });
  it("un dominio de correo público nunca da administración (fase E1)", () => {
    const env = { ADMIN_EMAILS: "@gmail.com, jefa@gmail.com" };
    expect(isAdmin({ id: "1", email: "cualquiera@gmail.com", name: "" }, env)).toBe(false);
    expect(isAdmin({ id: "2", email: "jefa@gmail.com", name: "" }, env)).toBe(true);
  });
});
