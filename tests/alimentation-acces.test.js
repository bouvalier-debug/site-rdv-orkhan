const test = require("node:test");
const assert = require("node:assert/strict");
const { publicProduct } = require("../api/_orkhan-catalog");
const { renderAlimentation, renderRayon } = require("../api/_vitrine");

const base = { family: "CROQUETTES", shelf: "ALIMENTATION", subcategory: "croquettes", publicPriceCents: 4000, familyPriceCents: 3500, purchasable: true, maxOrderQuantity: 5, brand: "Acana", lifeStages: ["adult"], photos: [] };
const products = [publicProduct({ ...base, reference: "ac-1", name: "Acana Adult", variantGroup: "ac-1", variantLabel: "12 kg" })];
const cards = [{ slug: "acana", name: "Acana", brand: "Acana", croquettes: true, friandises: false, displayOrder: 1, photo: null }];

test("rayon Alimentation : trois accès commerciaux avant « Acheter par marque », sans seuil écrit en dur", () => {
  const html = renderRayon({ available: true, products, brandCards: cards, localDeliveryEnabled: true }, "alimentation");
  const block = html.slice(html.indexOf('class="access-cards"'), html.indexOf('class="brand-grid"'));
  assert.match(block, /href="\/rayons\/alimentation\/croquettes\/"/);
  assert.match(block, /1 produit · 1 marque/);
  assert.match(block, /href="\/rayons\/alimentation\/croquettes\/#orkhan-nutrition"/);
  assert.match(block, /href="\/rayons\/alimentation\/croquettes\/#livraison-locale"/);
  assert.match(block, /Acheter par marque/);
  assert.doesNotMatch(block, /59/);
  assert.match(html, /alimentation-acces\.js/);
});

test("livraison locale fermée : pas de carte livraison ; pages de marque : deux accès compacts au-dessus des filtres", () => {
  const closed = renderRayon({ available: true, products, brandCards: cards, localDeliveryEnabled: false }, "alimentation");
  assert.doesNotMatch(closed, /#livraison-locale/);
  const brand = renderAlimentation({ available: true, products, brandCards: cards, localDeliveryEnabled: true }, "croquettes", "acana");
  assert.ok(brand.indexOf("access-compact") < brand.indexOf("data-recipe-filters"));
  assert.match(brand, /#orkhan-nutrition[\s\S]*#livraison-locale/);
  assert.doesNotMatch(renderAlimentation({ available: true, products, brandCards: cards, localDeliveryEnabled: true }, "croquettes"), /class="access-compact"/);
});
