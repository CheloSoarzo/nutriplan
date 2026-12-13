# Catálogo de alimentos eat4fun: fuentes, licencias y método

Fase C1 (13/12/2026). Catálogo `2026-12-13-e33ee3502760d51e`: **616 alimentos** = **583 de USDA FoodData Central**
+ **32 recetas chilenas de referencia** + 1 valor de demostración oculto (`gel`, solo para datos de ejemplo antiguos;
no aparece en búsquedas).

## 1. USDA FoodData Central — SR Legacy (abril 2018)

- Descarga: https://fdc.nal.usda.gov/download-datasets/ (único dominio autorizado por Chelo el 13/12/2026).
- Archivo: `FoodData_Central_sr_legacy_food_json_2018-04.zip`
  (sha256 `0fe8ae486a2c8eb42cb96413f058deb51863a46c8fb8eeb4b1fb45006dd338ef`), JSON interno sha256
  `70d4235ae3a2bdf48a7b9eaa1286a83fa67b6f3270436c9ce8b008213f500129` (7.793 alimentos).
- Licencia: **CC0 1.0 (dominio público)**. Texto en fdc.nal.usda.gov: «USDA FoodData Central data are in the public
  domain and they are not copyrighted… published under CC0 1.0 Universal». USDA pide citar la fuente:
  > U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov.
- Cada alimento conserva: FDC id, NDB, fecha de publicación, categoría original de USDA, tipo de dato (SR Legacy),
  licencia y nombre original en inglés (`sourceName`).
- No se usó Foundation Foods (también descargado, no importado) ni datos de marcas comerciales (Branded Foods).
- No se usaron Open Food Facts (licencia ODbL, exige compartir la base derivada) ni aplicaciones competidoras.

### Curación (`seleccion-fdc.tsv`)

Selección manual de 583 alimentos genéricos (no productos de marca de EE. UU.), con:

- nombre en español de Chile y sinónimos (palta/aguacate, frutilla/fresa, poroto/frijol, choclo/maíz, zapallo
  italiano/calabacín, maní/cacahuate…); los cortes de vacuno llevan el nombre chileno y el corte de EE. UU. entre
  paréntesis (p. ej. «Posta negra a la plancha (corte top round)»), porque los cortes no son idénticos;
- categoría de eat4fun (15 del selector) y subcategoría;
- estado: crudo (191), cocido (127), procesado (266) y preparación (32);
- los sinónimos genéricos («arroz», «lentejas», «salmón», «posta») apuntan a la versión cocida, no a la cruda.

### Nutrientes

Energía (1008), proteínas (1003), grasas (1004), carbohidratos (1005), fibra (1079), azúcares (2000), sodio (1093) y
grasas saturadas (1258), por 100 g (o 100 ml en líquidos).

- **Lo desconocido queda desconocido (null), nunca 0.** Sin dato en USDA: azúcares 61, fibra 11, grasas saturadas 2,
  sodio 1. Una receta con un ingrediente sin dato tampoco informa ese total.
- **Energía declarada** por USDA (`kcalSource: declarada`); se guarda aparte la estimación Atwater 4/4/9
  (`kcalAtwater`) solo como referencia. Ejemplo: vino tinto 85 kcal/100 ml declaradas vs 11 con 4/4/9 (el alcohol
  no entra en 4/4/9).
- Líquidos (62): base en ml con densidad tomada de las medidas caseras de USDA (p. ej. leche 1,035 g/ml).
- Porciones caseras traducidas de las medidas de USDA («1 unidad mediana», «1 taza»), con su id de porción. 123
  alimentos no tienen porción en USDA: se registran en gramos.
- Todos los alimentos visibles tienen energía y macronutrientes completos (aptos para planificar).

## 2. Recetas chilenas de referencia (`recetas-cl.json`)

32 preparaciones que no existen en USDA: marraqueta, hallulla, pan amasado, ensalada chilena, pebre, porotos con
riendas, lentejas, garbanzos, cazuela de vacuno y de pollo, carbonada, charquicán, pino, empanada de pino y de queso,
pastel de choclo, humitas, sopaipilla, completo italiano, churrasco italiano, chacarero, lomito italiano, Barros Luco,
mote con huesillos, pollo arvejado, tomaticán, ensalada de porotos verdes, salsa de tomate casera, pantrucas, sopa de
verduras, sándwich de ave palta y paila marina.

- Cada receta lista ingredientes del catálogo (trazables a su FDC id) y gramos, porción de referencia, rendimiento y
  supuestos explícitos (pérdida de agua al hornear, aceite absorbido al freír…). Sus valores se calculan desde los
  ingredientes: **son aproximados** y se muestran como «Receta de referencia eat4fun (valor aproximado)».
- No se inventaron equivalencias: lo que no se pudo construir con ingredientes trazables quedó fuera.
- Sin revisión de un nutricionista todavía.

## 3. Alérgenos (`alergenos.json`)

