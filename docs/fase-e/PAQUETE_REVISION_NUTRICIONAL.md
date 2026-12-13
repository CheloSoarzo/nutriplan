# eat4fun — Paquete para revisión nutricional profesional (fase E4)

Fecha: 13/12/2026. **Nada de esto tiene revisión profesional todavía.** Este paquete reúne lo que una nutricionista o un
nutricionista necesita revisar antes de la beta abierta y del lanzamiento. La app ya avisa en pantalla y en la política
de privacidad que las reglas no están validadas.

## 1. Qué revisar, dónde está y qué se pide

| # | Tema | Dónde | Pregunta concreta |
|---|---|---|---|
| 1 | Gasto en reposo | `src/core/targets.ts`: Mifflin-St Jeor | ¿Es adecuada para adultos chilenos activos? ¿Se requiere otra fórmula con % de grasa (Katch-McArdle) cuando hay bioimpedancia? |
| 2 | Factores por tipo de día | `DAY_FACTOR`: descanso 1,35 · recuperación 1,4 · fuerza 1,5 · aeróbico 1,6 · intenso 1,7 · doble 1,75 · prolongado y competencia 1,9 | ¿Rangos razonables? ¿Hay que topar según el deporte? |
| 3 | Objetivo | Bajar grasa −15 %, ganar músculo +8 %, resto mantención | ¿Déficit y superávit adecuados? ¿Hace falta un piso de energía absoluto? |
| 4 | Macronutrientes | Proteína 1,8 g/kg (2,0 si baja grasa), grasa 0,9 g/kg con mínimo 20 % de la energía, resto carbohidratos | ¿Conviene ajustar según el deporte (resistencia frente a fuerza) y la edad? |
| 5 | Protecciones | `safetyFor`: sin déficit en embarazo, lactancia, bajo peso o TCA; solo mayores de 18 años | ¿Faltan condiciones (diabetes, enfermedad renal, posbariátrica)? ¿Qué mensaje de derivación usar? |
| 6 | Alergias y restricciones | `src/core/restrictions.ts`, `db/catalog/alergenos.json` | Lista de alérgenos por alimento y receta (no se garantizan trazas). Lo indeterminado se excluye de las recomendaciones |
| 7 | Catálogo | 616 alimentos: 583 USDA SR Legacy + 32 recetas chilenas (`db/catalog/FUENTES.md`) | Nombres y medidas caseras en español de Chile; brechas sin fuente (quesillo, merluza, congrio, reineta, merkén, longaniza, lúcuma) |
| 8 | Crudo, cocido y rendimientos | `db/catalog/RENDIMIENTOS.md` (75 pares con id de FDC; jaiba 0,99 y salmón 1,08 marcados) | Validar factores; error estimado ±20 % |
| 9 | Recetas | 129 recetas (`db/catalog/recetas-minuta.json`) | Porciones, ingredientes, preparación y equivalencias |
| 10 | Minutas | Motor `src/core/planner.ts`; ejemplos en `ejemplos-pdf/` (individual, grupo de 2 y de 4) | Distribución por comida, variedad, repetición, porciones y redondeos |
| 11 | Seguridad alimentaria | `src/core/science.ts` (FSIS, OMS): refrigerado hasta 3 días, temperaturas | Agregar referencias chilenas (MINSAL/ISP) |
| 12 | Momento FUN y vida real | Textos de la app | Lenguaje sin culpa ni compensación |
| 13 | Asistente | Respuestas sin IA (`src/ai/plan-intents.ts`) y protocolo Gemini | Casos de riesgo y derivación |

## 2. Material que se entrega

- PDF de ejemplo: individual, «para cocinar», refrigerador, supermercado y meal prep (`ejemplos-pdf/`, grupo de 2 y 4).
- Capturas de la app (fases C y D).
- Este documento con los números exactos de las reglas.
- Bibliografía de «Nuestra ciencia» (`src/core/science.ts`).

## 3. Cómo se registra la revisión

Una tabla por tema con: aprobado / aprobado con cambios / rechazado, el cambio pedido, la referencia y la fecha. Los
cambios se implementan en una fase aparte, con pruebas. Solo después la app puede decir «revisado por un profesional»,
con nombre y registro profesional si se autoriza mostrarlos. **Hasta entonces no se declara validación profesional.**
