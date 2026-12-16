// Chantier 5 : livraison locale dans la Boutique. Le Manager est simulé : seuils, frais, communes, tournées et dates
// viennent de lui, jamais de la Boutique.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { quoteCartRequest, localDeliveryRequest } = require("../api/cart-quote");
const { executeCheckout } = require("../api/_checkout");
const { fakePricingManager } = require("./helpers/manager-pricing");
const vitrine = require("../api/_vitrine");

const CROQ = { reference: "croq-12kg", name: "Croquettes test 12 kg", family: "CROQUETTES", publicPriceCents: 4500, purchasable: true, maxOrderQuantity: 5, localDelivery: true };
const OS = { reference: "os-test", name: "Os à mâcher", family: "COLIS", publicPriceCents: 600, purchasable: true, maxOrderQuantity: 5, localDelivery: true };
const ATTEMPT = "123e4567-e89b-42d3-a456-426614174000";
const CUSTOMER = { firstName: "Paul", lastName: "Test", email: "paul@example.test", phone: "0600000000", address: "1 rue Test", addressExtra: "", postalCode: "59234", city: "Monchecourt", country: "FR" };
const COMMUNE = { name: "Monchecourt", postalCode: "59234", inseeCode: "59409" };

function localAnswer(overrides = {}) {
  return { enabled: true, status: "OK", baseCents: 5100, thresholdCents: 4900, feeCents: 0, missingCents: 0, ineligibleProductIds: [], commune: COMMUNE, dates: [{ date: "2026-12-12", tourName: "Samedi", cutoffAt: "2026-12-10T11:00:00.000Z" }], date: "2026-12-12", tourName: "Samedi", ...overrides };
}

// Faux Manager : devis commercial + bloc livraison locale fourni par le test.
function manager(local, calls = []) {
  const pricing = fakePricingManager({ calls });
  return {
    async quotePricing(payload) {
      const result = await pricing.quotePricing(payload);
      return local === undefined ? result : { ...result, localDelivery: typeof local === "function" ? local(payload) : local };
    },
    async createOrder(payload, key) { calls.push(["create", payload, key]); return { reference: "BOUT-LOCAL" }; },
    async attachPaymentReference() { return {}; },
    async localDelivery(payload) { calls.push(["localDelivery", payload]); return { ok: true, enabled: true, communes: [{ ...COMMUNE, freeThresholdCents: 4900, feeCents: 490, tours: ["Samedi"], zoneId: "secret" }], calendar: [], zones: [] }; }
  };
}

const source = (products = [CROQ, OS]) => ({ listCatalogue: async () => ({ available: true, products }) });

function quote(items, shipping, local, calls) {
  return quoteCartRequest({ items, shipping }, { ...source(), manager: manager(local, calls) });
}

test("devis : le mode livraison locale n'est proposé que si le Manager l'indique ouvert", async () => {
  const open = await quote([{ productId: "croq-12kg", quantity: 1 }], undefined, localAnswer({ status: "UNKNOWN_COMMUNE", commune: null, dates: [], date: null }));
  assert.deepEqual(open.quote.availableShippingModes, ["pickup", "local-delivery"]);
  const closed = await quote([{ productId: "croq-12kg", quantity: 1 }], undefined, { enabled: false, status: "DISABLED" });
  assert.deepEqual(closed.quote.availableShippingModes, ["pickup"]);
  // Manager antérieur (pas de bloc) : fermé par défaut.
  const legacy = await quote([{ productId: "croq-12kg", quantity: 1 }], undefined, undefined);
  assert.deepEqual(legacy.quote.availableShippingModes, ["pickup"]);
});

test("interrupteur coupé : la livraison locale est refusée même en contournant l'interface", async () => {
  const result = await quote([{ productId: "croq-12kg", quantity: 1 }], { mode: "local-delivery", inseeCode: "59409" }, { enabled: false, status: "DISABLED" });
  assert.equal(result.error, "local_delivery_unavailable");
  const checkout = await executeCheckout({ checkoutAttemptId: ATTEMPT, items: [{ productId: "croq-12kg", quantity: 1 }], shipping: { mode: "local-delivery", inseeCode: "59409", date: "2026-12-12" }, customer: CUSTOMER, legalAcceptance: { version: "cgv-2026-12-16", accepted: true } },
    { ...source(), manager: manager({ enabled: false, status: "DISABLED" }), payment: {}, origin: "https://boutique.test" });
  assert.equal(checkout.error, "local_delivery_unavailable");
});

