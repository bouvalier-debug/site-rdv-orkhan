"use strict";
// Bonus de conditionnement, produits offerts, articles réservés aux cadeaux et packs promotionnels (Manager → Boutique).
const test = require("node:test");
const assert = require("node:assert/strict");
const { publicProduct, publicCommercial } = require("../api/_orkhan-catalog");
const { buildFiches, ficheCard, renderFiche, renderPromotions } = require("../api/_vitrine");
const { ficheOfferHtml, offerBadgeText } = require("../api/_offers");
const { publicPricing } = require("../api/_cart-pricing");
const { discountRows, giftAdjustments, offerProgressMessages } = require("../assets/cart");

const NOW = Date.parse("2026-12-01T10:00:00.000Z");
const base = { family: "CROQUETTES", purchasable: true, maxOrderQuantity: 5, shelf: "ALIMENTATION", subcategory: "croquettes", photos: [], variantGroup: "core-adult-large", name: "Wellness CORE Adult Large Breed" };
const standard = publicProduct({ ...base, reference: "core-10", variantLabel: "10 kg", publicPriceCents: 6290, weightGrams: 10000, availability: "in_stock", displayOrder: 1 });
const promo = publicProduct({ ...base, reference: "core-10-2", variantLabel: "10 kg + 2 kg offerts", publicPriceCents: 6290, weightGrams: 12000, availability: "in_stock", displayOrder: 0, packagingBonus: "+2 kg offerts" });

test("bonus de conditionnement : champ publié, poids réel et prix inchangés", () => {
  assert.equal(promo.packagingBonus, "+2 kg offerts");
  assert.equal(promo.weightGrams, 12000);
  assert.equal(promo.publicPriceCents, 6290);
  assert.equal(standard.packagingBonus, null);
});

test("carte : la pastille suit le format choisi et disparaît pour le format standard", () => {
  const [fiche] = buildFiches([standard, promo], []);
  const html = ficheCard(fiche);
  assert.match(html, /<span class="tile-bonus" data-tile-bonus>\+2 kg offerts<\/span>/, "format promo présenté par défaut (même poids lu dans le libellé, premier dans l'ordre)");
  assert.match(html, /data-format="10 kg"[^>]*data-bonus=""/, "le format standard ne porte pas de bonus");
  assert.match(html, /data-format="10 kg \+ 2 kg offerts"[^>]*data-bonus="\+2 kg offerts"/);
});

test("carte : un sac promotionnel épuisé n'annonce plus de bonus", () => {
  const soldOut = publicProduct({ ...base, reference: "core-10-2", variantLabel: "10 kg + 2 kg offerts", publicPriceCents: 6290, weightGrams: 12000, availability: "out_of_stock", displayOrder: 0, packagingBonus: "+2 kg offerts", maxOrderQuantity: 0 });
  const [fiche] = buildFiches([standard, soldOut], []);
  const html = ficheCard(fiche);
  assert.match(html, /<span class="tile-bonus" data-tile-bonus hidden><\/span>/, "le format standard en stock est présenté, sans pastille");
  assert.doesNotMatch(html, /data-bonus="\+2 kg offerts"/);
  assert.doesNotMatch(renderPromotions({ available: true, products: [standard, soldOut], commercial: null }), /Wellness CORE/, "absent de la page Promotions");
});

test("fiche détaillée : pastille et mention propres à la variante choisie", () => {
  const catalogue = { available: true, products: [standard, promo], commercial: null };
  const promoPage = renderFiche(catalogue, "core-10-2");
  assert.match(promoPage, /data-fiche-bonus>/);
  assert.match(promoPage, /data-fiche-bonus-text>\+2 kg offerts</);
  const standardPage = renderFiche(catalogue, "core-10");
  assert.match(standardPage, /data-fiche-bonus hidden>/);
  assert.match(standardPage, /"bonus":"\+2 kg offerts"/, "les données de la variante promo restent disponibles pour le changement de format");
});

