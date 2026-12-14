# eat4fun — Informe consolidado de la fase E (1.0.0-rc.1)

Fecha: 13/12/2026. Rama `claude/project-thread-rnp1ff`, PR 9. **No se desplegó, no se unió a `main`, no se contrató nada,
no se modificó producción, no se aumentaron presupuestos y las ventas siguen desactivadas (`salesEnabled=false`).**
Ninguna llamada pagada a Gemini. La fase E termina aquí y queda a la espera de la revisión del propietario.

Versión pública: omite el resultado de la auditoría del servidor (informe privado del propietario).

## 1. Resumen

| Bloque | Resultado |
|---|---|
| E1 Auditoría y correcciones | Aprobado por el propietario el 13/12 |
| E2 Infraestructura | Aprobado el 13/12. Hallazgo crítico por carga (bloqueo del pool), corregido. Migración 023 |
| Decisión del 13/12 (13:36 hora de Chile) | **Se queda en Vultr São Paulo**, servidor actual de 2 vCPU, 4 GB y 100 GB. La migración a Santiago queda como alternativa futura |
| E3 Validación | Carga aislada, pagos en sandbox simulado, protocolo de Gemini (sin llamadas), monitoreo, navegadores en CI, latencia desde Chile (script, falta medir) |
| E4 Lanzamiento | Paquetes legal y nutricional, guía de dispositivos, beta cerrada (no iniciada), checklist, versión 1.0.0-rc.1 |
| Seguridad pedida el 13/12 | Registro de auditoría de administración (024), administración solo con correos completos, `MP_SANDBOX` nunca con credenciales reales, matriz actualizada |

## 2. Auditoría de solo lectura del servidor

Realizada el 13/12/2026 con autorización del propietario. El resultado **no se publica en este repositorio**: está en
el informe privado del propietario.

## 3. Cambios de la fase E en el código (commits en PR 9)

| Tema | Commits |
|---|---|
| E1: checkout, origen, CSP, retención, PDF «para cocinar», lista de administración | `d9a1631`, `0e430f6`, `6ad6441`, `cb10c74`, `8bc4a15` |
| E2: migración 023, respaldos con permisos, rol de respaldo, `/api/health`, staging sin indexar, CI | `603d55f`, `3f59d74`, `4441da9` |
| E3: pool compartido (bloqueo mutuo), cola de PDF, prueba de carga, navegadores en CI | `0becf67` |
| Auditoría de administración (024), `MP_SANDBOX` seguro, administración solo por correo | `2c66601` |
| Registro de bajas (025), modo mantenimiento, huellas, ubicación de los datos en privacidad, age | los commits siguientes hasta `6ed6004` |
| Documentos y 1.0.0-rc.1 | `9d92587` |

Migraciones nuevas en E: 023 (permisos de Better Auth para `eat4fun_web`), 024 (`app.admin_audit`, solo agregar) y
025 (`app.deletion_ledger`).

## 4. Pruebas finales

| Prueba | PostgreSQL 16 | PostgreSQL 17 |
|---|---|---|
| Unitarias y de base de datos (vitest) | **458/458** | **458/458** |
| E2E Chromium (Playwright, 117 + 1 omitida) | **117/117** (dueño de las tablas) | **117/117** con `eat4fun_web` en una base nueva migrada 001–025. La primera corrida tuvo 1 falla intermitente por carga (anchos de pantalla), que pasó al repetirla sola y en una segunda corrida completa |
| Compatibilidad hacia atrás | — | La app 0.6.0 sobre la base migrada a 025: 53/57, con las mismas 4 fallas que tiene sobre su propio esquema (pruebas de demostración dependientes de la fecha) |
| Respaldo age → restauración → verificación | — | Filas y 695 objetos de seguridad iguales; sin la clave privada no se puede descifrar |
| Registro de bajas tras restaurar | ✓ | ✓ |

## 5. GitHub CI

