// PDF de la minuta (fase C2). Se arma SOLO con datos guardados (la versión de la minuta y la lista de compras), sin IA.
// Formatos: A (detallado, A4 vertical), B (refrigerador, A4 horizontal) y C (supermercado, A4 vertical).
// Opciones: blanco y negro, mostrar u ocultar nombre, calorías, macronutrientes y horarios (ocultar se aplica a todo
// el documento), incluir equivalencias y lista de compras, rango de días y un QR que abre la minuta DENTRO de eat4fun
// (requiere iniciar sesión; el QR solo lleva el identificador de la minuta, nunca datos de salud ni tokens).
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { PlanDayOut, PlanMeal, RecipeBook, Catalog } from "@/core/planner";
import { consolidate, SHOP_CATEGORIES } from "@/core/plan-shopping";
import type { PlanView, ShoppingItem } from "./plans";

export type PdfFormat = "a" | "b" | "c";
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
};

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
const STATE: Record<string, string> = { crudo: "crudo", cocido: "cocido", procesado: "", preparacion: "preparado" };

type Palette = { ink: string; muted: string; line: string; accent: string; soft: string; head: string };
const COLOR: Palette = { ink: "#1E2622", muted: "#5B6760", line: "#D5DED8", accent: "#2F7D52", soft: "#EEF5F0", head: "#E3EFE7" };
const MONO: Palette = { ink: "#000000", muted: "#444444", line: "#BBBBBB", accent: "#000000", soft: "#FFFFFF", head: "#EEEEEE" };

type Doc = InstanceType<typeof PDFDocument>;

function newDoc(landscape: boolean, title: string): Doc {
  const doc = new PDFDocument({
    size: "A4",
    layout: landscape ? "landscape" : "portrait",
    margins: { top: 46, bottom: 54, left: 44, right: 44 },
    bufferPages: true,
    font: path.join(FONT_DIR, "Inter-Regular.otf"),
    info: { Title: title, Author: "eat4fun", Subject: "Minuta de alimentación (orientación general, no prescripción)", Creator: "eat4fun" },
    compress: true,
  });
  doc.registerFont("r", path.join(FONT_DIR, "Inter-Regular.otf"));
  doc.registerFont("m", path.join(FONT_DIR, "Inter-Medium.otf"));
  doc.registerFont("s", path.join(FONT_DIR, "Inter-SemiBold.otf"));
  doc.registerFont("b", path.join(FONT_DIR, "Inter-Bold.otf"));
  return doc;
}

function finish(doc: Doc, plan: PlanView, c: Palette): Promise<Buffer> {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.height - 34;
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    // Escribir dentro del margen inferior no debe agregar páginas.
    const keep = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.moveTo(left, bottom - 6).lineTo(left + width, bottom - 6).lineWidth(0.5).strokeColor(c.line).stroke();
    doc.font("r").fontSize(7.5).fillColor(c.muted);
    doc.text(`eat4fun · Minuta ${plan.id.slice(0, 8)} · versión ${plan.shownVersion} · Orientación general, no es una prescripción ni cuenta con revisión profesional.`, left, bottom, { width: width - 70, lineBreak: false });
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
  doc.image(LOGO(o.bw), left, top, { width: 128 });
  doc.font("m").fontSize(9).fillColor(c.accent).text(SLOGAN, left, top + 38);
  const qrSize = o.qr ? 62 : 0;
  const rightW = 270;
  const rx = left + width - rightW - (qrSize ? qrSize + 10 : 0);
  doc.font("b").fontSize(16).fillColor(c.ink).text(title, rx, top, { width: rightW, align: "right" });
  doc.font("r").fontSize(8.5).fillColor(c.muted);
  const lines = [
    ...(o.name ? [`Para: ${o.name}`] : []),
    periodText(days),
    `Generada el ${o.generatedAt}`,
    `Minuta ${plan.id.slice(0, 8)} · versión ${plan.shownVersion}${plan.shownVersion !== plan.version ? ` (la vigente es la ${plan.version})` : ""}`,
  ];
  doc.text(lines.join("\n"), rx, top + 22, { width: rightW, align: "right", lineGap: 1 });
  if (o.qr) {
    const url = `${o.appUrl.replace(/\/$/, "")}/plan?minuta=${plan.id}`;
    const png = await QRCode.toBuffer(url, { margin: 0, width: 240, color: { dark: "#000000", light: "#FFFFFF" }, errorCorrectionLevel: "M" });
    doc.image(png, left + width - qrSize, top, { width: qrSize });
    doc.font("r").fontSize(6.5).fillColor(c.muted).text("Abre en eat4fun\n(con tu cuenta)", left + width - qrSize - 4, top + qrSize + 3, { width: qrSize + 8, align: "center" });
  }
  doc.y = top + Math.max(78, qrSize + 26);
  doc.x = left;
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1).strokeColor(c.accent).stroke();
  doc.y += 10;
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

