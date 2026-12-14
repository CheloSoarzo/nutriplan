// Buscador de alimentos (fase C1): determinista, sin IA. Tolera tildes, mayúsculas, plural y errores de tipeo,
// usa sinónimos («aguacate» → palta) y prioriza el nombre que se usa en Chile.

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ%\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Singular aproximado en español: «porotos» → «poroto», «limones» → «limon», «nueces» → «nuez». */
export function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith("ces")) return w.slice(0, -3) + "z";
  if (/(ones|ales|eles|iles|oles|ules|ares|eres|ires|ores|ures|anes|enes|ines|unes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("es") && /[^aeiou]es$/.test(w) && !/(ques|gues)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}

const STOP = new Set(["de", "del", "la", "el", "los", "las", "con", "en", "y", "a", "al", "un", "una", "sin"]);

export const tokens = (s: string) =>
  normalize(s)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map(singular);

/** Distancia de edición con transposición (Damerau–Levenshtein restringida), con tope para cortar temprano. */
export function editDistance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** Errores de tipeo que se aceptan según el largo de la palabra. */
const tolerance = (len: number) => (len <= 3 ? 0 : len <= 5 ? 1 : 2);

/** Una palabra de la búsqueda calza con una palabra del alimento (exacta, inicio o con un error de tipeo). */
function wordScore(q: string, w: string, last: boolean): number {
  if (q === w) return 1;
  if (last && w.startsWith(q) && q.length >= 2) return 0.85; // autocompletado mientras escribe
  if (w.startsWith(q) && q.length >= 4) return 0.8;
  // Errores de tipeo: casi nunca en la primera letra. Exigirla evita confundir «quesillo» con «huesillo».
  if (q[0] !== w[0]) return 0;
  const t = tolerance(q.length);
  if (t && editDistance(q, w, t) <= t) return 0.7;
  if (last && q.length >= 4 && editDistance(q, w.slice(0, q.length), 1) <= 1) return 0.6;
  return 0;
}

export type Searchable = { id: string; name: string; synonyms: string[]; category: string; subcategory?: string };

/** Puntaje de un alimento para una búsqueda (0 = no calza). El nombre chileno pesa más que un sinónimo. */
export function scoreFood(query: string, f: Searchable): number {
  const q = tokens(query);
  if (!q.length) return 0;
  const fields: { words: string[]; weight: number; full: string }[] = [
    { words: tokens(f.name), weight: 1, full: tokens(f.name).join(" ") },
    ...f.synonyms.map((s) => ({ words: tokens(s), weight: 0.9, full: tokens(s).join(" ") })),
  ];
  // Comparación sin artículos ni plural: «cazuela vacuno» = «Cazuela de vacuno».
  const qFull = q.join(" ");
  let best = 0;
  for (const field of fields) {
    let sum = 0;
    for (let i = 0; i < q.length; i++) {
      const s = Math.max(0, ...field.words.map((w) => wordScore(q[i], w, i === q.length - 1)));
      if (!s) {
        sum = 0;
        break;
      }
      sum += s;
    }
    if (!sum) continue;
    let score = (sum / q.length) * field.weight;
    if (field.full === qFull) score += 0.5; // nombre exacto
    else if (field.full.startsWith(qFull)) score += 0.25;
    // Menos palabras sobrantes = más cerca de lo que buscó («palta» antes que «aceite de palta»).
    score -= Math.min(0.2, (field.words.length - q.length) * 0.05);
    best = Math.max(best, score);
  }
  return best;
}

export type SearchOptions = {
  category?: string | null;
  limit?: number;
  /** Alimentos con más uso para la persona (favoritos, frecuentes): suben un poco en empates. */
  boost?: Map<string, number>;
};

export function searchCatalog<T extends Searchable>(items: T[], query: string, opts: SearchOptions = {}): T[] {
  const limit = opts.limit ?? 30;
  const pool = opts.category ? items.filter((f) => f.category === opts.category) : items;
  if (!normalize(query)) return pool.slice(0, limit);
  const scored: { f: T; s: number }[] = [];
  for (const f of pool) {
    const s = scoreFood(query, f);
    if (s > 0) scored.push({ f, s: s + (opts.boost?.get(f.id) ?? 0) });
  }
  return scored
    .sort((a, b) => b.s - a.s || a.f.name.length - b.f.name.length || a.f.name.localeCompare(b.f.name))
    .slice(0, limit)
    .map((x) => x.f);
}
