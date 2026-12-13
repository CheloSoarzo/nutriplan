# eat4fun — Informe de rendimiento y carga (fase E3)

Fecha: 13/12/2026. **Ninguna prueba se ejecutó contra producción.** Todo corrió en un entorno aislado: un contenedor de
4 vCPU, PostgreSQL 17 en Docker (base `carga`, con migraciones 001–025 y catálogo), la app compilada (`next start`)
conectada como `eat4fun_web`, IA simulada y correo local. El contenedor **no es** el servidor real (2 vCPU, 4 GB, São
Paulo): los números sirven para comparar y encontrar fallas, no para prometer tiempos en producción.

## 1. Herramienta

`tests/load/carga.mjs` rechaza cualquier dirección que no sea local. Crea N cuentas sintéticas (`@carga.invalid`) con
onboarding completo y luego lanza en paralelo, por fases: registrar comida (5 por persona), generar minuta semanal, PDF
de minuta detallada, pantalla Hoy (3 por persona), diario del día por API (3 por persona) y portada pública (3 por
persona). Mide p50, p95, máximo y errores por fase, más la CPU, la RAM del proceso y las conexiones a PostgreSQL.

## 2. Fallas encontradas por la carga (corregidas)

| Falla | Síntoma | Causa | Corrección | Prueba |
|---|---|---|---|---|
| **Bloqueo mutuo del pool (crítico)** | Con unas 20 personas simultáneas registrando comidas el servidor quedó colgado; PostgreSQL mostraba 10 conexiones «idle in transaction» | Cada solicitud abría una transacción por persona (RLS) y, dentro de ella, el catálogo pedía **otra** conexión al mismo pool, que ya estaba agotado | Pool aparte y pequeño para datos compartidos (`sharedDb()`: catálogo y configuración comercial), tiempo máximo para obtener conexión y aviso opcional (`E4F_POOL_CHECK=1`) si se anida | `src/server/pool.db.test.ts`: antes quedaba colgado, ahora pasa (PG16 y PG17) |
| PDF bajo carga | PDF de 10–18 s; errores de base mostrados como «no encontrado» (404) | Generación sin límite de concurrencia; el `catch` convertía cualquier error en 404 | Cola de PDF (`PDF_CONCURRENCY=2`, `PDF_QUEUE=60`): sobre el límite responde 503 con `Retry-After: 10`; los errores reales son 503 y quedan en el registro | `src/server/pdf-queue.test.ts` |

## 3. Resultados después de las correcciones

| Fase | 50 personas simultáneas | 150 personas simultáneas |
|---|---|---|
| Registrar comida (n=250 / 750) | p50 320 ms · p95 485 ms · 0 errores | p50 965 ms · p95 1.370 ms · 0 errores |
| Generar minuta semanal | p50 1.136 ms · p95 1.626 ms · 0 errores | p50 2.632 ms · p95 4.423 ms · 0 errores |
| PDF minuta detallada | 50 de 50 servidos (en cola): p50 9,8 s · p95 17,9 s | 62 servidos y **88 respondidos con 503** «ocupado, reintenta» (cola llena): comportamiento esperado |
| Pantalla Hoy (HTML) | p50 490 ms · p95 873 ms | p50 1.486 ms · p95 1.811 ms |
| Diario del día (API) | p50 198 ms · p95 250 ms | p50 460 ms · p95 567 ms |
| Portada pública | p50 346 ms · p95 836 ms | p50 1.021 ms · p95 1.126 ms |
| CPU máx. / RAM máx. / conexiones PG | 94 % / 412 MB / 12 | 103 % / 602 MB / 12 |

«Simultáneas» significa que todas las solicitudes de una fase salen al mismo tiempo, algo mucho más exigente que el uso
real: con 1.000 personas activas se esperan unas 50 en la hora punta, repartidas en minutos.

## 4. Peso de las páginas públicas (local, sin red)

| Página | Recursos | Transferido | JS | Imágenes | LCP local |
|---|---|---|---|---|---|
| Portada (móvil 390 px) | 17 | 701 KB | 185 KB | 435 KB | 128 ms |
| Portada (escritorio 1440 px) | 20 | 1.036 KB | 185 KB | 770 KB | 144 ms |
| Privacidad | 16 | 575 KB | 184 KB | 323 KB | 60 ms |
| Entrar | 17 | 593 KB | 204 KB | 323 KB | 92 ms |

**Hallazgo corregido en E3:** cada página descargaba los dos archivos originales del logo (1.200 px, ≈330 KB entre los
dos), aunque uno está oculto según el tema. Ahora se usa una copia reducida del mismo logo (480 px, ≈85 KB entre las
dos), que sigue nítida hasta 3× en los tamaños usados (≤ 34 px de alto). Los originales no se tocaron. Las capturas de
la portada (JPG) son la mayor parte del peso restante en escritorio.

## 5. Latencia desde Chile

No se puede medir desde este entorno (no llega a eat4fun.cl y no está en Chile). Queda el script
`tests/latencia/latencia-chile.sh`, que el propietario ejecuta desde su equipo en Chile. Hace 20 pedidos de solo
lectura a la portada, `/api/health` y `/privacidad`, e informa conexión, primer byte y total. Estado: **no medido**.

## 6. Conclusiones para el servidor actual (2 vCPU, 4 GB)

- La RAM no es el límite (≤ 0,6 GB con 150 simultáneas); la CPU sí. Con 2 vCPU las latencias de la tabla 3 serían
  aproximadamente el doble con la misma carga.
- PDF es lo más pesado: la cola evita que tumbe el resto. Con `PDF_CONCURRENCY=1` en 2 vCPU la app queda más estable.
- Para la beta cerrada (10–20 personas) y hasta unos cientos de activas, el servidor actual alcanza con margen.
- Falta medir en el servidor real con la versión nueva desplegada (requiere autorización). Nunca con carga sobre
  producción con personas usándola.
