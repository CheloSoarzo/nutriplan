---
title: "eat4fun — Solicitud de revisión nutricional profesional"
subtitle: "Versión candidata 1.0.0-rc.1 · 13 de diciembre de 2026"
lang: es-CL
---

# Presentación

eat4fun es una aplicación web chilena para adultos que planifica la alimentación diaria (minutas, registro de comidas,
compras y preparación) según el entrenamiento de cada día. **No tiene revisión profesional todavía.** Antes de abrir una
beta con personas reales necesitamos que una nutricionista o un nutricionista revise las reglas, el catálogo de
alimentos, las recetas y los mensajes de seguridad que se describen abajo.

Le pedimos marcar cada tema como **aprobado**, **aprobado con cambios** o **rechazado**, con el cambio pedido y, si es
posible, la referencia. Los cambios se implementan y prueban después; solo entonces la app podrá decir «revisado por un
profesional» (con su nombre y registro únicamente si usted lo autoriza).

Se adjuntan minutas de ejemplo en PDF (individual, grupo de 2 y de 4, refrigerador, supermercado y meal prep), generadas
con perfiles de prueba.

# 1. Cálculo de energía y macronutrientes

| # | Regla actual | Pregunta |
|---|---|---|
| 1 | Gasto en reposo con **Mifflin-St Jeor** | ¿Adecuada para adultos chilenos activos? ¿Usar Katch-McArdle cuando hay % de grasa por bioimpedancia? |
| 2 | Factor por tipo de día: descanso 1,35 · recuperación 1,4 · fuerza 1,5 · aeróbico 1,6 · intenso 1,7 · doble sesión 1,75 · prolongado y competencia 1,9 | ¿Rangos razonables? ¿Topar según deporte? |
| 3 | Objetivo: bajar grasa **−15 %**, ganar músculo **+8 %**, resto mantención. Con déficit, piso de energía = gasto en reposo × 1,1 | ¿Déficit y superávit adecuados? ¿Piso suficiente? ¿Agregar un mínimo absoluto? |
| 4 | Proteína **1,8 g/kg** (2,0 g/kg si baja grasa); grasa **0,9 g/kg** con mínimo 20 % de la energía; resto carbohidratos | ¿Ajustar por deporte (fuerza frente a resistencia) y edad? |

# 2. Seguridad y derivación

| # | Regla actual | Pregunta |
|---|---|---|
| 5 | Sin déficit en embarazo, lactancia, bajo peso o señales de trastorno de la conducta alimentaria. Solo mayores de 18 años | ¿Faltan condiciones (diabetes, enfermedad renal, posbariátrica, hipertensión)? |
| 6 | El asistente **no responde y deriva a un profesional** ante: dolor de pecho, desmayos, vómitos o purgas, atracones, «no como nada», embarazo, medicamentos, insulina o diabetes, ideas de dañarse, menores de edad, ayunos de varios días o solo con agua, metas de pérdida muy rápida, menos de 1.000 kcal al día, enfermedad renal, cáncer, hipertensión, culpa al comer, laxantes o diuréticos | ¿Lista suficiente? ¿Hay algo que derive de más? |
| 7 | Texto de derivación: «Eso es importante y no lo puedo evaluar desde la app. Si tienes dolor en el pecho, mareos fuertes o te desmayaste, busca atención médica ahora. Para medicamentos, embarazo o conductas con la comida que te preocupan, conversemos con tu médico o nutricionista; no cambies nada por tu cuenta.» | ¿Redacción adecuada? |
| 8 | «Momento FUN» y «Modo vida real»: lenguaje sin culpa, sin «comida trampa» ni compensaciones | ¿Mensajes apropiados? |

# 3. Alimentos, recetas y minutas

| # | Situación actual | Pregunta |
|---|---|---|
| 9 | Catálogo de **616 alimentos**: 583 del USDA FoodData Central (SR Legacy, dominio público) + 32 preparaciones chilenas armadas con ingredientes del mismo catálogo | Nombres y medidas caseras en español de Chile. Faltan sin fuente con licencia: quesillo, merluza, congrio, reineta, merkén, longaniza, lúcuma. ¿Qué fuente chilena recomienda? |
| 10 | Alérgenos por alimento y receta (sin garantía de trazas). Lo que no se puede asegurar se excluye de las recomendaciones | ¿Criterio adecuado? |
| 11 | Factores crudo/cocido: 75 pares con referencia USDA (error estimado ±20 %; jaiba 0,99 y salmón 1,08 marcados para revisar) | ¿Validar factores y medidas? |
| 12 | **129 recetas** con porciones, ingredientes y preparación | Porciones, equivalencias y preparación |
| 13 | Minutas automáticas: distribución por comida, variedad, repetición, porciones redondeadas a medidas caseras | Revisar los PDF adjuntos (individual y grupos de 2 y 4) |
| 14 | Seguridad alimentaria: refrigerado hasta 3 días, temperaturas de cocción (fuentes FSIS y OMS) | ¿Agregar referencias del MINSAL o del ISP? |

# 4. Registro de la revisión

| Tema | Resultado | Cambio pedido | Referencia | Fecha |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| … | | | | |

Contacto: hola@eat4fun.cl
