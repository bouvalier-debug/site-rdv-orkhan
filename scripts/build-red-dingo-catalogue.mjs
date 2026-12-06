// Génère data/red-dingo/catalogue.json : police de gravure, gabarits mutualisés et catalogue complet des médailles.
// Sources : data/red-dingo/sources/ (relevé Red Dingo du 06/12/2026, mesures, manifeste des visuels) et
// medailles-gravees/models.json (modèles historiques de la boutique, références et noms conservés).
// Usage : node scripts/build-red-dingo-catalogue.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (file) => path.join(root, "data/red-dingo/sources", file);
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const charCounts = json(src("char-counts.json"));
const unicodeCounts = json(src("unicode-counts.json"));
const slots = { ...json(src("slot-counts.json")).slots, ...json(src("slot-counts-2.json")).slots };
const manifest = json(src("image-manifest.json"));
const legacyModels = json(path.join(root, "medailles-gravees/models.json"));
const f2 = (v) => +v.toFixed(2);

// ---------- 1. Police : largeurs mesurées (unité = un chiffre à la taille minimale) ----------
const DIGIT_PER_SIZE = 4 / 9 / 3.574468;
const HEIGHT_PER_SIZE = 1 / 3.571429;
const MIN_SIZE = { engrave: 9, unicode: 4 };
const refSlots = [slots["01-AN-DB-LG:main"]["1"][0], slots["02-BN-ZZ-LG:main"]["5"][4], slots["08-CL-ZZ-LG:second"]["3"][2]];
const refCaps = refSlots.map(([zeros, is]) => {
  const lo = Math.max(zeros - 0.25, is * 0.5 - 0.25), hi = Math.min(zeros + 0.75, is * 0.5 + 0.25);
  return lo < hi ? (lo + hi) / 2 : zeros + 0.25;
});
const widths = {};
for (const [char, counts] of Object.entries(charCounts.counts)) {
  if (/[àâäéèêëîïôöùûüçÿñ]/.test(char)) continue; // minuscules accentuées : police de secours
  let best = null;
  for (let u = 0.25; u <= 2.5; u += 0.25) for (let g = -0.5; g <= u; g += 0.25) {
    const ok = counts.every((n, k) => n == null || (n * u - g <= refCaps[k] + 1e-9 && (n + 1) * u - g > refCaps[k]));
    if (ok && (!best || Math.abs(g - 0.25) < best.score)) best = { u, g, score: Math.abs(g - 0.25) };
  }
  widths[char] = best ? [best.u, best.g] : [Math.round(((refCaps[1] + 0.25) / counts[1]) * 4) / 4, 0.25];
}
widths[" "] = [0.75, 0];
const baseOf = { "Ë": "E", "Ì": "I", "Í": "I", "Î": "I", "Ï": "I", "Ô": "O", "Ö": "O", "Ù": "U", "Ú": "U", "Û": "U", "Ü": "U", "Ÿ": "Y", "Â": "A", "Ä": "A", "Á": "A", "Ñ": "N", "Ó": "O", "Ò": "O" };
for (const [char, base] of Object.entries(baseOf)) widths[char] ??= widths[base];
for (const char of ["€", "£", "%", "$", "=", "<", ">", ";", "~", "[", "]", "{", "}", "|", "^", "`", "\\"]) widths[char] ??= [1, 0.25];
function unicodeFont() {
  const caps = refCaps.slice(0, 2);
  const out = {};
  for (const [char, counts] of Object.entries(unicodeCounts.counts)) {
    let lo = 0, hi = Infinity;
    counts.forEach((n, k) => { lo = Math.max(lo, caps[k] / (n + 1)); hi = Math.min(hi, caps[k] / n); });
    out[char] = +(lo < hi ? (lo + hi) / 2 : hi).toFixed(4);
  }
  let slo = 0, shi = Infinity;
  unicodeCounts.spacePairs.forEach((k, i) => { const d = out["0"]; slo = Math.max(slo, (caps[i] - (k + 2) * d) / (k + 1)); shi = Math.min(shi, (caps[i] - (k + 1) * d) / k); });
  out[" "] = +(slo < shi ? (slo + shi) / 2 : Math.max(0, shi)).toFixed(4);
  return { widths: out, fallbackWidth: out.M };
}
const font = { minSize: MIN_SIZE, digitPerSize: DIGIT_PER_SIZE, heightPerSize: HEIGHT_PER_SIZE, shortChars: "acemnorsuvwxzi.,-' ", widths, unicode: unicodeFont() };