Corrida final [49137487801](https://github.com/CheloSoarzo/nutriplan/actions/runs/49137487801) sobre `6ed6004`:
**éxito**.

| Trabajo | Resultado |
|---|---|
| `test`: PostgreSQL 17, dueño sin superusuario, app con `eat4fun_web`, migraciones desde cero, tipos, 458 unitarias, `npm audit`, build y E2E en Chromium | ✓ éxito |
| `navegadores (webkit)`, emulación de iPhone, informativo | 111/117: 6 fallas |
| `navegadores (firefox)`, emulación de escritorio, informativo | 110/117: 7 fallas |

La corrida anterior (`9d92587`) falló por una prueba propia: los totales del panel contaban cuentas que otros archivos
creaban en paralelo. Se corrigió para que cuente solo las cuentas de esa prueba. Las fallas de Firefox y WebKit **no se
investigaron a fondo**: pueden venir de supuestos de las pruebas (escritas para Chromium y móvil) o de diferencias reales
del producto. Las pruebas que fallan son comida habitual, aceptación C3, anchos de pantalla, sin conexión, «Me la comí
tal cual», el asistente en el panel, el tamaño de los botones, la foto en el asistente y la bienvenida. Quedan como
**no verificado** y se revisan con la guía de dispositivos reales.

## 6. Matriz de riesgos (resumen)

`MATRIZ_HALLAZGOS_Y_RIESGOS.md` (pública, sin datos del servidor) junto con la tabla SRV del informe privado.

- **Corregidos en E2 y E3:** bloqueo mutuo del pool (crítico); permisos 023; respaldos sin permisos; PDF 404 a 503; `MP_SANDBOX` con credenciales reales; reactivación de cuentas al restaurar; clave de respaldos en el servidor; administración por dominio; acciones de administración sin registro; logo pesado.
- **Aceptado:** datos en São Paulo, por decisión del propietario, con mitigaciones: aviso en privacidad, consentimiento y revisión legal.
- **Abiertos que bloquean la beta:** los puntos críticos del informe privado del servidor; desplegar 1.0.0-rc.1; respaldo externo o aceptar el riesgo; restauración real probada; alertas mínimas; texto legal revisado o aceptado; IA en la nube validada o apagada.
- **Abiertos que bloquean el lanzamiento:** revisión legal y nutricional, Gemini real, sandbox real de Mercado Pago, dispositivos reales, latencia desde Chile, WAL/PITR, boletas, política de reembolsos.

## 7. Costos operativos estimados (mensuales, sin contratar nada nuevo)

| Ítem | USD/mes | Nota |
|---|---|---|
| Vultr São Paulo vhp-2c-4gb-amd + respaldos Vultr | 28,80 + IVA 19 % ≈ **34,27** | Ya contratado |
| Cloudflare (DNS, proxy, Health Checks) | 0 | Plan gratuito |
| Cloudflare R2 (respaldos 14 días + WAL) | **0** esperado | Dentro del nivel gratuito (10 GB, 1 M de operaciones A). Precio desde el 1/1/2027: USD 0,0185/GB |
| Brevo (correo) | 0 | Plan actual; confirmar el límite diario antes de la beta abierta |
| Gemini | según uso, tope interno USD 50 | Estimación ≤ $300 CLP por persona al mes; sin medir con el modelo real |
| Mercado Pago | 3,19 % + IVA por venta | Solo al vender |
| **Total fijo** | **≈ USD 34/mes** | Más la IA según el uso |

## 8. Plan de despliegue y recuperación (corregido)

Está en `PLAN_DESPLIEGUE_Y_RECUPERACION.md`.

- Se despliega en el mismo servidor con doble candado de mantenimiento (la app y la base), respaldo verificado y huellas por tabla.
- Antes de abrir las escrituras hay un punto de decisión.
- **RPO 0 durante la ventana.** Después de abrir las escrituras, el RPO es de 24 h hoy y de 5 min o menos con WAL-G.
- La vuelta atrás tiene tres niveles y ninguno reaplica escrituras a mano:
  1. Volver a la imagen anterior antes de abrir las escrituras.
  2. Volver a 0.6.0 sin tocar la base, porque la compatibilidad está comprobada.
  3. Recuperar la base a un punto en el tiempo justo antes del incidente y reaplicar el registro de bajas.

## 9. Estrategia definitiva propuesta de respaldos

Está en `PLAN_RESPALDOS_Y_RECUPERACION.md`.

- **Retención de 14 días en total**, lo que resuelve la contradicción y coincide con lo que ya dice la política de privacidad. Se descartan los mensuales de 12 meses.
- Volcado diario cifrado con **age con clave pública**: la clave privada queda fuera del servidor y del repositorio.
- WAL-G hacia R2 para recuperar a un punto en el tiempo.
- R2 en jurisdicción UE, con un **bloqueo de 14 días** que impide borrar o sobrescribir aunque se filtre el token.
- Rol `eat4fun_backup` **sin contraseña**, accesible solo por el socket local del contenedor.
- Registro de bajas para no reactivar cuentas al restaurar.
- `restore-check.sh` semanal.

## 10. Acciones que requieren autorización del propietario

1–2. Acciones del informe privado de la auditoría del servidor.
3. Desplegar 1.0.0-rc.1 con el plan de despliegue: crear `eat4fun_backup`, cambiar el script de respaldo y ubicar qué programa hoy los respaldos.
4. Generar las claves age y guardar la privada sin conexión.
5. Aprobar la retención de 14 días, R2 en la UE (USD 0) con el texto de privacidad actualizado, y más adelante WAL-G (requiere reiniciar PostgreSQL).
6. Alertas mínimas en el servidor y la retención programada.
7. Ejecutar el SQL de tokens OAuth antiguos (fase A).
8. Probar Gemini real con un tope de USD 2 y una clave aparte.
9. Probar Mercado Pago sandbox en staging local, y decidir qué pasa con los días al reembolsar.
10. Contratar la revisión legal y la nutricional (los paquetes están listos).
11. Medir la latencia desde Chile (`tests/latencia/latencia-chile.sh`) y probar en dispositivos reales.
12. Opcional: repetir la parte SQL de la auditoría en una transacción de solo lectura con tiempo máximo.
13. Iniciar la beta cerrada, solo cuando los puntos B del checklist estén resueltos.
14. Unir el PR 9 a `main` (lo hace el propietario).

## 11. Entregables (en esta carpeta y en `docs/fase-e/`)

EAT4FUN_FASE_E_INFORME.md · AUDITORIA_SEGURIDAD_FINAL.md · MATRIZ_HALLAZGOS_Y_RIESGOS.md · PLAN_DESPLIEGUE_Y_RECUPERACION.md ·
PLAN_MIGRACION_SANTIAGO.md (alternativa futura) · PLAN_RESPALDOS_Y_RECUPERACION.md · PLAN_STAGING_Y_CICD.md ·
MONITOREO_Y_ALERTAS.md · PROTOCOLO_VALIDACION_GEMINI.md · PAQUETE_REVISION_NUTRICIONAL.md · PAQUETE_REVISION_LEGAL.md ·
VALIDACION_COMERCIAL_SANDBOX.md · INFORME_RENDIMIENTO_Y_CARGA.md · GUIA_PRUEBAS_DISPOSITIVOS_REALES.md ·
PLAN_BETA_CERRADA.md · CHECKLIST_LANZAMIENTO.md · ENSAYO_MIGRACIONES_007_023.md · CHANGELOG.md .
