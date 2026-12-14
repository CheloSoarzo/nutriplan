// «Nuestra ciencia» (fase D): bibliografía real que el código usa, con la función que respalda cada referencia.
// No afirma validación clínica. Fuente única: src/core/science.ts.
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site";
import { REFERENCES } from "@/core/science";

export const metadata: Metadata = {
  title: "Nuestra ciencia",
  description: "Las referencias científicas e institucionales en que se apoyan los cálculos de eat4fun, y qué parte de la app respalda cada una.",
  alternates: { canonical: "/ciencia" },
};

export default function Ciencia() {
  return (
    <>
      <SiteHeader />
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-[900px] px-5 pb-20 pt-12 focus:outline-none md:px-8">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent-strong">Nuestra ciencia</p>
        <h1 className="mt-3 text-[36px] font-semibold leading-tight tracking-tight md:text-[46px]">Reglas claras, fuentes que puedes revisar.</h1>
        <div className="mt-6 space-y-4 text-[16px] leading-relaxed text-ink-2">
          <p>
            eat4fun calcula tus objetivos y tu minuta con fórmulas y recomendaciones publicadas. Aquí está cada referencia que usamos, con el enlace a la fuente y la
            parte de la app que se apoya en ella.
          </p>
          <p className="rounded-control border border-line bg-surface px-4 py-3 text-[15px] text-ink">
            Importante: eat4fun no ha sido validado clínicamente y sus reglas todavía no tienen una revisión profesional formal. Es orientación general para
            adultos sanos: no diagnostica, no trata enfermedades y no reemplaza a un nutricionista o a un médico.
          </p>
        </div>

        <h2 className="mt-12 text-[24px] font-semibold tracking-tight">Bibliografía</h2>
        <ol className="mt-5 space-y-4" data-testid="bibliografia">
          {REFERENCES.map((r, i) => (
            <li key={r.id} id={r.id} className="rounded-card border border-line bg-surface p-5">
              <p className="text-[13px] font-semibold text-ink-3">[{i + 1}]</p>
              <p className="mt-1 text-[15px] leading-relaxed">
                {r.authors} ({r.year ?? "s. f."}). <cite className="font-semibold not-italic">{r.title}</cite>. {r.source}.
              </p>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
                {r.doi && (
                  <a href={`https://doi.org/${r.doi}`} className="font-medium text-accent-strong underline underline-offset-4" rel="noopener noreferrer">
                    DOI {r.doi}
                  </a>
                )}
                <a href={r.url} className="font-medium text-accent-strong underline underline-offset-4" rel="noopener noreferrer">
                  Ver fuente
                </a>
              </p>
              <p className="mt-3 text-[14px] text-ink-2">
                <span className="font-semibold text-ink">En eat4fun: </span>
                {r.supports}
              </p>
            </li>
          ))}
        </ol>

        <h2 className="mt-12 text-[24px] font-semibold tracking-tight">Lo que hacemos con cuidado</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>Si un alimento no tiene un dato nutricional, queda como desconocido; nunca se completa con cero.</li>
          <li>Una alergia es una restricción estricta. Aun así, no podemos garantizar ausencia de trazas ni de contaminación cruzada.</li>
          <li>Los pesos crudos que aparecen en la lista de compras son estimaciones (±20 %) y lo indicamos en cada caso.</li>
          <li>Con algunas condiciones de salud la app no genera minuta y te sugiere atención profesional.</li>
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