function ingredientTable(doc: Doc, meal: PlanMeal, o: PdfOptions, c: Palette, left: number, width: number) {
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
  row(["Ingrediente", "Cantidad", "Medida casera", o.kcal ? "kcal" : o.macros ? "Proteína" : ""], "s", c.muted, 7.5);
  for (const it of meal.items) {
    const st = /plancha|asad|horno|cocid|guisad|frit|revuelt|duro|preparad/i.test(it.name) ? "" : STATE[it.state];
    row(
      [`${it.name}${st && !it.name.toLowerCase().includes(st) ? ` (${st})` : ""}`, `${n0(it.grams)} ${it.basis}`, it.measure ? `≈ ${it.measure}` : "—", o.kcal ? n0(it.kcal) : o.macros ? `${n0(it.protein)} g` : ""],
      "r",
      c.ink,
    );
  }
}

function mealBlock(doc: Doc, meal: PlanMeal, alts: string[], o: PdfOptions, c: Palette) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  ensure(doc, 70 + meal.items.length * 13);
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
  ingredientTable(doc, meal, o, c, left, width);
  doc.y += 3;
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
  await header(doc, plan, days, o, c, "Mi minuta");
  summaryBox(doc, plan, days, o, c);
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  days.forEach((d, i) => {
    if (i > 0) {
      doc.addPage();
      doc.y = doc.page.margins.top;
    } else ensure(doc, 120);
    const y = doc.y;
    doc.rect(left, y, width, 24).fillColor(c.head).fill();
    doc.font("b").fontSize(12.5).fillColor(c.ink).text(dayTitle(d.date), left + 8, y + 6);
    const right: string[] = [];
    if (d.trainings.length) right.push(d.trainings.map((t) => `${t.sport} ${o.times ? `${t.time} ` : ""}(${t.durationMin} min)`).join(", "));
    if (o.kcal) right.push(`${n0(d.totals.kcal)} kcal`);
    if (o.macros) right.push(`P ${n0(d.totals.protein)} · C ${n0(d.totals.carbs)} · G ${n0(d.totals.fat)} g`);
    doc.font("r").fontSize(8.5).fillColor(c.muted).text(right.join("   ·   "), left + 160, y + 8, { width: width - 168, align: "right" });
    doc.y = y + 32;
    if (d.notices.length && (o.kcal || o.macros)) doc.font("r").fontSize(8).fillColor(c.muted).text(d.notices.join(" "), left, doc.y, { width }), (doc.y += 4);
    for (const m of d.meals) mealBlock(doc, m, ctx.alternatives(m), o, c);
  });
  complementary(doc, plan, days, o, c, ctx);
  if (o.shopping) {
    doc.addPage();
    doc.y = doc.page.margins.top;
    shoppingBody(doc, days, o, c, ctx);
  }
  return finish(doc, plan, c);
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
  para("• Refrigera las preparaciones dentro de las 2 horas después de cocinarlas y consúmelas dentro de 3 a 4 días; recalienta hasta que estén bien calientes.");
  para("• Cocina pollo, cerdo, carne molida y huevos hasta que no queden partes rosadas ni líquidas. Lava frutas y verduras antes de consumirlas.");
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
  para(`Valores nutricionales: USDA FoodData Central (SR Legacy, dominio público CC0) y recetas de referencia eat4fun calculadas con esos datos. Catálogo ${plan.catalogVersion}; recetas ${plan.recipesVersion}. Las medidas caseras vienen de las porciones de la fuente (taza de medir de 240 ml, cucharada de 15 ml).`, 8.5);
  para("Los valores son estimaciones: varían según la marca, la variedad, la cocción y el tamaño real de cada pieza. Los pesos son de la parte comestible; los alimentos cocidos se indican cocidos.", 8.5);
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
    const parts = fitsLandscape(doc, week, o) ? [week] : [week.slice(0, 4), week.slice(4)];
    for (const part of parts) {
      if (!first) doc.addPage();
      first = false;
      doc.y = doc.page.margins.top;
      await compactHeader(doc, plan, part, o, c);
      fridgeTable(doc, part, o, c);
    }
  }
  return finish(doc, plan, c);
}

