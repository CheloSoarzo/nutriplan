// Copia los archivos del OCR local (tesseract.js, Apache-2.0; datos de idioma español, MIT) a public/ocr.
// Así el lector de informes funciona sin descargar nada desde CDN externos: el informe no sale del teléfono.
// public/ocr está en .gitignore: se regenera con npm install / npm run dev / npm run build.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
mkdirSync(join(out, "lang"), { recursive: true });

const tess = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const spa = dirname(require.resolve("@tesseract.js-data/spa/package.json"));

cpSync(join(tess, "dist", "worker.min.js"), join(out, "worker.min.js"));
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
  cpSync(join(core, f), join(out, f));
}
cpSync(join(spa, "4.0.0", "spa.traineddata.gz"), join(out, "lang", "spa.traineddata.gz"));
if (!existsSync(join(out, "lang", "spa.traineddata.gz"))) throw new Error("Faltan los datos de idioma del OCR");
console.log("OCR local listo en public/ocr");
