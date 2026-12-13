// Lot 3 : présentation commerciale d'Orkhan Nutrition dans le rayon Croquettes (texte statique, accès existants).
const test = require("node:test");
const assert = require("node:assert/strict");
const vitrine = require("../api/_vitrine");

const product = (overrides = {}) => ({ reference: "croq-a", name: "Croquettes A", family: "CROQUETTES", description: "", publicPriceCents: 4500, familyPriceCents: null, weightGrams: 12000, purchasable: true, maxOrderQuantity: 5, photos: [], shelf: "ALIMENTATION", subcategory: "croquettes", variantGroup: null, variantLabel: null, variantOptions: null, displayOrder: 0, onRequest: false, brand: "Test", lifeStages: [], traits: [], dogSize: null, energyKcalPerKg: null, isNew: false, publishedAt: null, availability: "in_stock", listed: true, giftOnly: false, packagingBonus: "", localDelivery: true, supplyLeadDays: null, ...overrides });
const catalogue = (enabled) => ({ available: true, products: [product()], brandCards: null, commercial: null, localDeliveryEnabled: enabled });

test("rayon Croquettes : présentation Orkhan Nutrition complète, accès existants, gratuité claire", () => {
  const page = vitrine.renderAlimentation(catalogue(true), "croquettes");
  assert.match(page, /id="orkhan-nutrition"/);
  assert.match(page, /Orkhan Nutrition<\/p><h2 id="nutrition-title">Bien plus qu’un sac de croquettes\./);
  assert.match(page, /accompagnement alimentaire personnalisé et gratuit/);
  assert.match(page, /Ses croquettes\. Ses besoins\. Votre budget\./);
  for (const benefit of [
    "Fiche alimentaire personnalisée", "Ration quotidienne et répartition des repas", "Budget journalier, mensuel et annuel", "Comparaison des aliments",
    "Plan de transition alimentaire", "Suivi du poids et du stock de croquettes", "Prévision du prochain renouvellement",
    "Actualisation gratuite de la fiche alimentaire", "Espace client personnel accessible à tout moment"
  ]) assert.ok(page.includes(benefit), benefit);
  assert.match(page, /Comment ça marche \?/);
  for (const step of ["Présentez-nous votre chien", "Demandez votre fiche alimentaire", "Profitez d’un suivi personnalisé"]) assert.ok(page.includes(step), step);
  assert.match(page, /href="https:\/\/compte\.dynastiedorkhan\.com\/nutrition\/demande">Demander ma fiche alimentaire</);
  assert.match(page, /href="https:\/\/compte\.dynastiedorkhan\.com\/">Accéder à mon espace personnel</);
  assert.match(page, /gratuit et facultatif, sans abonnement et sans engagement\. L’achat de croquettes reste possible sans compte\./);
  assert.equal((page.match(/<svg class="nutri-icon"/g) || []).length, 9);
  // Smartphone : intitulés courts (grille de deux colonnes), les intitulés complets restent pour l’ordinateur.
  assert.equal((page.match(/<span class="nutri-short">/g) || []).length, 9);
  assert.equal((page.match(/<span class="nutri-full">/g) || []).length, 9);
  assert.doesNotMatch(page, /nutri-short" aria-hidden/);
  // Accès direct au catalogue par ancre, en haut de page.
  assert.match(page, /<a class="btn-primary" href="#catalogue-croquettes">Voir les croquettes/);
  assert.match(page, /<section class="rayon-listing" id="catalogue-croquettes"/);
  assert.ok(page.indexOf("#catalogue-croquettes") < page.indexOf("id=\"orkhan-nutrition\""));
});

test("rayon Croquettes : la présentation ne retire rien (carte de livraison, filtres, tuiles, outils) et ne duplique pas la signature", () => {
  for (const enabled of [true, false]) {
    const page = vitrine.renderAlimentation(catalogue(enabled), "croquettes");
    assert.equal((page.match(/Bien plus qu’un sac de croquettes\./g) || []).length, 1);
    assert.equal((page.match(/Ses croquettes\. Ses besoins\. Votre budget\./g) || []).length, 1);
    assert.match(page, /class="product-grid"/);
    assert.match(page, /retrait gratuit à l’élevage/i);
    assert.doesNotMatch(page, /guéri|soigne|Ami Jardin|Seclin|Pays-Bas|06 ?20 ?67 ?03 ?97/i);
    assert.equal(/id="livraison-locale"/.test(page), enabled);
  }
  // La présentation passe avant le catalogue mais après l'en-tête du rayon ; elle n'apparaît pas sur une page de marque.
  const page = vitrine.renderAlimentation(catalogue(true), "croquettes");
  assert.ok(page.indexOf('id="orkhan-nutrition"') < page.indexOf('class="rayon-listing"'));
  assert.doesNotMatch(vitrine.renderAlimentation(catalogue(true), "friandises") || "", /orkhan-nutrition/);
});
