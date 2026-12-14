# Fase D: accesibilidad, rendimiento, PWA y compatibilidad (0.9.1)

Todas las mediciones son **del contenedor de desarrollo** (servidor local `next start`, PostgreSQL 16 y 17 locales,
Chromium sin limitación de red ni CPU). **No representan el rendimiento real de producción** en eat4fun.cl ni en
teléfonos reales.

## 1. Accesibilidad (WCAG 2.2 AA)

**Revisión automática** con axe-core 4.14 (`tests/e2e/a11y.spec.ts`, reglas wcag2a, wcag2aa, wcag21a, wcag21aa,
wcag22aa) en 18 pantallas (`/`, `/ciencia`, `/entrar`, `/privacidad`, Hoy, Diario, Plan, Calendario semanal, Progreso,
Compras, Despensa, Meal prep, Vida real, Documentos, Comamos juntos, Ajustes, Instalar, Asistente) × claro y oscuro ×
1440 px y 390 px, con una cuenta de demostración con datos.

| Hallazgo inicial | Gravedad | Corrección |
| --- | --- | --- |
| Calendario semanal: grilla ARIA sin filas | crítica | Filas `role="row"` (con `display: contents`, sin cambiar el diseño) |
| Despensa: `role="tablist"` sin pestañas | crítica | Grupo de botones con `aria-pressed` |
| Tarjetas de comida y tira de días: nombre accesible distinto del texto visible | seria | Texto adicional solo para lectores de pantalla en vez de `aria-label` |
| «Cerrar sesión» rojo con contraste insuficiente | seria | Token `danger` (AA comprobado) |
| Landing en modo oscuro: lima sobre fondo claro | seria | Bloques de marca siempre negro y blanco (16,1:1) |

**Resultado final: 0 hallazgos de cualquier gravedad** en las 72 combinaciones (archivos `accesibilidad/axe-*.jsonl`,
vacíos). Además:

- Contraste de todos los colores de texto comprobado por prueba unitaria (`src/design/tokens.test.ts`).
- Enlace «Saltar al contenido», un solo `main` por página, foco visible, Escape cierra el asistente lateral y el
  detalle del calendario, gráficos con tabla de datos equivalente.
- Onboarding: opciones con `aria-pressed`, interruptores con `role="switch"`/`aria-checked`.
- Botones táctiles ≥ 44 px (prueba existente) y movimiento reducido respetado.
- Teclado: prueba de enlace de salto y del panel del asistente (d.spec.ts).

**No verificado:** lectores de pantalla reales (VoiceOver, TalkBack, NVDA), ampliación del sistema al 200 %,
control por voz y pruebas con personas. La revisión automática detecta aproximadamente una parte de los problemas;
se recomienda una auditoría manual antes del lanzamiento.

## 2. Rendimiento (contenedor)

| Medición | Antes (C2–C4) | Fase D |
| --- | --- | --- |
| PDF familiar detallado del mes, 4 adultos | ~6,1 s | **0,44–0,64 s** |
| PDF detallado personal (semana) | ~2 s (C2) | 0,26–0,49 s |
| PDF compacto / refrigerador / supermercado / meal prep | — | 0,09–0,16 s |
| Minuta del grupo, mes, 4 adultos | ~0,11 s | 0,11–0,15 s |

**Causa del PDF lento:** pdfkit recibía la fuente inicial por ruta y luego la misma fuente con el nombre «r»; al
reconocerla como igual no la guardaba con esa clave, así que **cada cambio de letra volvía a leer y decodificar el
archivo OTF**. Se corrigió en `newDoc` y quedó una prueba de regresión (d1.test.ts). Como la generación de PDF es
síncrona, esos 6 s bloqueaban todo el servidor Node: es la causa probable de las fallas intermitentes con 4 procesos
de E2E reportadas en C4.

**Páginas públicas** (Chromium del contenedor, mediana de 3 cargas, sin compresión de red):

| Página | TTFB | LCP | CLS | Transferido (JS) |
| --- | --- | --- | --- | --- |
| `/` 390 px | 17 ms | 96 ms | 0 | 1.261 KB (601 KB) |
| `/` 1440 px | 13 ms | 116 ms | 0 | 1.593 KB (601 KB) |
| `/ciencia` | 4–5 ms | 60–80 ms | 0 | 1.095 KB (591 KB) |
| `/entrar` | 9 ms | 48–64 ms | 0 | 1.107 KB (649 KB) |

Pendiente para producción: medir con conexión móvil real (o Lighthouse con limitación), comprimir y dimensionar las
capturas de la landing (≈450 KB JPEG en total) y revisar el JavaScript compartido (~600 KB sin comprimir) que hoy
carga también en páginas estáticas.

**E2E en paralelo (4 procesos):** 12 corridas completas en esta fase; 7 sin ninguna falla (incluidas las 2
finales, 113/113 en PG16 y en PG17). Las otras 5: 3 por localizadores de prueba ambiguos después de agregar texto
para lectores de pantalla (se precisó el localizador, no se relajó la verificación), 1 `ECONNRESET` aislado al
descargar un PDF (probable cierre de conexión «keep-alive» del servidor de pruebas; no se repitió) y 1 **error real**:
en Ajustes, un toque antes de que cargara el perfil se perdía al llegar el perfil del servidor; se corrigió
deshabilitando el editor hasta que carga. No se aumentaron tiempos de espera para ocultar fallas.

**Límite de intentos de invitación:** ahora en PostgreSQL (migración 022, `app.invite_attempt`), con bloqueo por
persona para intentos simultáneos (20 intentos paralelos → exactamente 8 aceptados), sin guardar el código probado y
sin que la persona pueda borrar sus intentos.

## 3. PWA

- `public/sw.js` guarda **solo** archivos estáticos versionados (`/_next/static`, `/brand`) y la página «Sin
  conexión». **Nunca** guarda `/api/*`, páginas con datos, diarios, fotos ni PDF. Las navegaciones van a la red y,
  sin conexión, muestran «Sin conexión» (no se promete funcionamiento offline completo).
- PDF y documentos se sirven con `Cache-Control: no-store` (prueba E2E).
- Cerrar sesión borra cachés y da de baja el service worker.
- Corrección: en la primera visita el service worker provocaba una recarga de la página (evento `controllerchange`
  de `clients.claim()`); ahora solo recarga al aceptar «Actualizar» una versión nueva.
- Manifest con `id`, `start_url /hoy?fuente=app`, íconos (incluido maskable), atajos y orientación libre.
- Instrucciones de instalación por dispositivo en Ajustes → Instalar en tu pantalla de inicio. La web funciona igual
  sin instalar.

## 4. Compatibilidad y dispositivos

| Verificado (emulado en Chromium del contenedor) | No verificado |
| --- | --- |
| Anchos 320, 375, 390, 430, 768, 1024, 1440, 1920 sin desplazamiento horizontal (8 pantallas) | Safari / WebKit y Firefox (sus navegadores no están instalados en el contenedor) |
| Tablet vertical y horizontal, teléfono, escritorio | Edge (motor Chromium, no probado aparte) |
| Claro y oscuro | iPhone, iPad, Android, Mac y Windows reales |
| Teclado (salto al contenido, Escape, FAQ) | Instalación real de la PWA en iOS/Android |
| Descarga de PDF (una sola petición por doble clic) | Impresión física; la vista previa del PDF en headless no muestra el visor |

**No se declara validación en dispositivos reales**: todo lo anterior es emulación.
