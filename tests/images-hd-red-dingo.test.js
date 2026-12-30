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
    const view = selection.items[index].face || colour.front;
    const front = hd.images[view];
    assert.deepEqual(field(item, "image_link").map(local), [front.file], sku);
    assert.ok(front.file.startsWith(`hd/${path.basename(view, ".webp")}`), sku);
    if (Math.min(front.w, front.h) >= 1500) large += 1;
    const back = model.backImages?.[size.size];
    const gravure = hd.gravures[back] || hd.gravuresParReference[sku];
    const expected = [...(back ? [hd.images[back].file] : []), ...(gravure ? [gravure.file] : [])];
    assert.deepEqual(field(item, "additional_image_link").map(local), expected, sku);
    if (field(item, "additional_image_link").length + field(item, "lifestyle_image_link").length) twoOrMore += 1;
  }
  // Références dont la face garde au moins 1500 px sur les deux côtés (les faces recadrées descendent en dessous).
  assert.equal(large, 66);
  assert.equal(twoOrMore, 79);
});

test("images HD : un modèle à vues par taille montre, dans le configurateur, la photo HD de la taille sélectionnée", () => {
  // La règle d'affichage est celle du configurateur lui-même, reprise de son code.
  const source = configurator.match(/function faceImages\(m, size\) \{[\s\S]*?\n  \}/)[0];
  let checked = 0;
  for (const entry of selection.items) {
    const { model, colour, size } = engine.resolveVariant(redDingoData, entry.sku);
    if (!model.sizeImages) continue;
    const faces = new Function("colour", `return ${source}`)(() => colour)(model, size.size);
    const shown = faces.decorated || faces.main;
    assert.equal(shown, entry.face || colour.front, `${entry.sku} : le flux et le configurateur montrent la même vue`);
    assert.ok(hd.images[shown]?.configurateur, `${entry.sku} : ${shown} sans photo HD`);
    checked += 1;
  }
  assert.ok(checked >= 4);
});

test("images HD : fichiers présents, aucun agrandissement, gravures de taille M jamais proposées à une médaille S", () => {
  const all = [...Object.values(hd.images), ...Object.values(hd.gravures), ...Object.values(hd.gravuresParReference), ...Object.values(hd.situations).flat()];
  for (const entry of all) {
    for (const file of [entry.file, entry.configurateur].filter(Boolean)) assert.ok(fs.existsSync(path.join(root, "medailles-gravees", file)), file);
    assert.ok(Math.min(entry.w, entry.h) >= 500 && Math.min(entry.w, entry.h) <= 1500, `${entry.file} ${entry.w}x${entry.h}`);
  }
  // Un exemple de gravure ne sert qu'à sa taille : jamais un exemple de taille M sur une médaille S ou L.
  for (const [back, name] of Object.entries(extras.gravures)) assert.equal(/-SM-|small/i.test(name), /small|-sm-/.test(back), name);
  for (const [sku, name] of Object.entries(extras.gravuresParReference)) assert.equal(/-SM-/i.test(name), sku.endsWith("-SM"), name);
  for (const { sku } of selection.items.filter((entry) => entry.sku.endsWith("-LG"))) assert.equal(hd.gravuresParReference[sku], undefined, sku);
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
