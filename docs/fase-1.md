# Fase 1 — Diseño y prototipo visual navegable

Fecha de entrega: 10/12/2026 · Estado: **en revisión de Chelo** · Ajuste 0.1.1: descanso por defecto (ADR-005)

## 1. Cómo ejecutarlo

```bash
npm install
npm run dev          # http://localhost:3000
```

En el iPhone, en la misma red Wi-Fi: `npm run build && npm run start:lan` y abrir `http://IP-DEL-COMPUTADOR:3000`. Detalle en el [README](../README.md).

## 2. URL local

- Computador: **http://localhost:3000**
- Ruta recomendada para revisar: `/` → Crear mi plan → anamnesis → personalidad → Hoy → botón **+** → Foto del plato → confirmar.
- Panel del gimnasio: **http://localhost:3000/org/templo-m**

## 3. Funcionalidades disponibles

| # | Pantalla | Ruta | Qué se puede probar |
| --- | --- | --- | --- |
| 1 | Bienvenida | `/` | Propuesta de valor, entrada de alumno y de equipo |
| 2 | Anamnesis progresiva | `/anamnesis` | 6 pasos, salud opcional ("completar después"), objetivos por tipo de día |
| 3 | Personalidad | `/personalidad` | 5 estilos, trato m/f/neutro, consentimiento +18, apelativos uno por uno, vista previa en vivo y versión push |
| 4 | Dashboard diario | `/hoy` | Anillo de kcal, macros, aviso del almuerzo con la personalidad elegida, ajuste por entrenamiento, comidas, agua, competencia |
| 5 | Minuta semanal | `/plan` | 7 días con tipo de día, ítems y macros calculados, comida libre, marca de meal prep, "Cambiar" lleva al asistente |
| 6 | Calendario | `/plan/calendario` | Mes con tipo de día y eventos; día seleccionado enlaza a su nutrición |
| 7 | Lista de supermercado | `/compras` | Por pasillo, se marca al tocar, descuenta despensa, foto del refrigerador |
| 8 | Meal prep | `/meal-prep` | Qué se prepara, conservación, pasos con tiempos y avance |
| 9 | Asistente | `/asistente` | Respuestas simuladas (por qué carbohidratos, cambiar cena, restaurante, hambre, señal médica → tono serio), acción con confirmación |
| 10 | Registro rápido | `/registro` | Foto (plato, etiqueta, refrigerador, carta), voz, texto libre (parser local real), código de barras |
| 11 | Resultado editable | `/registro/resultado?origen=foto` | Ítems con confianza y rango, deslizadores, ítem "sin datos" que no suma, total del motor vs planificado, confirmar |
| 12 | Entrenamiento | `/entrenamiento` | Deporte, duración, distancia, RPE; propuesta de ajuste que no se aplica sola; actividad unificada (dedupe); estado de conexiones |
| 13 | Progreso | `/progreso` | Métricas, peso semanal, tabla de bioimpedancia, permiso del gimnasio revocable |
| 14 | Configuración | `/ajustes` | Tema claro/oscuro/sistema, perfil de comunicación, privacidad (fotos se borran al confirmar por defecto), notificaciones, suscripción |
| 15 | Panel Templo M | `/org/templo-m` | KPI, agenda, pendientes, estadísticas con grupos menores de 5 ocultos |
| 16 | Detalle de comida | `/comida/[id]` | Ingredientes, preparación paso a paso, tiempo y dificultad (0.1.2) |
| 17 | Agregar InBody | `/progreso/inbody` | Subir informe, revisar valores leídos, interpretación y guardar (0.1.2, ADR-006) |
| 18 | Medidas | `/medidas` | Medidas antropométricas, indicadores e historial (0.1.2) |

Transversales: modo claro y oscuro (sigue al sistema o se elige), navegación inferior con botón central (toque abre el abanico; mantener apretado va a voz), acceso al asistente desde cualquier pantalla, marcas visibles de "Datos ficticios" e "IA simulada".

## 4. Archivos creados

