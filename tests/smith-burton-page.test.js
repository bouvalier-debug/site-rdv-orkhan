// Page produit prestige smith&burton : même route et mêmes données Manager, rendu éditorial dédié, panier existant.
const test = require("node:test");
const assert = require("node:assert/strict");
const vitrine = require("../api/_vitrine");
const { publicProduct } = require("../api/_orkhan-catalog");

const REF = "smith-burton-duo-hydrating-2x250ml";
const product = (extra = {}) => publicProduct({
  reference: REF, name: "Duo Hydrating smith&burton — Shampooing & Conditionneur — 500 ml", family: "COLIS", publicPriceCents: 4500, weightGrams: 500,
  purchasable: true, maxOrderQuantity: 6, brand: "smith&burton", shelf: "HYGIENE_SOINS", subcategory: "shampooings", isNew: false,
  availability: "in_stock", listed: true,
  photos: [{ url: "/api/shop-catalog/photos/175ad23a-d99f-40d9-bd3f-74ae5b0873ec", altText: "Duo de Noël", width: 1122, height: 1402 }, { url: "/api/shop-catalog/photos/4239c053-d20e-4ae1-af02-dcc16dd19537", altText: "Duo fond blanc", width: 1500, height: 1500 }],
  ...extra
});
const render = (extra) => vitrine.renderFiche({ available: true, products: [product(extra)] }, REF);

test("la référence smith&burton utilise la page prestige, prix, stock et photos venant du Manager", () => {
  const html = render();
  assert.match(html, /<main class="vitrine sb-luxe">/);
  assert.match(html, /href="\/assets\/smith-burton\.css"/);
  assert.match(html, /<p class="sb-price" data-fiche-price>45,00\s€<\/p>/);
  assert.match(html, /Valeur des deux soins achetés séparément chez smith&amp;burton : <s>50,00\s€<\/s>/);
  assert.match(html, /−10 %/);
  assert.match(html, /500 ml au total, soit 90,00\s€\/L/);
  assert.match(html, /data-fiche-photo[^>]*>/);
  assert.match(html, /src="\/api\/catalogue-photo\?id=175ad23a-d99f-40d9-bd3f-74ae5b0873ec"/);
  assert.match(html, /<source src="\/smith-burton\/assets\/duo-noel\.mp4"/);
  assert.match(html, /canonical" href="https:\/\/boutique\.dynastiedorkhan\.com\/produits\/smith-burton-duo-hydrating-2x250ml\/"/);
});

test("le panier existant est réutilisé : mêmes hooks, mêmes scripts, aucun formulaire de commande propre", () => {
  const html = render();
  for (const hook of ["data-fiche>", "data-fiche-quantity", "data-fiche-add", "data-fiche-availability", 'data-fiche-ref>', 'id="fiche-variants"']) assert.ok(html.includes(hook), hook);
  assert.match(html, /max="6"/);
  assert.match(html, /<script src="\/assets\/product-cart\.js"><\/script>\n<script src="\/assets\/vitrine\.js"><\/script>/);
  assert.doesNotMatch(html, /<form/);
});

test("aucun tarif Famille, aucun nombre de duos affiché ; l'achat se ferme avec le stock", () => {
  const html = render();
  assert.doesNotMatch(html, /42,75|5 %|Prix Famille|Avantage Famille/);
  assert.doesNotMatch(html, /Plus que|restant|\b6 duos?\b/i);
  const soldOut = render({ maxOrderQuantity: 0, availability: "out_of_stock" });
  assert.match(soldOut, /data-fiche-add disabled/);
  assert.match(soldOut, /Rupture de stock/);
});

test("les compositions sont dépliables et les autres fiches gardent le rendu standard", () => {
  const html = render();
  assert.equal((html.match(/<details class="sb-details">/g) || []).length, 4);
  assert.match(html, /99<\/strong>|<strong>99 %<\/strong>/);
  assert.match(html, /<strong>97 %<\/strong>/);
  const other = vitrine.renderFiche({ available: true, products: [publicProduct({ reference: "autre", name: "Autre", family: "COLIS", publicPriceCents: 1000, weightGrams: 100, purchasable: true, maxOrderQuantity: 2, photos: [], shelf: "HYGIENE_SOINS", subcategory: "shampooings", brand: "Biogance", availability: "in_stock", listed: true })] }, "autre");
  assert.doesNotMatch(other, /sb-luxe/);
  assert.match(other, /<main class="vitrine">/);
});
