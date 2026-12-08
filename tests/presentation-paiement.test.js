const test = require("node:test");
const assert = require("node:assert/strict");
const { checkoutParameters } = require("../api/_payment/stripe");
const { buildCatalog } = require("../api/_catalog");
const { checkoutPresentation, presentLines } = require("../api/_stripe-presentation");

const ORIGIN = "https://boutique.test";
const BASE = { orderReference: "BOUT-TEST", customerEmail: "c@example.test", successUrl: "https://s", cancelUrl: "https://c", currency: "EUR" };
const catalog = buildCatalog([{ id: "anju-abricot", name: "Shampooing Abricot Anju Beauté — 250 ml", family: "catalogue", catalogue: true,
  onRequest: true, variantLabel: "250 ml", photo: { url: "/api/catalogue-photo?id=11111111-1111-4111-9111-111111111111" } }]);

// Paramètres qui portent l'argent, la commande et le rapprochement : identiques avec ou sans présentation.
function money(params) {
  return [...params].filter(([key]) => /unit_amount|\[quantity\]|\[currency\]|client_reference_id|metadata|customer_email|success_url|cancel_url|expires_at|^mode$/.test(key));
}

test("présentation : montants, quantités, références et métadonnées strictement inchangés", () => {
  const lines = [
    { productId: "anju-abricot", name: "Shampooing Abricot Anju Beauté — 250 ml", quantity: 2, unitPriceCents: 1420, subtotalCents: 2840 },
    { productId: "animoco", name: "Médaille connectée Animoco", quantity: 1, unitPriceCents: 1999, subtotalCents: 1999 }
  ];
  const before = checkoutParameters({ ...BASE, lines, shippingCents: 350, expiresAt: 1792231860 });
  const after = checkoutParameters({ ...BASE, lines: presentLines(lines, lines, { catalog, origin: ORIGIN }),
    presentation: checkoutPresentation(ORIGIN), shippingCents: 350, expiresAt: 1792231860 });
  assert.deepEqual(money(after), money(before));
  assert.equal(after.get("payment_method_types[0]"), "card");
  assert.equal(after.get("line_items[0][price_data][product_data][images][0]"), "https://boutique.test/api/catalogue-photo?id=11111111-1111-4111-9111-111111111111");
  assert.match(after.get("line_items[0][price_data][product_data][description]"), /Produit sur commande/);
  assert.equal(after.get("line_items[2][price_data][product_data][name]"), "Livraison");
  assert.equal(after.get("branding_settings[display_name]"), "Boutique Dynastie d'Orkhan");
  assert.equal(after.get("branding_settings[button_color]"), "#731D32");
  assert.equal(after.get("branding_settings[background_color]"), "#F8F2E8");
  assert.equal(after.get("branding_settings[font_family]"), "inter");
  assert.equal(after.get("branding_settings[logo][url]"), "https://boutique.test/assets/paiement/logo-boutique-stripe.png");
  assert.equal(after.get("locale"), "fr");
  assert.match(after.get("custom_text[after_submit][message]"), /03 27 99 03 64/);
  assert.match(after.get("custom_text[after_submit][message]"), /boutique\.dynastiedorkhan\.com\/conditions-generales-de-vente\//);
  assert.match(after.get("custom_text[after_submit][message]"), /boutique\.dynastiedorkhan\.com\/confidentialite\//);
  assert.doesNotMatch(after.toString(), /06(%20|\+| )?20|620670397/);
});

test("médaille Red Dingo : désignation, couleur, taille et photo de la variante ; texte gravé jamais transmis", () => {
  const line = { productId: "red-dingo:01-BN", name: "Bone", family: "red-dingo", quantity: 1, unitPriceCents: 1695, subtotalCents: 1695,
    options: { size: "M", colour: "Red", frontLines: ["FILOU", "06 11 22 33 44"], backLines: [], dimension: "30 × 34,6 mm" } };
  const [shown] = presentLines([line], [line], { origin: ORIGIN });
  assert.equal(shown.displayName, "Médaille gravée Red Dingo Bone");
  assert.match(shown.description, /Médailles émaillées · couleur rouge · taille M \(30 × 34,6 mm\) · gravure personnalisée/);
  assert.deepEqual(shown.images, ["https://boutique.test/medailles-gravees/rd/01-bn-re.webp"]);
  assert.equal(shown.unitPriceCents, 1695);
  const params = checkoutParameters({ ...BASE, lines: [shown], shippingCents: 0, presentation: checkoutPresentation(ORIGIN) });
  assert.doesNotMatch(decodeURIComponent(params.toString().replace(/\+/g, " ")), /FILOU|06 11/);
});

test("panier remisé : ligne unique au montant net, libellé et détail ; remise affichée = prix publics − net", () => {
  const quoteLines = [
    { productId: "anju-abricot", name: "Shampooing Abricot Anju Beauté — 250 ml", quantity: 2, unitPriceCents: 1420, subtotalCents: 2840 },
    { productId: "animoco", name: "Médaille connectée Animoco", quantity: 1, unitPriceCents: 1999, subtotalCents: 1999 }
  ];
  const net = [{ productId: "articles", name: "Articles", quantity: 1, unitPriceCents: 4597, subtotalCents: 4597 }];
  const [shown] = presentLines(net, quoteLines, { catalog, origin: ORIGIN });
  assert.equal(shown.unitPriceCents, 4597);
  assert.equal(shown.quantity, 1);
  assert.equal(shown.displayName, "Votre commande : 3 articles");
  assert.match(shown.description, /2 × Shampooing Abricot/);
  assert.match(shown.description, /Remises déjà déduites : 2,42 €/);
});

test("moyens de paiement : configuration Boutique seulement si la variable est posée, sinon carte seule (retour arrière)", () => {
  const lines = [{ name: "X", quantity: 1, unitPriceCents: 100 }];
  const withConfig = checkoutParameters({ ...BASE, lines, shippingCents: 0, paymentMethodConfiguration: "pmc_1AbCdEfGhIjKlMn" });
  assert.equal(withConfig.get("payment_method_configuration"), "pmc_1AbCdEfGhIjKlMn");
  assert.equal(withConfig.has("payment_method_types[0]"), false);
  for (const value of [undefined, "", "n'importe quoi"]) {
    const params = checkoutParameters({ ...BASE, lines, shippingCents: 0, paymentMethodConfiguration: value });
    assert.equal(params.get("payment_method_types[0]"), "card");
    assert.equal(params.has("payment_method_configuration"), false);
  }
});

test("origine non https : aucune URL d'image ni de logo transmise", () => {
  const line = { productId: "animoco", name: "Médaille connectée Animoco", quantity: 1, unitPriceCents: 1999, subtotalCents: 1999 };
  const [shown] = presentLines([line], [line], { origin: "http://localhost:3000" });
  assert.equal(shown.images, undefined);
  assert.equal(checkoutPresentation("http://localhost:3000").branding.logoUrl, null);
});

test("Preview protégée : fichiers statiques lus depuis le dépôt public au commit déployé, photos depuis le relais public", () => {
  const { publicBases } = require("../api/_stripe-presentation");
  const bases = publicBases("https://preview.vercel.app", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_SHA: "abc123", VERCEL_GIT_REPO_OWNER: "bouvalier-debug", VERCEL_GIT_REPO_SLUG: "site-rdv-orkhan" });
  assert.equal(checkoutPresentation(bases).branding.logoUrl, "https://cdn.jsdelivr.net/gh/bouvalier-debug/site-rdv-orkhan@abc123/assets/paiement/logo-boutique-stripe.png");
  const line = { productId: "anju-abricot", name: "Shampooing", quantity: 1, unitPriceCents: 1420, subtotalCents: 1420 };
  assert.deepEqual(presentLines([line], [line], { catalog, bases })[0].images, ["https://boutique.dynastiedorkhan.com/api/catalogue-photo?id=11111111-1111-4111-9111-111111111111"]);
  assert.deepEqual(publicBases("https://boutique.dynastiedorkhan.com", { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abc123" }), { assets: "https://boutique.dynastiedorkhan.com", api: "https://boutique.dynastiedorkhan.com" });
});
