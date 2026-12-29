// CGV cgv-2026-12-16 : promotions cumulables ou non avec l'Avantage Famille. cgv-2026-12-01 reste archivée à
// l'identique ; seuls la version, l'article 4.3 et la répartition de l'article 8.8 changent.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (relative) => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");
const current = require("../legal/cgv-2026-12-16.json");
const previous = require("../legal/cgv-2026-12-01.json");

test("cgv-2026-12-16 archivée (version en vigueur : cgv-2026-12-29), avec ses 7 à 10 jours ouvrés d'origine", () => {
  assert.equal(current.version, "cgv-2026-12-16");
  const archive = read("conditions-generales-de-vente/cgv-2026-12-16/index.html");
  assert.match(archive, /Version cgv-2026-12-16 — validée le 16\/12\/2026/);
  assert.match(archive, /7 à 10 jours ouvrés/);
  assert.doesNotMatch(archive, /15 jours ouvrés/);
});

test("seuls la version, l'article 4.3 et l'article 8.8 changent ; plus de cumul systématique annoncé", () => {
  assert.equal(current.blocks.length, previous.blocks.length);
  const changed = current.blocks.filter((block, index) => JSON.stringify(block) !== JSON.stringify(previous.blocks[index]));
  assert.equal(changed.length, 3);
  const all = JSON.stringify(current.blocks);
  assert.doesNotMatch(all, /Il est cumulable avec les offres/);
  assert.match(all, /une promotion est cumulable ou non cumulable avec l'Avantage Famille/);
  assert.match(all, /Lors des opérations promotionnelles non cumulables, le tarif le plus avantageux est automatiquement appliqué/);
  assert.match(read("conditions-generales-de-vente/index.html"), /non cumulable avec l'Avantage Famille/);
  assert.match(read("conditions-generales-de-vente/cgv-2026-12-01/index.html"), /Il est cumulable avec les offres promotionnelles en cours/);
});

test("aucune page publique n'annonce encore un cumul systématique", () => {
  for (const file of ["api/_vitrine.js", "api/_budget-croquettes.js", "panier/index.html", "assets/cart.js"]) {
    assert.doesNotMatch(read(file), /cumulable avec les offres|offres en cours comprises/, file);
  }
});
