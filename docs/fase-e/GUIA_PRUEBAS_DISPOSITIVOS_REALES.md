# eat4fun — Guía de pruebas en dispositivos reales (fase E3)

Fecha: 13/12/2026. Las pruebas automáticas corren en Chromium con emulación de iPhone 15 Pro y de escritorio. En CI se
agregó un trabajo con **Firefox y WebKit** (motor de Safari), pero sigue siendo **emulación**: no reemplaza un teléfono,
una tablet ni Safari real. Esta guía es para que el propietario (o quien pruebe en la beta) lo verifique a mano.
**Ningún dispositivo real está validado todavía.**

## 1. Dispositivos mínimos

| Equipo | Navegador | Prioridad |
|---|---|---|
| iPhone (iOS 17 o más nuevo) | Safari, y la app instalada en la pantalla de inicio (PWA) | Alta |
| Android de gama media | Chrome, y la app instalada | Alta |
| Mac | Safari y Chrome | Media |
| Windows | Edge o Chrome | Media |
| iPad o tablet Android | Safari o Chrome, en vertical y horizontal | Baja |

## 2. Recorrido (con una cuenta de prueba, nunca con datos reales de otra persona)

Marcar cada paso con ✓, ✗ o «no aplica», anotando el equipo, la versión del sistema y del navegador, y una captura si
algo falla.

1. Portada: se ve completa, los botones «Conoce eat4fun» e «Ir a la app» funcionan y el modo claro y oscuro siguen al
   sistema.
2. Entrar con enlace por correo y con Google. Al volver al navegador, la sesión queda iniciada.
3. Onboarding completo: perfil, consentimiento y trato. El teclado no tapa los campos.
4. Hoy: registrar una comida, agua y «Me la comí tal cual».
5. Minuta semanal: generar, cambiar una comida, bloquear una y ver la versión anterior.
6. PDF: descargar la minuta detallada, la de refrigerador y la de supermercado; abrirlas e imprimir o compartir.
7. Compras y despensa: marcar productos y usar el modo «cocina con lo que tienes».
8. Asistente: escribir, usar la foto (debe pedir la descripción si la IA está apagada) y el dictado si existe.
9. Juntos: invitar a otra cuenta de prueba, aceptar y generar «Comamos juntos».
10. Instalar como app (PWA) y abrirla sin la barra del navegador; las zonas seguras (notch) se respetan.
11. Sin conexión: abrir la app instalada en modo avión. Debe mostrar un aviso y **no** datos clínicos guardados en caché.
12. Accesibilidad: VoiceOver (iOS) o TalkBack (Android) leen la navegación y los botones; el texto grande del sistema no
    rompe la pantalla.
13. Exportar los datos y eliminar la cuenta de prueba.

## 3. Registro

Usar una tabla con las columnas equipo, sistema, navegador, paso, resultado, nota y captura. Los resultados pasan al
checklist de lanzamiento. Un paso con ✗ en un equipo de prioridad alta bloquea la beta abierta, no la beta cerrada.
