---
title: "eat4fun — Solicitud de revisión legal (protección de datos)"
subtitle: "Versión candidata 1.0.0-rc.1 · 13 de diciembre de 2026"
lang: es-CL
---

# Presentación

eat4fun es una aplicación web chilena para adultos que planifica la alimentación según el entrenamiento y trata **datos
de salud**. Antes de abrir una beta con personas reales y antes del lanzamiento comercial, solicitamos una revisión de
protección de datos y consumidor. Este documento **no es asesoría legal ni declara cumplimiento**: ordena los hechos y
las preguntas. Los textos actuales de la política de privacidad y los términos (eat4fun.cl/privacidad y
eat4fun.cl/terminos) son preliminares.

# 1. Marco a revisar

- Ley 19.628 y Ley 21.719, que la reforma (según publicaciones especializadas, rige desde el 1 de diciembre de 2026;
  **verificar el texto vigente** y las instrucciones de la Agencia de Protección de Datos Personales).
- Ley 19.496 del consumidor: suscripciones, prueba gratis, retracto y reembolsos.
- Normativa del SII para boletas electrónicas.
- Términos y acuerdos de tratamiento de datos de los proveedores: Vultr, Google (inicio de sesión y Gemini), Brevo,
  Cloudflare y Mercado Pago.

# 2. Hechos del tratamiento

| Tema | Hecho |
|---|---|
| Datos | Cuenta (nombre, correo); perfil (fecha de nacimiento, sexo, estatura, peso); **datos de salud** (condiciones marcadas, embarazo y lactancia, alergias, mediciones, bioimpedancia); registro de comidas; minutas; conversaciones con el asistente; pagos (sin datos de tarjeta) |
| Base de licitud | Consentimiento expreso para datos de salud, con versión y fecha, revocable desde la app; contrato para la cuenta |
| Menores | Solo mayores de 18 años, validado en el servidor |
| **Ubicación** | Servidor en **Vultr São Paulo, Brasil** (decisión definitiva del 13/12/2026): transferencia internacional de datos personales y de salud. La política ya lo informa |
| Otras transferencias | Google Gemini, solo si la persona activa la IA en la nube (mensaje, resumen del día y restricciones; sin correo ni condiciones de salud); Brevo (correo); Cloudflare (red); Mercado Pago (pago); Google (inicio de sesión). **Propuesta:** copias de respaldo cifradas en Cloudflare R2 con jurisdicción de la **Unión Europea** (no activa; requiere esta revisión) |
| Retención | Mientras exista la cuenta. **Respaldos: máximo 14 días** (aprobado por el propietario sujeto a esta revisión). Si se restaura una copia, las cuentas eliminadas después se vuelven a eliminar automáticamente. Pagos sin nombre por obligación tributaria. Eventos de uso y de IA: 400 días. Registro de acciones de administración: 24 meses |
| Derechos | Exportar, eliminar la cuenta y retirar el consentimiento desde la app; acceso y corrección por correo |
| Seguridad | Aislamiento por persona en la base de datos, cifrado en tránsito, respaldos cifrados cuya clave para abrirlos queda fuera del servidor, registro de acciones de administración, acceso mínimo |
| Pareja y familia | Adultos con cuentas propias; privacidad por defecto; consentimiento por persona y revocable |
| Pagos | Hoy desactivados. Previstos: presencial o Mercado Pago; prueba gratis de 5 días con activación manual |

# 3. Preguntas

1. Transferencia internacional a **Brasil** de datos sensibles: ¿basta el consentimiento expreso informado y las
   cláusulas del proveedor? ¿Puede considerarse a Brasil (LGPD) un país con nivel adecuado? ¿Qué debe decir la política?
2. Transferencias a Google, Brevo, Cloudflare y Mercado Pago, y la copia de respaldo en la **UE**: ¿qué requiere cada una
   (contrato, cláusulas modelo, aviso)?
3. ¿Hay que registrar el tratamiento o designar un delegado de protección de datos para este volumen?
4. ¿Respaldos de hasta 14 días y la re-eliminación al restaurar cumplen el derecho de supresión?
5. Retención del registro de administración (24 meses) y de los pagos.
6. Texto del consentimiento para datos de salud y para la IA en la nube: claridad, granularidad y revocación.
7. Prueba gratis, activación manual, cobro, reembolsos (hoy un reembolso no quita los días ya otorgados) y retracto.
8. Avisos de que no es un servicio médico ni de diagnóstico, y derivación en casos de riesgo.
9. Procedimiento ante brechas de seguridad: plazos y a quién notificar.
10. Beta cerrada (10 a 20 adultos, sin cobro): consentimiento específico y borrado al terminar.

# 4. Entregables esperados

Texto final de la política de privacidad, los términos y el consentimiento; lista de contratos o cláusulas por firmar con
proveedores; decisión sobre la retención de respaldos y sobre la copia en la UE.

Contacto: hola@eat4fun.cl
