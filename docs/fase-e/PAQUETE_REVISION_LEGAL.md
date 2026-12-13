# eat4fun — Paquete para revisión legal (fase E4)

Fecha: 13/12/2026. **No es asesoría legal ni declara cumplimiento.** Ordena los hechos y las preguntas para que una
abogada o un abogado con experiencia en protección de datos revise antes de la beta abierta y del lanzamiento. Los
textos de `/privacidad` y `/terminos` son preliminares.

## 1. Marco a revisar

- **Ley 19.628** y la **Ley 21.719**, que la reforma. Según publicaciones especializadas, la Ley 21.719 rige desde el
  **1 de diciembre de 2026** (IAPP, febrero de 2026). La Agencia de Protección de Datos Personales y sus instrucciones
  aplican desde esa fecha. Las cláusulas contractuales modelo para transferencias internacionales se aprobaron en
  diciembre de 2025 y quedan sujetas a ratificación de la Agencia. Hay proyectos en trámite que modifican la definición
  de datos sensibles y las multas: **verificar el texto vigente**.
- Ley 19.496 (consumidor) para suscripciones, cobros recurrentes, prueba gratis, retracto y reembolsos.
- Normativa del SII para boletas electrónicas.
- Términos de Google (Gemini API), Mercado Pago, Brevo, Cloudflare y Vultr (acuerdos de procesamiento de datos).

## 2. Hechos del tratamiento

| Tema | Hecho |
|---|---|
| Datos que se tratan | Cuenta (nombre, correo), perfil (nacimiento, sexo, estatura, peso), **datos de salud** (condiciones marcadas, embarazo y lactancia, alergias, mediciones, bioimpedancia), registro de comidas, minutas, conversaciones con el asistente, memoria, pagos (sin tarjeta) |
| Base de licitud | Consentimiento expreso para datos de salud (`app.consent`, con versión y fecha, revocable); contrato para la cuenta |
| Menores | Solo mayores de 18 años, validado en el servidor |
| **Ubicación (decisión del 13/12/2026)** | **Servidor en Vultr São Paulo, Brasil**: transferencia internacional de datos personales y de salud. Ya se informa en `/privacidad` («Dónde se guardan tus datos») |
| Otras transferencias | Google Gemini (si la persona activa la IA en la nube: mensaje, resumen del día, restricciones, sin correo ni condiciones de salud), Brevo (correo), Cloudflare (red), Mercado Pago (pago), Google (inicio de sesión). Respaldos externos propuestos en Cloudflare R2, jurisdicción UE (**otra transferencia**, aún no activa) |
| Retención | Mientras exista la cuenta; respaldos hasta 14 días; al restaurar una copia, las cuentas eliminadas se vuelven a eliminar (registro de bajas); pagos sin nombre por obligación tributaria; eventos y uso de IA 400 días; registro de administración 24 meses |
| Derechos | Exportar, eliminar y retirar el consentimiento desde la app; acceso y corrección por correo; respuesta en 15 días hábiles |
| Seguridad | RLS por persona, cifrado en tránsito, respaldos cifrados con clave fuera del servidor, registro de acciones de administración, mínimo acceso. Hallazgos abiertos en la matriz de riesgos y en el informe privado del servidor |
| Grupos (pareja y familia) | Adultos con cuentas propias; privacidad por defecto; consentimiento por persona y revocable |

## 3. Preguntas para la revisión

1. **Transferencia internacional a Brasil** de datos sensibles: ¿basta con el consentimiento expreso informado y con
   cláusulas contractuales con Vultr? ¿Brasil (LGPD) puede considerarse un país con nivel adecuado? ¿Qué debe decir
   exactamente la política?
2. Transferencias a Google (IA), Brevo, Cloudflare y Mercado Pago, y la futura copia en R2 (UE): ¿qué hace falta en cada
   caso (contrato, cláusulas, aviso)?
3. ¿Hay que registrar el tratamiento o nombrar un delegado de protección de datos para este volumen?
4. ¿La retención de respaldos de 14 días y el registro de bajas cumplen el derecho de supresión?
5. Retención del registro de administración (24 meses) y de los pagos.
6. Texto del consentimiento para datos de salud y para la IA en la nube: claridad, granularidad y revocación.
7. Prueba gratis de 5 días, activación manual, cobro, reembolsos (hoy un reembolso no quita los días otorgados) y
   derecho de retracto.
8. Avisos: no es un servicio médico ni de diagnóstico; derivación en casos de riesgo.
9. Procedimiento ante brechas de seguridad: plazos y a quién se notifica.
10. Beta cerrada: consentimiento específico, sin cobro y con la posibilidad de borrar todo al terminar.

## 4. Entregables que se esperan de la revisión

Texto final de `/privacidad`, `/terminos` y del consentimiento, más la lista de contratos o cláusulas que hay que firmar
con proveedores y las decisiones de retención. Se implementan en una fase aparte. **Hasta entonces no se declara
cumplimiento legal.**
