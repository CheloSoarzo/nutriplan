# eat4fun — Matriz de hallazgos y riesgos (fase E, 1.0.0-rc.1)

Fecha: 13/12/2026 · Rama `claude/project-thread-rnp1ff` · PR 9 · Commits E1: `d9a1631`, `0e430f6`, `6ad6441`; E2: `603d55f`, `3f59d74`, `4441da9`; E3: `0becf67`, `2c66601`.
Regla aplicada: **un hallazgo solo figura como «Corregido» si hay código y una prueba automática que lo cubre**.
«Corregido» significa corregido **en la rama** (no desplegado). El resultado de la auditoría de solo lectura del servidor
(13/12/2026) **no se incluye en este repositorio público**: está en el informe privado del propietario, fuera de GitHub.

Leyenda de estado: **Corregido** (código + prueba) · **Parcial** (mitigado, queda riesgo) · **Abierto** · **No verificado**
(depende de producción o de una persona) · **Aceptado** (riesgo conocido, bajo, documentado).
Bloqueo = bloquea el lanzamiento comercial (no la beta cerrada, salvo que se indique).

## 1. Hallazgos originales de seguridad (auditoría 0.6.0: SEG-01…25, INF-1…8)

| Id | Hallazgo original | Gravedad | Estado | Evidencia de corrección | Prueba de regresión | Riesgo residual | Responsable | Bloqueo |
|---|---|---|---|---|---|---|---|---|
| SEG-01 | Alergias y restricciones no se aplicaban | Crítico | Corregido | `src/core/restrictions.ts` (bloqueo duro, desconocido ≠ compatible); motor de minutas y compras filtran | `restrictions.test.ts` (celíaco, vegano, frutos secos, lácteos+huevo, «sin alternativa no inventa»); E2E «alergias y restricciones: el plan, las alternativas y las compras las respetan»; `c4.db.test` alergia en minuta del grupo | Clasificación de alérgenos propia, sin revisión profesional; no se garantizan trazas | Nutricionista (revisión) | Sí, hasta revisión nutricional |
| SEG-02 | Datos de salud sin consentimiento persistido | Alto | Corregido | `app.consent` (migración 008), `src/server/consent.ts`, onboarding obligatorio | `privacy.db.test` «el consentimiento queda con versión y fecha…»; E2E onboarding obligatorio | Texto legal preliminar | Abogado/a | Sí (revisión legal) |
| SEG-03 | Sin eliminación ni exportación de cuenta | Alto | Corregido | `src/server/account.ts`, `/api/account`, `/api/account/export` | `privacy.db.test` exportar/eliminar; `meals.db.test` exportación con diario; `c4.db.test` borrado de propietario; E2E «exportar los datos y eliminar la cuenta» | Respaldos guardan datos borrados hasta rotar (14 días, informado) | Claude | No |
| SEG-04 | `AI_DATA_MODE` inseguro por defecto | Alto | Corregido (código) / No verificado (servidor) | `src/ai/orchestrator.ts`: en producción siempre «reales» y exige `AI_VERIFIED_PROVIDERS` + consentimiento | `ai.test` «con datos ficticios se usa el proveedor externo; con datos reales, solo si está verificado» | Valor de `AI_VERIFIED_PROVIDERS` en el servidor sin revisar | Chelo + Claude (E2) | Sí |
| SEG-05 | Privacidad inexacta sobre la IA | Alto | Corregido | `src/app/privacidad/page.tsx` describe lo que recibe Gemini | E2E pantallas públicas; `ai.test` «el prompt lleva el contexto mínimo… sin anamnesis» | Texto sin revisión legal | Abogado/a | Sí (revisión legal) |
| SEG-06 | Respaldos solo en el mismo servidor, sin restauración probada | Alto | Parcial | `scripts/backup-db.sh` (cifrado AES-256, sha256), `scripts/restore-check.sh` | Restauración local probada en fase A; restauración completa aislada: **E2** | Sin copia externa; respaldo real del servidor no verificado | Chelo (aprobar R2) + Claude | Sí |
| SEG-07 | Escrituras perdidas al cerrar o recargar | Alto | Corregido | `prototype-provider.tsx` envía lo pendiente en `pagehide`/`visibilitychange`; datos críticos en PostgreSQL con versión | E2E de guardado; `meals.db.test` concurrencia e idempotencia | — | Claude | No |
| SEG-08 | Presupuesto de IA dependía de superusuario | Alto | Corregido (código) / No verificado (servidor) | Migración 007 (política del dueño), reservas atómicas `ai_reservation` (014) con `pg_advisory_xact_lock` | `meals.db.test` «solicitudes simultáneas no pasan juntas el tope del mes; un reinicio no lo borra» | Dueño real de las tablas en producción sin verificar | Claude (E2) | Sí |
| SEG-09 | Dashboard sin perfil ni consentimiento | Medio | Corregido | `src/server/onboarding.ts`, `requireUserPage` | E2E «onboarding obligatorio: cuenta nueva no ve Hoy sin perfil, consentimiento y trato» | — | Claude | No |
| SEG-10 | Sin protección para menores, embarazo, bajo peso, TCA | Medio | Corregido | `src/core/targets.ts` (`sanitizeBody` en servidor, bloqueo de déficit) | E2E «el servidor rechaza un perfil de menor de edad aunque el teléfono lo mande»; `meals.db.test` «plan bloqueado por salud» | Reglas sin validación clínica | Nutricionista | Sí (revisión nutricional) |
| SEG-11 | Tokens OAuth en texto plano | Medio | Parcial | `encryptOAuthTokens: true` y tokens no usados se descartan (`src/server/auth.ts`) | `auth.test` | Tokens antiguos siguen en la base de producción hasta ejecutar el SQL de `docs/operacion/respaldos.md` §7 (no autorizado) | Chelo (autorizar SQL) | No (sí antes de datos reales masivos) |
| SEG-12 | Sin cabeceras de seguridad | Medio | **Corregido en E1** | `next.config.ts`: CSP completa (`default-src 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, `object-src 'none'`…), HSTS, XFO, nosniff, Referrer y Permissions-Policy | E2E nuevo `csp.spec.ts` (15 pantallas sin violaciones) + flujo OCR local con CSP | CSP sin nonces (`'unsafe-inline'` para scripts de Next); Cloudflare no verificado | Claude | No |
| SEG-13 | Límites de uso en memoria | Medio | Parcial | Presupuesto mensual y reservas en PostgreSQL; límite diario se rehidrata desde la base; intentos de invitación en PostgreSQL (022) | `meals.db.test`, `c4.db.test` fuerza bruta | Límite por minuto y el de Better Auth siguen en memoria (un solo servidor hoy) | Claude | No |
| SEG-14 | El servidor confiaba en el snapshot del cliente | Medio | Corregido | `src/server/snapshot.ts` arma el contexto desde la base | `meals.db.test` «el contexto sale de la base: el teléfono no puede cambiar el balance» | — | Claude | No |
| SEG-15 | Validación débil de `user_state` | Medio | Parcial | `cleanState` (claves permitidas, tipos, 256 KB) + `sanitizeBody` en el servidor para el perfil; diario, agua y objetivos salieron a tablas con esquema | E2E perfil de menor rechazado | El resto de claves (entrenamientos, mediciones) sin esquema interno: solo afectan a la propia persona | Claude | No |
| SEG-16 | Sin retención automática | Medio | **Corregido en E1** (procedimiento) | `db/ops/retencion.sql` + `npm run db:retencion` (sesiones, verificaciones, intentos, reservas, invitaciones terminadas > 30 d, eventos y uso IA > 400 d) | `retention.db.test.ts` (PG16 y PG17): borra lo vencido, conserva lo vigente y la cuenta | Falta programarlo en el servidor (cron, E2); plazos preliminares | Chelo (plazos) + abogado/a | No |
| SEG-17 | Operación dependiente de una persona y un equipo | Medio | Parcial | CI en GitHub Actions (PG16/17, E2E, navegadores) y plan de staging (E2) | CI verde en `4441da9` | Llave SSH sin passphrase en un Mac (no verificado) | Chelo + Claude (E2) | Sí |
| SEG-18 | Sin monitoreo ni alertas | Medio | Parcial | `/api/health` (E2) + plan de monitoreo (E3) | `csp.spec` salud | Sin configurar en el servidor | Claude (E2) | Sí |
| SEG-19 | CSRF en API propias | Bajo | Corregido (**E1 completa 2 rutas**) | `foreignOrigin` en `guard` y en rutas directas; E1 agrega `DELETE /api/assistant-data` y `POST /api/pagos/checkout` | E2E «otro sitio no puede cambiar datos con la sesión de la persona» | Sin Origin se acepta (cookie SameSite=Lax) | Claude | No |
| SEG-20 | Mensaje automático por URL | Bajo | Corregido | `asistente/chat.tsx` rellena sin enviar | E2E «un enlace con ?q= deja el texto escrito pero no lo envía solo» | — | Claude | No |
| SEG-21 | APIs sin revisar habilitación | Bajo | Corregido | `/api/state` PATCH con `guard(…, { access: true })`; lectura, exportación y borrado siguen permitidos a propósito (derechos) | `server.test` «una cuenta sin habilitar recibe 403 y no gasta IA» (chat y, desde E1, `PATCH /api/state`) | — | Claude | No |
| SEG-22 | Panel demo `/org/templo-m` accesible | Bajo | Corregido | `src/app/org/layout.tsx`: `notFound()` salvo `E4F_DEMO_FEATURES` o administración | E2E nuevo (E1) «el panel de demostración /org no se abre sin administración» (404) | — | Claude | No |
| SEG-23 | Inyección persistente por memoria | Bajo | Parcial | Memoria delimitada como datos (`src/ai/prompt.ts`), 140 caracteres, contenido clínico filtrado; herramientas sin efectos fuera de la cuenta y con confirmación | `ai.test` | Un modelo puede seguir instrucciones de la memoria propia; Gemini real no validado | Claude (protocolo E3) | No |
| SEG-24 | «Adulto» confirmado por defecto | Bajo | Corregido | `adultConfirmed: false` (`src/core/personality.ts:239`) | `personality.test` | — | Claude | No |
| SEG-25 | Página `/dev/correos` | Bajo | Corregido | `src/server/mail.ts`: además exige `NODE_ENV !== "production"` | `mail.test` | — | Claude | No |
| INF-1 | Aislamiento entre usuarios (RLS FORCE) | Info | Vigente y ampliado | RLS en todas las tablas nuevas (010–022) | `c4.db.test` «RLS: nadie ve grupos ajenos…», `meals.db.test` aislamiento, `c2.db.test` aislamiento | Rol real de producción sin verificar | Claude (E2) | Sí (verificar) |
| INF-2 | Inyección SQL | Info | Vigente | Solo consultas parametrizadas (revisión E1 de 64 rutas) | Pruebas de BD | — | Claude | No |
| INF-3 | XSS | Info | Vigente + CSP | Un solo script estático; CSP E1 | `csp.spec.ts` | — | Claude | No |
| INF-4 | Secretos | Info | Vigente | Sin `NEXT_PUBLIC_*` con secretos | — | Rotación de clave Gemini antigua sin verificar | Chelo | No |
| INF-5 | Subida de archivos | Info | Vigente | Fotos validadas y descartadas; OCR en el navegador | E2E foto y OCR | — | Claude | No |
| INF-6 | Pagos (webhook) | Info | Vigente + **E1 + E3** | HMAC, monto, idempotencia; E1: checkout exige `salesEnabled` o `MP_SANDBOX=1`; E3: con `salesEnabled=false` solo credenciales de prueba (`TEST-` o cuenta `test_user` según Mercado Pago) | `mercadopago.test` «MP_SANDBOX=1 nunca abre un cobro con credenciales reales…» | Estado del servidor: informe privado | Claude | Sí (cobros) |
| INF-7 | Administración por dominio | Info→Medio | **Corregido (E1 + E3)** | E1: dominios públicos nunca; E3: **solo correos completos**, ninguna entrada por dominio; registro `app.admin_audit` (024) | `auth.test` «solo correos completos…»; `access.test` registro inmutable; E2E con correos explícitos | Sin roles en BD (lista en variable de entorno) | Claude | No |
| INF-8 | Dependencias | Info | Vigente | `npm audit` 0 vulnerabilidades (13/12/2026, inicio de E1) | — | — | Claude | No |

## 2. Hallazgos de base de datos (BD-1…13)

| Id | Hallazgo | Gravedad | Estado | Evidencia | Prueba | Residual | Bloqueo |
|---|---|---|---|---|---|---|---|
| BD-1 | Sin registro alimentario en la base | Alto | Corregido | `app.meal_log` (010), `/api/meals` | `meals.db.test` (caso 2.200, idempotencia, concurrencia) | — | No |
| BD-2 | Presupuesto IA y superusuario | Alto | Corregido (código) | 007 + 014 | `meals.db.test` | Producción no verificada | Sí (verificar) |
| BD-3 | Permisos de `eat4fun_web` | Alto | Corregido (rama) | Grants 005, 007, 021 y **023** (tablas de Better Auth, hallado en el ensayo E2) | `roles.db.test`; E2E 115/115 como `eat4fun_web` en base nueva | Producción: informe privado | No |
| BD-4 | Estado en un JSON, último gana | Medio | Corregido | `user_state.versions` (013), conflicto 409 | `meals.db.test` «dos sesiones…» | — | No |
| BD-5 | Pérdida de escrituras recientes | Alto | Corregido | = SEG-07 | E2E | — | No |
| BD-6 | Sin validación de contenido | Medio | Parcial | = SEG-15 | E2E | Claves sin esquema interno | No |
| BD-7 | Tokens Google en texto plano | Medio | Parcial | = SEG-11 | `auth.test` | Tokens antiguos | No |
| BD-8 | APIs sin habilitación | Bajo | Corregido | = SEG-21 | `server.test` (chat y `/api/state`) | — | No |
| BD-9 | Sin retención | Medio | Corregido (procedimiento) | = SEG-16; la UI ya no promete 90 días | `retention.db.test` | Programar en servidor | No |
| BD-10 | Sin borrado ni exportación | Alto | Corregido | = SEG-03 | `privacy.db.test` | — | No |
| BD-11 | Panel de cuentas N+1 y 500 filas | Bajo | Corregido | `src/server/admin.ts` paginado, una consulta (021, índices) | `admin.db.test`, `c4.perf.db.test` (10.000 cuentas) | — | No |
| BD-12 | Conversación y memoria se reescriben completas | Bajo | Aceptado | `pg-store.ts` (máx. 40 turnos por persona) | — | Costo bajo con el tope de 40 | No |
| BD-13 | Presupuesto lee todo el historial | Bajo | **Corregido en E1** | `readMetrics(since)`: mes para el presupuesto, día para el límite diario; índices `ai_usage(at)` y `(user_id, at)` | `meals.db.test` presupuesto | — | No |

## 3. Riesgos de las fases A–D

| Origen | Riesgo | Gravedad | Estado | Evidencia / acción | Responsable | Bloqueo |
|---|---|---|---|---|---|---|
| A-1, B-4, C1-8, C4, D | Configuración real de producción (rol de conexión, grants, `AI_VERIFIED_PROVIDERS`, PostgreSQL) | Alto | No verificado | Auditoría de solo lectura en E2 **con autorización previa** | Chelo + Claude | Sí |
| A-2 | `pg_dump` con dueño no superusuario choca con FORCE RLS | Medio | **Corregido (rama)** | Confirmado en el ensayo; rol `eat4fun_backup` (LOGIN, BYPASSRLS, `pg_read_all_data`) y `backup-db.sh`; restauración verificada | Claude | No |
| A-3, B-6, D | Sin copia externa de respaldos | Alto | Abierto | Plan R2 (E2), requiere aprobar costo | Chelo | Sí |
| B-8, D | Datos de salud en São Paulo (transferencia internacional) | Alto | **Aceptado por el propietario (13/12)** con mitigaciones | Se queda en São Paulo; migración solo como alternativa futura. Mitigación: ubicación informada en `/privacidad` (E2E nuevo), consentimiento expreso, revisión legal de la transferencia (`PAQUETE_REVISION_LEGAL.md`), respaldos cifrados | Chelo + abogado/a | Sí (revisión legal), no la migración |
| B-1, C1-7, D | Gemini real no verificado desde la fase B | Alto | Abierto | Protocolo con presupuesto (E3), sin llamadas pagadas sin aprobación | Chelo (aprobar) + Claude | Sí (para ofrecer IA) |
| A-6, B-3, C2, C3 | Reglas nutricionales, recetas y alérgenos sin revisión profesional | Alto | Abierto | Paquete nutricional (E4) | Nutricionista | Sí |
| C2, C3 | Rendimientos crudo/cocido estimados (±20 %) | Medio | Parcial (**E1**) | `db/catalog/RENDIMIENTOS.md`: 75 pares con FDC id y método; «para cocinar» marcado como estimado; jaiba y salmón marcados para revisión | Nutricionista | No |
| C1-3 | Brechas de alimentos chilenos | Medio | Abierto | Lista priorizada (C1); requiere fuente con licencia y permiso | Chelo | No |
| C3 | Seguridad alimentaria sin referencia chilena (ISP/MINSAL) | Bajo | Abierto | Paquete nutricional | Nutricionista | No |
| C4 | Inferencia de restricciones dentro del grupo | Bajo | Aceptado | Explicado en pantalla | Abogado/a (revisar texto) | No |
| C4 | Claves de idempotencia del grupo por minuta | Bajo | Aceptado | Aleatorias; choque improbable | Claude | No |
| D | Firefox, WebKit, Safari y dispositivos reales sin probar | Medio | Abierto | E3 (navegadores instalables) + guía manual | Chelo (dispositivos) | Sí |
| D | Lectores de pantalla sin prueba manual | Medio | Abierto | Guía manual (E3) | Chelo | No |
| D | Peso de la landing y JS compartido | Bajo | Abierto | Medición en E3 | Claude | No |
| E1 (nuevo) | Checkout abría cobros solo con tener `MP_ACCESS_TOKEN` | Medio | **Corregido** | `checkoutAllowed` exige `salesEnabled` o `MP_SANDBOX=1`; `/cuenta` oculta el botón | Claude | No |
| E1 (nuevo) | Dos rutas que cambian datos sin revisar origen | Bajo | **Corregido** | `assistant-data` y `pagos/checkout` | Claude | No |
| E1 (nuevo) | Administración por dominio público | Medio | **Corregido** | INF-7 | Claude | No |
| E1 (nuevo) | Acciones de administración sin registro de auditoría propio | Medio | **Corregido (E3)** | Migración 024 `app.admin_audit` (solo agregar, 24 meses): habilitaciones, pausas, notas (sin contenido), config comercial, pagos aprobados; `access.test`, `admin-audit.test` | Claude | No |

## 4. Hallazgos de E2/E3 en el código

| Id | Hallazgo | Gravedad | Estado | Evidencia | Responsable | Bloqueo |
|---|---|---|---|---|---|---|
| E2-1 | `eat4fun_web` sin permisos sobre tablas de Better Auth en una base nueva (`permission denied for table verification`) | Alto | **Corregido** | Migración 023; E2E 115/115 como `eat4fun_web` | Claude | No |
| E2-2 | Respaldos sin dueños ni permisos: la app no podía usar la base restaurada | Alto | **Corregido** | `backup-db.sh` conserva dueños/permisos; `restore-check.sh` compara políticas, FORCE RLS, grants y funciones | Claude | No |
| E2-3 | Bloqueo mutuo del pool: con carga, las transacciones por persona ocupaban todas las conexiones y el catálogo esperaba otra (servidor colgado) | **Crítico** | **Corregido** | `sharedDb()` aparte y `connectionTimeoutMillis`; `pool.db.test` lo reproducía y ahora pasa | Claude | No |
| E2-4 | PDF bajo carga: errores de base mostrados como 404 y sin límite de concurrencia | Medio | **Corregido** | Cola `PDF_CONCURRENCY=2`/`PDF_QUEUE=60`, 503 con `Retry-After`; `pdf-queue.test` | Claude | No |
| E3-1 | `MP_SANDBOX=1` podía abrir cobros con credenciales reales con `salesEnabled=false` | Medio | **Corregido** | `checkoutPermitted` (solo `TEST-` o `test_user`); ante duda, bloquea | Claude | No |
| E3-3 | Cada página descargaba los dos logos originales (≈330 KB) aunque uno está oculto | Bajo | **Corregido** | Copia reducida del mismo logo (≈85 KB); originales sin cambios | Claude | No |
| E3-4 | Sin modo mantenimiento ni conciliación para desplegar sin perder escrituras | Medio | **Corregido** | `src/proxy.ts` (`E4F_MAINTENANCE`), `db/ops/huellas.sql`, `proxy.test` | Claude | No |
| E3-5 | Restaurar un respaldo antiguo reactivaba cuentas eliminadas | Alto | **Corregido** | Migración 025 + `reaplicar-bajas.sql`; `deletion-ledger.db.test` | Claude | No |
| E3-6 | La clave de los respaldos estaba en el mismo servidor (cifrado simétrico) | Medio | **Corregido (rama)** | age con clave pública; la privada queda fuera; probado | Chelo (generar claves) | No |
| E3-7 | Un reembolso no quita los días otorgados | Bajo | Abierto (decisión) | `mercadopago.test` documenta el comportamiento | Chelo | L |
| E3-2 | `app.payment`, `app.account_access` y tablas de autenticación sin RLS | Bajo | Aceptado (por diseño) | Solo el servidor (`eat4fun_web`) las usa; `eat4fun_app` sin permisos (`access.test`, `roles.db.test`) | Claude | No |

## 5. Resumen

- SEG-01…25: **16 corregidos con prueba** (01, 02, 03, 05, 07, 09, 10, 12, 14, 16, 19, 20, 21, 22, 24, 25), **2 corregidos en
  código pero no verificados en producción** (04, 08), **5 parciales** (06, 11, 13, 15, 23) y **2 abiertos** (17, 18: operación,
  en E2). INF-1…8: controles vigentes; INF-7 endurecido en E1 con prueba; INF-1 depende de verificar el rol en producción.
- BD-1…13: 9 corregidos, 2 parciales (6, 7), 1 no verificado (3), 1 aceptado (12).
- Bloqueos de lanzamiento comercial vigentes: verificación del servidor, respaldo externo con restauración probada, staging y
  monitoreo, Gemini real, revisión nutricional, revisión legal, cobros en sandbox, navegadores y dispositivos reales.
- E2/E3: un hallazgo **crítico** (E2-3) encontrado en la prueba de carga y corregido con prueba de regresión; E2-1, E2-2,
  E2-4 y E3-1 corregidos con prueba.
- Ningún hallazgo crítico abierto en el código de la rama. Los hallazgos del servidor están en el informe privado.