// ---------- 2. Gabarits mutualisés ----------
// Capacité d'une ligne (mm, à la taille minimale) d'après les mesures « 0 » et « i ».
const toMm = (units) => units * 9 * DIGIT_PER_SIZE;
function caps([zeros, is]) {
  const tall = zeros + 0.25;
  return { capTall: f2(toMm(tall)), capShort: f2(toMm(Math.max(is * 0.5, tall))) };
}
// Largeur pleine (fraction de la largeur) du visuel à une hauteur relative t, et position du centre.
function segmentAt(profile, t) {
  const row = profile[Math.max(0, Math.min(profile.length - 1, Math.floor(t * profile.length)))];
  return { width: row[1] - row[0], center: (row[0] + row[1]) / 2 };
}
// Place les lignes là où la médaille est la plus large (profil du visuel officiel), sans chevaucher le trou.
function placeLines(measuredRows, image, width, height, band = [0, 1]) {
  const n = measuredRows.length;
  const profile = manifest[image].profile;
  const capsRows = measuredRows.map(caps);
  const short = Math.min(width, height);
  const pitch = Math.min((height * 0.72 * (band[1] - band[0])) / n, short * (n === 1 ? 0.34 : 0.24));
  let best = null;
  for (let c = 0.2; c <= 0.85; c += 0.005) {
    const ys = capsRows.map((_, i) => height * c + (i - (n - 1) / 2) * pitch);
    if (ys[0] - pitch * 0.45 < height * Math.max(0.04, band[0]) || ys[n - 1] + pitch * 0.45 > height * Math.min(0.97, band[1])) continue;
    let score = Infinity;
    ys.forEach((y, i) => {
      for (const dy of [-0.35, 0, 0.35]) {
        const seg = segmentAt(profile, (y + dy * pitch) / height);
        score = Math.min(score, seg.width * width - capsRows[i].capTall * 0.98);
      }
    });
    if (!best || score > best.score + 1e-6) best = { score, ys };
  }
  return capsRows.map((cap, i) => {
    const y = best.ys[i];
    const maxHeight = Math.min(pitch * (n === 1 ? 0.62 : 0.68) * (n >= 2 && i === 0 ? 1.12 : 1), short * 0.22);
    return { y: f2(y), x: f2(segmentAt(profile, y / height).center * width), maxSize: Math.max(MIN_SIZE.engrave, Math.floor(maxHeight / HEIGHT_PER_SIZE)), ...cap };
  });
}

const SIZE_CODES = { S: "SM", M: "ME", L: "LG" };
function template(id, label, { measured, image, widths: w, heights, band }) {
  const sizes = {};
  for (const [size, width] of Object.entries(w)) {
    const img = typeof image === "function" ? image(size) : image;
    const rows = slots[measured(SIZE_CODES[size])];
    if (!rows) throw new Error(`Mesures absentes : ${measured(SIZE_CODES[size])}`);
    const height = heights?.[size] ?? Math.round(width * manifest[img].ratio * 10) / 10;
    const layouts = {};
    for (const [n, row] of Object.entries(rows)) layouts[n] = placeLines(row, img, width, height, band);
    sizes[size] = { width, height, image: `rd/${img}`, layouts };
  }
  return { id, label, sizes };
}

