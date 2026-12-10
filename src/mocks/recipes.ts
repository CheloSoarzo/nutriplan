// Preparaciones de demostración, por título de comida. Son recetas caseras simples, sin valor clínico.
// En la Fase 4 vienen de la biblioteca de recetas revisada.

export type Recipe = {
  minutes: number;
  difficulty: "Fácil" | "Media";
  steps: string[];
  tip?: string;
};

export const RECIPES: Record<string, Recipe> = {
  "Avena con plátano y nueces": {
    minutes: 8,
    difficulty: "Fácil",
    steps: [
      "Calienta la leche en una olla chica a fuego medio, sin que hierva.",
      "Agrega la avena y revuelve 3 a 4 minutos hasta que espese.",
      "Sirve y pon encima el plátano en rodajas y las nueces picadas.",
    ],
    tip: "Puedes dejarla lista la noche anterior en frío (overnight oats) con la misma cantidad de leche.",
  },
  "Marraqueta con huevo y palta": {
    minutes: 10,
    difficulty: "Fácil",
    steps: [
      "Cuece los huevos 9 minutos para duros o 6 para pasados; enfría en agua fría y pela.",
      "Abre la marraqueta y tuéstala si quieres.",
      "Muele la palta con una pizca de sal y limón y úntala.",
      "Agrega el huevo en láminas encima.",
    ],
  },
  "Yogur griego con manzana": {
    minutes: 3,
    difficulty: "Fácil",
    steps: [
      "Pica la manzana en cubos con cáscara.",
      "Mézclala con el yogur. Canela opcional, sin azúcar.",
    ],
  },
  "Pollo con arroz y ensalada chilena": {
    minutes: 10,
    difficulty: "Fácil",
    steps: [
      "Calienta el pollo y el arroz del meal prep en microondas, 2 a 3 minutos, revolviendo a la mitad.",
      "Corta el tomate en pluma y la cebolla en pluma fina; pasa la cebolla por agua fría para quitarle lo fuerte.",
      "Aliña la ensalada con el aceite, sal y un poco de limón.",
      "Sirve con la palta en láminas.",
    ],
    tip: "Pesa el arroz cocido una vez para aprender cómo se ve tu porción.",
  },
  "Porotos con riendas y ensalada": {
    minutes: 90,
    difficulty: "Media",
    steps: [
      "Remoja los porotos la noche anterior; bota el agua.",
      "Cuécelos en agua nueva 60 a 70 minutos hasta que estén blandos.",
      "Sofríe cebolla, zapallo en cubos y ají de color; agrégalo a los porotos.",
      "Suma los tallarines (riendas) los últimos 10 minutos.",
      "Acompaña con la carne a la plancha y la ensalada chilena.",
    ],
    tip: "Rinde para congelar: dura 3 meses en el congelador.",
  },
  "Lentejas con huevo y ensalada": {
    minutes: 10,
    difficulty: "Fácil",
    steps: [
      "Calienta las lentejas del meal prep con un chorrito de agua.",
      "Cuece un huevo 9 minutos o fríelo en sartén antiadherente sin aceite.",
      "Calienta el pollo y sirve todo con la ensalada.",
    ],
  },
  "Sándwich integral de pavo y plátano": {
    minutes: 3,
    difficulty: "Fácil",
    steps: [
      "Arma el sándwich con el pan integral y el jamón de pavo.",
      "Come el plátano aparte, 60 a 90 minutos antes de entrenar.",
    ],
    tip: "Es tu pre-entreno: liviano y con carbohidratos para rendir.",
  },
  "Pan integral con quesillo": {
    minutes: 3,
    difficulty: "Fácil",
    steps: [
      "Tuesta el pan.",
      "Agrega el quesillo en láminas. Tomate y orégano opcionales.",
    ],
  },
  "Salmón con papas y brócoli": {
    minutes: 30,
    difficulty: "Fácil",
    steps: [
      "Precalienta el horno a 200 °C.",
      "Cuece las papas con cáscara 20 minutos en agua con sal.",
      "Pon el salmón en una fuente con sal, pimienta y limón; hornea 12 a 15 minutos.",
      "Cuece el brócoli al vapor 4 a 5 minutos para que quede verde y firme.",
    ],
  },
  "Fideos con salsa de tomate y posta": {
    minutes: 20,
    difficulty: "Fácil",
    steps: [
      "Cuece los fideos en abundante agua con sal según el envase.",
      "Corta la posta en tiras y séllala con el aceite en sartén caliente 3 a 4 minutos.",
      "Agrega la salsa de tomate a la carne y calienta 5 minutos.",
      "Mezcla con los fideos escurridos.",
    ],
  },
  "Pollo con quinoa y brócoli": {
    minutes: 25,
    difficulty: "Fácil",
    steps: [
      "Lava la quinoa en un colador hasta que el agua salga clara.",
      "Cuécela en el doble de agua 15 minutos a fuego bajo, tapada.",
      "Cocina el pollo a la plancha 5 a 6 minutos por lado.",
      "Cuece el brócoli al vapor y aliña todo con el aceite.",
    ],
  },
  "Recuperación: yogur griego con plátano": {
    minutes: 2,
    difficulty: "Fácil",
    steps: [
      "Mezcla el yogur con el plátano en rodajas.",
      "Cómelo dentro de la hora después de entrenar.",
    ],
  },
  "Hidratación y carbohidratos en ruta": {
    minutes: 5,
    difficulty: "Fácil",
    steps: [
      "Prepara dos caramayolas con 500 ml de bebida isotónica cada una.",
      "Toma sorbos cada 15 a 20 minutos, sin esperar a tener sed.",
      "Come el gel a los 60 minutos con agua.",
    ],
    tip: "Prueba siempre en entrenamientos lo que vas a usar en competencia.",
  },
  // Alternativas que propone el asistente al cambiar una comida (src/ai/swaps.ts): toda propuesta trae su preparación.
  "Tostadas integrales con huevo y palta": {
    minutes: 10,
    difficulty: "Fácil",
    steps: [
      "Tuesta el pan integral.",
      "Cuece los huevos 9 minutos para duros o 6 para pasados, o hazlos revueltos en sartén antiadherente sin aceite.",
      "Muele la palta con una pizca de sal y limón y úntala en las tostadas.",
      "Pon el huevo encima.",
    ],
  },
  "Yogur griego con avena y plátano": {
    minutes: 3,
    difficulty: "Fácil",
    steps: [
      "Pon el yogur en un pocillo.",
      "Agrega la avena cruda; si la prefieres blanda, déjala reposar 5 minutos en el yogur.",
      "Suma el plátano en rodajas. Canela opcional, sin azúcar.",
    ],
  },
  "Sándwich de pavo y quesillo": {
    minutes: 3,
    difficulty: "Fácil",
    steps: [
      "Tuesta el pan integral si quieres.",
      "Arma el sándwich con el jamón de pavo y el quesillo en láminas.",
      "Tomate y lechuga opcionales.",
    ],
  },
  "Plátano con nueces": {
    minutes: 2,
    difficulty: "Fácil",
    steps: [
      "Pela el plátano y córtalo en rodajas.",
      "Acompáñalo con las nueces picadas o enteras.",
    ],
    tip: "Fácil de llevar: las nueces en un frasco chico y el plátano entero.",
  },
  "Posta negra con papas y ensalada chilena": {
    minutes: 30,
    difficulty: "Fácil",
    steps: [
      "Cuece las papas con cáscara 20 minutos en agua con sal.",
      "Seca la posta con papel, sálala y séllala en sartén bien caliente con el aceite, 3 a 4 minutos por lado.",
      "Déjala reposar 3 minutos y córtala en láminas contra la fibra.",
      "Corta tomate y cebolla en pluma; pasa la cebolla por agua fría y aliña con sal y limón.",
    ],
  },
  "Posta negra con papas y ensalada": {
    minutes: 30,
    difficulty: "Fácil",
    steps: [
      "Cuece las papas con cáscara 20 minutos en agua con sal.",
      "Seca la posta con papel, sálala y séllala en sartén bien caliente con el aceite, 3 a 4 minutos por lado.",
      "Déjala reposar 3 minutos y córtala en láminas contra la fibra.",
      "Sirve con la ensalada de tomate y cebolla aliñada con sal y limón.",
    ],
  },
  "Plátano con pan integral": {
    minutes: 2,
    difficulty: "Fácil",
    steps: [
      "Tuesta el pan integral si quieres.",
      "Cómelo con el plátano, 60 a 90 minutos antes de entrenar.",
    ],
    tip: "Es tu pre-entreno: liviano y con carbohidratos para rendir.",
  },
  "Marraqueta con huevo": {
    minutes: 8,
    difficulty: "Fácil",
    steps: [
      "Cuece el huevo 9 minutos para duro o hazlo revuelto en sartén antiadherente sin aceite.",
      "Abre la marraqueta y tuéstala si quieres.",
      "Rellena con el huevo. Tomate opcional.",
    ],
  },
  "Salmón con arroz y brócoli": {
    minutes: 25,
    difficulty: "Fácil",
    steps: [
      "Precalienta el horno a 200 °C.",
      "Cuece el arroz: 1 taza de arroz por 2 de agua con sal, 15 a 18 minutos tapado a fuego bajo (o usa el del meal prep).",
      "Pon el salmón en una fuente con sal, pimienta y limón; hornea 12 a 15 minutos.",
      "Cuece el brócoli al vapor 4 a 5 minutos para que quede verde y firme.",
    ],
  },
  "Pollo al horno con papas y ensalada chilena": {
    minutes: 40,
    difficulty: "Fácil",
    steps: [
      "Precalienta el horno a 200 °C.",
      "Corta las papas en gajos, mézclalas con la mitad del aceite, sal y orégano, y hornéalas 15 minutos.",
      "Agrega el pollo con sal, pimienta y ajo, y hornea todo 20 a 25 minutos más, hasta que el pollo no quede rosado al centro.",
      "Corta tomate y cebolla en pluma; pasa la cebolla por agua fría y aliña con el resto del aceite, sal y limón.",
    ],
  },
  "Tortilla de huevos con ensalada y pan integral": {
    minutes: 12,
    difficulty: "Fácil",
    steps: [
      "Bate los huevos con sal y pimienta; puedes sumar cebollín o espinaca picada.",
      "Calienta el aceite en sartén antiadherente a fuego medio y vierte los huevos.",
      "Cocina 3 a 4 minutos, dala vuelta con un plato y cocina 2 minutos más.",
      "Sirve con la ensalada aliñada con limón y el pan integral tostado.",
    ],
  },
};

