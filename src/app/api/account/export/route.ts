// GET /api/account/export — descarga en JSON de todos los datos de la cuenta de la sesión.
// No exige cuenta habilitada: acceder a los propios datos es un derecho aunque la cuenta esté pausada.
import { currentUser } from "@/server/auth";
import { exportAccount } from "@/server/account";
import { unauthorized } from "@/server/session";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const data = await exportAccount(user.id);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="eat4fun-mis-datos-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store, private",
    },
  });
}
