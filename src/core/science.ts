// Bibliografía de «Nuestra ciencia» (fase D). Solo referencias reales que el código usa de verdad, cada una con la
// función de eat4fun que respalda. Verificadas el 13-12-2026 (título, autoría, año, revista, DOI o enlace oficial).
// Regla: no agregar referencias que el producto no aplique, ni afirmar que eat4fun está validado clínicamente.

export type Reference = {
  id: string;
  authors: string;
  title: string;
  /** null: página institucional sin fecha de publicación visible (se indica la fecha de consulta). */
  year: number | null;
  source: string;
  doi?: string;
  url: string;
  /** Qué parte de eat4fun se apoya en esta referencia (y en qué archivo del código, para auditarlo). */
  supports: string;
  code: string;
};

export const REFERENCES: Reference[] = [
  {
    id: "mifflin1990",
    authors: "Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO",
    title: "A new predictive equation for resting energy expenditure in healthy individuals",
    year: 1990,
    source: "American Journal of Clinical Nutrition 51(2):241–247",
    doi: "10.1093/ajcn/51.2.241",
    url: "https://pubmed.ncbi.nlm.nih.gov/2305711/",
    supports: "Estimación del gasto en reposo con tu edad, sexo, estatura y peso (base de tu energía diaria).",
    code: "src/core/targets.ts",
  },
  {
    id: "acsm2016",
    authors: "Thomas DT, Erdman KA, Burke LM",
    title:
      "Position of the Academy of Nutrition and Dietetics, Dietitians of Canada, and the American College of Sports Medicine: Nutrition and Athletic Performance",
    year: 2016,
    source: "Journal of the Academy of Nutrition and Dietetics 116(3):501–528",
    doi: "10.1016/j.jand.2015.12.006",
    url: "https://pubmed.ncbi.nlm.nih.gov/26917108/",
    supports: "Ajuste de energía y carbohidratos según el tipo de día y el entrenamiento; grasa mínima; consejos antes, durante y después de entrenar.",
    code: "src/core/targets.ts, src/core/sport-fuel.ts",
  },
  {
    id: "issn2017",
    authors: "Jäger R, Kerksick CM, Campbell BI, et al.",
    title: "International Society of Sports Nutrition Position Stand: protein and exercise",
    year: 2017,
    source: "Journal of the International Society of Sports Nutrition 14:20",
    doi: "10.1186/s12970-017-0177-8",
    url: "https://pubmed.ncbi.nlm.nih.gov/28642676/",
    supports: "Proteína diaria por kilo de peso para personas que entrenan (eat4fun usa 1,8 g/kg; 2,0 g/kg si el objetivo es bajar grasa).",
    code: "src/core/targets.ts",
  },
  {
    id: "burke2011",
    authors: "Burke LM, Hawley JA, Wong SHS, Jeukendrup AE",
    title: "Carbohydrates for training and competition",
    year: 2011,
    source: "Journal of Sports Sciences 29(sup1):S17–S27",
    doi: "10.1080/02640414.2011.585473",
    url: "https://pubmed.ncbi.nlm.nih.gov/21660838/",
    supports: "Carbohidratos según la duración e intensidad de la sesión y el día previo a una competencia.",
    code: "src/core/sport-fuel.ts",
  },
  {
    id: "jeukendrup2014",
    authors: "Jeukendrup A",
    title: "A step towards personalized sports nutrition: carbohydrate intake during exercise",
    year: 2014,
    source: "Sports Medicine 44(Suppl 1):S25–S33",
    doi: "10.1007/s40279-014-0148-z",
    url: "https://pubmed.ncbi.nlm.nih.gov/24791914/",
    supports: "Carbohidratos durante sesiones largas (gramos por hora según duración).",
    code: "src/core/sport-fuel.ts",
  },
  {
    id: "iom2005",
    authors: "Institute of Medicine (National Academies)",
    title: "Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids",
    year: 2005,
    source: "The National Academies Press, Washington DC",
    doi: "10.17226/10490",
    url: "https://nap.nationalacademies.org/catalog/10490",
    supports: "Rangos de referencia de macronutrientes (grasa no menor a un 20 % de la energía).",
    code: "src/core/targets.ts",
  },
  {
    id: "fao2003",
    authors: "FAO",
    title: "Food energy – methods of analysis and conversion factors (FAO Food and Nutrition Paper 77)",
    year: 2003,
    source: "Organización de las Naciones Unidas para la Alimentación y la Agricultura, Roma",
    url: "https://www.fao.org/3/Y5022E/Y5022E00.htm",
    supports: "Energía calculada desde proteínas, carbohidratos y grasas con los factores generales 4/4/9.",
    code: "src/core/nutrition.ts",
  },
  {
    id: "fdc",
    authors: "U.S. Department of Agriculture, Agricultural Research Service",
    title: "FoodData Central (SR Legacy, abril de 2018)",
    year: 2018,
    source: "USDA ARS. Dominio público (CC0 1.0)",
    url: "https://fdc.nal.usda.gov/",
    supports: "Composición nutricional del catálogo de alimentos (cada alimento guarda su identificador FDC).",
    code: "db/catalog/FUENTES.md",
  },
  {
    id: "fsis_temps",
    authors: "USDA Food Safety and Inspection Service",
    title: "Safe Minimum Internal Temperature Chart",
    year: null,
    source: "USDA FSIS, página institucional (consultada en diciembre de 2026)",
    url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart",
    supports: "Temperaturas internas seguras en recetas y meal prep (aves 74 °C, carne molida 71 °C, pescado 63 °C).",
    code: "src/core/food-safety.ts",
  },
  {
    id: "fsis_leftovers",
    authors: "USDA Food Safety and Inspection Service",
    title: "Leftovers and Food Safety",
    year: null,
    source: "USDA FSIS, página institucional (consultada en diciembre de 2026)",
    url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety",
    supports: "Sobras: refrigerar dentro de 2 horas y consumir dentro de 3 a 4 días.",
    code: "src/core/food-safety.ts",
  },
  {
    id: "who_5keys",
    authors: "Organización Mundial de la Salud",
    title: "Cinco claves para la inocuidad de los alimentos (manual)",
    year: 2006,
    source: "OMS, ISBN 9789241594639",
    url: "https://www.who.int/publications/i/item/9789241594639",
    supports: "Mantener los alimentos fríos bajo 5 °C y calientes sobre 60 °C (avisos de despensa, sobras y meal prep).",
    code: "src/core/food-safety.ts",
  },
];
