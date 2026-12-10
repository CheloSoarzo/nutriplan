# Roadmap de eat4fun

Roadmap vivo del proyecto. Reemplaza a la sección 18 de la propuesta v0.3 (que queda como referencia histórica).
Última actualización: 10/12/2026, después de la aprobación de la arquitectura v0.3 y de las decisiones D13–D34 (ver [`docs/adr`](adr/README.md)).

Regla de todas las fases: cada fase termina con pruebas en verde, documentación y registro de cambios actualizados, y **aprobación de Chelo antes de seguir**. Sin despliegues, commits remotos, contrataciones ni solicitudes de acceso comercial sin autorización.

## Hitos

1. **Alfa interna** (al terminar la Fase 7): Chelo y usuarios demo.
2. **Piloto gratuito en Templo M** (D23): después de la validación nutricional y de privacidad.
3. **Lanzamiento comercial**: con pagos (pasarela postergada por D19) y producción autorizada.

## Fases

| # | Fase | Estado | Notas |
| --- | --- | --- | --- |
| 1 | Diseño y prototipo navegable | **En revisión** | 18 pantallas (incluye detalle de comida con preparación, Agregar InBody y medidas), modo claro y oscuro, datos ficticios, IA simulada. Ver [`fase-1.md`](fase-1.md) |
| 2 | Base: Docker local, PostgreSQL con roles y RLS, Better Auth, organizaciones, consentimientos, almacenamiento cifrado, auditoría, PWA | Pendiente | Todo autoadministrado y open source (ADR-001) |
| 3 | Motor nutricional y seguridad clínica: jerarquía de restricciones, factibilidad, tipos de día por entrenamiento | Pendiente | Reglas clínicas como borrador (D9) |
| 4 | Catálogo y recetas, código de barras (ZXing), Open Food Facts (ODbL), catálogo colaborativo con revisión (D31) | Pendiente | |
| 5 | Anamnesis progresiva y evaluación | Pendiente | |
| 6 | Minutas, comidas libres y Hoy | Pendiente | |
| 7 | Compras y meal prep | Pendiente | Hito: alfa interna |
| 8 | Actividad física y calendario: manual, planificadas, recurrentes, competencias, FIT/TCX/GPX, deduplicación | Pendiente | Polar con cuenta propia de desarrollador; adaptadores Garmin, Suunto y Wahoo preparados sin solicitar acceso (D26). Strava postergado (D25) |
| 9 | IA multimodal: benchmark con platos chilenos (D30), foto del plato, etiqueta, refrigerador, carta, voz | Pendiente | Voz: primero el reconocimiento del dispositivo, luego Whisper local, API pagada como respaldo (D32). Cuotas configurables, pruebas con 5 fotos diarias (D29). Fotos eliminadas al confirmar por defecto (D28) |
| 10 | Eventos, personalidad, perfil de comunicación y asistente IA | **Adelantada en parte** (asistente con IA, ADR-010 y ADR-011) | Biblioteca de mensajes escrita por el equipo con IA (D14); vocabulario según preferencias de cada adulto (D33) |
| 11 | Composición corporal y panel Templo M | Pendiente | Requiere informes Kinegun de ejemplo. Extracción local primero, IA como respaldo (D17) |
| 12 | Seguimiento, progreso, despensa y notificaciones | Pendiente | |
| — | Validación nutricional y de privacidad, revisión legal (D10, D11, D23) | Pendiente | Hito: piloto gratuito en Templo M |
| 13 | Suscripciones y pagos | Postergada (D19) | Solo la arquitectura `PaymentProvider`; sin pasarela ni facturación contratada (D18) |
| 14 | Producción | Requiere autorización | Reutilizar infraestructura existente si no compromete el aislamiento (ADR-001) |
| — | Después: app con Capacitor (D27), HealthKit y Health Connect, Garmin/Suunto/Wahoo cuando se autoricen | Futuro | |

## Costos por categoría

Clasificación obligatoria de ADR-001. Las cifras de IA vienen de la proyección v0.3 (supuestos documentados ahí) y se reemplazan por consumo medido durante el piloto (D20, D29).

| Categoría | Qué incluye | Hoy (Fase 1–8, desarrollo local) |
| --- | --- | --- |
| Desembolsos reales | Pagos efectivamente hechos | **$0**. Todo corre en el computador de desarrollo con herramientas gratuitas |
| Costos variables por consumo | IA (visión, texto, voz) y comisiones de pago por transacción | Tope: USD 50 al mes (en el backend y en AI Studio). Meta: menos de $300 CLP por usuario al mes; estimación con Gemini 3.1 Flash-Lite ≈ $275 CLP, justo bajo la meta; se mide en el panel (ADR-012). Estimación v0.3 con modelo económico: ≈ $120 a $479 por usuario al mes según 0 a 5 fotos diarias; se mide en el benchmark (Fase 9) y en el piloto |
| Costos futuros | Servidor o uso de infraestructura existente, dominio, almacenamiento de respaldos, correo transaccional, emisor de boletas, pasarela de pago (≈ 2,89 % + IVA por cobro en el caso de Flow), cuentas de desarrollador de Apple y Google para la app | Se activan solo con autorización, al acercarse el piloto o el lanzamiento |
| Validaciones profesionales necesarias | Nutricionista (reglas clínicas, minutas, mensajes), revisión legal y de privacidad (Ley 19.628 y Ley 21.719) | Por cotizar antes del piloto; no se presupuestan como gasto mensual |
| Valoración del trabajo propio | Horas de desarrollo, administración y soporte del propietario con IA | Se registra como valoración, no como desembolso |
| Obligaciones tributarias | IVA incluido en el precio de $5.000 (neto ≈ $4.202), impuesto a la renta según régimen | Se separan de las proyecciones antes de impuestos (D18); definir con contador |

## Próximo paso

Revisión personal de la Fase 1 por Chelo. Con su aprobación (y los ajustes que pida), sigue la Fase 2.

Asistente con IA real (Etapa A, 0.3.0–0.4.0, ADR-010 a ADR-012): Gemini 3.1 Flash-Lite de pago por consumo desde el backend (Groq y GPT-6 Luna como alternativas), respuestas estructuradas, fotos de comida, dictado, memoria por persona, presupuesto en USD con tope por persona, panel de consumo y métricas. Siguen, con aprobación de Chelo, la Etapa B (login con Google y enlace por correo, Apple preparado y apagado, base de datos local) y la Etapa C (PWA instalable y sin conexión), según la decisión de Chelo sobre la propuesta técnica.

Lector de bioimpedancia: Fitdays listo con OCR local (ADR-009). Pendiente: PDF con texto y formato InBody propio cuando haya un ejemplo.