test("devis : commune, date et frais viennent du Manager ; le total les inclut", async () => {
  const calls = [];
  const result = await quote([{ productId: "croq-12kg", quantity: 1 }], { mode: "local-delivery", inseeCode: "59409" }, localAnswer({ baseCents: 4500, feeCents: 490, missingCents: 400 }), calls);
  assert.equal(result.quote.shipping.priceCents, 490);
  assert.equal(result.quote.shipping.date, "2026-12-12");
  assert.equal(result.quote.totalCents, 4500 + 490);
  assert.equal(result.quote.localDelivery.missingCents, 400);
  const sent = calls.find((call) => call[0] === "quotePricing")[1];
  assert.deepEqual(sent.localDelivery, { inseeCode: "59409" });
  assert.equal(sent.localDeliveryInfo, true);
});

test("panier incompatible : aucune date ni total, explication renvoyée, aucun article retiré", async () => {
  const result = await quote([{ productId: "croq-12kg", quantity: 1 }, { productId: "os-test", quantity: 1 }], { mode: "local-delivery", inseeCode: "59409" }, localAnswer({ status: "INELIGIBLE", ineligibleProductIds: ["os-test"], dates: [], date: null }));
  assert.equal(result.quote.shipping, null);
  assert.equal(result.quote.totalCents, null);
  assert.deepEqual(result.quote.localDelivery.ineligibleProductIds, ["os-test"]);
  assert.equal(result.quote.lines.length, 2);
});

test("paiement : montant changé depuis le devis = nouvelle confirmation, aucune commande créée", async () => {
  const calls = [];
  const input = { checkoutAttemptId: ATTEMPT, items: [{ productId: "croq-12kg", quantity: 1 }], shipping: { mode: "local-delivery", inseeCode: "59409", date: "2026-12-12" }, customer: CUSTOMER, legalAcceptance: { version: "cgv-2026-12-16", accepted: true } };
  const changed = await executeCheckout({ ...input, expectedTotalCents: 4500 }, { ...source(), manager: manager(localAnswer({ baseCents: 4500, feeCents: 490, missingCents: 400 }), calls), payment: {}, origin: "https://boutique.test" });
  assert.equal(changed.error, "price_changed");
  const otherDate = await executeCheckout({ ...input, shipping: { ...input.shipping, date: "2026-12-05" } }, { ...source(), manager: manager(localAnswer({ status: "NO_DATE", date: null }), calls), payment: {}, origin: "https://boutique.test" });
  assert.equal(otherDate.error, "local_delivery_unavailable");
  assert.equal(calls.filter((call) => call[0] === "create").length, 0);
});

test("paiement : commande transmise au Manager avec commune, date et frais ; refus du Manager traduits", async () => {
  const calls = [];
  const payment = { provider: "STRIPE", async createCheckout(payload) { calls.push(["stripe", payload]); return { providerRef: "cs_test_1", checkoutUrl: "https://checkout.stripe.test/x" }; } };
  const input = { checkoutAttemptId: ATTEMPT, items: [{ productId: "croq-12kg", quantity: 1 }], shipping: { mode: "local-delivery", inseeCode: "59409", date: "2026-12-12" }, customer: CUSTOMER, legalAcceptance: { version: "cgv-2026-12-16", accepted: true }, expectedTotalCents: 4990 };
  const result = await executeCheckout(input, { ...source(), manager: manager(localAnswer({ baseCents: 4500, feeCents: 490, missingCents: 400 }), calls), payment, origin: "https://boutique.test", env: { ORKHAN_SHOP_ORDERS_SECRET: "secret-boutique-test" } });
  assert.equal(result.ok, true);
  const order = calls.find((call) => call[0] === "create")[1];
  assert.equal(order.shippingCents, 490);
  assert.equal(order.totalCents, 4990);
  assert.deepEqual({ mode: order.shipping.mode, inseeCode: order.shipping.inseeCode, date: order.shipping.date }, { mode: "local-delivery", inseeCode: "59409", date: "2026-12-12" });
  assert.equal(calls.find((call) => call[0] === "stripe")[1].shippingCents, 490);

  for (const [code, expected] of [["DELIVERY_CHANGED", "delivery_changed"], ["DELIVERY_UNAVAILABLE", "delivery_changed"], ["DELIVERY_ADDRESS_MISMATCH", "delivery_address_mismatch"]]) {
    const refusing = { ...manager(localAnswer({ baseCents: 4500, feeCents: 490, missingCents: 400 })), async createOrder() { throw Object.assign(new Error(code), { response: { error: code } }); } };
    const refused = await executeCheckout(input, { ...source(), manager: refusing, payment, origin: "https://boutique.test", env: { ORKHAN_SHOP_ORDERS_SECRET: "secret-boutique-test" } });
    assert.equal(refused.error, expected);
  }
  // Livraison hors de France refusée.
  const abroad = await executeCheckout({ ...input, customer: { ...CUSTOMER, country: "BE" } }, { ...source(), manager: manager(localAnswer()), payment, origin: "https://boutique.test", env: { ORKHAN_SHOP_ORDERS_SECRET: "secret-boutique-test" } });
  assert.equal(abroad.error, "shipping_country_mismatch");
});

