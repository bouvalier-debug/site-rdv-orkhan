// Chantier 5 : CGV cgv-2026-12-01 (livraison locale). cgv-2026-11-26 reste archivée à l'identique ; seuls les passages
// validés changent ; aucun montant de seuil ou de frais n'est inscrit.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SHOP_LEGAL_CURRENT_VERSION } = require("../api/_checkout");
const cart = require("../assets/cart");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const current = require("../legal/cgv-2026-12-01.json");
const previous = require("../legal/cgv-2026-11-26.json");

test("version en vigueur cgv-2026-12-01, identique côté panier et serveur ; cgv-2026-11-26 archivée", () => {
  assert.equal(current.version, "cgv-2026-12-01");
  assert.equal(SHOP_LEGAL_CURRENT_VERSION, "cgv-2026-12-01");
  assert.equal(cart.SHOP_LEGAL_CURRENT_VERSION, "cgv-2026-12-01");
  assert.match(current.blocks[1].text, /^\*\*Version cgv-2026-12-01 — validée le 01\/12\/2026, applicable aux commandes passées à compter de sa mise en ligne\*\*$/);
  assert.match(read("conditions-generales-de-vente/index.html"), /Version du 1 décembre 2026/);
  assert.match(read("conditions-generales-de-vente/cgv-2026-11-26/index.html"), /Version cgv-2026-11-26 — validée le 26\/11\/2026/);
  assert.doesNotMatch(read("conditions-generales-de-vente/cgv-2026-11-26/index.html"), /Livraison locale/);
});

test("seuls les passages validés changent (en-tête, 3.3, 4.5, 5.1, 7.1, 7.5 bis, 7.6, 8.1, 8.5)", () => {
  const before = new Set(previous.blocks.map((block) => JSON.stringify(block)));
  const added = current.blocks.filter((block) => !before.has(JSON.stringify(block))).map((block) => (block.text || block.items?.[0] || block.lines?.[0] || "").slice(0, 10));
  assert.deepEqual(added, ["**Version ", "3.3. **Pro", "4.5. Les f", "il ajoute ", "**Médaille", "7.5 bis. *", "a) **Commu", "b) **Produ", "c) **Frais", "d) **Date ", "e) **Produ", "f) **Repor", "g) **Absen", "h) **Remis", "7.6. **Com", "8.1. **Pri", "  - soit p"]);
});

test("contenu validé : sans montant figé, absence sans frais, report sans effet sur le prix, retrait privilégié, droits préservés", () => {
  const all = JSON.stringify(current.blocks);
  assert.doesNotMatch(all, /(49|39|59|4,90) ?€/);
  assert.match(all, /Le seuil de gratuité et les frais applicables à la commune du client sont affichés dans le panier/);
  assert.match(all, /Un report convenu ne modifie ni le prix ni les frais de livraison de la commande/);
  assert.match(all, /sans frais supplémentaires\. Si l'absence se répète, le vendeur privilégie avec le client un retrait à l'élevage/);
  assert.match(all, /Aucun frais n'est facturé pour un passage infructueux/);
  assert.match(all, /ne limitent en rien les droits que le client tient du Code de la consommation, notamment en cas de retard de livraison \(article 7\.8\)/);
  assert.match(all, /les nouvelles conditions sont présentées au client, qui doit les confirmer avant de payer/);
  assert.match(all, /au client ou à un tiers désigné par celui-ci, autre que le transporteur\.\"/);
  assert.doesNotMatch(all, /Seclin|Ami Jardin/);
});

test("confidentialité : commune non historisée, cartographie externe mentionnée, date de mise à jour", () => {
  const html = read("confidentialite/index.html");
  assert.match(html, /Aucun historique de ces recherches n'est constitué à des fins commerciales/);
  assert.match(html, /service de cartographie externe/);
  assert.match(html, /commune desservie et date de tournée en cas de livraison locale/);
  assert.ok(html.includes("Mise à jour : 02/12/2026"));
  // Aide à la saisie des adresses (IGN, API Géo) : formulation validée, cohérente avec la vérification de la commune.
  assert.ok(html.includes("<strong>Aide à la saisie des adresses.</strong>"));
  assert.ok(html.includes("le texte saisi peut être transmis au service de géocodage de la Géoplateforme de l'IGN, fondé sur la Base Adresse Nationale, ou à l'API Géo de l'État, afin de vous proposer des suggestions."));
  assert.ok(html.includes("Votre nom, votre téléphone, votre adresse e-mail et le contenu de votre panier ne sont pas inclus dans ces requêtes."));
  assert.ok(html.includes("Vous restez libre de sélectionner une suggestion ou de renseigner manuellement votre adresse."));
  assert.ok(html.includes("<td>Géoplateforme de l'IGN"));
});