USDA no informa alérgenos. La clasificación es propia y conservadora, por categoría, subcategoría e id:
`contiene`, `puede contener` y si la información es completa o **incompleta** (118 alimentos elaborados: pan,
embutidos, salsas, recetas). Las recetas heredan los alérgenos de sus ingredientes. Con una alergia, lo que «puede
contener» se excluye y lo incompleto se advierte («revisa la etiqueta»). **No se garantiza ausencia de trazas ni de
contaminación cruzada.** Falta revisión profesional.

## 4. Brechas conocidas (no se rellenaron con datos inventados)

La chirimoya sí está (USDA «Cherimoya, raw»). Los demás alimentos de abajo no están en SR Legacy y **no se
agregaron**: no hay una fuente autorizada con licencia verificada. Mientras tanto la persona puede crearlos como
alimento propio con los valores de la etiqueta (nunca valen cero por defecto). Lista priorizada (C2), por cuánto se
comen en Chile y cuánto pesan en una minuta:

| Prioridad | Alimento | Por qué importa | Fuentes posibles (todas: **licencia por verificar, requiere autorización de Chelo**) |
|---|---|---|---|
| 1 | Quesillo | Once y desayuno; reemplazo directo del queso fresco | Tabla de composición de alimentos chilenos (INTA, U. de Chile); etiqueta nutricional del fabricante (Reglamento Sanitario de los Alimentos) |
| 2 | Merluza | Pescado más barato y común | Tabla INTA; tablas LATINFOODS/FAO INFOODS |
| 3 | Porotos granados | Plato de temporada (verano) | Tabla INTA |
| 4 | Reineta | Pescado frecuente en almuerzos | Tabla INTA; LATINFOODS |
| 5 | Longaniza y chorizo chileno | Asados y completos; mucho sodio y grasa | Etiquetas de fabricantes (varían por marca: mejor como alimento propio) |
| 6 | Congrio | Caldillo | Tabla INTA |
| 7 | Lúcuma | Postres y helados | Tabla INTA; Tablas peruanas de composición de alimentos (INS/CENAN, Perú) |
| 8 | Merkén | Condimento; aporta poco a la energía del día | Etiqueta del fabricante |

Antes de importar cualquiera: confirmar licencia y condiciones de uso por escrito, pedir permiso de acceso al dominio,
guardar fuente, fecha y referencia por alimento, y no copiar equivalencias que la fuente no publique. Open Food Facts
no se usa (licencia ODbL, ver auditoría).

### Porciones y pesos (revisión C2)

- Se quitaron porciones de EE. UU. que no sirven en Chile (lata, bistec, sobre, barra, envase, sándwich) y las
  «unidades» de más de 400 g. Quedan taza, cucharada, cucharadita y unidades razonables.
- Todos los gramos del catálogo son **peso comestible**: sin cáscara, hueso, piel ni desechos. SR Legacy no trae el
  peso bruto ni el porcentaje de desecho por alimento, así que eat4fun **no calcula peso bruto** (no se inventa).
- Crudo y cocido son alimentos distintos (por ejemplo, arroz crudo y arroz cocido). La lista de compras convierte
  cocido → crudo con la proporción de nutrientes de USDA y lo marca «estimado».
- Cada persona puede guardar el peso real de su unidad (su marraqueta, su plátano) en `app.food_unit`. Solo cambia
  los gramos de la unidad para esa persona; los valores por 100 g no cambian.

## 4 b. Biblioteca de recetas de la minuta (`recetas-minuta.json`)

65 recetas chilenas simples, escritas para eat4fun (contenido propio, sin copiar recetarios). Cada una usa solo
alimentos del catálogo, en gramos comestibles; los nutrientes se calculan con el catálogo, nunca se escriben a mano.
Tiempo, dificultad, equipo y costo relativo (bajo/medio/alto) son estimaciones del equipo, marcadas como tales.
Falta revisión nutricional profesional.

## 4 c. Tipografía y logo de los PDF

Inter (Rasmus Andersson), licencia SIL Open Font License 1.1: `assets/fonts/OFL.txt`. El logo es el de eat4fun.

## 5. Cómo se actualiza

```sh
# 1) Descargar el JSON de SR Legacy desde fdc.nal.usda.gov a una carpeta temporal (no se guarda en el repositorio)
# 2) Generar el catálogo y los índices (valida ids, nombres, FDC ids y recetas)
CATALOG_DATE=AAAA-MM-DD node scripts/catalog-build.mjs /ruta/FoodData_Central_sr_legacy_food_json_2018-04.json
# 3) Importar a PostgreSQL (incremental por hash; desactiva lo que ya no viene, no borra)
npm run db:migrate   # o: npm run catalog:import
```

La app lee el catálogo desde `app.food` (PostgreSQL). En uso normal no consulta servicios externos ni usa IA para
buscar. El diario guarda una copia de los valores al registrar, así que actualizar el catálogo no cambia lo ya
registrado.