test("recherche de commune : seuls les champs publics sont renvoyés", async () => {
  const calls = [];
  const result = await localDeliveryRequest({ action: "delivery-communes", query: "59234" }, { manager: manager(undefined, calls) });
  assert.deepEqual(calls[0], ["localDelivery", { action: "communes", query: "59234" }]);
  assert.deepEqual(result.communes, [{ ...COMMUNE, freeThresholdCents: 4900, feeCents: 490, tours: ["Samedi"] }]);
});

test("aucune valeur commerciale de livraison figée dans le code de la Boutique", () => {
  const files = ["api/_shipping.js", "api/_cart-pricing.js", "api/_checkout.js", "api/cart-quote.js", "assets/cart.js", "assets/livraison-locale.js", "assets/livraison-carte.js", "api/_vitrine.js"];
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    // (490 reste le tarif Animoco Belgique historique de _shipping.js, sans lien avec la livraison locale.)
    assert.doesNotMatch(source, /\b4900\b|49\s?€|4,90\s?€|freeThresholdCents\s*[:=]\s*\d/, file);
  }
});

test("fiche : modes de remise selon la fiche OM et l'interrupteur ; page Croquettes : présentation permanente", () => {
  const product = (overrides) => ({ reference: "croq-a", name: "Croquettes A", family: "CROQUETTES", description: "", publicPriceCents: 4500, familyPriceCents: null, weightGrams: 12000, purchasable: true, maxOrderQuantity: 5, photos: [], shelf: "ALIMENTATION", subcategory: "croquettes", variantGroup: null, variantLabel: null, variantOptions: null, displayOrder: 0, onRequest: false, brand: "Test", lifeStages: [], traits: [], dogSize: null, energyKcalPerKg: null, isNew: false, publishedAt: null, availability: "in_stock", listed: true, giftOnly: false, packagingBonus: "", localDelivery: true, supplyLeadDays: null, ...overrides });
  const catalogue = (enabled, overrides = {}) => ({ available: true, products: [product(overrides)], brandCards: null, commercial: null, localDeliveryEnabled: enabled });
  const on = vitrine.renderFiche(catalogue(true), "croq-a");
  assert.match(on, /Retrait gratuit à l’élevage<\/strong>, sans minimum/);
  assert.match(on, /<li data-fiche-local><strong>Livraison locale/);
  assert.doesNotMatch(vitrine.renderFiche(catalogue(false), "croq-a"), /data-fiche-local/);
  assert.doesNotMatch(vitrine.renderFiche(catalogue(true, { localDelivery: false }), "croq-a"), /data-fiche-local/);
  assert.match(vitrine.renderFiche(catalogue(true, { supplyLeadDays: 10 }), "croq-a"), /environ 10 jours/);

  const page = vitrine.renderAlimentation(catalogue(true), "croquettes");
  assert.match(page, /Bien plus qu’un sac de croquettes\./);
  assert.match(page, /Ses croquettes\. Ses besoins\. Votre budget\./);
  assert.match(page, /retrait gratuit à l’élevage/i);
  assert.match(page, /Ouvert à tous les propriétaires de chiens/);
  assert.match(page, /id="livraison-locale"/);
  assert.match(page, /\/assets\/livraison-locale\.js/);
  assert.doesNotMatch(page, /abonnement obligatoire|guéri|soigne|Ami Jardin|Seclin|Pays-Bas/i);
  const closed = vitrine.renderAlimentation(catalogue(false), "croquettes");
  assert.match(closed, /Bien plus qu’un sac de croquettes\./);
  assert.doesNotMatch(closed, /livraison-locale|La livraison locale/);
});

