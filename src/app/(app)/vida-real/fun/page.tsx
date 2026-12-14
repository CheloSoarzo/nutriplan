import { loadBook } from "@/server/plans";
import { FunFlow } from "./fun-flow";

// Momento FUN (C3): comidas que la persona disfruta, planificadas. Nunca «comida trampa», premio ni falta.
export default function MomentoFun() {
  const dishes = loadBook()
    .recetas.filter((r) => r.etiquetas.includes("fun"))
    .map((r) => ({ id: r.id, name: r.nombre, moments: r.momentos }));
  return <FunFlow dishes={dishes} />;
}