const flatWidths = {
  BN: { S: 25.5, M: 38.2, L: 48.3 }, CF: { S: 21.4 }, CH: { S: 20 }, CL: { S: 20, M: 30, L: 38 }, DF: { S: 22.2, M: 33.2, L: 42 },
  DH: { S: 20, M: 29.9, L: 37.8 }, FH: { S: 17.4, M: 26.4, L: 33.4 }, FI: { S: 27.6 }, HT: { S: 20.1, M: 30.1, L: 38 }, RT: { S: 13.7, M: 20.4, L: 25.8 }
};
// Hauteurs relevées sur les plans officiels (Media Hub, « Tag Measurements »).
const PLAN_HEIGHTS = { BN: { S: 17.2, M: 25.7, L: 32.5 }, DF: { S: 19.8, M: 29.6, L: 37.4 } };
const flatImage = { CF: "02-cf-zz-sm-blank.webp", DF: "02-df-zz-me-blank.webp", DH: "02-dh-zz-me-blank.webp", FH: "02-fh-zz-me-blank.webp" };
const flatMeasured = { BN: (c) => `02-BN-ZZ-${c}:main`, DF: (c) => `03-DF-ZZ-${c}:main` };
const diamanteWidths = { BI: { S: 29.5, M: 37.5, L: 44 }, BN: { S: 25, M: 38, L: 48 }, CL: { S: 20, M: 30, L: 38 }, FI: { S: 27.5 }, HT: { S: 20.3, M: 30.5, L: 39 }, RT: { S: 14, M: 22, L: 28 } };

const templates = {};
const add = (t) => { templates[t.id] = t; };
add(template("rond-email", "Ronde émaillée (émail, paillettes, alphabet, chat)", {
  measured: (c) => `01-AN-DB-${c}:main`, image: (s) => ({ S: "01-blank-small.webp", M: "01-blank-medium.webp", L: "01-blank-large.webp" })[s],
  widths: { S: 20, M: 30, L: 38 }, heights: { S: 24, M: 34.6, L: 43.5 }
}));
for (const [shape, w] of Object.entries(flatWidths)) {
  add(template(`plat-${shape.toLowerCase()}`, `Forme plate ${shape}`, {
    measured: flatMeasured[shape] || ((c) => `02-${shape}-ZZ-${c}:main`), image: flatImage[shape] || `02-${shape.toLowerCase()}-zz.webp`, widths: w, ...(shape === "CL" ? { heights: w } : PLAN_HEIGHTS[shape] ? { heights: PLAN_HEIGHTS[shape] } : {})
  }));
}
add(template("plat-rt9", "Rectangle (acier revêtu, titane)", { measured: (c) => `09-RT-BB-${c}:main`, image: "09-rt-bb.webp", widths: { S: 14, M: 22, L: 26 } }));
for (const [shape, w] of Object.entries(diamanteWidths)) {
  add(template(`diamante-${shape.toLowerCase()}`, `Diamante ${shape}, dos`, {
    measured: (c) => `08-${shape}-ZZ-${c}:main`, image: shape === "FI" ? "08-fi-zz-sm-blank.webp" : `08-${shape.toLowerCase()}-zz-me-blank.webp`, widths: w, ...(shape === "CL" ? { heights: w } : {})
  }));
}
for (const shape of ["BN", "CL"]) {
  add(template(`diamante-${shape.toLowerCase()}-zircons`, `Diamante ${shape}, face aux zircons`, {
    measured: (c) => `08-${shape}-ZZ-${c}:second`, image: `08-${shape.toLowerCase()}-zz.webp`, band: [0.1, 0.52], widths: diamanteWidths[shape], ...(shape === "CL" ? { heights: diamanteWidths[shape] } : {})
  }));
}