test("carte des secteurs : relais en lecture seule du Manager, champs publics seulement, rien de figé", async () => {
  const calls = [];
  const raw = { ok: true, enabled: true, tours: [{ name: "Vendredi", weekday: 5, cutoffWeekday: 4, cutoffTime: "12:00", secret: "x" }, { name: "Mauvais", weekday: 12 }],
    communes: [{ inseeCode: "59409", name: "Monchecourt", postalCode: "59234", freeThresholdCents: 5900, feeCents: 490, weekdays: [5], sector: "interne", supplier: "x" }, { inseeCode: "59000", name: "Sans jour", postalCode: "59000", weekdays: [] }] };
  const result = await localDeliveryRequest({ action: "delivery-map" }, { manager: { async localDelivery(payload) { calls.push(payload); return raw; } } });
  assert.deepEqual(calls, [{ action: "map" }]);
  assert.deepEqual(result.tours, [{ name: "Vendredi", weekday: 5, cutoffWeekday: 4, cutoffTime: "12:00" }]);
  assert.deepEqual(result.communes, [{ inseeCode: "59409", name: "Monchecourt", postalCode: "59234", freeThresholdCents: 5900, feeCents: 490, weekdays: [5] }]);
  const off = await localDeliveryRequest({ action: "delivery-map" }, { manager: { async localDelivery() { return { enabled: false }; } } });
  assert.deepEqual(off, { enabled: false, tours: [], communes: [] });
  const down = await localDeliveryRequest({ action: "delivery-map" }, { manager: { async localDelivery() { throw new Error("hors ligne"); } } });
  assert.equal(down.error, "local_delivery_info_unavailable");
});

test("page Croquettes : carte intégrée dans #livraison-locale, un seul champ, aucune donnée de commune dans la page", () => {
  const product = { reference: "croq-a", name: "Croquettes A", family: "CROQUETTES", description: "", publicPriceCents: 4500, familyPriceCents: null, weightGrams: 12000, purchasable: true, maxOrderQuantity: 5, photos: [], shelf: "ALIMENTATION", subcategory: "croquettes", variantGroup: null, variantLabel: null, variantOptions: null, displayOrder: 0, onRequest: false, brand: "Test", lifeStages: [], traits: [], dogSize: null, energyKcalPerKg: null, isNew: false, publishedAt: null, availability: "in_stock", listed: true, giftOnly: false, packagingBonus: "", localDelivery: true, supplyLeadDays: null };
  const page = vitrine.renderAlimentation({ available: true, products: [product], brandCards: null, commercial: null, localDeliveryEnabled: true }, "croquettes");
  assert.match(page, /id="livraison-locale"[\s\S]*data-ld-map[\s\S]*data-local-delivery-calendar/);
  assert.equal((page.match(/data-local-delivery-form/g) || []).length, 1);
  assert.equal((page.match(/<input id="livraison-commune"/g) || []).length, 1);
  assert.doesNotMatch(page, /livraison-contours|59409|Retrait gratuit<\/b>/);
});

test("contours : fichier séparé, communes avec code INSEE, géométrie et codes postaux ; chargé à la demande", () => {
  const geo = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "assets/livraison-contours.json"), "utf8"));
  assert.ok(geo.communes.length >= 400);
  assert.ok(geo.communes.every((c) => /^\d[\dAB]\d{3}$/.test(c.c) && c.n && Array.isArray(c.cp) && c.g.length));
  assert.equal(new Set(geo.communes.map((c) => c.c)).size, geo.communes.length);
  const loader = fs.readFileSync(path.join(__dirname, "..", "assets/livraison-locale.js"), "utf8");
  assert.match(loader, /IntersectionObserver/);
  assert.doesNotMatch(loader, /livraison-contours/);
});
