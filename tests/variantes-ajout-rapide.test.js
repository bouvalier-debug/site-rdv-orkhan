// Ajout rapide au panier des produits à variantes : pastilles de coloris et boutons de format sur les cartes, référence
// exacte du choix affiché, règles d'éligibilité, de stock et de vente sur commande inchangées.
const test = require("node:test");
const assert = require("node:assert/strict");
const { publicProduct } = require("../api/_orkhan-catalog");
const { renderRayon, renderAlimentation } = require("../api/_vitrine");
const cart = require("../assets/cart");
const productCart = require("../assets/product-cart");
const { quickAddClick } = require("../assets/quick-add");

const photoId = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const photo = (number, altText) => ({ url: `/api/shop-catalog/photos/${photoId(number)}`, width: 800, height: 800, altText });
const base = { family: "COLIS", publicPriceCents: 2700, purchasable: true, maxOrderQuantity: 5, availability: "in_stock", listed: true, onRequest: false, isNew: false };
const variant = (reference, group, name, shelf, options, changes = {}) => publicProduct({
  ...base, reference, name, shelf, subcategory: null, variantGroup: group, variantLabel: options.map((option) => option.value).join(" – "),
  variantOptions: options, photos: [], ...changes
});
const collier = (reference, value, number, changes = {}) => variant(reference, "collier-cuir", "Collier cuir", "SELLERIE", [{ axis: "Couleur", value }], { photos: [photo(number, `Collier ${value}`)], ...changes });
const croquettes = (reference, value, price, changes = {}) => variant(reference, "opti-life-mini-adult", "Opti Life Mini Adult", "ALIMENTATION", [{ axis: "Poids", value }], { subcategory: "croquettes", publicPriceCents: price, ...changes });
const rayon = (products, slug) => renderRayon({ available: true, products }, slug);
const tileOf = (html, name) => html.split('<article class="product-tile"').slice(1).find((part) => part.includes(name));
const croqTiles = (products) => renderAlimentation({ available: true, products, brandCards: null }, "croquettes");
const quickRef = (tile) => (tile.match(/data-quick-add="([^"]+)"/) || [])[1] || null;
const choice = (tile, label) => tile.split("<button").find((part) => part.includes(`data-format="${label}"`) || part.includes(`data-swatch="${label}"`));

function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
}

// Clic réel du gestionnaire d'ajout rapide sur la référence portée par un choix de carte.
function clickChoice(storage, tile, label) {
  const data = choice(tile, label);
  const reference = data.match(/data-quick-ref="([^"]+)"/)[1];
  const max = data.match(/data-quick-max="([^"]+)"/)[1];
  const status = { textContent: "", dataset: {} };
  const button = { dataset: { quickAdd: reference, quickMax: max }, classList: { add() {}, remove() {} }, closest: () => ({ querySelector: () => status }), ownerDocument: null, parentNode: null };
  return quickAddClick(button, { cart: { ...cart, createCartStore: () => cart.createCartStore({ storage }) }, productCart, document: { querySelectorAll: () => [] } });
}

test("coloris : chaque pastille porte la référence exacte à ajouter ; coloris en stock choisi par défaut", () => {
  const tile = tileOf(rayon([
    collier("collier-noir", "Noir", 1, { availability: "out_of_stock", maxOrderQuantity: 0, displayOrder: 1 }),
    collier("collier-fauve", "Fauve", 2, { displayOrder: 2 }),
    collier("collier-rouge", "Rouge", 3, { displayOrder: 3, publicPriceCents: 2900 })
  ], "sellerie"), "Collier cuir");
  assert.match(tile, /<button type="button" class="btn-add" data-quick-add="collier-fauve" data-quick-max="5" data-quick-name="Collier cuir – Fauve"/);
  assert.doesNotMatch(tile, /class="btn-add" hidden/);
  assert.match(choice(tile, "Rouge"), /data-href="\/produits\/collier-rouge\/"[\s\S]*data-price="29,00\s€"[\s\S]*data-quick="1" data-quick-ref="collier-rouge" data-quick-max="5" data-quick-name="Collier cuir – Rouge"/);
  assert.match(choice(tile, "Noir"), /data-quick=""(?! data-quick-ref)/, "coloris en rupture : pas d'ajout rapide");
  assert.match(tile, /<a class="btn-voir" href="\/produits\/collier-fauve\/">/);
});