test("page Promotions : intègre les conditionnements avec bonus disponibles", () => {
  const html = renderPromotions({ available: true, products: [standard, promo], commercial: null });
  assert.match(html, /Wellness CORE Adult Large Breed/);
});

test("article réservé aux cadeaux : jamais listé, achetable même à prix nul (pour le panier)", () => {
  const sample = publicProduct({ reference: "soopa-ech", name: "Échantillon SOOPA", family: "COLIS", publicPriceCents: 0, purchasable: true, maxOrderQuantity: 10, giftOnly: true, listed: true, photos: [] });
  assert.equal(sample.listed, false);
  assert.equal(sample.purchasable, true);
  assert.equal(buildFiches([sample], []).length, 0);
  const paid = publicProduct({ reference: "x", name: "X", family: "COLIS", publicPriceCents: 0, purchasable: true, photos: [] });
  assert.equal(paid.purchasable, false, "un article vendu reste refusé à prix nul");
});

test("offres publiées : types, listes, remise et plafond ; une offre incomplète est écartée", () => {
  const commercial = publicCommercial({ familyDiscountBasisPoints: 500, offers: [
    { id: "q", name: "SOOPA", buyQuantity: 2, freeQuantity: 1, productReferences: ["s1"] },
    { id: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, maxPerOrder: 1, productReferences: ["core-10"], giftReferences: ["soopa-ech"] },
    { id: "b", name: "Collier + laisse", kind: "BUNDLE", buyQuantity: 1, freeQuantity: 0, discountPercent: 10, productReferences: ["c", "l"], components: [["c"], ["l"]] },
    { id: "bad", name: "Pack incomplet", kind: "BUNDLE", buyQuantity: 1, freeQuantity: 0, discountPercent: 10, productReferences: ["c"], components: [["c"]] },
    { id: "bad2", name: "Cadeau sans liste", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, productReferences: ["c"] }
  ] }, NOW);
  assert.deepEqual(commercial.offers.map((offer) => offer.id), ["q", "g", "b"]);
  assert.equal(commercial.offers[0].kind, "QUANTITY", "Manager antérieur : offre X + Y");
  assert.deepEqual(commercial.offers[1], { id: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, lotQuantity: 2, lotPriceCents: null, endsAt: null, productReferences: ["core-10"], discountPercent: null, discountCents: null, maxPerOrder: 1, giftReferences: ["soopa-ech"], components: [] });
  assert.equal(commercial.offers[2].freeQuantity, 0);
});

test("pastilles et encarts des offres", () => {
  assert.equal(offerBadgeText({ buyQuantity: 2, freeQuantity: 1 }), "2 + 1 offert");
  assert.equal(offerBadgeText({ kind: "QUANTITY", buyQuantity: 1, freeQuantity: 1, discountPercent: 50 }), "2e à −50 %");
  assert.equal(offerBadgeText({ kind: "GIFT", freeQuantity: 1 }), "Cadeau offert");
  assert.equal(offerBadgeText({ kind: "BUNDLE", discountPercent: 15 }), "Pack −15 %");
  assert.match(offerBadgeText({ kind: "BUNDLE", discountCents: 500 }), /^Pack −5\s?€$/);
  const names = new Map([["soopa-ech", "Échantillon SOOPA"], ["c", "Collier cuir"], ["l", "Laisse cuir"]]);
  const gift = ficheOfferHtml({ id: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, maxPerOrder: 1, productReferences: ["core-10"], giftReferences: ["soopa-ech"], endsAt: null }, false, names);
  assert.match(gift, /un cadeau offert au choix : Échantillon SOOPA/);
  assert.match(gift, /Limité à 1 cadeau par commande/);
  assert.match(gift, /Ajoutez votre cadeau en un clic depuis le panier/);
  const pack = ficheOfferHtml({ id: "b", name: "Collier + laisse", kind: "BUNDLE", buyQuantity: 1, freeQuantity: 0, discountPercent: 10, productReferences: ["c", "l"], components: [["c"], ["l"]], endsAt: null }, false, names);
  assert.match(pack, /10 % de remise sur l’ensemble/);
  assert.match(pack, /Collier cuir \+ Laisse cuir/);
});

