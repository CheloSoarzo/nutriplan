# Estudio de factibilidad: eat4fun en App Store y Google Play (fase D)

Fecha: 13-12-2026. **Solo estudio.** No se publicó ninguna aplicación, no se crearon cuentas de desarrollador, no
se contrató nada y no se tocó Mercado Pago. Las condiciones de las tiendas cambian a menudo: antes de decidir hay
que releer las páginas oficiales citadas al final.

## 1. Recomendación

Mantener **una sola arquitectura**: la aplicación web actual (Next.js + PostgreSQL) como fuente única, y cuando se
decida ir a las tiendas, envolverla con **Capacitor** (Ionic; versión 8.5 publicada el 31-07-2026, la 9 en
desarrollo). Capacitor carga la misma interfaz en un WebView nativo y agrega plugins para lo que la web no cubre
bien (cámara, notificaciones, almacenamiento seguro, enlaces profundos). No conviene una reescritura en React Native
o Flutter: duplicaría la interfaz y los tiempos de prueba sin una ventaja clara para eat4fun.

Antes de empezar se necesita una decisión de Chelo sobre **cobros dentro de las apps** (sección 4), porque es lo
que más cambia el costo y el diseño.

## 2. Cómo quedaría

| Pieza | Web (hoy) | App con Capacitor |
| --- | --- | --- |
| Interfaz | Next.js en el navegador | La misma interfaz, cargada desde eat4fun.cl o empaquetada |
| Datos | PostgreSQL vía /api | Igual (misma cuenta, mismo backend) |
| Sesión | Cookie de Better Auth | Cookie del WebView o token en almacenamiento seguro (Keychain / Keystore) |
| Instalación | Opcional (PWA, Ajustes → Instalar) | Desde la tienda |

Dos modos posibles: (a) **app que carga eat4fun.cl** (actualizaciones inmediatas, pero Apple pide que la app aporte
más que un sitio web empaquetado, guía 4.2 «Minimum Functionality»), o (b) **interfaz empaquetada** con llamadas a la
API (más trabajo: Next.js con renderizado en servidor no se exporta tal cual a archivos estáticos). Recomendación:
empezar con (a) más funciones nativas reales (cámara, notificaciones, enlaces profundos, compartir PDF) para cumplir
4.2, y evaluar (b) solo si Apple lo exige.

## 3. Requisitos funcionales por tema

| Tema | Situación actual | Qué haría falta en la app |
| --- | --- | --- |
| Inicio de sesión con Google | OAuth web con redirección a /api/auth/callback/google | Google no permite su inicio de sesión dentro de WebViews embebidos: usar el navegador del sistema (SFSafariViewController / Custom Tabs) con enlace de retorno, o el plugin nativo de Google. |
| Enlace mágico por correo | Funciona en web | Necesita **enlaces universales (iOS) y App Links (Android)** para que el enlace del correo abra la app. Requiere publicar `apple-app-site-association` y `assetlinks.json` en eat4fun.cl. |
| Sign in with Apple | Desactivado | La guía 4.8 de Apple exige ofrecer una opción de inicio de sesión equivalente en privacidad cuando la app usa un inicio de sesión de terceros (Google). En la práctica: agregar Sign in with Apple (Better Auth lo soporta) o una opción que cumpla las condiciones de 4.8. Requiere cuenta de Apple Developer. |
| Cámara y fotos | Registro por foto depende de IA con consentimiento | Plugin de cámara de Capacitor; textos de permiso (`NSCameraUsageDescription`). Las fotos no deben quedar en caché del dispositivo. |
| Notificaciones | No existen | Plugin de notificaciones push (APNs / Firebase Cloud Messaging). Requiere backend de envío y consentimiento. Hoy no hay notificaciones reales, así que no se deben prometer. |
| Almacenamiento seguro | La web no guarda datos clínicos en el dispositivo | Si se usa token, guardarlo en Keychain/Keystore (plugin de almacenamiento seguro), nunca en localStorage. Mantener la regla: datos de salud solo en el servidor. |
| PDF | Descarga y vista previa en el navegador | Abrir/compartir con la hoja nativa (plugins de sistema de archivos y compartir). |
| Eliminación de cuenta | Existe en Ajustes (exportar y eliminar) | Apple (5.1.1(v)) y Google Play exigen poder iniciar la eliminación de la cuenta desde la app; Google pide además un enlace web. Ya se cumple en lo funcional. |
| Integraciones deportivas | No existen (fuera de alcance de la fase D) | HealthKit / Health Connect requieren justificación y revisión adicional. No se inició. |
| Privacidad en tiendas | Política en /privacidad (texto preliminar) | Apple: etiqueta de privacidad («nutrition label») y manifiesto de privacidad. Google: sección «Seguridad de los datos». Los datos de salud se declaran como sensibles. Necesita revisión legal. |