async function compactHeader(doc: Doc, plan: PlanView, days: PlanDayOut[], o: PdfOptions, c: Palette) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const top = doc.page.margins.top - 10;
  doc.image(LOGO(o.bw), left, top, { width: 96 });
  doc.font("m").fontSize(8).fillColor(c.accent).text(SLOGAN, left + 104, top + 9);
  const title = `Mi semana${o.name ? ` · ${o.name}` : ""}`;
  const qr = o.qr ? 40 : 0;
  doc.font("b").fontSize(13).fillColor(c.ink).text(title, left + 260, top, { width: width - 260 - (qr ? qr + 8 : 0), align: "right" });
  doc.font("r").fontSize(8).fillColor(c.muted).text(`${periodText(days)} · versión ${plan.shownVersion}`, left + 260, top + 17, { width: width - 260 - (qr ? qr + 8 : 0), align: "right" });
  if (qr) {
    const png = await QRCode.toBuffer(`${o.appUrl.replace(/\/$/, "")}/plan?minuta=${plan.id}`, { margin: 0, width: 160, errorCorrectionLevel: "M" });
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

function cellText(m: PlanMeal, o: PdfOptions) {
  const main = [...m.items].filter((i) => i.grams >= 15).sort((a, b) => b.kcal - a.kcal).slice(0, 4);
  const q = main
    .map((i) => `${shortName(i.name)} ${i.measure && /unidad|rebanada|marraqueta|hallulla|pan/.test(i.measure) ? i.measure.replace(/\s*\(.+\)$/, "").replace(/ (medianas?|grandes?|chicas?)$/, "") : `${n0(i.grams)} ${i.basis}`}`)
    .join(" · ");
  return { title: m.title, detail: q, time: o.times ? m.time : "", kcal: o.kcal ? `${n0(m.totals.kcal)} kcal` : "" };
}
const shortName = (n: string) => n.replace(/\s*\(.+\)$/, "").replace(/ (a la plancha|al horno|cocid[oa]s?|asad[oa]s?|de gallina|natural descremado|descremada)$/i, "").split(",")[0];

function fridgeLayout(doc: Doc, days: PlanDayOut[], o: PdfOptions) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const labelW = 74;
  const colW = (width - labelW) / days.length;
  const rows = rowsOf(days);
  const heights = rows.map((r) =>
    Math.max(
      26,
      ...days.map((d) => {
        const m = d.meals.find((x) => x.label === r);
        if (!m) return 0;
        const t = cellText(m, o);
        return doc.font("s").fontSize(8.5).heightOfString(t.title, { width: colW - 10 }) + doc.font("r").fontSize(7.5).heightOfString(t.detail, { width: colW - 10 }) + (t.time || t.kcal ? 11 : 0) + 10;
      }),
    ),
  );
  return { left, width, labelW, colW, rows, heights };
}

function fitsLandscape(doc: Doc, days: PlanDayOut[], o: PdfOptions) {
  const { heights } = fridgeLayout(doc, days, o);
  return heights.reduce((a, h) => a + h, 0) + 30 <= doc.page.height - doc.page.margins.bottom - (doc.page.margins.top + 34);
}

