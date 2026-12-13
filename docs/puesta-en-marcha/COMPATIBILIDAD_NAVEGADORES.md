# Compatibilidad Firefox y WebKit (1.0.0-rc.1)

Punto de partida (CI run 49137487801): Firefox 110/117 (7 fallas), WebKit 111/117 (6 fallas).
Resultado final (13/12/2026, misma suite de 117 pruebas, sin borrar pruebas ni bajar expectativas):

| Navegador | Resultado | Base |
|---|---|---|
| Chromium (perfil iPhone 15 Pro) | 117/117 | PostgreSQL 17 |
| Firefox 1543 (viewport iPhone, táctil) | 117/117 | PostgreSQL 16 |
| WebKit 2359 (perfil iPhone 15 Pro) | 117/117 | PostgreSQL 16 |
| Unitarias (vitest) | 458/458 | PostgreSQL 16 |

Una prueba adicional (`landing.spec.ts`, regenerar capturas) se salta siempre salvo con `CAPTURE_LANDING=1`; no cuenta.

## Errores reales de la aplicación (corregidos)

1. **/plan se desplazaba en horizontal (WebKit, 459 px).** Los textos solo para lectores de pantalla de la tira de días quedaban fuera del contenedor con scroll. Corrección: el contenedor es `relative` (`src/app/(app)/plan/page.tsx`). Afecta a Safari en iPhone.
2. **Texto escrito antes de que la página terminara de cargar se perdía (WebKit).** En «Registrar comida → texto», si la persona escribía antes de la hidratación, la app decía «Aún no reconozco alimentos». Corrección: al hidratar se lee el valor ya escrito (`src/app/(app)/registro/capture.tsx`).
3. **Cerrar sesión podía quedarse sin salir.** Si borrar cachés o el service worker fallaba (WebKit con almacenamiento restringido), no se navegaba a /entrar. Corrección: la limpieza es tolerante a fallas y la salida ocurre siempre (`src/app/(app)/ajustes/page.tsx`, `src/lib/clear-user-data.ts`).

## Errores de las pruebas (corregidos sin cambiar lo que se verifica)

- **Firefox corría la suite móvil con perfil de escritorio.** Playwright no emula `isMobile` en Firefox; ahora usa el viewport, densidad y pantalla táctil del iPhone (`playwright.config.ts`).
- **Captura de página completa > 32.767 px** (límite de Firefox/WebKit): la captura usa escala CSS cuando supera el límite (`screens.spec.ts`).
- **Ruido de consola en WebKit:** peticiones propias abortadas al navegar se registran como «access control checks». Se espera a que la red quede quieta antes de seguir (`fixtures.ts`, `c2.spec.ts`, `diario.spec.ts`). Las pruebas siguen fallando ante cualquier error de consola real.
- **Prueba sin conexión:** en WebKit `page.route` no intercepta peticiones que pasan por el service worker; esa prueba bloquea el service worker para simular la caída de red (`diario.spec.ts`). La app no cachea /api, así que el comportamiento probado es el mismo.
- **Carreras de navegación:** `router.refresh()` interrumpía la navegación siguiente (`c3.spec.ts`).
- **Prueba de anchos 320–1920:** recorre 6 anchos × varias pantallas; se marcó `test.slow()` (más tiempo, mismas verificaciones).

## Observado, no corregido (menor)

- La landing hace 5 llamadas privadas que responden 401 a visitantes sin sesión (en todos los navegadores). No muestra error ni expone datos.

## No verificado

- Dispositivos reales (Safari en iPhone/Mac, Android, instalación PWA, cámara, impresión). Ver `GUIA_PRUEBAS_DISPOSITIVOS_REALES.md`. Los motores de Playwright no reemplazan estas pruebas.
