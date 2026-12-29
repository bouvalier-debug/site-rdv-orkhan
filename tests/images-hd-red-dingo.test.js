const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const engine = require("../assets/engraving-engine.js");
const { redDingoData } = require("../api/_catalog");
const { redDingoMerchantFeed } = require("../api/_merchant-feed");
const hd = require("../data/red-dingo/hd-images.json");
const extras = require("../data/red-dingo/hd-extras.json");
const selection = require("../data/red-dingo/merchant-selection.json");

const root = path.join(__dirname, "..");
const configurator = fs.readFileSync(path.join(root, "assets/medailles-configurateur.js"), "utf8");
const items = [...redDingoMerchantFeed().matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
const field = (item, tag) => [...item.matchAll(new RegExp(`<g:${tag}>([^<]*)</g:${tag}>`, "g"))].map((m) => m[1]);
const local = (url) => new URL(url).pathname.replace("/medailles-gravees/", "");

test("images HD : chaque référence du flux a sa face HD, avec le dos et la gravure de son modèle et de sa taille", () => {
  let twoOrMore = 0;
  let large = 0;
  for (const [index, item] of items.entries()) {
    const { sku } = selection.items[index];
    const { model, colour, size } = engine.resolveVariant(redDingoData, sku);
    const front = hd.images[colour.front];
    assert.deepEqual(field(item, "image_link").map(local), [front.file], sku);
    assert.ok(front.file.startsWith(`hd/${path.basename(colour.front, ".webp")}`), sku);
    if (Math.min(front.w, front.h) >= 1500) large += 1;
    const back = model.backImages?.[size.size];
    const expected = back ? [hd.images[back].file, ...(hd.gravures[back] ? [hd.gravures[back].file] : [])] : [];
    assert.deepEqual(field(item, "additional_image_link").map(local), expected, sku);
    if (field(item, "additional_image_link").length + field(item, "lifestyle_image_link").length) twoOrMore += 1;
  }
  // Quatre faces recadrées autour de la médaille : 12 restent à 1500 px ou plus sur les deux côtés.
  assert.equal(large, 12);
  assert.equal(twoOrMore, 15);
});

test("images HD : fichiers présents, aucun agrandissement, gravures de taille M jamais proposées à une médaille S", () => {
  const all = [...Object.values(hd.images), ...Object.values(hd.gravures), ...Object.values(hd.situations).flat()];
  for (const entry of all) {
    for (const file of [entry.file, entry.configurateur].filter(Boolean)) assert.ok(fs.existsSync(path.join(root, "medailles-gravees", file)), file);
    assert.ok(Math.min(entry.w, entry.h) >= 500 && Math.min(entry.w, entry.h) <= 1500, `${entry.file} ${entry.w}x${entry.h}`);
  }
  for (const back of Object.keys(extras.gravures)) assert.doesNotMatch(back, /small|-sm-/);
});

test("images HD : les quatre faces à larges marges sont recadrées en carré, sans agrandissement", () => {
  const sides = ["01-jd-re", "0t-cl-zz-me", "09-ht-rg", "09-cl-rg"].map((name) => [hd.images[`rd/${name}.webp`].w, hd.images[`rd/${name}.webp`].h]);
  assert.deepEqual(sides, [[1142, 1142], [1049, 1049], [1163, 1163], [1151, 1151]]);
});

test("configurateur : HD pour le grand aperçu seulement, chargée à la sélection, sans dépendance au démarrage", () => {
  assert.equal(configurator.split("faceSource(image)").length, 2);
  assert.match(configurator, /href: img\(images\.decorated \|\| images\.main\)/);
  assert.match(configurator, /src: img\(featuredColour\(m\)\.front\)/);
  assert.match(configurator, /hd-images\.json"\)\.then\([^\n]*catch\(\(\) => null\)/);
});
