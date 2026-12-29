// CGV cgv-2026-12-29 (lot 6) : seuls la version et l'article 7.3 changent (France : 15 jours ouvrés au plus). cgv-2026-12-16 reste archivée.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SHOP_LEGAL_CURRENT_VERSION } = require("../api/_checkout");
const cart = require("../assets/cart");

const read = (relative) => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
const current = require("../legal/cgv-2026-12-29.json");
const previous = require("../legal/cgv-2026-12-16.json");

test("version en vigueur cgv-2026-12-29, identique côté panier et serveur", () => {
  assert.equal(current.version, "cgv-2026-12-29");
  assert.equal(SHOP_LEGAL_CURRENT_VERSION, "cgv-2026-12-29");
  assert.equal(cart.SHOP_LEGAL_CURRENT_VERSION, "cgv-2026-12-29");
});

test("seuls le titre de version et la liste de l'article 7.3 changent ; les autres pays gardent 7 à 10 jours", () => {
  assert.equal(current.blocks.length, previous.blocks.length);
  const changed = current.blocks.map((block, index) => JSON.stringify(block) === JSON.stringify(previous.blocks[index]) ? null : index).filter((index) => index !== null);
  assert.deepEqual(changed, [1, 43]);
  // Les trois dernières dispositions (prix compris et pays desservis, article 5.5, références) sont reprises à l'identique.
  assert.deepEqual(current.blocks[43].items.slice(-3), previous.blocks[43].items.slice(-3));
  const article = current.blocks[43].items.join("\n");
  assert.match(article, /En France, la livraison intervient dans un délai maximal de \*\*15 jours ouvrés\*\* à compter de la validation du paiement\./);
  assert.match(article, /autre pays de l'Union européenne.*7 à 10 jours ouvrés/);
  assert.match(read("conditions-generales-de-vente/index.html"), /15 jours ouvrés/);
});
