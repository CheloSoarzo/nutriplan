// Rutas de Better Auth (/api/auth/*): inicio con Google, enlace mágico, sesión y cierre de sesión.
import { getAuth } from "@/server/auth";

const handle = (request: Request) => getAuth().handler(request);
export const GET = handle;
export const POST = handle;
