const test = require("node:test");
const assert = require("node:assert/strict");
const { publicProduct } = require("../api/_orkhan-catalog");
const { renderFiche, renderAlimentation } = require("../api/_vitrine");

const base = {
  family: "CROQUETTES", shelf: "ALIMENTATION", subcategory: "croquettes", purchasable: true, maxOrderQuantity: 2,
  availability: "in_stock", listed: true, onRequest: false, isNew: false, photos: [], familyPriceCents: null
};
const product = (changes) => publicProduct({ ...base, ...changes });
const single = product({ reference: "maxi-12-5kg", name: "Opti Life Puppy Maxi", variantGroup: "maxi", variantLabel: "12,5 kg", variantOptions: [{ axis: "Poids", value: "12,5 kg" }], publicPriceCents: 5119, weightGrams: 12500 });
const multi = [
  product({ reference: "medium-2-5kg", name: "Opti Life Puppy Medium", variantGroup: "medium", variantLabel: "2,5kg", variantOptions: [{ axis: "Poids", value: "2,5kg" }], publicPriceCents: 1472, weightGrams: 2500, displayOrder: 0 }),
  product({ reference: "medium-12-5kg", name: "Opti Life Puppy Medium", variantGroup: "medium", variantLabel: "12,5 kg", variantOptions: [{ axis: "Poids", value: "12,5 kg" }], publicPriceCents: 5119, weightGrams: 12500, displayOrder: 1 }),
  product({ reference: "bonus-10kg", name: "Bonus", variantGroup: "bonus", variantLabel: "10 kg", variantOptions: [{ axis: "Poids", value: "10 kg" }], publicPriceCents: 4000, weightGrams: 12000, displayOrder: 2 })
];
const variantData = (html) => JSON.parse(html.match(/id="fiche-variants">(.*?)<\/script>/)[1]);

test("variante unique : le conditionnement s'affiche sur la carte et dans le bloc d'achat avant le prix, sans « format disponible »", () => {
  const catalogue = { available: true, products: [single] };
  const fiche = renderFiche(catalogue, "maxi");
  assert.match(fiche, /<h1>Opti Life Puppy Maxi<\/h1><p class="fiche-packaging"><span class="tile-packaging">12,5 kg<\/span><\/p>/);
  assert.ok(fiche.indexOf("fiche-packaging") < fiche.indexOf("data-fiche-price"));
  assert.doesNotMatch(fiche, /format disponible/);
  const carte = renderAlimentation(catalogue, "croquettes");
  assert.match(carte, /<p class="tile-packaging-row"><span class="tile-packaging">12,5 kg<\/span>/);
  assert.doesNotMatch(carte, /format disponible|formats disponibles/);
});

test("plusieurs variantes : pas de pastille de conditionnement unique, le prix au kilo suit le prix et le poids du format choisi", () => {
  const catalogue = { available: true, products: multi };
  const html = renderFiche(catalogue, "medium");
  assert.doesNotMatch(html, /fiche-packaging/);
  const data = variantData(html);
  assert.equal(data.find((v) => v.reference === "medium-2-5kg").unitPrice, "soit 5,89\u00a0€/kg");
  assert.equal(data.find((v) => v.reference === "medium-12-5kg").unitPrice, "soit 4,10\u00a0€/kg");
  assert.match(renderAlimentation(catalogue, "croquettes"), /data-format="2,5kg"[^>]*data-unit="soit 5,89.€\/kg"/);
  // Un bonus (10 kg + 2 kg offerts = 12 000 g) reste calculé sur le poids réel.
  assert.equal(variantData(renderFiche(catalogue, "bonus"))[0].unitPrice, "soit 3,33\u00a0€/kg");
});
