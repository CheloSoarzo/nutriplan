import { headers } from "next/headers";
import { currentUser, isAdmin } from "@/server/auth";
import { AjustesClient } from "./ajustes-client";

// Pantalla 14 — Configuración. Los accesos de administración solo se muestran a quien los puede abrir.
export default async function Ajustes() {
  const user = await currentUser(await headers());
  return <AjustesClient admin={isAdmin(user)} />;
}