// ---------- 3. Catalogue ----------
const COLOURS = {
  BB: ["Black", "Noir", "#262626"], PU: ["Purple", "Violet", "#852065"], GR: ["Green", "Vert", "#497637"], YE: ["Yellow", "Jaune", "#fed003"],
  DB: ["Dark Blue", "Bleu foncé", "#222c68"], LB: ["Light Blue", "Bleu clair", "#a0cced"], OR: ["Orange", "Orange", "#f05623"], RE: ["Red", "Rouge", "#c12033"],
  PK: ["Pink", "Rose", "#f7b5cb"], HP: ["Hot Pink", "Rose bonbon", "#df1782"], BR: ["Brown", "Marron", "#63321d"], WT: ["White", "Blanc", "#f0f0f0"], AQ: ["Aqua", "Aqua", "#5bb7bb"]
};
const GLITTER = { SI: ["Silver Glitter", "Argenté pailleté", "#b9bec1"], RE: ["Red Glitter", "Rouge pailleté", "#c93639"], PU: ["Purple Glitter", "Violet pailleté", "#7b4b9c"],
  HP: ["Hot Pink Glitter", "Rose vif pailleté", "#e44f8d"], GO: ["Gold Glitter", "Doré pailleté", "#bd9630"], DB: ["Dark Blue Glitter", "Bleu foncé pailleté", "#264e8b"],
  AQ: ["Aqua Glitter", "Aqua pailleté", "#5bb7bb"], BB: ["Black Glitter", "Noir pailleté", "#2b2b2b"] };
const COATED = { RG: ["Rose Gold", "Or rose", "#c9967f"], GO: ["Gold", "Or", "#c9a64f"], DB: ["Dark Blue", "Bleu nuit", "#2a3557"], BB: ["Black", "Noir", "#2b2b2d"] };
const METAL = { "02": ["Stainless Steel", "Acier", "#cacccd"], "08": ["Stainless Steel", "Acier poli", "#d4d6d8"], "03": ["Brass", "Laiton", "#e1c16e"], "0T": ["Titanium", "Titane", "#a7a9ab"] };

