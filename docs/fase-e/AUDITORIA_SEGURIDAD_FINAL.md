# eat4fun — Auditoría de seguridad final (fase E1, 1.0.0-rc.1)

Fecha: 13/12/2026 · Código: rama `claude/project-thread-rnp1ff` (PR 9), commits E1 `d9a1631`, `0e430f6`, `6ad6441` y el de
cierre de E1. **Alcance: el código del repositorio y una base PostgreSQL local (16 y 17).** El servidor de producción no se
revisó: esa auditoría es de solo lectura y espera autorización (E2). Nada de lo que sigue afirma cómo está producción.

La matriz completa (33 hallazgos originales, BD-1…13 y riesgos A–D, con estado, evidencia, prueba, riesgo residual,
responsable y bloqueo) está en `MATRIZ_HALLAZGOS_Y_RIESGOS.md`.

## 1. Método

1. Releí los 25 hallazgos SEG y los 8 INF de la auditoría de 0.6.0 y busqué, para cada uno, el código que lo corrige y la
   prueba automática que lo cubre. Sin prueba, el hallazgo queda «parcial» aunque el código parezca correcto.
2. Inventario de las **64 rutas API** (`src/app/api/**/route.ts`): método, sesión, habilitación de la cuenta,
   consentimiento, revisión de origen, RLS (`asUser`) y datos que devuelve.
3. Revisión de migraciones 007–022 en lo que toca a permisos (políticas, `SECURITY DEFINER`, grants).
4. Revisión de lo que llega a la IA (contexto, memoria, herramientas) y de los límites de consumo.
5. `npm audit` (producción y desarrollo): 0 vulnerabilidades al inicio de E1.

## 2. Resultado por área

