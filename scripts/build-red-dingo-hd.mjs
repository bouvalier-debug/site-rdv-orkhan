// Génère les images haute résolution Red Dingo (medailles-gravees/hd/) et leur liste (data/red-dingo/hd-images.json)
// à partir des archives ZIP de la photothèque professionnelle, lues en mémoire sans décompression sur disque.
// Outil hors boutique : « sharp » est installé dans un dossier d'outils séparé (TOOLS_DIR).
// Usage : TOOLS_DIR=<dossier avec node_modules> MEDIAHUB_ZIPS=<dossiers d'archives, séparés par ;>
//         node scripts/build-red-dingo-hd.mjs            (références du flux Merchant)
//         node scripts/build-red-dingo-hd.mjs --tout     (tout le catalogue)
// Jamais d'agrandissement : une image n'est réduite que si son plus petit côté dépasse 1500 px.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const sharp = createRequire(path.join(process.env.TOOLS_DIR || ".", "package.json"))("sharp");
const folders = (process.env.MEDIAHUB_ZIPS || "").split(";").filter(Boolean);
if (!folders.length) throw new Error("MEDIAHUB_ZIPS manquant");

const SIDE = 1500;
// Google conseille un produit occupant 75 à 90 % de l'image. En dessous, les marges transparentes de la face sont réduites.
const MIN_FILL = 0.75;
const FILL = 0.88;
const OUT = path.join(root, "medailles-gravees", "hd");
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const manifest = read("data/red-dingo/sources/image-manifest.json");
const extras = read("data/red-dingo/hd-extras.json");
const selection = read("data/red-dingo/merchant-selection.json");
const { redDingoData } = require("../api/_catalog.js");
const engine = require("../assets/engraving-engine.js");

// ---------- Index des archives : nom de fichier → entrées ----------
function zipEntries(file) {
  const buffer = fs.readFileSync(file);
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) return [];
  let offset = buffer.readUInt32LE(end + 16);
  return Array.from({ length: buffer.readUInt16LE(end + 10) }, () => {
    const method = buffer.readUInt16LE(offset + 10);
    const packed = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString();
    offset += 46 + nameLength + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
    return { name, read() {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + packed);
      return method === 8 ? zlib.inflateRawSync(data) : data;
    } };
  });
}
const index = new Map();
for (const folder of folders) {
  for (const zip of fs.readdirSync(folder).filter((name) => name.toLowerCase().endsWith(".zip")).sort()) {
    for (const entry of zipEntries(path.join(folder, zip))) {
      if (!/\.(png|jpe?g)$/i.test(entry.name)) continue;
      const key = entry.name.split("/").pop().toLowerCase();
      index.set(key, [...(index.get(key) || []), entry]);
    }
  }
}

// Le fichier de la plus grande définition portant ce nom.
async function original(name) {
  let best = null;
  for (const entry of index.get(name.toLowerCase()) || []) {
    const buffer = entry.read();
    const { width, height } = await sharp(buffer).metadata();
    if (!best || width * height > best.width * best.height) best = { buffer, width, height };
  }
  if (!best) throw new Error(`Original introuvable dans les archives : ${name}`);
  return best;
}

async function write(buffer, name) {
  const { width, height } = await sharp(buffer).metadata();
  let image = sharp(buffer);
  if (Math.min(width, height) > SIDE) image = image.resize(width <= height ? { width: SIDE } : { height: SIDE });
  const info = await image.keepIccProfile().webp({ quality: 90, alphaQuality: 100, smartSubsample: true, effort: 6 }).toFile(path.join(OUT, name));
  return { file: `hd/${name}`, w: info.width, h: info.height };
}

// Recadrage carré autour de la médaille, découpé dans l'original : aucun pixel n'est rééchantillonné.
async function reframe({ buffer, width, height }) {
  const { info } = await sharp(buffer).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
  if (Math.max(info.width / width, info.height / height) >= MIN_FILL) return buffer;
  const side = Math.min(width, height, Math.round(Math.max(info.width, info.height) / FILL));
  const start = (offset, size, limit) => Math.max(0, Math.min(limit - side, Math.round(-offset + size / 2 - side / 2)));
  return sharp(buffer).extract({ left: start(info.trimOffsetLeft, info.width, width), top: start(info.trimOffsetTop, info.height, height), width: side, height: side }).keepIccProfile().png().toBuffer();
}

// ---------- Références à traiter ----------
const all = process.argv.includes("--tout");
const skus = all
  ? redDingoData.catalogue.models.flatMap((model) => model.colours.flatMap((colour) => model.sizes.map((size) => engine.skuFor(model, colour.code, size.size))))
  : selection.items.map((entry) => entry.sku);
const fronts = new Set();
const backs = new Set();
for (const sku of skus) {
  const variant = engine.resolveVariant(redDingoData, sku);
  if (!variant) continue;
  // La sélection peut désigner, pour une référence, la vue du catalogue propre à sa taille.
  const face = selection.items.find((entry) => entry.sku === sku)?.face;
  fronts.add(face || variant.colour.front);
  const back = variant.model.backImages?.[variant.size.size];
  if (back) backs.add(back);
}

fs.mkdirSync(OUT, { recursive: true });
const result = { images: {}, gravures: {}, gravuresParReference: {}, situations: {} };
for (const file of [...fronts, ...backs].sort()) {
  const base = path.basename(file, ".webp");
  const source = manifest[path.basename(file)]?.source;
  if (!source) throw new Error(`Source inconnue : ${file}`);
  const found = await original(source.split("/").pop());
  const meta = await sharp(found.buffer).metadata();
  const entry = await write(fronts.has(file) && meta.hasAlpha ? await reframe(found) : found.buffer, `${base}.webp`);
  // Le configurateur place la gravure sur une image rognée à ses bords : il lui faut ce cadrage-là, avec un fond
  // transparent. Une source à fond opaque (dos émaillé) ne convient pas, la boutique garde alors son image actuelle.
  if (meta.hasAlpha) {
    const trimmed = await sharp(found.buffer).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
    const same = Math.abs(trimmed.info.width / found.width - 1) < 0.01 && Math.abs(trimmed.info.height / found.height - 1) < 0.01;
    const frame = same ? entry : await write(trimmed.data, `${base}-cadre.webp`);
    // Inutile si l'image rognée n'apporte pas plus de définition que celle de la boutique.
    if (frame.w > manifest[path.basename(file)].w) entry.configurateur = frame.file;
  }
  result.images[file] = entry;
}
for (const [back, name] of Object.entries(extras.gravures)) {
  if (backs.has(back)) result.gravures[back] = await write((await original(name)).buffer, `gravure-${path.basename(back, ".webp")}.webp`);
}
for (const [sku, name] of Object.entries(extras.gravuresParReference)) {
  if (skus.includes(sku)) result.gravuresParReference[sku] = await write((await original(name)).buffer, `gravure-${sku.toLowerCase()}.webp`);
}
for (const [front, names] of Object.entries(extras.situations)) {
  if (!fronts.has(front)) continue;
  result.situations[front] = [];
  for (const [rank, name] of names.entries()) {
    result.situations[front].push(await write((await original(name)).buffer, `situation-${path.basename(front, ".webp")}-${rank + 1}.webp`));
  }
}
fs.writeFileSync(path.join(root, "data/red-dingo/hd-images.json"), `${JSON.stringify(result, null, 1)}\n`);

const written = fs.readdirSync(OUT);
const bytes = written.reduce((sum, name) => sum + fs.statSync(path.join(OUT, name)).size, 0);
console.log(`${skus.length} références : ${written.length} fichiers, ${Math.round(bytes / 1024)} Ko.`);
