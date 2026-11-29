const test = require("node:test");
const assert = require("node:assert/strict");
const { publicProduct } = require("../api/_orkhan-catalog");
const { renderRayon } = require("../api/_vitrine");

const photoId = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const photo = (number, altText) => ({ url: `/api/shop-catalog/photos/${photoId(number)}`, width: 800, height: 800, altText });
const base = {
  name: "Corbeille Calming 60 cm", family: "COLIS", shelf: "ACCESSOIRES", subcategory: null, variantGroup: "corbeille-calming-60cm",
  publicPriceCents: 2700, purchasable: true, maxOrderQuantity: 5, availability: "in_stock", listed: true, onRequest: false, isNew: false
};
const coloris = (reference, value, hex, number, changes = {}) => publicProduct({
  ...base, reference, variantLabel: value, variantOptions: [{ axis: "Couleur", value, ...(hex ? { hex } : {}) }], photos: [photo(number, `Corbeille ${value}`)], ...changes
});
const tiles = (products) => renderRayon({ available: true, products }, "accessoires");
const tileOf = (html, name) => html.split('<article class="product-tile"').find((part) => part.includes(name));

test("la teinte transmise par le Manager est acceptée seulement sous la forme #rrggbb", () => {
  assert.deepEqual(coloris("a", "Gris", "#8E8E8E", 1).variantOptions, [{ axis: "Couleur", value: "Gris", hex: "#8e8e8e" }]);
  assert.deepEqual(coloris("b", "Gris", "gris", 1).variantOptions, [{ axis: "Couleur", value: "Gris" }]);
  assert.deepEqual(coloris("c", "Gris", "#8e8e8e\" onclick=\"x", 1).variantOptions, [{ axis: "Couleur", value: "Gris" }]);
});

test("une carte à plusieurs coloris affiche toutes les pastilles, leur nombre et un coloris en stock par défaut", () => {
  const html = tiles([
    coloris("calming-gris", "Gris", "#8e8e8e", 1, { availability: "out_of_stock", maxOrderQuantity: 0, displayOrder: 1 }),
    coloris("calming-perle", "Gris perle", "#e6e2da", 2, { displayOrder: 2 }),
    coloris("calming-taupe", "Taupe", null, 3, { displayOrder: 3, publicPriceCents: 2900 })
  ]);
  const tile = tileOf(html, "Corbeille Calming");
  assert.match(tile, /3 coloris<span class="tile-colors-current" data-tile-color-name> · Gris perle<\/span>/);
  assert.equal((tile.match(/class="tile-swatch[" ]/g) || []).length, 3);
  assert.match(tile, /class="tile-swatch is-out" style="--swatch:#8e8e8e" aria-pressed="false" aria-label="Gris \(rupture\)"/);
  assert.match(tile, /class="tile-swatch" style="--swatch:#e6e2da" aria-pressed="true" aria-label="Gris perle"/);
  assert.match(tile, /class="tile-swatch is-plain" aria-pressed="false" aria-label="Taupe"/);
  // Photo, lien et prix du coloris affiché ; chaque pastille porte ceux de son coloris.
  assert.match(tile, new RegExp(`<img class="" src="/api/catalogue-photo\\?id=${photoId(2)}"`));
  assert.match(tile, /<a class="btn-voir" href="\/produits\/calming-perle\/">/);
  assert.match(tile, /data-href="\/produits\/calming-taupe\/" data-photo="\/api\/catalogue-photo\?id=[^"]+" data-photo-alt="Corbeille Taupe"/);
  assert.match(tile, /data-price="29,00\s€"/);
  assert.match(tile, /<p class="availability availability-in_stock" data-tile-availability>/);
  assert.match(html, /<script src="\/assets\/tile-colors.js" defer><\/script>/);
});

test("les produits sans axe de couleur gardent leur carte", () => {
  const formats = ["250 ml", "500 ml"].map((value, index) => publicProduct({
    ...base, name: "Lotion", variantGroup: "lotion", reference: `lotion-${index}`, variantLabel: value,
    variantOptions: [{ axis: "Contenance", value }], photos: [photo(10 + index, "Lotion")]
  }));
  const html = tiles([...formats, publicProduct({ ...base, variantGroup: null, reference: "seul", name: "Coussin", photos: [] })]);
  assert.doesNotMatch(html, /data-tile-colors|tile-colors\.js/);
  assert.match(tileOf(html, "Lotion"), /href="\/produits\/lotion\/"/);
});

test("l'ajout rapide garde sa règle : visible seulement pour le seul coloris commandable", () => {
  const html = tiles([
    coloris("calming-gris", "Gris", "#8e8e8e", 1, { displayOrder: 1 }),
    coloris("calming-rose", "Rose", "#f4a6c0", 2, { availability: "out_of_stock", maxOrderQuantity: 0, displayOrder: 2 })
  ]);
  const tile = tileOf(html, "Corbeille Calming");
  assert.match(tile, /<button type="button" class="btn-add" data-quick-add="calming-gris"/);
  assert.match(tile, /aria-label="Gris"[^>]*data-quick="1"/);
  assert.match(tile, /aria-label="Rose \(rupture\)"[^>]*data-quick=""/);
  const many = tileOf(tiles([coloris("calming-gris", "Gris", null, 1), coloris("calming-rose", "Rose", null, 2)]), "Corbeille Calming");
  assert.doesNotMatch(many, /data-quick-add/);
});