function fridgeTable(doc: Doc, days: PlanDayOut[], o: PdfOptions, c: Palette) {
  const { left, labelW, colW, rows, heights } = fridgeLayout(doc, days, o);
  let y = doc.y;
  doc.rect(left, y, labelW + colW * days.length, 24).fillColor(c.head).fill();
  days.forEach((d, i) => {
    const s = shortDay(d.date);
    doc.font("b").fontSize(9.5).fillColor(c.ink).text(s.wd, left + labelW + i * colW + 5, y + 4, { width: colW - 10 });
    doc.font("r").fontSize(7.5).fillColor(c.muted).text(`${s.d}${d.trainings.length ? ` · ${d.trainings[0].sport}` : ""}`, left + labelW + i * colW + 5, y + 14, { width: colW - 10, lineBreak: false, ellipsis: true });
  });
  y += 24;
  rows.forEach((r, ri) => {
    const h = heights[ri];
    if (ri % 2 === 1 && !o.bw) doc.rect(left, y, labelW + colW * days.length, h).fillColor("#F7FAF8").fill();
    doc.font("s").fontSize(8.5).fillColor(c.accent).text(r, left + 4, y + 5, { width: labelW - 8 });
    days.forEach((d, i) => {
      const m = d.meals.find((x) => x.label === r);
      const x = left + labelW + i * colW + 5;
      if (!m) {
        doc.font("r").fontSize(8).fillColor(c.line).text("—", x, y + 5);
        return;
      }
      const t = cellText(m, o);
      let yy = y + 5;
      if (t.time || t.kcal) {
        doc.font("r").fontSize(7).fillColor(c.muted).text([t.time, t.kcal].filter(Boolean).join(" · "), x, yy, { width: colW - 10 });
        yy += 10;
      }
      doc.font("s").fontSize(8.5).fillColor(c.ink).text(t.title, x, yy, { width: colW - 10 });
      doc.font("r").fontSize(7.5).fillColor(c.muted).text(t.detail, x, doc.y + 1, { width: colW - 10 });
    });
    y += h;
    doc.moveTo(left, y).lineTo(left + labelW + colW * days.length, y).lineWidth(0.5).strokeColor(c.line).stroke();
  });
  for (let i = 0; i <= days.length; i++) {
    const x = left + labelW + i * colW;
    doc.moveTo(x, doc.page.margins.top + 24).lineTo(x, y).lineWidth(0.4).strokeColor(c.line).stroke();
  }
  doc.y = y + 6;
  doc.font("r").fontSize(7).fillColor(c.muted).text("Cantidades por persona. Detalle, preparación y alternativas en la minuta detallada o en la app.", left, doc.y);
}

// ---------- C: supermercado ----------

export type PdfContext = { book: RecipeBook; foods: Catalog; alternatives: (m: PlanMeal) => string[]; shopping: ShoppingItem[] | null };