test("carte : pastille de l'offre « produit offert » sur les produits à acheter", () => {
  const offers = publicCommercial({ offers: [{ id: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, productReferences: ["core-10"], giftReferences: ["soopa-ech"] }] }, NOW).offers;
  const [fiche] = buildFiches([standard], offers);
  assert.match(ficheCard(fiche), /<span class="tile-offer">Cadeau offert<\/span>/);
});

test("devis : nouveaux champs relayés, unités offertes par ligne ; Manager antérieur accepté", () => {
  const raw = { pricing: {
    version: 2, itemsSubtotalCents: 6740, offersDiscountCents: 450, subtotalAfterOffersCents: 6290, discountCents: 450, netSubtotalCents: 6290, family: null,
    offers: [{ offerId: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, eligibleQuantity: 1, freeItems: 1, packs: 0, giftsAvailable: 0, discountCents: 450, missingForNextFree: 0, giftProductIds: ["soopa"] }],
    lines: [{ freeQuantity: 0 }, { freeQuantity: 1 }]
  } };
  const pricing = publicPricing(raw, 6740);
  assert.equal(pricing.offers[0].kind, "GIFT");
  assert.deepEqual(pricing.offers[0].giftReferences, ["soopa"]);
  assert.deepEqual(pricing.lineFreeQuantities, [0, 1]);
  const old = publicPricing({ pricing: { ...raw.pricing, offers: [{ offerId: "q", name: "SOOPA", buyQuantity: 2, freeQuantity: 1, eligibleQuantity: 3, freeItems: 1, discountCents: 450, missingForNextFree: 0 }], lines: undefined } }, 6740);
  assert.equal(old.offers[0].kind, "QUANTITY");
  assert.equal(old.lineFreeQuantities, undefined);
});

test("panier : messages, boutons de cadeau, libellés de remise et retrait d'un cadeau qui n'est plus offert", () => {
  const quote = { pricing: { offers: [
    { offerId: "g", name: "CORE + SOOPA", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, freeItems: 0, giftsAvailable: 1, missingForNextFree: 0, discountCents: 0, packs: 0, giftChoices: [{ productId: "soopa", name: "SOOPA Bouchées" }] },
    { offerId: "b", name: "Collier + laisse", kind: "BUNDLE", buyQuantity: 1, freeQuantity: 0, discountPercent: 10, freeItems: 0, packs: 1, missingForNextFree: 0, discountCents: 350 }
  ] } };
  const [gift, pack] = offerProgressMessages(quote);
  assert.match(gift.text, /Choisissez votre cadeau ci-dessous/);
  assert.deepEqual(gift.choices, [{ productId: "soopa", name: "SOOPA Bouchées" }]);
  assert.match(pack.text, /1 pack complet : remise appliquée/);
  assert.equal(discountRows(quote)[0].label, "Collier + laisse (pack −10 %)");
  const items = [{ lineId: "a", productId: "core-10", quantity: 1 }, { lineId: "b", productId: "soopa", quantity: 2, gift: true }, { lineId: "c", productId: "ech", quantity: 1 }];
  const adjustments = giftAdjustments(items, { pricing: { lineFreeQuantities: [0, 1, 0] }, lines: [{}, {}, { giftOnly: true }] });
  assert.deepEqual(adjustments, [{ lineId: "b", quantity: 1 }, { lineId: "c", quantity: 0 }]);
  assert.deepEqual(giftAdjustments(items, { pricing: { lineFreeQuantities: [0, 2, 1] }, lines: [{}, {}, { giftOnly: true }] }), []);
  assert.deepEqual(giftAdjustments(items, { pricing: {} }), [], "devis sans détail : rien n'est retiré");
});

