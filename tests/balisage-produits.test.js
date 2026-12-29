const test = require("node:test");
const assert = require("node:assert/strict");

const { publicCommercial, publicProduct } = require("../api/_orkhan-catalog");
const { renderFiche } = require("../api/_vitrine");

// Lot 3 : le balisage est lu dans le HTML réellement rendu, à partir de réponses simulées du Manager.
const ORIGIN = "https://boutique.dynastiedorkhan.com";
const url = (slug) => `${ORIGIN}/produits/${slug}/`;
const photo = (n) => ({ url: `/api/shop-catalog/photos/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000` });
const image = (n) => `${ORIGIN}/api/catalogue-photo?id=${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

function product(reference, fields = {}) {
  return {
    reference, name: "Produit test", family: "COLIS", publicPriceCents: 1000, purchasable: true, maxOrderQuantity: 5,
    availability: "in_stock", shelf: "ACCESSOIRES", description: "Texte public.", photos: [photo(1)], ...fields
  };
}

function render(raws, slug, commercial) {
  const catalogue = { available: true, products: raws.map(publicProduct), commercial: publicCommercial(commercial), brandCards: null, localDeliveryEnabled: false };
  const html = renderFiche(catalogue, slug);
  assert.ok(html, `fiche ${slug} introuvable`);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  return {
    html,
    ld: JSON.parse(blocks[0][1]),
    variants: JSON.parse(html.match(/id="fiche-variants">([\s\S]*?)<\/script>/)[1]),
    ref: html.match(/data-fiche-ref>(.*?)</)[1],
    price: html.match(/data-fiche-price>([\s\S]*?)<\/p>/)?.[1],
    canonical: html.match(/rel="canonical" href="(.*?)"/)[1]
  };
}

const kibble = (reference, label, fields) => product(reference, {
  name: "Opti Life Mini Puppy", family: "CROQUETTES", shelf: "ALIMENTATION", subcategory: "croquettes", brand: "Opti Life",
  variantGroup: "opti-life-mini-puppy-2-5kg", variantLabel: label, variantOptions: [{ axis: "Poids", value: label }], ...fields
});
const PUPPY = [kibble("opti-life-mini-puppy-7-5kg", "7,5 kg", { publicPriceCents: 3999, displayOrder: 1 }), kibble("opti-life-mini-puppy-2-5kg", "2,5 kg", { publicPriceCents: 1699, displayOrder: 2 })];

test("fiche simple avec identifiant de groupe : un Product, son offre et l'URL canonique du groupe", () => {
  const { ld, canonical } = render([product("sac-2-5kg", { variantGroup: "sac", variantLabel: "2,5 kg", publicPriceCents: 1699, brand: "Ownat" })], "sac-2-5kg");
  assert.equal(ld["@type"], "Product");
  assert.equal(ld.sku, "sac-2-5kg");
  assert.equal(ld.name, "Produit test");
  assert.equal(ld.size, "2,5 kg");
  assert.deepEqual(ld.brand, { "@type": "Brand", name: "Ownat" });
  assert.deepEqual(ld.image, [image(1)]);
  assert.equal(ld.description, "Texte public.");
  assert.deepEqual(ld.offers, { "@type": "Offer", url: canonical, priceCurrency: "EUR", price: "16.99", availability: "https://schema.org/InStock" });
  assert.equal(canonical, url("sac"));
});

test("poids Opti Life Mini Puppy : ProductGroup, une offre par sac, et l'URL d'un sac ouvre ce sac", () => {
  for (const [slug, price, visible] of [["opti-life-mini-puppy-2-5kg", "16.99", "16,99"], ["opti-life-mini-puppy-7-5kg", "39.99", "39,99"]]) {
    const page = render(PUPPY, slug);
    assert.equal(page.ld["@type"], "ProductGroup");
    assert.equal(page.ld.productGroupID, "opti-life-mini-puppy-2-5kg");
    assert.equal(page.ld.url, page.canonical);
    assert.deepEqual(page.ld.variesBy, ["https://schema.org/size"]);
    assert.deepEqual(page.ld.brand, { "@type": "Brand", name: "Opti Life" });
    assert.equal(page.ld.offers, undefined);
    assert.deepEqual(page.ld.hasVariant.map((item) => item.size), ["7,5 kg", "2,5 kg"]);
  }
  // Ouverture directe d'un sac : référence, prix visible et offre de la même référence.
  const big = render(PUPPY, "opti-life-mini-puppy-7-5kg");
  assert.equal(big.ref, "opti-life-mini-puppy-7-5kg");
  assert.match(big.price, /39,99/);
  const offer = big.ld.hasVariant.find((item) => item.sku === big.ref);
  assert.equal(offer.name, "Opti Life Mini Puppy – 7,5 kg");
  assert.equal(offer.offers.price, "39.99");
  assert.equal(offer.offers.url, url("opti-life-mini-puppy-7-5kg"));
});

test("couleurs : color, photo propre à chaque coloris, rupture avec son prix, présélection par URL", () => {
  const collar = (reference, value, n, fields) => product(reference, {
    name: "Collier Classique — XS", shelf: "SELLERIE", variantGroup: "collier-xs", variantLabel: value,
    variantOptions: [{ axis: "Couleur", value }], photos: [photo(n)], ...fields
  });
  const raws = [collar("collier-rose", "Rose", 2), collar("collier-gris", "Gris clair", 3, { availability: "out_of_stock", purchasable: false, maxOrderQuantity: 0 }), collar("collier-bleu", "Bleu", 4, { availability: "low_stock" }), collar("collier-nu", "Noir", 5, { photos: [] })];
  const page = render(raws, "collier-gris");
  assert.equal(page.ref, "collier-gris");
  assert.deepEqual(page.ld.variesBy, ["https://schema.org/color"]);
  const [rose, grey, blue, black] = ["rose", "gris", "bleu", "nu"].map((key) => page.ld.hasVariant.find((item) => item.sku === `collier-${key}`));
  assert.equal(grey.color, "Gris clair");
  assert.deepEqual(grey.image, [image(3)]);
  assert.equal(grey.offers.availability, "https://schema.org/OutOfStock");
  assert.equal(grey.offers.price, "10.00");
  assert.equal(grey.offers.url, url("collier-gris"));
  assert.equal(blue.offers.availability, "https://schema.org/LimitedAvailability");
  assert.deepEqual(rose.image, [image(2)]);
  // Coloris sans photo : aucune photo d'un autre coloris n'est annoncée.
  assert.equal(black.image, undefined);
  assert.equal(black.sku, "collier-nu");
  assert.equal(page.ld.brand, undefined);
});

test("formats sans axe (Wellness CORE Puppy) : le libellé public distingue les tailles", () => {
  const bag = (reference, label, price) => product(reference, { name: "Wellness CORE Puppy Original", shelf: "ALIMENTATION", variantGroup: "wellness-core-puppy", variantLabel: label, publicPriceCents: price });
  const { ld } = render([bag("core-10kg", "10 kg", 6999), bag("core-1-5kg", "1,5 kg", 1499)], "wellness-core-puppy");
  assert.deepEqual(ld.variesBy, ["https://schema.org/size"]);
  assert.deepEqual(ld.hasVariant.map((item) => [item.name, item.size, item.offers.price]), [["Wellness CORE Puppy Original – 1,5 kg", "1,5 kg", "14.99"], ["Wellness CORE Puppy Original – 10 kg", "10 kg", "69.99"]]);
});

test("contenance sur commande : size, offre sans disponibilité annoncée", () => {
  const lotion = (reference, value) => product(reference, { name: "Lotion Vital Force", shelf: "HYGIENE_SOINS", variantGroup: "lotion", variantLabel: value, variantOptions: [{ axis: "Contenance", value }], onRequest: true, availability: "on_request" });
  const { ld } = render([lotion("lotion-150", "150 ml"), lotion("lotion-250", "250 ml")], "lotion");
  assert.deepEqual(ld.variesBy, ["https://schema.org/size"]);
  for (const item of ld.hasVariant) {
    assert.equal(item.offers.price, "10.00");
    assert.equal("availability" in item.offers, false);
  }
});

test("libellé ambigu : ni taille inventée ni axe déclaré", () => {
  const item = (reference, label) => product(reference, { variantGroup: "ambigu", variantLabel: label });
  const { ld } = render([item("a-bonus", "10 kg + 2 kg offerts"), item("a-recette", "Recette bœuf")], "ambigu");
  assert.equal(ld.variesBy, undefined);
  assert.equal(ld.hasVariant.some((variant) => "size" in variant || "color" in variant), false);
});

test("promotion publique : le prix remisé affiché, sans prix barré ni seconde réduction", () => {
  const page = render([product("promo", { publicPriceCents: 900, promotion: { reduction: { referencePriceCents: 1200, percent: 25 }, endsAt: "2027-01-31T23:00:00Z" } })], "promo");
  assert.equal(page.ld.offers.price, "9.00");
  assert.match(page.price, /9,00/);
  assert.doesNotMatch(JSON.stringify(page.ld), /12\.00|priceValidUntil/);
});

test("avantage conditionnel « X + Y » et remise Famille : le prix unitaire public seulement", () => {
  const { ld } = render([product("lot", { familyPriceCents: 800 })], "lot", { familyDiscountBasisPoints: 500, offers: [{ id: "o1", name: "2 + 1 offert", buyQuantity: 2, freeQuantity: 1, productReferences: ["lot"] }] });
  assert.equal(ld.offers.price, "10.00");
});

test("cadeau masqué, vitrine sans achat, « Bientôt disponible » et article non vendu", () => {
  const group = [product("visible", { variantGroup: "g", variantLabel: "250 ml" }), product("cadeau", { variantGroup: "g", variantLabel: "50 ml", giftOnly: true, publicPriceCents: 0 }), product("masque", { variantGroup: "g", variantLabel: "1 l", listed: false })];
  const simple = render(group, "g");
  assert.equal(simple.ld["@type"], "Product");
  assert.doesNotMatch(JSON.stringify(simple.ld), /cadeau|masque/);
  assert.equal(render([product("vitrine", { onRequest: true, purchasable: false, maxOrderQuantity: 0 })], "vitrine").ld.offers, undefined);
  assert.equal(render([product("bientot", { availability: null, purchasable: false, maxOrderQuantity: 0 })], "bientot").ld.offers, undefined);
  assert.equal(render([product("non-vendu", { purchasable: false, maxOrderQuantity: 0 })], "non-vendu").ld.offers, undefined);
});

test("accents, guillemets, retours à la ligne et fermeture de script : JSON intact, aucune donnée interne", () => {
  const name = 'Gamelle "éléphant" </script><script>alert(1)</script>';
  const description = "Première ligne\nDeuxième « ligne » \\ </script>";
  const { html, ld } = render([product("piege", { name, description, supplierName: "SECRET-FOURNISSEUR", purchasePriceCents: 123456 })], "piege");
  assert.equal(ld.name, name);
  assert.equal(ld.description, description);
  assert.doesNotMatch(html, /<script>alert|SECRET-FOURNISSEUR|123456/);
});

test("donnée facultative absente : la fiche reste rendue, la propriété est simplement omise", () => {
  const { ld, price } = render([product("nu", { description: null, photos: [], shelf: null })], "nu");
  assert.match(price, /10,00/);
  for (const key of ["description", "image", "brand", "gtin", "mpn", "aggregateRating"]) assert.equal(key in ld, false, key);
});
