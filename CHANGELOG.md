# Registro de cambios

## 0.1.1 — 10/12/2026 · Ajuste tras revisión

- Todos los días parten como descanso; agregar un entrenamiento en Hoy, Plan o Calendario cambia el tipo de día y recalcula la minuta al instante, con opción de deshacer (ADR-005).
- Entrenamientos guardados en el navegador del prototipo; "Restablecer el prototipo" los limpia.
- La anamnesis ya no pide días fijos de entrenamiento.
- El asistente responde con el tipo de día real.
- Pruebas: 21 unitarias y 35 de navegador.

## 0.1.0 — 10/12/2026 · Fase 1: prototipo navegable

- 15 pantallas mobile-first con modo claro, oscuro y automático.
- Botón central de registro rápido (toque: abanico; mantener: voz) y pestaña Plan con Minuta y Calendario (D34).
- Motor de personalidad con 5 estilos, trato masculino, femenino o neutro, apelativos autorizados uno a uno, palabras bloqueadas, regla de push sin garabatos y modo prudente (D13, D33).
- Verificación de factibilidad de macros (±2 %) y validación de etiquetas (±15 %) en `src/core`.
- Adaptadores de IA simulados (visión, voz, asistente) y parser local de texto que funciona sin IA.
- Registro ADR (D1–D34, ADR-000 a ADR-003) y roadmap con costos por categoría.
- Pruebas: 15 unitarias y 34 de navegador.