test("rupture : une offre cadeau sans cadeau commandable, ou un pack dont un composant est épuisé, n'est plus annoncée", () => {
  const { runningOffers } = require("../api/_offers");
  const commercial = publicCommercial({ offers: [
    { id: "g", name: "Cadeau", kind: "GIFT", buyQuantity: 1, freeQuantity: 1, productReferences: ["core-10"], giftReferences: ["soopa"] },
    { id: "b", name: "Pack", kind: "BUNDLE", buyQuantity: 1, freeQuantity: 0, discountPercent: 10, productReferences: ["c", "l1", "l2"], components: [["c"], ["l1", "l2"]] },
    { id: "q", name: "X + Y", buyQuantity: 2, freeQuantity: 1, productReferences: ["core-10"] }
  ] }, NOW);
  const product = (reference, available) => ({ reference, purchasable: true, maxOrderQuantity: available ? 3 : 0 });
  const ids = (products) => runningOffers({ commercial, products }, NOW).map((offer) => offer.id);
  assert.deepEqual(ids([product("core-10", true), product("soopa", true), product("c", true), product("l1", false), product("l2", true)]), ["g", "b", "q"]);
  assert.deepEqual(ids([product("core-10", true), product("soopa", false), product("c", true), product("l1", false), product("l2", false)]), ["q"]);
});

test("prix à l'unité de mesure : €/kg depuis le poids réel (alimentation), €/L depuis la contenance (hygiène), rien ailleurs", () => {
  const shelfBase = { purchasable: true, maxOrderQuantity: 3, photos: [], availability: "in_stock" };
  const [fiche] = buildFiches([standard, promo], []);
  const html = ficheCard(fiche);
  assert.match(html, /data-format="10 kg \+ 2 kg offerts"[^>]*data-unit="soit 5,24\s€\/kg"/, "le sac bonus est calculé sur 12 kg");
  assert.match(html, /data-format="10 kg"[^>]*data-unit="soit 6,29\s€\/kg"/);
  assert.match(html, /<p class="unit-price" data-tile-unit>soit 5,24\s€\/kg<\/p>/);
  const treats = publicProduct({ ...shelfBase, reference: "soopa", name: "Soopa – Bouchées – 50 g", family: "COLIS", publicPriceCents: 395, weightGrams: 50, shelf: "ALIMENTATION", subcategory: "friandises" });
  assert.match(ficheCard(buildFiches([treats], [])[0]), /soit 79,00\s€\/kg/);
  const shampoo = publicProduct({ ...shelfBase, reference: "sh", name: "Shampooing Abricot — 250 ml", family: "COLIS", publicPriceCents: 1590, shelf: "HYGIENE_SOINS", subcategory: "shampooings" });
  assert.match(ficheCard(buildFiches([shampoo], [])[0]), /soit 63,60\s€\/L/);
  const bonusShampoo = publicProduct({ ...shelfBase, reference: "sh2", name: "Shampooing", variantGroup: "sh", variantLabel: "500 ml + 100 ml offerts", family: "COLIS", publicPriceCents: 1800, shelf: "HYGIENE_SOINS" });
  assert.match(renderFiche({ available: true, products: [bonusShampoo], commercial: null }, "sh2"), /data-fiche-unit>soit 30,00\s€\/L/);
  const collar = publicProduct({ ...shelfBase, reference: "col", name: "Collier cuir — 45 cm", family: "COLIS", publicPriceCents: 2900, weightGrams: 80, shelf: "SELLERIE" });
  assert.doesNotMatch(ficheCard(buildFiches([collar], [])[0]), /unit-price/);
  const pack = publicProduct({ ...shelfBase, reference: "pk", name: "Pack chiot — Shampooing, brume", family: "COLIS", publicPriceCents: 4500, shelf: "HYGIENE_SOINS" });
  assert.doesNotMatch(ficheCard(buildFiches([pack], [])[0]), /unit-price/, "sans contenance connue, pas de prix à l'unité");
});