function shoppingBody(doc: Doc, days: PlanDayOut[], o: PdfOptions, c: Palette, ctx: PdfContext) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  if (o.format === "a") section(doc, "Lista de supermercado", c);
  doc.font("r").fontSize(8.5).fillColor(c.muted).text(`Para ${days.length} día${days.length > 1 ? "s" : ""}: ${periodText(days).toLowerCase()}.`, left, doc.y, { width });
  doc.y += 6;
  // Lista guardada (con lo que la persona marcó o agregó) si cubre toda la minuta; si se pidió un rango, se calcula.
  type Line = { name: string; category: string; qty: string; note: string; atHome: boolean; checked: boolean };
  const lines: Line[] = ctx.shopping
    ? ctx.shopping.map((s) => ({ name: s.name, category: s.category, qty: s.qtyText ?? s.computedText ?? "", note: s.qtyText ? "cantidad tuya" : s.estimated ? "estimado crudo" : s.manual ? "agregado por ti" : s.orphan ? "ya no está en la minuta" : "", atHome: s.atHome, checked: s.checked }))
    : consolidate(days, ctx.book, ctx.foods).map((n) => ({ name: n.name, category: n.category, qty: n.qtyText, note: n.estimated ? "estimado crudo" : "", atHome: false, checked: false }));
  const buy = lines.filter((l) => !l.atHome);
  const home = lines.filter((l) => l.atHome);
  const cats = [...SHOP_CATEGORIES].filter((k) => buy.some((l) => l.category === k));
  const colW = (width - 16) / 2;
  for (const k of cats) {
    const items = buy.filter((l) => l.category === k);
    const rows = Math.ceil(items.length / 2);
    ensure(doc, 22 + Math.min(rows, 3) * 16);
    doc.font("b").fontSize(10).fillColor(c.accent).text(k, left, doc.y);
    doc.y += 2;
    for (let r = 0; r < rows; r++) {
      const pair = items.slice(r * 2, r * 2 + 2);
      const h = Math.max(...pair.map((l) => Math.max(doc.font("r").fontSize(9).heightOfString(l.name, { width: colW * 0.55 }), 11) + (l.note ? 8 : 0))) + 4;
      ensure(doc, h);
      const y = doc.y;
      pair.forEach((l, col) => {
        const x = left + col * (colW + 16);
        doc.rect(x, y + 2, 8, 8).lineWidth(0.7).strokeColor(c.ink).stroke();
        if (l.checked) doc.moveTo(x + 1.5, y + 6).lineTo(x + 3.5, y + 8.5).lineTo(x + 7, y + 3).lineWidth(1).strokeColor(c.ink).stroke();
        doc.font("r").fontSize(9).fillColor(c.ink).text(l.name, x + 14, y, { width: colW * 0.55 });
        doc.font("m").fontSize(8.5).fillColor(c.ink).text(l.qty, x + 14 + colW * 0.55, y, { width: colW * 0.45 - 14, align: "right" });
        if (l.note) doc.font("r").fontSize(6.5).fillColor(c.muted).text(l.note, x + 14 + colW * 0.55, doc.y, { width: colW * 0.45 - 14, align: "right" });
      });
      doc.y = y + h;
    }
    doc.y += 6;
  }
  if (home.length) {
    ensure(doc, 40);
    doc.font("b").fontSize(10).fillColor(c.muted).text("Ya lo tienes en casa", left, doc.y);
    doc.font("r").fontSize(8.5).fillColor(c.muted).text(home.map((l) => `${l.name} (${l.qty})`).join(" · "), left, doc.y + 2, { width });
    doc.y += 8;
  }
  ensure(doc, 50);
  doc.font("r").fontSize(7.5).fillColor(c.muted).text(
    "Las cantidades son para comprar, por persona. «Estimado crudo»: la minuta indica el alimento cocido (arroz, legumbres, carnes) y aquí se estima su peso crudo con datos USDA; el rendimiento real depende de la cocción. Las unidades usan el peso de la fuente (huevo grande ≈ 50 g sin cáscara). No se sugieren formatos ni marcas: elige el envase que te acomode.",
    left,
    doc.y + 4,
    { width },
  );
}

async function formatC(plan: PlanView, days: PlanDayOut[], o: PdfOptions, ctx: PdfContext): Promise<Buffer> {
  const c = o.bw ? MONO : COLOR;
  const doc = newDoc(false, "Lista de supermercado eat4fun");
  await header(doc, plan, days, o, c, "Lista de supermercado");
  shoppingBody(doc, days, o, c, ctx);
  return finish(doc, plan, c);
}

export async function renderPlanPdf(plan: PlanView, o: PdfOptions, ctx: PdfContext): Promise<Buffer> {
  const days = plan.days.filter((d) => (!o.from || d.date >= o.from) && (!o.to || d.date <= o.to));
  if (!days.length) throw new Error("Sin días en el rango");
  if (o.format === "b") return formatB(plan, days, o);
  if (o.format === "c") return formatC(plan, days, o, ctx);
  return formatA(plan, days, o, ctx);
}

export const PDF_FILENAME: Record<PdfFormat, string> = { a: "minuta-detallada", b: "minuta-refrigerador", c: "lista-supermercado" };