| Área | Resultado | Evidencia |
|---|---|---|
| Autenticación y sesiones | Better Auth con Google y enlace mágico; sesión de 30 días renovada cada día; límite de intentos de Better Auth activo (en memoria). Sesiones y enlaces vencidos ahora se purgan (`db/ops/retencion.sql`). | `src/server/auth.ts`; `auth.test.ts`; `retention.db.test.ts` |
| OAuth | Tokens de Google cifrados y los que no se usan se descartan. **Tokens antiguos siguen en producción** hasta autorizar el SQL de `docs/operacion/respaldos.md` §7. | `auth.ts` (`encryptOAuthTokens`) |
| RLS y acceso entre cuentas | `FORCE ROW LEVEL SECURITY` en todas las tablas de personas; consultas de usuario con `SET LOCAL ROLE eat4fun_app` + `app.user_id`. Pruebas de aislamiento en diario, minutas, compras, despensa, grupos, agua, alimentos propios. | `c2/c3/c4/meals.db.test.ts` |
| Grupos familiares | Invitación por correo atada a la identidad, códigos con límite en PostgreSQL (022), capacidad con concurrencia, privacidad por defecto, revocar consentimiento invalida al instante. | `c4.db.test.ts` (11 pruebas) |
| Administración | **Corregido en E1:** un dominio de correo público en `ADMIN_EMAILS` ya no da administración, y el panel usa la misma lista (`src/server/admin-list.ts`). El panel muestra nombre, correo, estado de la cuenta, grupo y consumo de IA agregado; **no consulta perfil, diario, mediciones ni minutas**. La lectura amplia de `eat4fun_web` se limita a `household`, `household_member`, `household_invite` y `ai_usage` (021) y solo la usan funciones de administración. | `auth.test.ts`; `admin.db.test.ts`; revisión de `src/server/admin.ts` |
| Exportación y eliminación | Exporta todo lo de la persona (incluye diario, agua, objetivos, alimentos propios); eliminar borra todo salvo el pago, que queda anónimo; el propietario de un grupo no deja grupos huérfanos. | `privacy.db.test.ts`, `meals.db.test.ts`, `c4.db.test.ts`, E2E |
| CSRF / origen | **Corregido en E1:** `DELETE /api/assistant-data` y `POST /api/pagos/checkout` no revisaban el origen. Ahora todas las rutas que cambian datos lo hacen. | E2E «otro sitio no puede cambiar datos…» |
| Cobros | **Corregido en E1:** el checkout se abría con solo tener `MP_ACCESS_TOKEN`, aunque `salesEnabled` fuera `false`. Ahora exige `salesEnabled` o `MP_SANDBOX=1` explícito; `/cuenta` oculta el botón. Webhook con HMAC, monto e idempotencia. | `mercadopago.test.ts` |
| Cabeceras / XSS | **Corregido en E1:** CSP completa (`default-src 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `frame-src 'none'`…). Probada en 15 pantallas y con el OCR local (wasm + worker). Queda `'unsafe-inline'` en scripts (Next sin nonces). | `tests/e2e/csp.spec.ts`, flujo OCR E2E |
| Inyección de instrucciones en la IA | Memoria marcada como datos y no como órdenes, 140 caracteres, contenido clínico excluido; el modelo no escribe cifras (las pone el motor con claves); herramientas con confirmación y solo sobre la propia cuenta; `?q=` no envía solo. **Gemini real sin validar**: los resultados son con el proveedor simulado. | `ai.test.ts`, `plan-intents.test.ts`, E2E |
| Límites de consumo | Tope mensual del proyecto y por persona con reservas atómicas en PostgreSQL (sobrevive reinicios); tope por grupo; **E1:** lectura del presupuesto acotada al mes (BD-13). Límite por minuto en memoria (un servidor). | `meals.db.test.ts` «solicitudes simultáneas…» |
| Exposición de información sensible | Respuestas privadas (`Cache-Control: private, no-store`), sin datos de salud en logs técnicos ni métricas (métricas sin contenido, usuario con hash); `/dev/correos` imposible en producción; sin secretos en el cliente. | `mail.test.ts`, revisión de `console.*` en `src/server` |
| Retención | **Corregido en E1 (procedimiento):** purga diaria de datos técnicos vencidos, sin tocar datos de la persona. Falta programarlo en el servidor. | `retention.db.test.ts` |

## 3. Cambios de seguridad hechos en E1

1. `src/server/admin-list.ts` (nuevo), `auth.ts`, `admin.ts`: administración sin dominios de correo público.
2. `src/app/api/assistant-data/route.ts`, `src/app/api/pagos/checkout/route.ts`: revisión de origen.
3. `src/server/mercadopago.ts` (`checkoutAllowed`), checkout y `/cuenta`: cobros solo con `salesEnabled` o sandbox explícito.
4. `db/ops/retencion.sql` + `npm run db:retencion` + `src/server/retention.db.test.ts`.
5. `next.config.ts`: CSP completa + `tests/e2e/csp.spec.ts`.
6. `src/server/metrics.ts`, `budget.ts`, `rate-limit.ts`: lectura del uso de IA acotada por fecha.
7. Pruebas nuevas: SEG-21 (`/api/state` con cuenta no habilitada → 403) y SEG-22 (`/org` → 404 sin administración).

## 4. Riesgos residuales (no bloquean la beta cerrada salvo que se indique)

- **Producción no verificada** (rol de conexión, grants, `AI_VERIFIED_PROVIDERS`, dueño de tablas, Cloudflare): bloquea el
  despliegue de 0.7.0+ hasta la auditoría de solo lectura (E2).
- Límite por minuto y el de Better Auth en memoria: correcto con un solo servidor; con más instancias hay que moverlos.
- CSP con `'unsafe-inline'` en scripts.
- `user_state`: claves sin esquema interno (solo afectan a la propia persona).
- Acciones de administración sin registro de auditoría propio (solo `updated_by`).
- Tokens OAuth antiguos en producción (SQL sin autorizar).
- Gemini real sin validar con las fases B–D (protocolo en E3, sin llamadas pagadas sin aprobación).

## 5. Pruebas al cierre de E1

- Unitarias y de base de datos: **443 de 443** en PostgreSQL 16 y en PostgreSQL 17 (41 archivos).
- E2E (Chromium, 4 procesos): **115 de 115** (1 captura opcional omitida) en PostgreSQL 16 y 17.
- Sin pruebas eliminadas ni relajadas. Las cifras finales se repiten en el informe de la fase E.