test("coloris : deux coloris puis le même coloris plusieurs fois donnent deux lignes de panier aux références exactes", () => {
  const tile = tileOf(rayon([collier("collier-fauve", "Fauve", 1), collier("collier-rouge", "Rouge", 2)], "sellerie"), "Collier cuir");
  const storage = memoryStorage();
  clickChoice(storage, tile, "Fauve");
  clickChoice(storage, tile, "Rouge");
  clickChoice(storage, tile, "Rouge");
  assert.deepEqual(cart.createCartStore({ storage }).getItems().map((item) => [item.productId, item.quantity]), [["collier-fauve", 1], ["collier-rouge", 2]]);
});

test("formats : boutons textuels dynamiques, plus petit format en stock choisi, prix exact, référence exacte", () => {
  const tile = tileOf(croqTiles([
    croquettes("optilife-mini-7-5kg", "7,5 kg", 4290, { displayOrder: 1 }),
    croquettes("optilife-mini-2-5kg", "2,5 kg", 1890, { displayOrder: 2 }),
    croquettes("optilife-mini-12kg", "12 kg", 6190, { displayOrder: 3, availability: "out_of_stock", maxOrderQuantity: 0 })
  ]), "Opti Life Mini Adult");
  assert.match(tile, /<p class="tile-colors-count">3 formats disponibles<\/p><div class="tile-format-list" role="group" aria-label="Format">/);
  // Ordre du Manager conservé, plus petit format en stock sélectionné.
  assert.deepEqual([...tile.matchAll(/data-format="([^"]+)"/g)].map((match) => match[1]), ["7,5 kg", "2,5 kg", "12 kg"]);
  assert.match(choice(tile, "2,5 kg"), /aria-pressed="true"/);
  assert.match(choice(tile, "7,5 kg"), /aria-pressed="false"/);
  assert.match(choice(tile, "12 kg"), /class="tile-format is-out"[\s\S]*data-quick=""/);
  assert.match(tile, /<p class="product-price" data-tile-price>18,90\s€<\/p>/);
  assert.doesNotMatch(tile, /À partir de/);
  assert.match(tile, /data-quick-add="optilife-mini-2-5kg"/);
  assert.match(tile, /<a class="btn-voir" href="\/produits\/optilife-mini-2-5kg\/">/);
  assert.match(choice(tile, "7,5 kg"), /data-price="42,90\s€"[\s\S]*data-quick-ref="optilife-mini-7-5kg"/);
  const storage = memoryStorage();
  clickChoice(storage, tile, "2,5 kg");
  clickChoice(storage, tile, "7,5 kg");
  assert.deepEqual(cart.createCartStore({ storage }).getItems().map((item) => [item.productId, item.quantity]), [["optilife-mini-2-5kg", 1], ["optilife-mini-7-5kg", 1]]);
});

test("formats : tailles et contenances, libellés sans axe ; sur commande ajoutable ; aucun format en stock", () => {
  const tailles = tileOf(rayon(["S", "M", "L"].map((value, index) => variant(`harnais-${value.toLowerCase()}`, "harnais", "Harnais", "SELLERIE", [{ axis: "Taille", value }], { displayOrder: index })), "sellerie"), "Harnais");
  assert.match(tailles, /3 tailles disponibles<\/p><div class="tile-format-list" role="group" aria-label="Taille">/);
  assert.match(tailles, /data-quick-add="harnais-s"/);
  const motifs = tileOf(rayon(["Étoiles", "Pois"].map((value, index) => variant(`collier-${index}`, "collier", "Collier", "SELLERIE", [{ axis: "Motif", value }], { displayOrder: index })), "sellerie"), "Collier");
  assert.match(motifs, /2 motifs disponibles<\/p><div class="tile-format-list" role="group" aria-label="Motif">/);
  const labels = tileOf(rayon(["250 ml", "500 ml"].map((value) => publicProduct({ ...base, reference: `lotion-${value.slice(0, 3)}`, name: "Lotion", shelf: "HYGIENE_SOINS", variantGroup: "lotion", variantLabel: value, photos: [] })), "hygiene-et-soins"), "Lotion");
  assert.match(labels, /2 formats disponibles/);
  assert.match(labels, /data-quick-add="lotion-250"/);
  // Sur commande ouvert à l'achat, aucun format en stock : premier format commandable, bouton conservé.
  const surCommande = tileOf(croqTiles([
    croquettes("croq-3kg", "3 kg", 2000, { availability: "out_of_stock", maxOrderQuantity: 0 }),
    croquettes("croq-12kg", "12 kg", 6000, { onRequest: true, availability: "on_request", maxOrderQuantity: 2 })
  ]), "Opti Life");
  assert.match(choice(surCommande, "12 kg"), /aria-pressed="true"[\s\S]*data-state="on_request"/);
  assert.match(surCommande, /class="btn-add" data-quick-add="croq-12kg" data-quick-max="2"/);
  // Tout sur commande : plus petit format commandable, quel que soit l'ordre du Manager ; libellé sans espace lu aussi.
  const toutSurCommande = tileOf(croqTiles([
    croquettes("ownat-10kg", "10kg", 6000, { onRequest: true, availability: "on_request", displayOrder: 1 }),
    croquettes("ownat-3kg", "3 kg", 2500, { onRequest: true, availability: "on_request", displayOrder: 2 })
  ]), "Opti Life");
  assert.match(toutSurCommande, /class="btn-add" data-quick-add="ownat-3kg"/);
  // Tout en rupture : pas de bouton, carte et lien conservés.
  const rupture = tileOf(croqTiles([
    croquettes("croq-a", "3 kg", 2000, { availability: "out_of_stock", maxOrderQuantity: 0 }),
    croquettes("croq-b", "12 kg", 6000, { availability: "out_of_stock", maxOrderQuantity: 0 })
  ]), "Opti Life");
  assert.doesNotMatch(rupture, /data-quick-add/);
  assert.match(rupture, /class="btn-voir" href="\/produits\/croq-a\/"/);
});

test("le bouton suit le choix affiché : masqué pour un choix en rupture quand un autre est ajoutable", () => {
  const tile = tileOf(croqTiles([
    croquettes("croq-a", "3 kg", 2000, { availability: "out_of_stock", maxOrderQuantity: 0, displayOrder: 1 }),
    croquettes("croq-b", "12 kg", 6000, { displayOrder: 2 })
  ]), "Opti Life");
  assert.match(choice(tile, "12 kg"), /aria-pressed="true"/);
  assert.match(tile, /class="btn-add" data-quick-add="croq-b"/);
  const colors = tileOf(rayon([
    collier("c-noir", "Noir", 1, { availability: "out_of_stock", maxOrderQuantity: 0 }),
    collier("c-rouge", "Rouge", 2, { availability: "out_of_stock", maxOrderQuantity: 0 })
  ], "sellerie"), "Collier cuir");
  assert.doesNotMatch(colors, /data-quick-add/);
});

test("choix multiples, vitrine sur commande et produits simples : parcours inchangé", () => {
  // Deux axes sans couleur : aucun sélecteur, pas d'ajout rapide si plusieurs combinaisons sont commandables.
  const double = tileOf(rayon([
    variant("manteau-s-court", "manteau", "Manteau", "ACCESSOIRES", [{ axis: "Taille", value: "S" }, { axis: "Longueur", value: "Court" }]),
    variant("manteau-m-long", "manteau", "Manteau", "ACCESSOIRES", [{ axis: "Taille", value: "M" }, { axis: "Longueur", value: "Long" }])
  ], "accessoires"), "Manteau");
  assert.doesNotMatch(double, /data-tile-colors|data-quick-add/);
  assert.match(double, /href="\/produits\/manteau\/"/);
  // Couleur et taille : pastilles, mais un coloris qui regroupe plusieurs tailles renvoie à la fiche.
  const both = tileOf(rayon([
    variant("pull-rouge-s", "pull", "Pull", "ACCESSOIRES", [{ axis: "Couleur", value: "Rouge" }, { axis: "Taille", value: "S" }]),
    variant("pull-rouge-m", "pull", "Pull", "ACCESSOIRES", [{ axis: "Couleur", value: "Rouge" }, { axis: "Taille", value: "M" }]),
    variant("pull-bleu-s", "pull", "Pull", "ACCESSOIRES", [{ axis: "Couleur", value: "Bleu" }, { axis: "Taille", value: "S" }]),
    variant("pull-bleu-m", "pull", "Pull", "ACCESSOIRES", [{ axis: "Couleur", value: "Bleu" }, { axis: "Taille", value: "M" }])
  ], "accessoires"), "Pull");
  assert.match(both, /class="tile-swatch/);
  assert.doesNotMatch(both, /data-quick-add|data-quick-ref/);
  // Produit simple : bouton d'origine.
  const simple = tileOf(rayon([publicProduct({ ...base, reference: "coussin", name: "Coussin", shelf: "ACCESSOIRES", variantGroup: null, photos: [] })], "accessoires"), "Coussin");
  assert.match(simple, /<button type="button" class="btn-add" data-quick-add="coussin" data-quick-max="5" data-quick-name="Coussin"/);
  assert.doesNotMatch(simple, /data-tile-colors/);
});
