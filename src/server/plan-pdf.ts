// PDF de la minuta (fases C2 y C3). Se arma SOLO con datos guardados (la versión de la minuta y la lista de compras),
// sin IA. Formatos: A (detallado, A4 vertical), D (compacto: platos y porciones sin instrucciones largas), B
// (refrigerador, A4 horizontal, letra que aprovecha el espacio) y C (supermercado, A4 vertical). Además, el PDF de
// meal prep (renderPrepPdf). C3: logo oficial para fondo blanco, colores de marca, encabezado en cada página y
// paginación que evita páginas con una sola comida.
// Opciones: blanco y negro, mostrar u ocultar nombre, calorías, macronutrientes y horarios (ocultar se aplica a todo
// el documento), incluir equivalencias y lista de compras, rango de días y un QR que abre la minuta DENTRO de eat4fun
// (requiere iniciar sesión; el QR solo lleva el identificador de la minuta, nunca datos de salud ni tokens).
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { PlanDayOut, PlanMeal, RecipeBook, Catalog } from "@/core/planner";
import { agree, consolidate, cookingAmount, nameWithState, SHOP_CATEGORIES } from "@/core/plan-shopping";
import { SAFETY_SOURCES } from "@/core/food-safety";
import { prepItemText, type PrepPlan, type PrepOptions } from "@/core/meal-prep";
import type { PlanView, ShoppingItem } from "./plans";

export type PdfFormat = "a" | "b" | "c" | "d";
export type PdfOptions = {
  format: PdfFormat;
  bw: boolean;
  name: string | null;
  kcal: boolean;
  macros: boolean;
  times: boolean;
  equivalences: boolean;
  shopping: boolean;
  qr: boolean;
  from?: string;
  to?: string;
  /** URL de la app para el QR (p. ej. https://eat4fun.cl). */
  appUrl: string;
  /** Fecha y hora de generación (texto ya formateado en la zona de la app). */
  generatedAt: string;
  /** Fase C4: minuta del grupo (nombre del grupo y ruta del QR, que solo abre con una cuenta del grupo). */
  family?: { group: string; qrPath: string };
};

/** Base de las cantidades del documento. En el grupo son TOTALES para cocinar (suma de las porciones de cada
 *  integrante), nunca «por persona»: la porción de cada uno se ve en su cuenta o en el reparto autorizado. */
export function amountsBasis(o: Pick<PdfOptions, "family">): string {
  return o.family
    ? "Cantidades totales para todo el grupo (suma de las porciones de cada integrante), en peso comestible"
    : "Cantidades para una persona, en peso comestible";
}

/** Fase E1: tres cantidades distintas, cada una en su lugar. */
export const THREE_AMOUNTS =
  "La tabla de cada comida es la cantidad para comer (peso comestible, cocido si dice cocido); bajo ella va el peso crudo estimado para cocinar; la lista de supermercado trae lo que hay que comprar, redondeado.";

/** Versión de catálogo o recetas solo si tiene el formato real (fecha-huella); nunca «Catálogo x». */
export const versionText = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}-[0-9a-z]{2,}$/i.test(v) ? v : "sin versión registrada");

const qrUrl = (o: PdfOptions, planId: string) => `${o.appUrl.replace(/\/$/, "")}${o.family ? o.family.qrPath : `/plan?minuta=${planId}`}`;

const FONT_DIR = path.join(process.cwd(), "assets/fonts");
const LOGO = (bw: boolean) => path.join(process.cwd(), `assets/pdf/${bw ? "logo-bn" : "logo"}.png`);
const SLOGAN = "Come. Disfruta. Evoluciona.";
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

const longDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
};
const dayTitle = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${d} de ${MONTHS[m - 1]}`;
};
/** «Del 14 al 20 de diciembre de 2026» (sin repetir mes ni año si coinciden). */
function periodText(days: PlanDayOut[]) {
  const [y1, m1, d1] = days[0].date.split("-").map(Number);
  const [y2, m2, d2] = days[days.length - 1].date.split("-").map(Number);
  if (days.length === 1) return longDate(days[0].date);
  if (y1 === y2 && m1 === m2) return `Del ${d1} al ${d2} de ${MONTHS[m2 - 1]} de ${y2}`;
  if (y1 === y2) return `Del ${d1} de ${MONTHS[m1 - 1]} al ${d2} de ${MONTHS[m2 - 1]} de ${y2}`;
  return `Del ${longDate(days[0].date)} al ${longDate(days[days.length - 1].date)}`;
}
const shortDay = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return { wd: WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()], d: `${d} ${MONTHS[m - 1].slice(0, 3)}` };
};
const n0 = (n: number) => Math.round(n).toLocaleString("es-CL");

// Colores de marca: verde eléctrico (#C4F235) solo en barras y fondos; el texto de acento usa el verde oscuro de la
// app (#3F6B0A, contraste AA sobre blanco y sobre los fondos claros). En blanco y negro todo es negro y grises.
type Palette = { ink: string; muted: string; line: string; accent: string; soft: string; head: string; lime: string; zebra: string };
const COLOR: Palette = { ink: "#0D0F0E", muted: "#4A524C", line: "#D6DBD0", accent: "#3F6B0A", soft: "#F4F9E4", head: "#E9F6C2", lime: "#C4F235", zebra: "#FAFCF4" };
const MONO: Palette = { ink: "#000000", muted: "#3A3A3A", line: "#B5B5B5", accent: "#000000", soft: "#FFFFFF", head: "#E8E8E8", lime: "#000000", zebra: "#F6F6F6" };

type Doc = InstanceType<typeof PDFDocument>;

export function newDoc(landscape: boolean, title: string): Doc {
  const doc = new PDFDocument({
    size: "A4",
    layout: landscape ? "landscape" : "portrait",
    margins: { top: 46, bottom: 54, left: 44, right: 44 },
    bufferPages: true,
    info: { Title: title, Author: "eat4fun", Subject: "Minuta de alimentación (orientación general, no prescripción)", Creator: "eat4fun" },
    compress: true,
  });
  doc.registerFont("r", path.join(FONT_DIR, "Inter-Regular.otf"));
  doc.registerFont("m", path.join(FONT_DIR, "Inter-Medium.otf"));
  doc.registerFont("s", path.join(FONT_DIR, "Inter-SemiBold.otf"));
  doc.registerFont("b", path.join(FONT_DIR, "Inter-Bold.otf"));
  // Fase D: la fuente inicial se fija con el nombre registrado. Si se pasara la ruta en el constructor, pdfkit
  // reconoce la misma fuente bajo otro nombre y no la guarda con la clave «r»: cada doc.font("r") volvía a leer y
  // decodificar el archivo (~6 s en un PDF familiar mensual).
  doc.font("r");
  return doc;
}

function finish(doc: Doc, plan: PlanView | { id: string; shownVersion: number }, c: Palette, running?: string): Promise<Buffer> {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Encabezado corrido desde la página 2: de qué documento es y qué período cubre.
    if (running && i > range.start) {
      const keepTop = doc.page.margins.top;
      doc.page.margins.top = 0;
      const l = doc.page.margins.left;
      const w = doc.page.width - l - doc.page.margins.right;
      doc.font("s").fontSize(7.5).fillColor(c.muted).text(running, l, 22, { width: w, lineBreak: false, ellipsis: true });
      doc.rect(l, 33, 28, 2).fillColor(c.lime).fill();
      doc.page.margins.top = keepTop;
    }
    const bottom = doc.page.height - 34;
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    // Escribir dentro del margen inferior no debe agregar páginas.
    const keep = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.moveTo(left, bottom - 6).lineTo(left + width, bottom - 6).lineWidth(0.5).strokeColor(c.line).stroke();
    doc.font("r").fontSize(7.5).fillColor(c.muted);
    doc.text(`eat4fun · Minuta ${plan.id.slice(0, 8)} · versión ${plan.shownVersion} · Orientación general: no es una prescripción ni cuenta con revisión profesional.`, left, bottom, { width: width - 70, lineBreak: false, ellipsis: true });
    doc.text(`Página ${i - range.start + 1} de ${range.count}`, left + width - 70, bottom, { width: 70, align: "right", lineBreak: false });
    doc.page.margins.bottom = keep;
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (b: Buffer) => chunks.push(b));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

async function header(doc: Doc, plan: PlanView, days: PlanDayOut[], o: PdfOptions, c: Palette, title: string) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top;
  doc.image(LOGO(o.bw), left, top, { width: 140 });
  doc.font("m").fontSize(9).fillColor(c.accent).text(SLOGAN, left + 2, top + 40);
  const qrSize = o.qr ? 62 : 0;
  const rightW = 270;
  const rx = left + width - rightW - (qrSize ? qrSize + 10 : 0);
  doc.font("b").fontSize(16).fillColor(c.ink).text(title, rx, top, { width: rightW, align: "right" });
  doc.font("r").fontSize(8.5).fillColor(c.muted);
  const lines = [
    ...(o.family ? [`Grupo: ${o.family.group}`] : o.name ? [`Para: ${o.name}`] : []),
    periodText(days),
    `Generada el ${o.generatedAt}`,
    `Minuta ${plan.id.slice(0, 8)} · versión ${plan.shownVersion}${plan.shownVersion !== plan.version ? ` (la vigente es la ${plan.version})` : ""}`,
  ];
  doc.text(lines.join("\n"), rx, top + 22, { width: rightW, align: "right", lineGap: 1 });
  if (o.qr) {
    const url = qrUrl(o, plan.id);
    const png = await QRCode.toBuffer(url, { margin: 0, width: 240, color: { dark: "#000000", light: "#FFFFFF" }, errorCorrectionLevel: "M" });
    doc.image(png, left + width - qrSize, top, { width: qrSize });
    doc.font("r").fontSize(6.5).fillColor(c.muted).text(o.family ? "Abre en eat4fun\n(integrantes)" : "Abre en eat4fun\n(con tu cuenta)", left + width - qrSize - 4, top + qrSize + 3, { width: qrSize + 8, align: "center" });
  }
  doc.y = top + Math.max(78, qrSize + 26);
  doc.x = left;
  doc.rect(left, doc.y, width, 3).fillColor(c.lime).fill();
  doc.y += 12;
}

function ensure(doc: Doc, h: number) {
  if (doc.y + h > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
    doc.y = doc.page.margins.top;
  }
}

function section(doc: Doc, text: string, c: Palette) {
  ensure(doc, 40);
  const left = doc.page.margins.left;
  doc.font("b").fontSize(12).fillColor(c.accent).text(text, left, doc.y);
  doc.y += 4;
}

// ---------- A: detallado ----------

function summaryBox(doc: Doc, plan: PlanView, days: PlanDayOut[], o: PdfOptions, c: Palette) {
  if (!o.kcal && !o.macros) return;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const n = days.length;
  const avg = (k: "kcal" | "protein" | "carbs" | "fat") => days.reduce((a, d) => a + d.totals[k], 0) / n;
  const fiberKnown = days.every((d) => d.totals.fiber != null);
  const cells: [string, string][] = [];
  if (o.kcal) cells.push(["Energía promedio", `${n0(avg("kcal"))} kcal/día`]);
  if (o.macros) {
    cells.push(["Proteína", `${n0(avg("protein"))} g`], ["Carbohidratos", `${n0(avg("carbs"))} g`], ["Grasas", `${n0(avg("fat"))} g`]);
    cells.push(["Fibra", fiberKnown ? `${n0(days.reduce((a, d) => a + (d.totals.fiber ?? 0), 0) / n)} g` : "sin datos suficientes"]);
  }
  const y = doc.y;
  const h = 44;
  doc.roundedRect(left, y, width, h, 6).fillColor(c.soft).fill();
  if (o.bw) doc.roundedRect(left, y, width, h, 6).lineWidth(0.6).strokeColor(c.line).stroke();
  const w = width / cells.length;
  cells.forEach(([k, v], i) => {
    doc.font("r").fontSize(8).fillColor(c.muted).text(k, left + i * w + 10, y + 8, { width: w - 14 });
    doc.font("b").fontSize(11.5).fillColor(c.ink).text(v, left + i * w + 10, y + 21, { width: w - 14 });
  });
  doc.y = y + h + 6;
  const ok = days.filter((d) => d.status === "ok").length;
  doc.font("r").fontSize(8).fillColor(c.muted).text(
    `Promedio de ${n} día${n > 1 ? "s" : ""}. ${ok} de ${n} días dentro de las tolerancias del motor (energía ±10 %, proteína 90–135 %, carbohidratos y grasas ±20 %). Valores estimados con USDA FoodData Central.`,
    left,
    doc.y,
    { width },
  );
  doc.y += 8;
}

function ingredientTable(doc: Doc, meal: PlanMeal, o: PdfOptions, c: Palette, left: number, width: number, ctx: PdfContext) {
  const cols = o.macros || o.kcal ? [0.5, 0.16, 0.22, 0.12] : [0.56, 0.18, 0.26, 0];
  const xs = cols.reduce<number[]>((a, w, i) => [...a, i ? a[i - 1] + cols[i - 1] * width : left], []);
  const row = (texts: string[], font: string, color: string, size = 8.5) => {
    const hs = texts.map((t, i) => (cols[i] ? doc.font(font).fontSize(size).heightOfString(t, { width: cols[i] * width - 6 }) : 0));
    const h = Math.max(...hs) + 4;
    ensure(doc, h);
    const y = doc.y;
    texts.forEach((t, i) => {
      if (!cols[i]) return;
      doc.font(font).fontSize(size).fillColor(color).text(t, xs[i] + 3, y + 2, { width: cols[i] * width - 6, align: i === 1 || i === 3 ? "right" : "left" });
    });
    doc.y = y + h;
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.4).strokeColor(c.line).stroke();
  };
  row(["Ingrediente", o.family ? "Total grupo" : "Cantidad", "Medida casera", o.kcal ? "kcal" : o.macros ? "Proteína" : ""], "s", c.muted, 7.5);
  for (const it of meal.items) {
    // Fase E1: el estado se escribe solo donde cambia la cantidad (carnes, pescados, huevos, cereales, legumbres,
    // papa) y concuerda en género y número; las preparaciones no llevan «(preparado)».
    const f = ctx.foods.get(it.foodId);
    row(
      [f ? nameWithState({ ...f, name: it.name }) : it.name, `${n0(it.grams)} ${it.basis}`, it.measure ? `≈ ${it.measure}` : "—", o.kcal ? n0(it.kcal) : o.macros ? `${n0(it.protein)} g` : ""],
      "r",
      c.ink,
    );
  }
}

/** «Para cocinar (peso crudo estimado): arroz blanco grano largo crudo ≈ 160 g · …» o null. */
export function cookingLine(meal: PlanMeal, ctx: Pick<PdfContext, "book" | "foods">): string | null {
  const parts = meal.items.flatMap((it) => {
    const r = cookingAmount(it.foodId, it.grams, ctx.book, ctx.foods);
    if (!r) return [];
    const adj = agree(r.raw.name, "crudo");
    // Si el nombre crudo no lo dice, se agrega el adjetivo concordado antes de un paréntesis final.
    const name = /crud|sec[oa]s?\b/i.test(r.raw.name) ? r.raw.name : r.raw.name.replace(/^(.*?)(\s*\(.*\))?$/, (_m, a: string, b?: string) => `${a} ${adj}${b ?? ""}`);
    return [`${name.charAt(0).toLowerCase()}${name.slice(1)} ≈ ${r.grams.toLocaleString("es-CL")} ${r.raw.basis}`];
  });
  return parts.length ? `Para cocinar (peso crudo estimado, varía según corte y cocción): ${parts.join(" · ")}.` : null;
}

function mealBlock(doc: Doc, meal: PlanMeal, alts: string[], o: PdfOptions, c: Palette, ctx: PdfContext) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  ensure(doc, mealHeight(doc, meal, alts, o, width, ctx));
  const y = doc.y;
  const label = `${o.times ? `${meal.time} · ` : ""}${meal.label}`;
  doc.font("s").fontSize(8.5).fillColor(c.accent).text(label.toUpperCase(), left, y, { characterSpacing: 0.3 });
  doc.font("b").fontSize(11).fillColor(c.ink).text(meal.title + (meal.locked ? "  (bloqueada)" : ""), left, doc.y + 1, { width: width - 150 });
  const after = doc.y;
  const facts: string[] = [];
  if (o.kcal) facts.push(`${n0(meal.totals.kcal)} kcal`);
  if (o.macros) facts.push(`P ${n0(meal.totals.protein)} · C ${n0(meal.totals.carbs)} · G ${n0(meal.totals.fat)} g`);
  if (meal.minutes) facts.push(`${meal.minutes} min${meal.activeMinutes && meal.activeMinutes !== meal.minutes ? ` (${meal.activeMinutes} activos)` : ""}`);
  doc.font("r").fontSize(8).fillColor(c.muted).text(facts.join("   "), left + width - 260, y, { width: 260, align: "right" });
  doc.y = Math.max(after, doc.y) + 3;
  ingredientTable(doc, meal, o, c, left, width, ctx);
  doc.y += 3;
  const cook = cookingLine(meal, ctx);
  if (cook) doc.font("r").fontSize(8).fillColor(c.muted).text(cook, left, doc.y, { width }), (doc.y += 2);
  if (meal.instructions.length) {
    const text = meal.instructions.map((s, i) => `${i + 1}. ${s}`).join("\n");
    ensure(doc, doc.font("r").fontSize(8.5).heightOfString(text, { width }) + 4);
    doc.font("r").fontSize(8.5).fillColor(c.ink).text(text, left, doc.y, { width, lineGap: 1 });
  }
  if (meal.note) doc.font("r").fontSize(8).fillColor(c.muted).text(meal.note, left, doc.y + 2, { width });
  if (o.equivalences && alts.length) doc.font("r").fontSize(8).fillColor(c.muted).text(`Alternativas compatibles: ${alts.join(" · ")}`, left, doc.y + 2, { width });
  doc.y += 10;
}

async function formatA(plan: PlanView, days: PlanDayOut[], o: PdfOptions, ctx: PdfContext): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(false, "Mi minuta eat4fun");
  await header(doc, plan, days, o, c, o.family ? "Minuta del grupo" : "Mi minuta");
  summaryBox(doc, plan, days, o, c);
  doc.font("r").fontSize(8).fillColor(c.muted).text(`${amountsBasis(o)}${o.family ? ". Las instrucciones son para la preparación completa; cada porción individual se ve en la cuenta de cada integrante" : ""}. ${THREE_AMOUNTS}`, doc.page.margins.left, doc.y, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right });
  doc.y += 6;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const usable = doc.page.height - doc.page.margins.top - doc.page.margins.bottom;
  days.forEach((d, i) => {
    // Paginación (fase E1): un día empieza en la misma página si caben su título y su primera comida; las comidas
    // nunca se cortan (mealBlock) y las dos últimas de un día van juntas. Antes se movía el día completo a una
    // página nueva y quedaban medias páginas en blanco.
    const hs = d.meals.map((m) => mealHeight(doc, m, ctx.alternatives(m), o, width, ctx));
    // En el último día las dos últimas comidas van juntas (no queda una comida sola en la última página): si el día
    // tiene dos comidas, el título se mide con ambas para que no quede solo al pie.
    const last = i === days.length - 1;
    const firstH = 36 + (last && hs.length === 2 && hs[0] + hs[1] <= usable ? hs[0] + hs[1] : (hs[0] ?? 0));
    const room = doc.page.height - doc.page.margins.bottom - doc.y;
    if (i > 0 && firstH > room) {
      doc.addPage();
      doc.y = doc.page.margins.top;
    } else if (i > 0) doc.y += 8;
    // El primer día empieza bajo el resumen (no se deja la primera página casi vacía).
    const y = doc.y;
    doc.rect(left, y, width, 24).fillColor(c.head).fill();
    doc.rect(left, y, 4, 24).fillColor(c.lime).fill();
    doc.font("b").fontSize(12.5).fillColor(c.ink).text(dayTitle(d.date), left + 8, y + 6);
    const right: string[] = [];
    if (d.trainings.length) right.push(d.trainings.map((t) => `${t.sport} ${o.times ? `${t.time} ` : ""}(${t.durationMin} min)`).join(", "));
    if (o.kcal) right.push(`${n0(d.totals.kcal)} kcal`);
    if (o.macros) right.push(`P ${n0(d.totals.protein)} · C ${n0(d.totals.carbs)} · G ${n0(d.totals.fat)} g`);
    doc.font("r").fontSize(8.5).fillColor(c.muted).text(right.join("   ·   "), left + 160, y + 8, { width: width - 168, align: "right" });
    doc.y = y + 32;
    if (d.notices.length && (o.kcal || o.macros)) doc.font("r").fontSize(8).fillColor(c.muted).text(d.notices.join(" "), left, doc.y, { width }), (doc.y += 4);
    d.meals.forEach((m, k) => {
      // Las dos últimas comidas del documento van juntas: nunca queda una sola comida en la última página.
      if (last && k === d.meals.length - 2) {
        const pair = mealHeight(doc, m, ctx.alternatives(m), o, width, ctx) + mealHeight(doc, d.meals[k + 1], ctx.alternatives(d.meals[k + 1]), o, width, ctx);
        if (pair <= usable) ensure(doc, pair);
      }
      mealBlock(doc, m, ctx.alternatives(m), o, c, ctx);
    });
  });
  complementary(doc, plan, days, o, c, ctx);
  if (o.shopping) {
    doc.addPage();
    doc.y = doc.page.margins.top;
    shoppingBody(doc, days, o, c, ctx);
  }
  return finish(doc, plan, c, o.family ? `eat4fun · Minuta del grupo ${o.family.group} · ${periodText(days)}` : `eat4fun · Mi minuta · ${periodText(days)}${o.name ? ` · ${o.name}` : ""}`);
}

/** Alto estimado de una comida en el formato detallado (para no cortarla entre páginas). */
function mealHeight(doc: Doc, meal: PlanMeal, alts: string[], o: PdfOptions, width: number, ctx: PdfContext) {
  let h = 34 + 14; // rótulo, título y encabezado de la tabla
  const cook = cookingLine(meal, ctx);
  if (cook) h += doc.font("r").fontSize(8).heightOfString(cook, { width }) + 2;
  for (const it of meal.items) h += Math.max(doc.font("r").fontSize(8.5).heightOfString(it.name, { width: width * 0.5 - 6 }), 10) + 4;
  if (meal.instructions.length) h += doc.font("r").fontSize(8.5).heightOfString(meal.instructions.map((s, i) => `${i + 1}. ${s}`).join("\n"), { width }) + 6;
  if (meal.note) h += doc.font("r").fontSize(8).heightOfString(meal.note, { width }) + 2;
  if (o.equivalences && alts.length) h += doc.font("r").fontSize(8).heightOfString(`Alternativas compatibles: ${alts.join(" · ")}`, { width }) + 2;
  return h + 10;
}

// ---------- D: compacto (platos y porciones, sin instrucciones largas) ----------

function compactMeal(doc: Doc, m: PlanMeal, o: PdfOptions, c: Palette, left: number, width: number, measure = false) {
  const labelW = 78;
  const kcalW = o.kcal ? 52 : 0;
  const mid = width - labelW - kcalW;
  const label = `${m.label}${o.times ? `\n${m.time}` : ""}`;
  const items = m.items.map((i) => `${shortName(i.name)} ${n0(i.grams)} ${i.basis}${i.measure ? ` (≈ ${i.measure})` : ""}`).join(" · ");
  const title = `${m.title}${m.fun ? "  · Momento FUN" : ""}`;
  const h = Math.max(doc.font("s").fontSize(8.5).heightOfString(label, { width: labelW - 8 }), doc.font("s").fontSize(10).heightOfString(title, { width: mid - 8 }) + doc.font("r").fontSize(8.5).heightOfString(items, { width: mid - 8 }) + 2) + 8;
  if (measure) return h;
  ensure(doc, h);
  const y = doc.y;
  doc.font("s").fontSize(8.5).fillColor(c.accent).text(label, left, y + 4, { width: labelW - 8 });
  doc.font("s").fontSize(10).fillColor(c.ink).text(title, left + labelW, y + 4, { width: mid - 8 });
  doc.font("r").fontSize(8.5).fillColor(c.muted).text(items, left + labelW, doc.y + 1, { width: mid - 8 });
  if (o.kcal) doc.font("m").fontSize(8.5).fillColor(c.ink).text(`${n0(m.totals.kcal)} kcal`, left + width - kcalW, y + 4, { width: kcalW, align: "right" });
  doc.y = y + h;
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.4).strokeColor(c.line).stroke();
  return h;
}

async function formatD(plan: PlanView, days: PlanDayOut[], o: PdfOptions): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(false, "Mi minuta compacta eat4fun");
  await header(doc, plan, days, o, c, o.family ? "Minuta del grupo (compacta)" : "Mi minuta (compacta)");
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  for (const d of days) {
    const h = 30 + d.meals.reduce((a, m) => a + compactMeal(doc, m, o, c, left, width, true), 0);
    ensure(doc, Math.min(h, 260));
    const y = doc.y;
    doc.rect(left, y, width, 20).fillColor(c.head).fill();
    doc.rect(left, y, 4, 20).fillColor(c.lime).fill();
    doc.font("b").fontSize(11).fillColor(c.ink).text(dayTitle(d.date), left + 10, y + 5);
    const right = [d.trainings.length ? d.trainings.map((t) => `${t.sport} ${t.durationMin} min`).join(", ") : "", o.kcal ? `${n0(d.totals.kcal)} kcal` : ""].filter(Boolean).join(" · ");
    doc.font("r").fontSize(8.5).fillColor(c.muted).text(right, left + 200, y + 6, { width: width - 208, align: "right" });
    doc.y = y + 22;
    for (const m of d.meals) compactMeal(doc, m, o, c, left, width);
    doc.y += 10;
  }
  ensure(doc, 40);
  doc.font("r").fontSize(7.5).fillColor(c.muted).text(`${amountsBasis(o)} (cocido si la preparación lo es). La preparación paso a paso está en la minuta detallada y en la app.`, left, doc.y, { width });
  return finish(doc, plan, c, o.family ? `eat4fun · Minuta compacta del grupo ${o.family.group} · ${periodText(days)}` : `eat4fun · Mi minuta compacta · ${periodText(days)}`);
}

function complementary(doc: Doc, plan: PlanView, days: PlanDayOut[], o: PdfOptions, c: Palette, ctx: PdfContext) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  doc.addPage();
  doc.y = doc.page.margins.top;
  const para = (t: string, size = 9) => {
    ensure(doc, doc.font("r").fontSize(size).heightOfString(t, { width }) + 4);
    doc.font("r").fontSize(size).fillColor(c.ink).text(t, left, doc.y, { width, lineGap: 1.5 });
    doc.y += 5;
  };
  const sport = days.filter((d) => d.trainings.length);
  if (sport.length) {
    section(doc, "Notas deportivas", c);
    for (const d of sport) {
      const extra = d.meals.filter((m) => m.slot === "post" || m.slot === "durante");
      para(`${dayTitle(d.date)}: ${d.trainings.map((t) => `${t.sport} (${t.durationMin} min)`).join(", ")}. ${extra.map((m) => `${m.label}: ${m.title}${m.note ? ` — ${m.note}` : ""}`).join(" ")}`);
    }
  }
  section(doc, "Recomendaciones generales", c);
  para("• Refrigera lo cocinado dentro de 2 horas (1 hora si hace más de 32 °C), en envases bajos y a 4 °C o menos. Consúmelo dentro de 3 a 4 días o congélalo a −18 °C. Recalienta hasta 74 °C (sopas y guisos, hasta que hiervan).");
  para("• Temperatura en el centro (usa termómetro: el color no basta): aves 74 °C; carne molida 71 °C; cortes enteros de vacuno, cerdo o cordero 63 °C con 3 minutos de reposo; pescado 63 °C; preparaciones con huevo 71 °C.");
  para("• Descongela en el refrigerador, en agua fría o en el microondas (y cocina de inmediato), nunca sobre el mesón. Lava frutas y verduras bajo el chorro de agua y separa lo crudo de lo cocido.");
  para("• Toma agua durante el día. Si entrenas, prueba en tus entrenamientos lo que usarás en competencia.");
  para("• Si tienes una alergia, revisa siempre la etiqueta: eat4fun no puede garantizar la ausencia de trazas o contaminación cruzada.");
  if (o.equivalences) {
    section(doc, "Equivalencias", c);
    para("Puedes cambiar un alimento por otro de su grupo ajustando la cantidad para mantener el nutriente principal. No son nutricionalmente idénticos: en la app ves la diferencia de cada cambio antes de guardarlo.");
    for (const [g, v] of Object.entries(ctx.book.intercambios)) {
      const names = v.ids.slice(0, 10).map((id) => ctx.foods.get(id)?.name).filter(Boolean);
      para(`${g[0].toUpperCase()}${g.slice(1)} (se iguala ${v.ancla === "carbs" ? "carbohidratos" : v.ancla === "protein" ? "proteína" : v.ancla === "fat" ? "grasas" : "gramos"}): ${names.join(", ")}.`, 8.5);
    }
  }
  section(doc, "Fuentes y alcance", c);
  para(`Valores nutricionales: USDA FoodData Central (SR Legacy, dominio público CC0) y recetas de referencia eat4fun calculadas con esos datos. Catálogo ${versionText(plan.catalogVersion)}; recetas ${versionText(plan.recipesVersion)}. Las medidas caseras vienen de las porciones de la fuente (taza de medir de 240 ml, cucharada de 15 ml).`, 8.5);
  para("Los valores son estimaciones: varían según la marca, la variedad, la cocción y el tamaño real de cada pieza. Los pesos son de la parte comestible; los alimentos cocidos se indican cocidos.", 8.5);
  para(`Inocuidad: ${SAFETY_SOURCES.map((x) => x.title).join("; ")}.`, 8);
  para("Esta minuta es una orientación general generada automáticamente a partir de lo que registraste. No es una prescripción, no reemplaza la evaluación de un nutricionista o médico y no ha sido revisada por un profesional. Si tienes una condición de salud, embarazo o un trastorno de la conducta alimentaria, consulta antes con un profesional.", 8.5);
}

// ---------- B: refrigerador ----------

async function formatB(plan: PlanView, days: PlanDayOut[], o: PdfOptions): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(true, "Minuta para el refrigerador");
  const weeks: PlanDayOut[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  let first = true;
  for (const week of weeks) {
    // Si una semana no cabe en una página, se divide en dos mitades ordenadas.
    const parts = fridgeScale(doc, week, o) ? [week] : [week.slice(0, 4), week.slice(4)];
    for (const part of parts) {
      if (!first) doc.addPage();
      first = false;
      doc.y = doc.page.margins.top;
      await compactHeader(doc, plan, part, o, c);
      fridgeTable(doc, part, o, c, fridgeScale(doc, part, o) || 1);
    }
  }
  return finish(doc, plan, c);
}

async function compactHeader(doc: Doc, plan: PlanView, days: PlanDayOut[], o: PdfOptions, c: Palette) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top - 10;
  doc.image(LOGO(o.bw), left, top, { width: 110 });
  doc.font("m").fontSize(8).fillColor(c.accent).text(SLOGAN, left + 118, top + 11);
  const title = o.family ? `Nuestra semana · ${o.family.group}` : `Mi semana${o.name ? ` · ${o.name}` : ""}`;
  const qr = o.qr ? 40 : 0;
  doc.font("b").fontSize(13).fillColor(c.ink).text(title, left + 260, top, { width: width - 260 - (qr ? qr + 8 : 0), align: "right" });
  doc.font("r").fontSize(8).fillColor(c.muted).text(`${periodText(days)} · versión ${plan.shownVersion}`, left + 260, top + 17, { width: width - 260 - (qr ? qr + 8 : 0), align: "right" });
  if (qr) {
    const png = await QRCode.toBuffer(qrUrl(o, plan.id), { margin: 0, width: 160, errorCorrectionLevel: "M" });
    doc.image(png, left + width - qr, top - 2, { width: qr });
  }
  doc.y = top + 44;
}

function rowsOf(days: PlanDayOut[]) {
  // Filas = momentos configurados en el orden del día; lo deportivo (recuperación, durante) va en su propia fila.
  const keys: string[] = [];
  for (const d of days) for (const m of d.meals) if (!keys.includes(m.label)) keys.push(m.label);
  const order = ["Desayuno", "Colación", "Almuerzo", "Once", "Cena", "Recuperación", "Durante"];
  return keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

function cellText(m: PlanMeal, o: PdfOptions, max = 4) {
  const main = [...m.items].filter((i) => i.grams >= 15).sort((a, b) => b.kcal - a.kcal).slice(0, max);
  const q = main
    .map((i) => `${shortName(i.name)} ${i.measure && /unidad|rebanada|marraqueta|hallulla|pan/.test(i.measure) ? i.measure.replace(/\s*\(.+\)$/, "").replace(/ (medianas?|grandes?|chicas?)$/, "") : `${n0(i.grams)} ${i.basis}`}`)
    .join(" · ");
  return { title: m.title, detail: q, time: o.times ? m.time : "", kcal: o.kcal ? `${n0(m.totals.kcal)} kcal` : "" };
}
const shortName = (n: string) => n.replace(/\s*\(.+\)$/, "").replace(/ (a la plancha|al horno|cocid[oa]s?|asad[oa]s?|de gallina|natural descremado|descremada)$/i, "").split(",")[0];

function fridgeLayout(doc: Doc, days: PlanDayOut[], o: PdfOptions, s = 1) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const labelW = 74 * Math.min(s, 1.2);
  const colW = (width - labelW) / days.length;
  const rows = rowsOf(days);
  const heights = rows.map((r) =>
    Math.max(
      26 * s,
      ...days.map((d) => {
        const m = d.meals.find((x) => x.label === r);
        if (!m) return 0;
        const t = cellText(m, o, s > 1.15 ? 5 : 4);
        return doc.font("s").fontSize(8.5 * s).heightOfString(t.title, { width: colW - 10 }) + doc.font("r").fontSize(7.5 * s).heightOfString(t.detail, { width: colW - 10 }) + (t.time || t.kcal ? 11 * s : 0) + 10;
      }),
    ),
  );
  return { left, width, labelW, colW, rows, heights };
}

function fitsLandscape(doc: Doc, days: PlanDayOut[], o: PdfOptions, s = 1) {
  const { heights } = fridgeLayout(doc, days, o, s);
  return heights.reduce((a, h) => a + h, 0) + 30 * s + 14 <= doc.page.height - doc.page.margins.bottom - (doc.page.margins.top + 34);
}

/** Letra más grande que cabe en la página (el refrigerador se lee de lejos): de 1,7× a 1×. */
function fridgeScale(doc: Doc, days: PlanDayOut[], o: PdfOptions) {
  for (const s of [1.7, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1]) if (fitsLandscape(doc, days, o, s)) return s;
  return 0;
}

function fridgeTable(doc: Doc, days: PlanDayOut[], o: PdfOptions, c: Palette, s = 1) {
  const { left, labelW, colW, rows, heights } = fridgeLayout(doc, days, o, s);
  let y = doc.y;
  const headH = 26 * Math.min(s, 1.3);
  const top = y;
  doc.rect(left, y, labelW + colW * days.length, headH).fillColor(c.head).fill();
  days.forEach((d, i) => {
    const sd = shortDay(d.date);
    doc.font("b").fontSize(9.5 * Math.min(s, 1.3)).fillColor(c.ink).text(sd.wd, left + labelW + i * colW + 5, y + 3, { width: colW - 10 });
    doc.font("r").fontSize(7.5 * Math.min(s, 1.2)).fillColor(c.muted).text(`${sd.d}${d.trainings.length ? ` · ${d.trainings[0].sport}` : ""}`, left + labelW + i * colW + 5, doc.y, { width: colW - 10, lineBreak: false, ellipsis: true });
  });
  y += headH;
  rows.forEach((r, ri) => {
    const h = heights[ri];
    if (ri % 2 === 1) doc.rect(left, y, labelW + colW * days.length, h).fillColor(c.zebra).fill();
    doc.font("s").fontSize(8.5 * Math.min(s, 1.3)).fillColor(c.accent).text(r, left + 4, y + 5, { width: labelW - 8 });
    days.forEach((d, i) => {
      const m = d.meals.find((x) => x.label === r);
      const x = left + labelW + i * colW + 5;
      if (!m) {
        doc.font("r").fontSize(8).fillColor(c.line).text("—", x, y + 5);
        return;
      }
      const t = cellText(m, o, s > 1.15 ? 5 : 4);
      let yy = y + 5;
      if (t.time || t.kcal) {
        doc.font("r").fontSize(7 * s).fillColor(c.muted).text([t.time, t.kcal].filter(Boolean).join(" · "), x, yy, { width: colW - 10 });
        yy += 10 * s;
      }
      doc.font("s").fontSize(8.5 * s).fillColor(c.ink).text(t.title, x, yy, { width: colW - 10 });
      doc.font("r").fontSize(7.5 * s).fillColor(c.muted).text(t.detail, x, doc.y + 1, { width: colW - 10 });
    });
    y += h;
    doc.moveTo(left, y).lineTo(left + labelW + colW * days.length, y).lineWidth(0.5).strokeColor(c.line).stroke();
  });
  for (let i = 0; i <= days.length; i++) {
    const x = left + labelW + i * colW;
    doc.moveTo(x, top + headH).lineTo(x, y).lineWidth(0.4).strokeColor(c.line).stroke();
  }
  doc.y = y + 6;
  doc.font("r").fontSize(7).fillColor(c.muted).text(`${amountsBasis(o)}. Detalle, preparación y alternativas en la minuta detallada o en la app.`, left, doc.y);
}

// ---------- C: supermercado ----------

export type PdfContext = { book: RecipeBook; foods: Catalog; alternatives: (m: PlanMeal) => string[]; shopping: ShoppingItem[] | null };

function shoppingBody(doc: Doc, days: PlanDayOut[], o: PdfOptions, c: Palette, ctx: PdfContext) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  if (o.format === "a") section(doc, "Lista de supermercado", c);
  doc.font("r").fontSize(8.5).fillColor(c.muted).text(`Para ${days.length} día${days.length > 1 ? "s" : ""}: ${periodText(days).toLowerCase()}.`, left, doc.y, { width });
  // La nota de cantidades va al inicio (no al final): así nunca queda sola en una página casi vacía.
  doc.font("r").fontSize(7.5).fillColor(c.muted).text(`${amountsBasis(o)}. ${SHOP_NOTE}`, left, doc.y + 2, { width });
  doc.y += 8;
  // Lista guardada (con lo que la persona marcó o agregó) si cubre toda la minuta; si se pidió un rango, se calcula.
  type Line = { name: string; category: string; qty: string; note: string; atHome: boolean; checked: boolean };
  const lines: Line[] = ctx.shopping
    ? ctx.shopping.map((s) => ({
        name: s.name,
        category: s.category,
        qty: s.buyText ?? s.qtyText ?? s.computedText ?? "",
        note: s.buyText ? "lo que compras" : s.qtyText ? "cantidad tuya" : s.availableText ? `tienes ${s.availableText}` : s.estimated ? "crudo estimado ±20 %" : s.manual ? "agregado por ti" : s.orphan ? "ya no está en la minuta" : "",
        atHome: s.atHome,
        checked: s.checked,
      }))
    : consolidate(days, ctx.book, ctx.foods).map((n) => ({ name: n.name, category: n.category, qty: n.qtyText, note: n.estimated ? "crudo estimado ±20 %" : "", atHome: false, checked: false }));
  const buy = lines.filter((l) => !l.atHome);
  const home = lines.filter((l) => l.atHome);
  const cats = [...SHOP_CATEGORIES].filter((k) => buy.some((l) => l.category === k));
  const colW = (width - 16) / 2;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  // Dibuja (o simula, con dry) la lista con una escala de letra y espaciado. Devuelve cuánto usa la última página.
  const draw = (sc: number, dry: boolean) => {
    let y = doc.y;
    let pages = 1;
    const room = (h: number) => {
      if (y + h > bottom()) {
        pages++;
        if (!dry) doc.addPage();
        y = doc.page.margins.top;
      }
    };
    for (const k of cats) {
      const items = buy.filter((l) => l.category === k);
      const rows = Math.ceil(items.length / 2);
      room((22 + Math.min(rows, 3) * 16) * sc);
      if (!dry) doc.font("b").fontSize(10 * sc).fillColor(c.accent).text(k, left, y);
      y += doc.font("b").fontSize(10 * sc).heightOfString(k, { width }) + 2;
      for (let r = 0; r < rows; r++) {
        const pair = items.slice(r * 2, r * 2 + 2);
        const h = Math.max(...pair.map((l) => Math.max(doc.font("r").fontSize(9 * sc).heightOfString(l.name, { width: colW * 0.55 }), 11 * sc) + (l.note ? 8 * sc : 0))) + 4 * sc;
        room(h);
        if (!dry)
          pair.forEach((l, col) => {
            const x = left + col * (colW + 16);
            doc.rect(x, y + 2, 8, 8).lineWidth(0.7).strokeColor(c.ink).stroke();
            if (l.checked) doc.moveTo(x + 1.5, y + 6).lineTo(x + 3.5, y + 8.5).lineTo(x + 7, y + 3).lineWidth(1).strokeColor(c.ink).stroke();
            doc.font("r").fontSize(9 * sc).fillColor(c.ink).text(l.name, x + 14, y, { width: colW * 0.55 });
            doc.font("m").fontSize(8.5 * sc).fillColor(c.ink).text(l.qty, x + 14 + colW * 0.55, y, { width: colW * 0.45 - 14, align: "right" });
            if (l.note) doc.font("r").fontSize(6.5).fillColor(c.muted).text(l.note, x + 14 + colW * 0.55, doc.y, { width: colW * 0.45 - 14, align: "right" });
          });
        y += h;
      }
      y += 6 * sc;
    }
    if (!dry) doc.y = y;
    return { pages, lastFill: (y - doc.page.margins.top) / (bottom() - doc.page.margins.top) };
  };
  // Si la lista desborda apenas a una página nueva (queda casi vacía), se compacta un poco para que no ocurra.
  let scale = 1;
  const base = draw(1, true);
  if (base.pages > 1 && base.lastFill < 0.3)
    for (const sc of [0.94, 0.88, 0.82]) {
      const t = draw(sc, true);
      scale = sc;
      if (t.pages < base.pages || t.lastFill >= 0.3) break;
    }
  draw(scale, false);
  if (home.length) {
    ensure(doc, 40);
    doc.font("b").fontSize(10).fillColor(c.muted).text("Ya lo tienes en casa", left, doc.y);
    doc.font("r").fontSize(8.5).fillColor(c.muted).text(home.map((l) => `${l.name} (${l.qty})`).join(" · "), left, doc.y + 2, { width });
    doc.y += 8;
  }
}

const SHOP_NOTE =
  "«Crudo estimado ±20 %»: la minuta indica el alimento cocido (arroz, legumbres, carnes) y aquí se estima su peso crudo con la razón de nutrientes USDA cocido/crudo; el rendimiento real depende de la cocción y puede variar alrededor de un 20 %. Las preparaciones caseras (ensalada chilena, puré, humitas, pebre) se separan en sus ingredientes; el pan, las empanadas y las sopaipillas se cuentan como producto listo. El peso comercial (con hueso, cáscara o envase) es distinto. Las unidades usan el peso de la fuente (huevo grande ≈ 50 g sin cáscara). No se sugieren formatos, marcas ni precios.";

async function formatC(plan: PlanView, days: PlanDayOut[], o: PdfOptions, ctx: PdfContext): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(false, "Lista de supermercado eat4fun");
  await header(doc, plan, days, o, c, "Lista de supermercado");
  shoppingBody(doc, days, o, c, ctx);
  return finish(doc, plan, c, `eat4fun · Lista de supermercado · ${periodText(days)}`);
}

export async function renderPlanPdf(plan: PlanView, o: PdfOptions, ctx: PdfContext): Promise<Buffer> {
  const days = plan.days.filter((d) => (!o.from || d.date >= o.from) && (!o.to || d.date <= o.to));
  if (!days.length) throw new Error("Sin días en el rango");
  if (o.format === "b") return formatB(plan, days, o);
  if (o.format === "c") return formatC(plan, days, o, ctx);
  if (o.format === "d") return formatD(plan, days, o);
  return formatA(plan, days, o, ctx);
}

export const PDF_FILENAME: Record<PdfFormat, string> = { a: "minuta-detallada", b: "minuta-refrigerador", c: "lista-supermercado", d: "minuta-compacta" };

// ---------- Meal prep ----------

export type PrepPdfOptions = {
  bw: boolean;
  name: string | null;
  generatedAt: string;
  planId: string;
  version: number;
  start: string;
  end: string;
  inputs: PrepOptions;
  /** Fase C4: grupo y reparto de porciones (solo con las porciones que cada persona autorizó mostrar). */
  group?: string;
  distribution?: { date: string; label: string; title: string; servings: number; lines: string[] }[];
};

export async function renderPrepPdf(prep: PrepPlan, o: PrepPdfOptions): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(false, "Meal prep eat4fun");
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top;
  const span = [{ date: o.start }, { date: o.end }] as PlanDayOut[];
  doc.image(LOGO(o.bw), left, top, { width: 140 });
  doc.font("m").fontSize(9).fillColor(c.accent).text(SLOGAN, left + 2, top + 40);
  doc.font("b").fontSize(16).fillColor(c.ink).text("Meal prep", left + width - 280, top, { width: 280, align: "right" });
  doc.font("r").fontSize(8.5).fillColor(c.muted).text(
    [
      ...(o.group ? [`Grupo: ${o.group}`] : o.name ? [`Para: ${o.name}`] : []),
      periodText(span),
      `Generado el ${o.generatedAt}`,
      `Minuta ${o.planId.slice(0, 8)} · versión ${o.version}`,
      `${o.inputs.minutes} min por sesión · hasta ${o.inputs.maxPreps} preparaciones · ${o.inputs.freeze ? "acepta congelar" : "sin congelar"}`,
    ].join("\n"),
    left + width - 280,
    top + 22,
    { width: 280, align: "right", lineGap: 1 },
  );
  doc.y = top + 84;
  doc.rect(left, doc.y, width, 3).fillColor(c.lime).fill();
  doc.y += 12;
  if (!prep.sessions.length) doc.font("r").fontSize(10).fillColor(c.ink).text("Con esos días y tiempos no hay preparaciones que convenga adelantar.", left, doc.y, { width });
  for (const s of prep.sessions) {
    ensure(doc, 140);
    const y = doc.y;
    doc.rect(left, y, width, 24).fillColor(c.head).fill();
    doc.rect(left, y, 4, 24).fillColor(c.lime).fill();
    doc.font("b").fontSize(12.5).fillColor(c.ink).text(`Sesión: ${dayTitle(s.date)}`, left + 10, y + 6);
    doc.font("r").fontSize(9).fillColor(c.muted).text(`≈ ${s.minutes} min activos`, left + 200, y + 8, { width: width - 208, align: "right" });
    doc.y = y + 32;
    s.tasks.forEach((t, i) => {
      const body = [t.items.length ? t.items.map(prepItemText).join(" · ") : "", t.note].filter(Boolean).join("\n");
      const h = doc.font("s").fontSize(10).heightOfString(t.label, { width }) + doc.font("r").fontSize(8.5).heightOfString(body, { width: width - 22 }) + 8;
      ensure(doc, h);
      const ty = doc.y;
      doc.circle(left + 7, ty + 6, 7).fillColor(c.lime).fill();
      doc.font("b").fontSize(8).fillColor(o.bw ? "#FFFFFF" : "#0D0F0E").text(String(i + 1), left, ty + 2.5, { width: 14, align: "center" });
      doc.font("s").fontSize(10).fillColor(c.ink).text(`${t.label}  ·  ${t.minutes} min`, left + 22, ty, { width: width - 22 });
      if (body) doc.font("r").fontSize(8.5).fillColor(c.muted).text(body, left + 22, doc.y + 1, { width: width - 22, lineGap: 1 });
      doc.y += 6;
    });
    doc.y += 4;
    ensure(doc, 50);
    doc.font("b").fontSize(10).fillColor(c.accent).text("Qué se come cada día", left, doc.y);
    doc.y += 3;
    for (const p of s.preparations) {
      const uses = p.uses.map((u) => `${dayTitle(u.date)} (${u.label.toLowerCase()}${(u.servings ?? 1) > 1 ? `, ${u.servings} porciones` : ""}): ${u.storage === "congelador" ? `congelador; descongelar el ${dayTitle(u.thawOn!).toLowerCase()} en el refrigerador` : "refrigerador"}`).join("\n");
      const h = doc.font("s").fontSize(9.5).heightOfString(p.title, { width }) + doc.font("r").fontSize(8.5).heightOfString(uses, { width: width - 12 }) + 8;
      ensure(doc, h);
      doc.font("s").fontSize(9.5).fillColor(c.ink).text(`${p.title} · ${p.portions} ${p.portions === 1 ? "porción" : "porciones"}`, left, doc.y, { width });
      doc.font("r").fontSize(8.5).fillColor(c.muted).text(uses, left + 12, doc.y + 1, { width: width - 12, lineGap: 1 });
      doc.y += 5;
    }
    doc.y += 8;
  }
  if (prep.sameDay.length) {
    const text = prep.sameDay.map((x) => `${dayTitle(x.date)} · ${x.label}: ${x.title}. ${x.reason}`).join("\n");
    ensure(doc, Math.min(200, doc.font("r").fontSize(8.5).heightOfString(text, { width }) + 20));
    doc.font("b").fontSize(10).fillColor(c.accent).text("Se cocinan el mismo día", left, doc.y);
    doc.font("r").fontSize(8.5).fillColor(c.ink).text(text, left, doc.y + 3, { width, lineGap: 1 });
    doc.y += 10;
  }
  if (o.distribution?.length) {
    ensure(doc, 60);
    doc.font("b").fontSize(10).fillColor(c.accent).text("Reparto de porciones", left, doc.y);
    doc.y += 3;
    for (const d of o.distribution) {
      const text = `${dayTitle(d.date)} · ${d.label}: ${d.title} — ${d.servings} ${d.servings === 1 ? "porción" : "porciones"}${d.lines.length ? `\n${d.lines.join("\n")}` : ""}`;
      ensure(doc, doc.font("r").fontSize(8.5).heightOfString(text, { width: width - 12 }) + 6);
      doc.font("r").fontSize(8.5).fillColor(c.ink).text(text, left + 6, doc.y, { width: width - 12, lineGap: 1 });
      doc.y += 4;
    }
    doc.y += 6;
  }
  const storage = prep.storage.map((t) => `• ${t}`).join("\n");
  ensure(doc, doc.font("r").fontSize(8.5).heightOfString(storage, { width }) + 50);
  doc.font("b").fontSize(10).fillColor(c.accent).text("Conservación", left, doc.y);
  doc.font("r").fontSize(8.5).fillColor(c.ink).text(storage, left, doc.y + 3, { width, lineGap: 1.5 });
  doc.y += 6;
  doc.font("r").fontSize(7.5).fillColor(c.muted).text(`Referencias: ${SAFETY_SOURCES.map((x) => x.title).join("; ")}. Son plazos de referencia general: no garantizan que un alimento esté libre de microorganismos. Si dudas, bótalo.`, left, doc.y, { width });
  return finish(doc, { id: o.planId, shownVersion: o.version }, c, o.group ? `eat4fun · Meal prep del grupo ${o.group} · ${periodText(span)}` : `eat4fun · Meal prep · ${periodText(span)}`);
}