const COLLECTIONS = [
  { id: "email", label: "Médailles émaillées", material: "Acier inoxydable et émail", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-couleur-imposee-red-dingo.gif", "exemple-11-couleurs-red-dingo.gif"] },
  { id: "paillettes", label: "Médailles à paillettes", material: "Acier inoxydable et émail pailleté", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-paillettes-red-dingo.gif"] },
  { id: "chat", label: "Médailles chat", material: "Acier inoxydable et émail", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-chat-11-couleurs-red-dingo.gif"] },
  { id: "alphabet", label: "Alphabet", material: "Acier inoxydable et émail", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-alphabet-red-dingo.gif"] },
  { id: "acier-inoxydable", label: "Acier inoxydable", material: "Acier inoxydable plat", thickness: "2 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-acier-inoxydable-red-dingo.gif"] },
  { id: "diamante", label: "Diamante", material: "Acier inoxydable poli miroir et zircons", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-diamante-red-dingo.gif"] },
  { id: "titane-massif", label: "Titane massif", material: "Titane massif, 45 % plus léger que l'acier", thickness: "3 mm", warranty: "Garantie à vie Red Dingo", animations: ["exemple-titane-massif-red-dingo.gif"] },
  { id: "laiton", label: "Laiton", material: "Laiton", thickness: "2 mm", warranty: "Garantie à vie Red Dingo ; le laiton se patine avec le temps et une médaille ternie n'est pas remplacée", animations: ["exemple-laiton-red-dingo.gif"] },
  { id: "acier-revetement-titane", label: "Acier avec revêtement titane", material: "Acier inoxydable avec revêtement décoratif en nitrure de titane", thickness: "2 mm", warranty: "Garantie à vie Red Dingo, hors revêtement décoratif", animations: ["exemple-acier-revetement-titane-red-dingo.gif"] },
  { id: "plastique-leger", label: "Plastique léger", material: "Plastique trois couches, œillet en acier inoxydable", thickness: "3 mm", warranty: "Pas de garantie à vie (hors gamme métal)", animations: ["exemple-plastique-leger-red-dingo.gif"] }
];
const FAMILY_COLLECTION = { "02": "acier-inoxydable", "03": "laiton", "04": "plastique-leger", "08": "diamante", "09": "acier-revetement-titane", "0T": "titane-massif" };
const SHAPE_NAMES = { BN: "Os", CF: "Visage de chat", CH: "Tête de chat", CL: "Cercle", DF: "Tête de chien", DH: "Niche", FH: "Borne d'incendie", FI: "Poisson", HT: "Cœur", RT: "Rectangle", BI: "Oiseau" };
const IRREGULAR = new Set(["CF", "DF", "DH", "FH"]);
const ENAMEL_WEIGHTS = { S: 7, M: 15.9, L: 24.3 };
const CAT_TAGS = new Set(["01-FI", "01-FB", "01-KT", "01-MS"]);
const has = (file) => Boolean(manifest[file]);

// Relevé Red Dingo : « famille|nom|prix|couleurs|réf[couleurs]{taille:recto/verso/dim …} manque:… ; … »
const rdRefs = new Map();
for (const line of fs.readFileSync(src("rd-catalogue-2026-12-06.txt"), "utf8").trim().split("\n")) {
  const [family, name, price, , refsPart] = line.split("|");
  for (const part of refsPart.split(" ; ")) {
    const m = /^([0-9A-Z]{2}-[A-Z0-9]{2})\[([A-Z0-9,]+)\]\{([^}]+)\}(?: manque:(.+))?$/.exec(part.trim());
    if (!m) throw new Error(`Ligne illisible : ${part}`);
    const sizes = m[3].split(" ").map((entry) => { const [code, v] = entry.split(":"); const [main, second, dim] = v.split("/"); return { code, main: +main, second: +second, dim: +dim }; });
    rdRefs.set(m[1], { family, name, priceCents: Math.round(+price * 100), colours: m[2].split(","), sizes, missing: m[4] ? m[4].split(",") : [] });
  }
}

const SIZE_FROM_CODE = { SM: "S", ME: "M", LG: "L" };
function sizesFor(rd, templateId, override = {}) {
  const t = templates[templateId];
  return rd.sizes.map(({ code, main, second }) => {
    const size = SIZE_FROM_CODE[code];
    const geometry = t.sizes[size];
    if (!geometry) throw new Error(`Taille ${size} absente du gabarit ${templateId}`);
    const missing = rd.missing.filter((entry) => entry.endsWith(`-${code}`)).map((entry) => entry.split("-")[0]);
    // Lignes : valeurs Red Dingo, plafonnées au gabarit mesuré (01-JO indique 5 lignes en S, incohérent).
    const maxMain = Math.min(main, Math.max(...Object.keys(geometry.layouts).map(Number)));
    return { size, code, width: geometry.width, height: geometry.height, weight: override.weights?.[size] ?? null, lines: { main: maxMain, second }, ...(missing.length ? { missing } : {}) };
  });
}

const models = [];
const report = { imagesPending: [], notes: [] };
const legacyByRef = new Map();
for (const entry of legacyModels) if (!legacyByRef.has(entry.reference)) legacyByRef.set(entry.reference, []), legacyByRef.get(entry.reference).push(entry); else legacyByRef.get(entry.reference).push(entry);
const shopImage = (file) => `shop-${file.replace(/^models\//, "").replace(/\.jpg$/i, "").toLowerCase().replace(/[^a-z0-9-]/g, "-")}.webp`;

// 3a. Modèles émaillés et pailletés historiques (références et noms de la boutique conservés).
for (const [reference, entries] of legacyByRef) {
  if (reference === "1J + lettre") continue;
  const first = entries[0];
  const rd = rdRefs.get(reference);
  const glitter = reference.startsWith("0X-");
  const palette = glitter ? GLITTER : COLOURS;
  const collection = CAT_TAGS.has(reference) ? "chat" : glitter ? "paillettes" : "email";
  // Couleurs : relevé Red Dingo ; à défaut (références du catalogue revendeur), couleur historique.
  let codes = rd ? rd.colours : [];
  if (!rd) {
    const known = Object.entries(COLOURS).find(([, v]) => v[0] === first.color);
    const fromImage = (/-([A-Z]{2})(?:-grey)?\.jpg$/i.exec(first.image) || [])[1];
    codes = [known ? known[0] : (fromImage || "").toUpperCase()];
    report.notes.push(`${reference} : absent du site Red Dingo (code du catalogue revendeur 2026 conservé)`);
  }
  const colours = codes.map((code) => {
    const [name, label, hex] = (reference === "0X-RY" && code === "BB") ? ["Black", "Noir", "#262626"] : (palette[code] || COLOURS[code] || [code, code, "#cccccc"]);
    const legacyEntry = entries.find((e) => e.color === name) || (entries.length === 1 ? first : null);
    const candidates = [`${reference.toLowerCase()}-${code.toLowerCase()}.webp`, `shop-${reference.toLowerCase()}-${code.toLowerCase()}.webp`, `shop-${reference.toLowerCase()}-${code.toLowerCase()}-grey.webp`, `shop-${reference.toLowerCase()}-${code.toLowerCase()}-me-grey.webp`];
    const own = candidates.find(has);
    const front = own || (legacyEntry ? shopImage(legacyEntry.image) : shopImage(first.image));
    if (!own) report.imagesPending.push(`${reference}-${code}`);
    return { code, name, label, hex, front: `rd/${front}`, ...(own ? {} : { frontPending: true }) };
  });
  const rdLike = rd || { sizes: [{ code: "SM", main: 3, second: 0 }, { code: "ME", main: 5, second: 0 }, { code: "LG", main: 6, second: 0 }], missing: [] };
  models.push({
    reference, name: first.name, collection, priceCents: 1695, legacy: true,
    colourChoice: first.elevenColours || first.glitterColours ? "choix" : "imposee",
    colours, sizes: sizesFor(rdLike, "rond-email", { weights: ENAMEL_WEIGHTS }),
    backImages: { S: "rd/01-blank-small.webp", M: "rd/01-blank-medium.webp", L: "rd/01-blank-large.webp" },
    faces: { main: { template: "rond-email", label: "Dos gravé" }, second: null }
  });
}

// 3b. Alphabet complet : 26 lettres (références 01-JA à 01-JZ).
for (let code = 65; code <= 90; code += 1) {
  const letter = String.fromCharCode(code);
  const reference = `01-J${letter}`;
  const rd = rdRefs.get(reference);
  const own = [`${reference.toLowerCase()}-re.webp`, `shop-${reference.toLowerCase()}-re.webp`].find(has);
  if (!own) report.imagesPending.push(`${reference}-RE`);
  models.push({
    reference, name: `Lettre ${letter}`, letter, collection: "alphabet", priceCents: 1695, legacy: true, colourChoice: "imposee",
    colours: [{ code: "RE", name: "Red", label: "Rouge", hex: "#c12033", front: `rd/${own || "shop-menu-alphabet-tags.webp"}`, ...(own ? {} : { frontPending: true }) }],
    sizes: sizesFor(rd, "rond-email", { weights: ENAMEL_WEIGHTS }),
    backImages: { S: "rd/01-blank-small.webp", M: "rd/01-blank-medium.webp", L: "rd/01-blank-large.webp" },
    faces: { main: { template: "rond-email", label: "Dos gravé" }, second: null }
  });
}

// 3c. Nouvelles collections (formes plates, Diamante).
for (const [reference, rd] of rdRefs) {
  const family = reference.slice(0, 2);
  const shape = reference.slice(3);
  const collection = FAMILY_COLLECTION[family];
  if (!collection) continue;
  const diamante = family === "08";
  const mainTemplate = diamante ? `diamante-${shape.toLowerCase()}` : family === "09" || family === "0T" ? (shape === "RT" ? "plat-rt9" : `plat-${shape.toLowerCase()}`) : `plat-${shape.toLowerCase()}`;
  const secondTemplate = diamante ? (["BN", "CL"].includes(shape) ? `diamante-${shape.toLowerCase()}-zircons` : null) : (IRREGULAR.has(shape) ? null : mainTemplate);
  const palette = family === "09" ? COATED : METAL[family] ? null : COLOURS;
  // Plastique : seules les couleurs dont le visuel officiel existe sont proposées (aucun visuel de substitution).
  const codes = family === "04" ? rd.colours.filter((code) => { const ok = has(`${reference.toLowerCase()}-${code.toLowerCase()}.webp`); if (!ok) report.notes.push(`${reference}-${code} : couleur non proposée, visuel officiel absent du Media Hub`); return ok; }) : rd.colours;
  const colours = codes.map((code) => {
    const [name, label, hex] = palette ? palette[code] : METAL[family];
    const lower = `${reference.toLowerCase()}-${code.toLowerCase()}`;
    const file = family === "0T" ? `${lower}-me.webp` : `${lower}.webp`;
    const ok = has(file);
    if (!ok) report.imagesPending.push(`${reference}-${code}`);
    const fallback = rd.colours.map((c) => `${reference.toLowerCase()}-${c.toLowerCase()}.webp`).find(has);
    return { code, name, label, hex, front: `rd/${ok ? file : fallback}`, ...(ok ? {} : { frontPending: true }) };
  });
  const sizes = sizesFor(rd, mainTemplate);
  const blank = IRREGULAR.has(shape) ? (shape === "CF" ? `${reference.toLowerCase()}-zz-sm-blank.webp` : `${reference.toLowerCase()}-zz-me-blank.webp`) : diamante ? (shape === "FI" ? "08-fi-zz-sm-blank.webp" : `08-${shape.toLowerCase()}-zz-me-blank.webp`) : null;
  const perSize = family === "0T" ? Object.fromEntries(sizes.map((s) => [s.size, `rd/${reference.toLowerCase()}-zz-${s.code.toLowerCase()}.webp`])) : null;
  models.push({
    reference, name: SHAPE_NAMES[shape], collection, priceCents: rd.priceCents, legacy: false,
    colourChoice: colours.length > 1 ? "choix" : "imposee",
    colours, sizes,
    ...(blank ? { backImages: { S: `rd/${blank}`, M: `rd/${blank}`, L: `rd/${blank}` } } : perSize ? { sizeImages: perSize } : {}),
    decorativeFront: Boolean(blank) && !diamante,
    faces: {
      main: { template: mainTemplate, label: blank ? "Dos gravé" : "Face 1" },
      second: sizes.some((s) => s.lines.second) && secondTemplate ? { template: secondTemplate, label: diamante ? "Face aux zircons" : "Face 2" } : null
    }
  });
}

const catalogue = { generatedAt: "2026-12-06", sizeCodes: SIZE_CODES, collections: COLLECTIONS, models };
fs.mkdirSync(path.join(root, "data/red-dingo"), { recursive: true });
fs.writeFileSync(path.join(root, "data/red-dingo/catalogue.json"), `${JSON.stringify({ font, templates, catalogue })}\n`);
const variants = models.reduce((sum, m) => sum + m.colours.length * m.sizes.length - m.sizes.reduce((s, z) => s + (z.missing || []).length, 0), 0);
console.log(`${models.length} modèles (${models.filter((m) => m.legacy).length} historiques, alphabet inclus ; ${models.filter((m) => !m.legacy).length} nouveaux), ${variants} références, ${Object.keys(templates).length} gabarits.`);
console.log(`Visuels de couleur à compléter : ${report.imagesPending.length}${report.imagesPending.length ? ` (${report.imagesPending.slice(0, 12).join(", ")}…)` : ""}`);
report.notes.forEach((note) => console.log(`- ${note}`));
fs.writeFileSync(path.join(root, "data/red-dingo/sources/build-report.json"), `${JSON.stringify(report, null, 1)}\n`);
