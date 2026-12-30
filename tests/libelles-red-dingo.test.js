const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../assets/engraving-engine.js");
const { redDingoData } = require("../api/_catalog");
const { quoteCart } = require("../api/_cart");
const { displayOptionRows } = require("../assets/cart.js");

const { models } = redDingoData.catalogue;
const line = (reference, size, colour, extra = {}) => ({ productId: `red-dingo:${reference}`, quantity: 1, options: { size, colour, ...extra } });
const quoted = (item) => quoteCart({ items: [item], shipping: { mode: "red-dingo-free" } }).quote.lines[0].options;

test("lot 9 : chaque référence commandable a sa couleur française et le nom de chaque face, valeurs d'origine inchangées", () => {
  let count = 0;
  for (const model of models) for (const colour of model.colours) for (const size of model.sizes) {
    if (!engine.isAvailable(model, colour.code, size.size)) continue;
    const { faces, sku } = engine.resolveVariant(redDingoData, engine.skuFor(model, colour.code, size.size));
    const options = quoted(line(model.reference, size.size, colour.name, { frontLines: ["A"], ...(faces.second ? { backLines: ["B"] } : {}) }));
    assert.equal(options.colour, colour.name, sku);
    assert.equal(options.sku, sku);
    assert.equal(options.colourLabel, colour.label, sku);
    assert.equal(options.frontLabel, faces.main.label, sku);
    assert.equal(options.backLabel, faces.second?.label, sku);
    assert.deepEqual(options.frontLines, ["A"], sku);
    assert.deepEqual(options.backLines, faces.second ? ["B"] : [], sku);
    count += 1;
  }
  assert.equal(count, 1314); // 1 315 références au catalogue, dont 04-BN-PK-M indisponible.
});

test("lot 9 : Diamante, seconde face seule et lignes vides conservées, sans inversion", () => {
  const options = quoted(line("08-BN", "M", "Stainless Steel", { frontLines: [], backLines: ["REX"] }));
  assert.deepEqual([options.frontLabel, options.backLabel, options.colourLabel], ["Dos gravé", "Face aux zircons", "Acier poli"]);
  assert.deepEqual([options.frontLines, options.backLines], [[], ["REX"]]);
  assert.deepEqual(quoted(line("08-CL", "L", "Stainless Steel", { frontLines: ["REX", "", "0600000000"], backLines: ["PERDU"] })).frontLines, ["REX", "", "0600000000"]);
});

test("lot 9 : les libellés envoyés par le navigateur sont ignorés", () => {
  const options = quoted(line("01-BU", "M", "Purple", { frontLines: ["A"], colourLabel: "Faux", frontLabel: "Faux", backLabel: "Faux" }));
  assert.equal(options.colourLabel, "Violet");
  assert.equal(options.frontLabel, "Dos gravé");
  assert.equal(options.backLabel, undefined);
});

test("lot 9 : le panier affiche les libellés du modèle, sans ligne technique en plus", () => {
  const item = line("08-BN", "M", "Stainless Steel", { frontLines: ["REX", "", "06"], backLines: ["PERDU"] });
  assert.deepEqual(displayOptionRows(item, quoted(item)), [
    ["Taille", "M"], ["Couleur", "Acier poli"], ["Dos gravé", "REX · [ligne vide] · 06"], ["Face aux zircons", "PERDU"]
  ]);
  const onlySecond = line("08-BN", "M", "Stainless Steel", { frontLines: [""], backLines: ["PERDU"] });
  assert.deepEqual(displayOptionRows(onlySecond, quoted(onlySecond)).map(([label]) => label), ["Taille", "Couleur", "Face aux zircons"]);
  // Avant la réponse du devis : noms neutres, aucune position inventée.
  assert.deepEqual(displayOptionRows(item).map(([label]) => label), ["Taille", "Couleur", "Gravure face principale", "Gravure seconde face"]);
});
