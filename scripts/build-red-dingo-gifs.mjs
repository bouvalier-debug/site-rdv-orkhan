// Génère les GIF animés des collections Red Dingo à partir des photographies officielles du Media Hub.
// Outil hors boutique : nécessite « sharp » et « gifenc » installés dans un dossier d'outils séparé (TOOLS_DIR).
// Usage : TOOLS_DIR=<dossier avec node_modules> MEDIAHUB_DIR=<archives décompressées> node scripts/build-red-dingo-gifs.mjs
// Caractéristiques reprises des GIF existants : fond blanc, carré, 700 ms par image, boucle infinie.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tools = createRequire(path.join(process.env.TOOLS_DIR || ".", "package.json"));
const sharp = tools("sharp");
const { GIFEncoder, quantize, applyPalette } = tools("gifenc");
const hub = process.env.MEDIAHUB_DIR;
if (!hub) throw new Error("MEDIAHUB_DIR manquant");

const SIZE = 600;          // côté de l'image
const MEDAL = 0.8;         // la médaille occupe 80 % du côté, centrée
const DELAY = 700;         // ms, comme les GIF existants

const files = (dir, pattern) => fs.readdirSync(path.join(hub, dir)).filter((f) => pattern.test(f)).sort().map((f) => path.join(hub, dir, f));
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);

const COLLECTIONS = {
  "acier-inoxydable": files("flat-stainless-steel-tags/Flat Stainless Steel Tags", /^02-[A-Z]{2}-ZZ\.png$/),
  diamante: files("diamante-tags/Diamante Tags", /^08-[A-Z]{2}-ZZ\.png$/),
  "titane-massif": files("titanium-tags/Titanium Tags", /^0T-[A-Z]{2}-ZZ-ME\.png$/),
  laiton: files("flat-brass-tags/Flat Brass Tags", /^03-[A-Z]{2}-ZZ\.png$/),
  "acier-revetement-titane": walk(path.join(hub, "ti-coated-tags")).filter((f) => /09-[A-Z]{2}-[A-Z]{2}\.png$/.test(f)).sort(),
  "plastique-leger": walk(path.join(hub, "plastic-tags")).filter((f) => /04-[A-Z]{2}-[A-Z]{2}\.png$/.test(f)).sort()
};

async function frame(file) {
  const inner = Math.round(SIZE * MEDAL);
  const medal = await sharp(file).trim({ threshold: 1 }).resize(inner, inner, { fit: "inside" }).toBuffer();
  const { data } = await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#ffffff" } })
    .composite([{ input: medal, gravity: "center" }]).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return data;
}

for (const [id, list] of Object.entries(COLLECTIONS)) {
  if (!list.length) { console.log(`${id} : aucune photo`); continue; }
  const gif = GIFEncoder();
  for (const file of list) {
    const rgb = await frame(file);
    const rgba = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 255; }
    const palette = quantize(rgba, 256);
    gif.writeFrame(applyPalette(rgba, palette), SIZE, SIZE, { palette, delay: DELAY, repeat: 0 });
  }
  gif.finish();
  const out = path.join(root, "medailles-gravees/assets", `exemple-${id}-red-dingo.gif`);
  fs.writeFileSync(out, gif.bytes());
  console.log(`${id} : ${list.length} images, ${(fs.statSync(out).size / 1024).toFixed(0)} Ko`);
}