## 4. Suscripciones y cobros (punto crítico)

- **Apple:** la guía 3.1.1 exige compras dentro de la app (In-App Purchase) para desbloquear contenido o
  suscripciones digitales. Desde el 1-5-2025 en la **tienda de EE. UU.** se permiten enlaces a compras externas; en
  el resto (incluido Chile) siguen las restricciones, salvo regímenes especiales (UE, «reader apps», que no aplica a
  eat4fun). **No se puede asumir que Mercado Pago se use dentro de la app de iOS.**
- **Google Play:** en marzo de 2026 Google anunció tarifas nuevas y la posibilidad de usar sistemas de cobro propios
  junto al de Google o enlazar a la web, con despliegue escalonado: EEE, Reino Unido y EE. UU. al 30-6-2026; Australia
  al 30-9-2026; Corea y Japón al 31-12-2026; **resto del mundo al 30-9-2027**. Tarifa anunciada para suscripciones
  recurrentes: 10 %. Para Chile, hasta que llegue ese despliegue, rige la política anterior de facturación de Google
  Play (verificar en la consola al momento de decidir).
- **Opciones para eat4fun:**
  1. App gratuita para personas con cuenta activa, sin vender ni mencionar precios dentro de la app; el pago
     presencial o web sigue fuera. Es el camino más simple, pero Apple revisa caso a caso si la app «induce» a comprar
     fuera; no se debe enlazar a la compra.
  2. Ofrecer In-App Purchase (Apple) y Google Play Billing con el mismo precio o uno ajustado por la comisión, y
     sincronizar el estado de la suscripción con el servidor (notificaciones de servidor de App Store y Google Play).
  3. Esperar a que el régimen de Google para «resto del mundo» esté vigente antes de lanzar en Android.
- La modalidad comercial central (`commercial_config`, `salesEnabled: false`) ya permite modelar precios por canal
  más adelante sin tocar el resto del producto.

## 5. Costos conocidos (no contratados)

| Concepto | Valor | Fuente |
| --- | --- | --- |
| Apple Developer Program | USD 99 al año | developer.apple.com/programs |
| Google Play Console | USD 25, pago único | play.google.com/console |
| Comisión tiendas | Variable por país y programa (ver sección 4) | Páginas oficiales |

Los valores de Apple y Google Play Console son los publicados históricamente; verificar al contratar. No se incluye
el costo de equipos (se necesita un Mac con Xcode para compilar iOS; el MacBook de Chelo sirve).

## 6. Riesgos

- Rechazo por guía 4.2 si la app solo envuelve el sitio.
- Inicio de sesión con Google en WebView bloqueado por Google si no se usa el navegador del sistema.
- Cobros: Mercado Pago dentro de iOS no está permitido en Chile para contenido digital.
- Datos de salud: las tiendas exigen declararlos y una política de privacidad revisada legalmente.
- Mantenimiento: cada versión de iOS/Android y de Capacitor requiere pruebas en dispositivos reales.

## 7. Plan sugerido (requiere autorización; no iniciado)

1. Decidir el modelo de cobro dentro de las apps.
2. Agregar Sign in with Apple y enlaces universales / App Links (archivos en eat4fun.cl).
3. Proyecto Capacitor en el mismo repositorio (`apps/movil`), cargando eat4fun.cl, con cámara, compartir PDF y
   almacenamiento seguro.
4. Pruebas en dispositivos reales (iPhone, Android de gama media, iPad) — en esta fase solo hubo emuladores de
   navegador, **no dispositivos reales**.
5. Cuentas de desarrollador (Chelo), fichas de tienda, etiquetas de privacidad, revisión legal y envío a revisión.

## Fuentes consultadas (13-12-2026)

- Apple, App Review Guidelines (4.2, 4.8, 3.1.1, 5.1.1): https://developer.apple.com/app-store/review/guidelines/
- Apple, actualización de guías para EE. UU. (1-5-2025), reportado en https://www.iclarified.com/97192/apple-updates-app-store-rules-to-allow-external-purchase-links-in-us
- Google, «A new era for choice and openness» (marzo 2026): https://android-developers.googleblog.com/2026/03/a-new-era-for-choice-and-openness.html
- Ionic, «Capacitor 8.5 released» (31-7-2026): https://ionic.io/blog/capacitor-8-5-released
- Capacitor, política de soporte: https://capacitorjs.com/docs/v8/main/reference/support-policy
