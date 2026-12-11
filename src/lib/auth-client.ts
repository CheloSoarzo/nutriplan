"use client";
// Cliente de Better Auth para el teléfono: inicio con Google, enlace mágico y sesión. No maneja claves.
import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({ plugins: [magicLinkClient()] });