Ver la estructura en el [README](../README.md#estructura). Resumen:

- `src/app/**` — 15 pantallas y layouts.
- `src/core/nutrition.ts`, `src/core/personality.ts` — dominio puro con pruebas.
- `src/adapters/ai.ts` — interfaces `VisionAdapter`, `SpeechToText`, `MealTextParser`, `ChatAdapter` y sus versiones simuladas.
- `src/mocks/*` — datos ficticios.
- `docs/adr/README.md`, `docs/roadmap.md`, `docs/fase-1.md`, `CHANGELOG.md`, `README.md`.
- `tests/e2e/screens.spec.ts`, `src/**/*.test.ts`.

## 5. Pruebas realizadas

| Prueba | Resultado |
| --- | --- |
| `npm run typecheck` (TypeScript estricto) | Sin errores |
| `npm test` (Vitest): factibilidad de macros, rechazo del error de la v0.1, minuta de cada día dentro de ±3 % del objetivo, validación de etiquetas, reglas de personalidad (neutro sin apelativos con género, solo apelativos autorizados, «weona» con autorización adulta, «culiao» con autorización separada, «culia» nunca, palabras bloqueadas, push sin garabatos, modo prudente, números intactos), parser local | 27 de 27 (0.1.2) |
| `npm run build` (producción) | Compila las 17 rutas |
| `npm run test:e2e` (Playwright, viewport iPhone 15 Pro, Chromium): 15 pantallas en claro y oscuro sin errores de consola + 4 flujos (foto → confirmar, texto libre, asistente, cambio de trato) | 44 de 44 (0.1.2) |
| Revisión visual de capturas en ambos modos | Hecha; se corrigieron mayúsculas tras «¡», el selector de estilos y el ajuste de textos en el panel |

No se probó en un iPhone físico ni en Safari (el entorno de pruebas usa Chromium); eso queda para tu revisión.

## 6. Limitaciones y pendientes

- **Todo es simulado**: no hay base de datos, cuentas, ni persistencia salvo tema y perfil de comunicación en el navegador (localStorage). Los cambios en minutas, compras o entrenamientos no se guardan.
- **IA simulada**: la foto siempre devuelve el mismo plato, la voz devuelve una frase fija y el asistente responde por palabras clave. Si eliges una foto propia, se queda en el teléfono y el resultado no depende de ella.
- **Valores nutricionales aproximados** de demostración, no verificados. El catálogo real se carga en la Fase 4.
- Etiqueta, refrigerador, carta y código de barras muestran un resultado fijo de ejemplo.
- Sin PWA instalable con modo sin conexión todavía (Fase 2); se puede agregar a la pantalla de inicio, pero necesita el servidor local.
- Sin cámara ni micrófono reales: se usarán en la Fase 9 con el reconocimiento de voz del dispositivo primero (D32).
- Accesibilidad revisada en lo básico (etiquetas en botones, contraste del acento con texto oscuro); falta una auditoría completa.
- Informes Kinegun: la tabla de progreso usa un formato genérico ficticio.

## 7. Propuesta de la siguiente fase (Fase 2 — Base)

Objetivo: dejar la base segura sobre la que se conectan las pantallas, sin costos.

1. Docker Compose local: app, worker, PostgreSQL, MinIO y ClamAV (todo open source).
2. PostgreSQL con roles `owner`, `app` y `worker`, RLS forzado y prueba de CI que falla si una tabla no lo tiene.
3. Prisma con la extensión por petición que fija `app.user_id` en la transacción.
4. Better Auth (correo y contraseña, sesiones seguras, 2FA para el equipo).
5. Organizaciones y roles básicos (Templo M), consentimientos versionados y auditoría.
6. Almacenamiento cifrado con cuarentena y antivirus.
7. PWA instalable (Serwist) y reemplazo de `src/mocks` por repositorios en las pantallas de perfil y ajustes.
8. Pruebas de aislamiento entre usuarios y entre gimnasios.

Desembolso esperado: $0. Requiere tu aprobación de esta Fase 1 y de los ajustes que quieras en el diseño.
