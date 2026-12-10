// Preparaciones de demostración, por título de comida. Son recetas caseras simples, sin valor clínico.
// En la Fase 4 vienen de la biblioteca de recetas revisada.

export type Recipe = { minutes: number; difficulty: "Fácil" | "Media"; steps: string[]; tip?: string };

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
    steps: ["Pica la manzana en cubos con cáscara.", "Mézclala con el yogur. Canela opcional, sin azúcar."],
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
    steps: ["Arma el sándwich con el pan integral y el jamón de pavo.", "Come el plátano aparte, 60 a 90 minutos antes de entrenar."],
    tip: "Es tu pre-entreno: liviano y con carbohidratos para rendir.",
  },
  "Pan integral con quesillo": {
    minutes: 3,
    difficulty: "Fácil",
    steps: ["Tuesta el pan.", "Agrega el quesillo en láminas. Tomate y orégano opcionales."],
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
    steps: ["Mezcla el yogur con el plátano en rodajas.", "Cómelo dentro de la hora después de entrenar."],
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
};