// Preparación básica por ingrediente, para una comida que no tenga receta escrita (por ejemplo, una futura
// propuesta nueva). Así ninguna comida del plan ni del asistente queda sin preparación.
const BASIC_STEP: Record<string, string> = {
  pollo:
    "Cocina el pollo a la plancha 5 a 6 minutos por lado, hasta que no quede rosado al centro.",
  carne:
    "Sella la posta en sartén bien caliente 3 a 4 minutos por lado y córtala contra la fibra.",
  salmon:
    "Hornea el salmón a 200 °C 12 a 15 minutos con sal, pimienta y limón.",
  huevo:
    "Cuece el huevo 9 minutos para duro o hazlo revuelto en sartén antiadherente.",
  arroz:
    "Cuece el arroz: 1 taza por 2 de agua con sal, 15 a 18 minutos tapado a fuego bajo.",
  quinoa: "Lava la quinoa y cuécela en el doble de agua 15 minutos, tapada.",
  papa: "Cuece las papas con cáscara 20 minutos en agua con sal.",
  fideos: "Cuece los fideos en abundante agua con sal según el envase.",
  brocoli: "Cuece el brócoli al vapor 4 a 5 minutos.",
  ensalada: "Corta tomate y cebolla en pluma y aliña con sal y limón.",
  lentejas: "Calienta las lentejas con un chorrito de agua.",
  porotos: "Calienta los porotos con un chorrito de agua.",
  avena:
    "Cocina la avena 3 a 4 minutos en la leche, o mézclala cruda con el yogur.",
  pan_integral: "Tuesta el pan.",
  marraqueta: "Abre la marraqueta y tuéstala si quieres.",
  palta: "Muele la palta con sal y limón.",
};

export function recipeFor(meal: {
  title: string;
  items: { foodId: string }[];
}): Recipe | undefined {
  const known = RECIPES[meal.title];
  if (known) return known;
  const steps = meal.items
    .map((i) => BASIC_STEP[i.foodId])
    .filter((s): s is string => !!s);
  if (!meal.items.length) return undefined;
  steps.push("Sirve todo junto con las porciones indicadas arriba.");
  return {
    minutes: Math.min(30, 5 + steps.length * 5),
    difficulty: "Fácil",
    steps,
  };
}
