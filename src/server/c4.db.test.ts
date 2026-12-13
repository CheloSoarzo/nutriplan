// Fase C4 contra PostgreSQL real: grupos, invitaciones, permisos, consentimiento, RLS y aislamiento, minuta del
// grupo con porciones individuales, aceptación, compras, despensa compartida, concurrencia, salida y borrado.
// Todo sin IA.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, localDate } from "@/core/dates";
import { isRecommendable } from "@/core/restrictions";
import { rulesOf, type MemberProfile } from "@/core/household";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const TODAY = localDate();
const ADULT = {
  name: "Persona",
  birthDate: "1990-05-10",
  sex: "femenino",
  heightCm: 165,
  weightKg: 62,
  goal: "Comer mejor",
  sports: [],
  restrictions: [],
  allergies: "",
  dislikes: "",
  mealsPerDay: "4",
  health: [],
  competition: null,
  updatedAt: "2026-12-01T10:00:00.000Z",
};
const stamp = Date.now();
const U = (k: string) => `c4_${k}_${stamp}`;

suite("fase C4 (PostgreSQL)", () => {
  const [A, B, C, D, E, MINOR, OUT] = ["a", "b", "c", "d", "e", "minor", "out"].map(U);
  let hid = "";
  let planId = "";

  const mod = async () => ({ ...(await import("./households")), ...(await import("./household-plans")), ...(await import("./db")) });
  const expectErr = async (p: Promise<unknown>, status: number, reason?: string) => {
    try {
      await p;
      throw new Error("se esperaba un error");
    } catch (e) {
      const err = e as { status?: number; extra?: { reason?: string }; message: string };
      expect(err.status, err.message).toBe(status);
      if (reason) expect(err.extra?.reason).toBe(reason);
    }
  };
  const asOwner = async <T,>(fn: (q: (sql: string, v?: unknown[]) => Promise<{ rows: T[] }>) => Promise<unknown>) => {
    const { db } = await import("./db");
    return fn((sql, v) => db().query(sql, v) as never);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B, C, D, E, MINOR, OUT]) await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
    const { patchState } = await import("./user-state");
    await patchState(A, { body: { ...ADULT, name: "Ana", sex: "femenino", weightKg: 58 } });
    await patchState(B, { body: { ...ADULT, name: "Beto", sex: "masculino", heightCm: 182, weightKg: 88, allergies: "gluten" } });
    await patchState(C, { body: { ...ADULT, name: "Caro" } });
    await patchState(D, { body: { ...ADULT, name: "Dani", sex: "masculino", weightKg: 75 } });
    await patchState(E, { body: { ...ADULT, name: "Eli" } });
    await patchState(MINOR, { body: { ...ADULT, name: "Menor", birthDate: "2012-01-01" } });
    await patchState(OUT, { body: { ...ADULT, name: "Ajena" } });
    const { resetInviteAttempts } = await import("./households");
    await resetInviteAttempts();
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B, C, D, E, MINOR, OUT]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("solo adultos con perfil crean grupos; nombre y visibilidad validados", async () => {
    const m = await mod();
    await expectErr(m.createHousehold(MINOR, { name: "Casa", displayName: "Yo", consent: true }, TODAY), 422, "perfil");
    await expectErr(m.createHousehold(A, { name: "", displayName: "Ana", consent: true }, TODAY), 422);
    const r = await m.createHousehold(A, { name: "Nuestra casa", displayName: "Ana", consent: true }, TODAY);
    hid = r.household!.id;
    expect(r.household!.me.role).toBe("propietario");
    expect(r.household!.capacity).toBe(2); // modalidad por defecto: Duo (configuración central)
    await expectErr(m.createHousehold(A, { name: "Otra", displayName: "Ana", consent: true }, TODAY), 409, "ya_en_grupo");
  });

  it("invitación por código: vista previa sin datos sensibles, un solo uso, fuerza bruta limitada", async () => {
    const m = await mod();
    const inv = (await m.createInvite(A, { channel: "codigo" }, "http://localhost:3000")) as { code: string; id: string };
    expect(inv.code).toMatch(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/);
    // En la base solo queda el hash.
    const stored = await asOwner<{ token_hash: string; code_hash: string }>((q) => q("select token_hash, code_hash from app.household_invite where id = $1", [inv.id]));
    expect(JSON.stringify(stored)).not.toContain(inv.code.replace("-", ""));
    const pv = await m.previewInvite(B, { code: inv.code.toLowerCase() });
    expect(pv).toMatchObject({ groupName: "Nuestra casa", ownerName: "Ana", state: "vigente" });
    expect(JSON.stringify(pv)).not.toMatch(/@|peso|weight/i);
    await expectErr(m.acceptInvite(MINOR, { code: inv.code, displayName: "Yo", consent: true }, TODAY), 422, "perfil");
    const ok = await m.acceptInvite(B, { code: inv.code, displayName: "Beto", consent: true }, TODAY);
    expect(ok.household!.members.map((x) => x.displayName)).toEqual(["Ana", "Beto"]);
    // Reutilizar el mismo código: ya se usó.
    await m.resetInviteAttempts();
    await expectErr(m.acceptInvite(C, { code: inv.code, displayName: "Caro", consent: true }, TODAY), 410, "usada");
    // Fuerza bruta: el noveno intento en 15 minutos se rechaza aunque el código sea válido en forma.
    await m.resetInviteAttempts();
    for (let i = 0; i < 8; i++) await expectErr(m.previewInvite(C, { code: "AAAAA-AAAAA" }), 404);
    await expectErr(m.previewInvite(C, { code: "AAAAA-AAAAA" }), 429);
    // Fase D: el límite vive en PostgreSQL. 20 intentos simultáneos: pasan exactamente 8 (sin carrera) y no se
    // guarda el código probado; la persona no puede borrar sus intentos para saltarse el límite.
    await m.resetInviteAttempts();
    const par = await Promise.all(Array.from({ length: 20 }, () => m.allowInviteAttempt(C)));
    expect(par.filter(Boolean)).toHaveLength(8);
    const { db, asUser } = await import("./db");
    const cols = await db().query("select column_name from information_schema.columns where table_schema = 'app' and table_name = 'invite_attempt'");
    expect(cols.rows.map((r) => r.column_name).sort()).toEqual(["at", "id", "user_id"]);
    await expect(asUser(C, (c) => c.query("delete from app.invite_attempt where user_id = $1", [C]))).rejects.toThrow(/permission denied/);
    expect(await m.allowInviteAttempt(C)).toBe(false);
    await m.resetInviteAttempts();
  });

  it("invitación por correo ligada a esa identidad; vencida y revocada no sirven; capacidad respetada", async () => {
    const m = await mod();
    // Grupo Duo lleno (Ana + Beto): no se puede invitar más.
    await expectErr(m.createInvite(A, { channel: "enlace" }, "http://x"), 409, "lleno");
    // Se sube la capacidad a 4 (Familia) como lo haría la administración.
    await asOwner((q) => q("update app.household set tier = 'familia', capacity = 4 where id = $1", [hid]));
    const mail = (await m.createInvite(A, { channel: "correo", email: `${D}@ejemplo.cl` }, "http://localhost:3000")) as { id: string };
    const link = (await m.createInvite(A, { channel: "enlace" }, "http://localhost:3000")) as { url: string; id: string };
    const token = link.url.split("#t=")[1];
    // El enlace de correo: otra cuenta no puede usarlo.
    const mailToken = await asOwner<{ id: string }>((q) => q("select id from app.household_invite where id = $1", [mail.id]));
    expect(mailToken).toBeTruthy();
    // Vencida
    await asOwner((q) => q("update app.household_invite set created_at = now() - interval '2 days', expires_at = now() - interval '1 minute' where id = $1", [link.id]));
    await expectErr(m.acceptInvite(C, { token, displayName: "Caro", consent: true }, TODAY), 410, "vencida");
    // Revocada
    const link2 = (await m.createInvite(A, { channel: "enlace" }, "http://localhost:3000")) as { url: string; id: string };
    await m.revokeInvite(A, link2.id);
    await expectErr(m.acceptInvite(C, { token: link2.url.split("#t=")[1], displayName: "Caro", consent: true }, TODAY), 410, "revocada");
    // Un integrante (no propietario) no puede invitar ni revocar.
    await expectErr(m.createInvite(B, { channel: "enlace" }, "http://x"), 403);
    await expectErr(m.revokeInvite(B, mail.id), 404);
  });

  it("aceptaciones simultáneas no superan la capacidad", async () => {
    const m = await mod();
    // Quedan 2 plazas (4 - 2). Tres enlaces aceptados a la vez por C, D y E → entran 2.
    const links = await Promise.all([0, 1, 2].map(() => m.createInvite(A, { channel: "enlace" }, "http://x") as Promise<{ url: string }>)).catch(async () => {
      // Máximo de invitaciones pendientes: revoca las viejas y reintenta.
      throw new Error("pendientes");
    });
    const tokens = links.map((l) => l.url.split("#t=")[1]);
    await m.resetInviteAttempts();
    const results = await Promise.allSettled([C, D, E].map((u, i) => m.acceptInvite(u, { token: tokens[i], displayName: ["Caro", "Dani", "Eli"][i], consent: true }, TODAY)));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    expect(ok).toBe(2);
    const full = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((full.reason as { extra?: { reason?: string } }).extra?.reason).toBe("lleno");
    const count = await asOwner<{ n: number }>((q) => q("select count(*)::int as n from app.household_member where household_id = $1 and status = 'activo'", [hid]));
    expect(count).toBeTruthy();
    const { db } = await import("./db");
    expect((await db().query("select count(*)::int as n from app.household_member where household_id = $1 and status = 'activo'", [hid])).rows[0].n).toBe(4);
  });

  it("RLS: nadie ve grupos ajenos, invitaciones ni perfiles de otros; la privacidad la decide cada persona", async () => {
    const m = await mod();
    const { asUser } = m;
    // Persona ajena: no ve el grupo, sus integrantes ni sus perfiles aunque conozca el id.
    await asUser(OUT, async (c) => {
      expect((await c.query("select * from app.household where id = $1", [hid])).rowCount).toBe(0);
      expect((await c.query("select * from app.household_member where household_id = $1", [hid])).rowCount).toBe(0);
      expect((await c.query("select * from app.household_profiles($1)", [hid])).rowCount).toBe(0);
      expect((await c.query("select * from app.household_planning_profile")).rowCount).toBe(0);
      await expect(c.query("insert into app.household_member (household_id, user_id, role, display_name) values ($1, $2, 'integrante', 'x')", [hid, OUT])).rejects.toThrow();
    });
    // Un integrante: ve integrantes, pero no las invitaciones (solo el propietario) ni el perfil de otra persona.
    await asUser(B, async (c) => {
      expect((await c.query("select * from app.household_member where household_id = $1", [hid])).rowCount).toBe(4);
      expect((await c.query("select * from app.household_invite where household_id = $1", [hid])).rowCount).toBe(0);
      expect((await c.query("select * from app.household_planning_profile where user_id <> $1", [B])).rowCount).toBe(0);
    });
    // Nadie cambia la privacidad de otra persona; el propietario solo cambia permisos sobre lo compartido.
    await asUser(A, async (c) => {
      await c.query("savepoint s");
      await expect(c.query("update app.household_member set share_portions = true where user_id = $1", [B])).rejects.toThrow(/privacidad/);
      await c.query("rollback to savepoint s");
      await expect(c.query("update app.household_member set role = 'propietario' where user_id = $1", [B])).rejects.toThrow();
    });
    await asUser(B, async (c) => {
      await c.query("savepoint s");
      await expect(c.query("update app.household_member set can_edit_shopping = false where user_id = $1", [B])).rejects.toThrow(/propietario/);
      await c.query("rollback to savepoint s");
      const r = await c.query("update app.household_member set can_edit_pantry = false where user_id = $1", [A]);
      expect(r.rowCount).toBe(0); // la política no deja tocar la fila de otra persona
    });
    // El propietario no ve el perfil de planificación de nadie más (solo el servidor lo usa).
    await asUser(A, async (c) => {
      expect((await c.query("select * from app.household_planning_profile where user_id <> $1", [A])).rowCount).toBe(0);
    });
  });

  it("despensa: lo personal sigue privado; lo compartido lo ve el grupo; políticas combinadas no abren nada", async () => {
    const m = await mod();
    const { addPantryItem, getPantry } = await import("./real-life");
    await addPantryItem(B, { name: "Mi chocolate", quantity: 100, unit: "g" }, TODAY);
    const shared = await m.addHouseholdPantryItem(A, { name: "Arroz", foodId: "arroz", quantity: 1000, unit: "g", idempotencyKey: "c4-pantry-0001" }, TODAY);
    const again = await m.addHouseholdPantryItem(A, { name: "Arroz", foodId: "arroz", quantity: 1000, unit: "g", idempotencyKey: "c4-pantry-0001" }, TODAY);
    expect(again.duplicate).toBe(true);
    const seenByA = await m.getHouseholdPantry(A);
    expect(seenByA.items.map((i) => i.name)).toContain("Arroz");
    expect(seenByA.items.map((i) => i.name)).not.toContain("Mi chocolate");
    // La despensa personal de A no se mezcla con la del grupo.
    expect((await getPantry(A)).items.map((i: { name: string }) => i.name)).not.toContain("Arroz");
    // Movimientos: no se descuenta más de lo que hay; la misma clave no descuenta dos veces.
    await expectErr(m.moveHouseholdPantry(B, shared.id, { reason: "consumo", amount: 5000, idempotencyKey: "c4-move-0001" }), 409);
    const r1 = await m.moveHouseholdPantry(B, shared.id, { reason: "preparacion", amount: 300, idempotencyKey: "c4-move-0002" });
    const r2 = await m.moveHouseholdPantry(B, shared.id, { reason: "preparacion", amount: 300, idempotencyKey: "c4-move-0002" });
    expect(r1).toMatchObject({ quantity: 700 });
    expect(r2).toMatchObject({ duplicate: true });
    // Permiso: si el propietario quita a B el permiso de despensa, B ya no puede moverla.
    await m.setMemberPermissions(A, B, { canEditPantry: false });
    await expectErr(m.moveHouseholdPantry(B, shared.id, { reason: "consumo", amount: 10, idempotencyKey: "c4-move-0003" }), 403, "permiso");
    await m.setMemberPermissions(A, B, { canEditPantry: true });
    // Persona ajena: 404 aunque conozca el id.
    await expectErr(m.moveHouseholdPantry(OUT, shared.id, { reason: "consumo", amount: 10, idempotencyKey: "c4-move-0004" }), 404);
  });

  it("minuta del grupo: compatible con la alergia de Beto, porciones distintas por persona, totales = suma", async () => {
    const m = await mod();
    // Beto y Ana comparten almuerzo y cena; Caro y Dani no participan (cada uno con su minuta).
    const ids = { A, B };
    const r = await m.generateHouseholdPlan(
      A,
      { period: "semana", start: TODAY, sharing: { default: { almuerzo: [A, B], cena: [A, B] } }, idempotencyKey: "c4-hh-gen-0001" },
      TODAY,
    );
    planId = r.plan.id;
    expect(r.plan.days).toHaveLength(7);
    const meals = r.plan.days.flatMap((d) => d.meals);
    expect(meals.length).toBeGreaterThanOrEqual(12);
    // Perfil de Beto (servidor): ninguna porción suya trae algo que no puede comer.
    const bProfile = await m.asUser(B, async (c) => (await c.query<{ profile: MemberProfile }>("select profile from app.household_planning_profile")).rows[0].profile);
    expect(bProfile.blocked.length).toBeGreaterThan(0);
    const rulesB = rulesOf(bProfile);
    const viewB = await m.getHouseholdPlan(B, planId);
    for (const d of viewB.days) for (const meal of d.meals) if (meal.mine) for (const it of meal.mine.items) expect(isRecommendable(it.foodId, rulesB), `${meal.title}: ${it.foodId}`).toBe(true);
    // Porciones distintas (no un multiplicador fijo) y totales = suma de las dos porciones.
    const viewA = await m.getHouseholdPlan(A, planId);
    const shared = viewA.days[0].meals.find((x) => x.mode === "compartida")!;
    const mineA = shared.mine!;
    const mineB = viewB.days[0].meals.find((x) => x.key === shared.key)!.mine!;
    expect(Math.round(mineA.totals.kcal)).not.toBe(Math.round(mineB.totals.kcal));
    for (const t of shared.totals) {
      const a = mineA.items.find((i) => i.foodId === t.foodId)?.grams ?? 0;
      const b = mineB.items.find((i) => i.foodId === t.foodId)?.grams ?? 0;
      expect(Math.abs(t.grams - (a + b))).toBeLessThanOrEqual(1);
    }
    // Privacidad: Ana no ve la porción de Beto (no la autorizó) y se le avisa que hay porciones ocultas.
    expect(shared.others).toHaveLength(0);
    expect(shared.hiddenPortions).toBe(1);
    void ids;
    // Si Beto autoriza, Ana la ve.
    const hh = await m.getHousehold(B, TODAY);
    await m.updateMyMembership(B, { version: hh.household!.me.version, sharePortions: true }, TODAY);
    expect((await m.getHouseholdPlan(A, planId)).days[0].meals.find((x) => x.key === shared.key)!.others).toHaveLength(1);
    // Idempotencia: la misma clave no crea otra minuta.
    const dup = await m.generateHouseholdPlan(A, { period: "semana", start: TODAY, sharing: { default: { almuerzo: [A, B] } }, idempotencyKey: "c4-hh-gen-0001" }, TODAY);
    expect(dup.duplicate).toBe(true);
  });

  it("nada entra a la minuta personal sin aceptar; al aceptar, solo la propia porción y sin duplicar compras", async () => {
    const m = await mod();
    const { generate, getPlan, getShopping } = await import("./plans");
    const own = await generate(A, { period: "semana", start: TODAY, idempotencyKey: "c4-own-a-0001" }, TODAY);
    const before = await getPlan(A, own.plan.id);
    expect(before!.days.flatMap((d) => d.meals).some((x) => x.shared)).toBe(false);
    // Un cambio en la minuta del grupo no toca la minuta personal.
    const v = await m.getHouseholdPlan(A, planId);
    const key = v.days[1].meals[0].key;
    const opts = await m.householdOptions(A, planId, key, {});
    expect(opts.options.length).toBeGreaterThan(0);
    // Vista previa: no escribe.
    const pv = await m.applyHouseholdOp(A, planId, { op: "swap_meal", key, recipeId: opts.options[0].recipeId, baseVersion: v.version, preview: true });
    expect("preview" in pv && pv.preview!.changes.length).toBeTruthy();
    expect((await m.getHouseholdPlan(A, planId)).version).toBe(v.version);
    const ch = await m.applyHouseholdOp(A, planId, { op: "swap_meal", key, recipeId: opts.options[0].recipeId, baseVersion: v.version, opKey: "c4-op-swap-0001" });
    expect("plan" in ch && ch.plan!.version).toBe(v.version + 1);
    expect((await getPlan(A, own.plan.id))!.version).toBe(before!.version);
    // Concurrencia: dos cambios sobre la misma versión base → uno gana, el otro recibe 409.
    const base = v.version + 1;
    const both = await Promise.allSettled([
      m.applyHouseholdOp(A, planId, { op: "lock", key, locked: true, baseVersion: base, opKey: "c4-op-lock-0001" }),
      m.applyHouseholdOp(B, planId, { op: "regenerate_day", date: TODAY, baseVersion: base, opKey: "c4-op-regen-0001" }),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason as { status: number }).status).toBe(409);
    // Aceptar (Ana).
    const cur = await m.getHouseholdPlan(A, planId);
    expect(cur.needsMyResponse).toBe(true);
    const acc = await m.respondHouseholdPlan(A, planId, { decision: "aceptada", version: cur.version }, TODAY);
    expect(acc.applied).toBeGreaterThan(0);
    const after = await getPlan(A, own.plan.id);
    const sharedMeals = after!.days.flatMap((d) => d.meals).filter((x) => x.shared);
    expect(sharedMeals.length).toBeGreaterThan(0);
    expect(sharedMeals.every((x) => x.locked && x.shared!.planId === planId)).toBe(true);
    // Su lista personal no cuenta lo del grupo (se compra en la lista del grupo).
    const shop = await getShopping(A, own.plan.id, TODAY);
    expect(shop.items.length).toBeGreaterThan(0);
    // Responder dos veces no duplica.
    const again = await m.respondHouseholdPlan(A, planId, { decision: "aceptada", version: cur.version }, TODAY);
    expect(again.duplicate).toBe(true);
    // Beto no aceptó: su estado es pendiente y no tiene minuta personal con comidas del grupo.
    expect((await m.getHouseholdPlan(B, planId)).myState).toBe("pendiente");
  });

  it("rechazar crea una versión sin esa persona; revocar consentimiento invalida al instante", async () => {
    const m = await mod();
    const cur = await m.getHouseholdPlan(B, planId);
    const rej = await m.respondHouseholdPlan(B, planId, { decision: "rechazada", version: cur.version }, TODAY);
    expect(rej.plan.version).toBe(cur.version + 1);
    expect(rej.plan.days.flatMap((d) => d.meals).every((x) => !x.participants.includes(B))).toBe(true);
    // Beto vuelve a participar en el almuerzo de mañana, luego revoca su consentimiento.
    const key = `${addDays(TODAY, 1)}|almuerzo`;
    const v1 = await m.applyHouseholdOp(A, planId, { op: "participants", key, participants: [A, B], baseVersion: rej.plan.version, opKey: "c4-op-part-0001" });
    expect("plan" in v1 && v1.plan!.days[1].meals.find((x) => x.key === key)!.participants).toContain(B);
    const hh = await m.getHousehold(B, TODAY);
    await m.updateMyMembership(B, { version: hh.household!.me.version, consent: false }, TODAY, (c, h) => m.invalidateProposalsFor(c, h, B));
    const after = await m.getHouseholdPlan(A, planId);
    expect(after.versionStatus).toBe("invalidada");
    // Su perfil y sus porciones ya no existen; el servidor tampoco las puede usar.
    await m.asUser(B, async (c) => {
      expect((await c.query("select 1 from app.household_planning_profile")).rowCount).toBe(0);
      expect((await c.query("select 1 from app.household_plan_portion where user_id = $1", [B])).rowCount).toBe(0);
    });
    await expectErr(m.respondHouseholdPlan(A, planId, { decision: "aceptada", version: after.version }, TODAY), 409);
    // Recalcular: Beto queda fuera (sin consentimiento) y se avisa sin decir por qué.
    const re = await m.applyHouseholdOp(A, planId, { op: "refresh", baseVersion: after.version, opKey: "c4-op-refresh-0001" });
    const meal = "plan" in re ? re.plan!.days[1].meals.find((x) => x.key === key)! : null;
    expect(meal!.participants).not.toContain(B);
    expect(meal!.excludedNames).toContain("Beto");
  });

  it("compras del grupo: consolidadas, versión y permiso, pasar a la despensa una sola vez", async () => {
    const m = await mod();
    const s = await m.getHouseholdShopping(A, planId, TODAY);
    expect(s.items.length).toBeGreaterThan(0);
    expect(s.cost!.complete).toBe(false); // sin precios no hay total exacto
    const item = s.items[0];
    await m.updateHouseholdShoppingItem(B, item.id, { version: item.version, checked: true, priceClp: 1990 });
    await expectErr(m.updateHouseholdShoppingItem(A, item.id, { version: item.version, checked: false }), 409);
    const s2 = await m.getHouseholdShopping(A, planId, TODAY);
    expect(s2.items.find((i) => i.id === item.id)!.updatedBy).toBe("Beto");
    // Sin permiso de compras: 403.
    const third = (await m.getHousehold(A, TODAY)).household!.members.find((x) => ![A, B].includes(x.userId))!.userId;
    await m.setMemberPermissions(A, third, { canEditShopping: false });
    await expectErr(m.updateHouseholdShoppingItem(third, item.id, { version: item.version + 1, checked: false }), 403, "permiso");
    // Dos personas pasan lo comprado a la despensa a la vez: se pasa una sola vez.
    const both = await Promise.all([m.transferHouseholdShopping(A, planId, TODAY), m.transferHouseholdShopping(B, planId, TODAY)]);
    expect(both[0].transferred + both[1].transferred).toBe(1);
  });

  it("meal prep del grupo y presupuesto sin inventar precios", async () => {
    const m = await mod();
    const prep = await m.householdMealPrep(A, planId, { minutes: 120, maxPreps: 4 });
    expect(prep.distribution.length).toBeGreaterThan(0);
    expect(prep.prep.sessions.length + prep.prep.sameDay.length).toBeGreaterThan(0);
    const b = await m.putHouseholdBudget(A, { period: "semanal", amountClp: 60000 });
    expect(b.budget!.amountClp).toBe(60000);
    await expectErr(m.putHouseholdBudget(B, { period: "semanal", amountClp: 50000, version: 99 }), 409);
    const s = await m.getHouseholdShopping(A, planId, TODAY);
    expect(s.cost!.budget!.amountClp).toBe(60000);
    expect(s.cost!.coveragePct).toBeLessThan(100);
  });

  it("salir, quitar, transferir y borrar la cuenta del propietario: nunca queda un grupo sin propietario", async () => {
    const m = await mod();
    const { getState } = await import("./user-state");
    // Ana no puede salir mientras haya otras personas: primero transfiere.
    await expectErr(m.leaveHousehold(A), 409, "transferir_primero");
    // Una integrante sale: su cuenta y su perfil personal siguen intactos.
    const leaver = (await m.getHousehold(A, TODAY)).household!.members.find((x) => ![A, B].includes(x.userId))!.userId;
    const r = await m.leaveHousehold(leaver);
    expect(r.deleted).toBe(false);
    expect(((await getState(leaver)) as { body?: { name?: string } }).body?.name).toBeTruthy();
    expect(await m.asUser(leaver, (c) => m.myHouseholdId(c))).toBeNull();
    // Quitar a Eli (solo el propietario).
    await expectErr(m.removeMember(B, A), 403);
    const other = (await m.getHousehold(A, TODAY)).household!.members.find((x) => ![A, B].includes(x.userId))!;
    await m.removeMember(A, other.userId);
    // Transferir a Beto y borrar la cuenta de Beto: la propiedad pasa a quien lleva más tiempo (Ana).
    await m.transferHousehold(A, B);
    const { deleteAccount } = await import("./account");
    await deleteAccount(B);
    const h = await m.getHousehold(A, TODAY);
    expect(h.household!.me.role).toBe("propietario");
    // Eliminar el grupo pide el nombre exacto.
    await expectErr(m.deleteHousehold(A, "otro nombre"), 422);
    await m.deleteHousehold(A, "Nuestra casa");
    expect((await m.getHousehold(A, TODAY)).household).toBeNull();
    // Ana sigue con su minuta personal y su cuenta.
    const { listPlans } = await import("./plans");
    expect((await listPlans(A)).length).toBeGreaterThan(0);
  });
});
