const test = require("node:test");
const assert = require("node:assert/strict");
const colours = require("../data/red-dingo-colours.json");
const { buildCatalog } = require("../api/_catalog");
const { quoteCart } = require("../api/_cart");
const { SHIPPING_CONFIG, SHIPPING_MODES } = require("../api/_shipping");
const cartQuoteHandler = require("../api/cart-quote");
const { quoteCartRequest } = cartQuoteHandler;
const { fakePricingManager } = require("./helpers/manager-pricing");

const TEST_SHIPPING_CONFIG = {
  ...SHIPPING_CONFIG,
  mondialRelay: {
    servedCountries: ["FR", "BE"],
    pickupRates: [
      { maxWeightGrams: 500, priceCents: 420 },
      { maxWeightGrams: 1000, priceCents: 590 }
    ],
    homeRates: [
      { maxWeightGrams: 500, priceCents: 790 },
      { maxWeightGrams: 1000, priceCents: 990 }
    ]
  }
};
const TEST_PRODUCTS = [
  { id: "test-colis", name: "Produit colis test", family: "colis", priceCents: 1290, weightGrams: 400 },
  { id: "test-croquettes", name: "Croquettes test", family: "croquettes", priceCents: 5000, weightGrams: 10000 }
];
const TEST_CATALOG = buildCatalog(TEST_PRODUCTS);
TEST_CATALOG.set("animoco", { ...TEST_CATALOG.get("animoco"), weightGrams: 100 });

function quote(items, shipping, extra = {}) {
  return quoteCart({ items, shipping, ...extra }, {
    catalog: TEST_CATALOG,
    shippingConfig: TEST_SHIPPING_CONFIG
  });
}

test("1 Animoco France utilise le prix public et l'envoi léger", () => {
  const result = quote([{ productId: "animoco", quantity: 1 }], { mode: SHIPPING_MODES.ANIMOCO_LIGHT_FR });
  assert.equal(result.quote.totalCents, 2349);
  assert.equal(result.quote.shippingProfile.kind, "animoco-light");
});

test("phase 4 : 2 Animoco en France ou en retrait, plus d'envoi en Belgique", () => {
  assert.deepEqual(quote([{ productId: "animoco", quantity: 2 }]).quote.availableShippingModes, ["pickup", "animoco-light-fr"]);
  assert.equal(quote([{ productId: "animoco", quantity: 2 }], { mode: SHIPPING_MODES.ANIMOCO_LIGHT_FR }).quote.totalCents, 4348);
  assert.equal(quote([{ productId: "animoco", quantity: 2 }], { mode: SHIPPING_MODES.ANIMOCO_LIGHT_BE }).error, "invalid_shipping_mode");
});

test("3 Animoco basculent en colis", () => {
  const result = quote([{ productId: "animoco", quantity: 3 }]);
  assert.equal(result.quote.shippingProfile.kind, "parcel");
  assert.deepEqual(result.quote.availableShippingModes, ["pickup", "mondial-relay-pickup", "mondial-relay-home"]);
});

test("sans poids ni grilles réels, Mondial Relay n'est jamais payable", () => {
  const productionCatalog = buildCatalog();
  const result = quoteCart({ items: [{ productId: "animoco", quantity: 3 }] }, { catalog: productionCatalog });
  assert.equal(result.quote.shippingProfile.kind, "parcel");
  assert.equal(result.quote.shippingStatus, "shipping_unavailable");
  assert.deepEqual(result.quote.availableShippingModes, ["pickup"]);

  const attempted = quoteCart({
    items: [{ productId: "animoco", quantity: 3 }],
    shipping: { mode: "mondial-relay-pickup", relayPoint: { id: "FR-123", address: "1 rue Test" } }
  }, { catalog: productionCatalog });
  assert.equal(attempted.error, "shipping_unavailable");
  assert.deepEqual(attempted.availableModes, ["pickup"]);
});

test("Animoco plus produit colis basculent en colis", () => {
  const result = quote([{ productId: "animoco", quantity: 1 }, { productId: "test-colis", quantity: 1 }]);
  assert.equal(result.quote.shippingProfile.kind, "parcel");
  assert.equal(result.quote.shippingProfile.parcelWeightGrams, 500);
});

test("phase 4 : Animoco plus Red Dingo exige deux commandes séparées, avec ou sans mode choisi", () => {
  const items = [
    { productId: "animoco", quantity: 1 },
    { productId: "red-dingo:01-BN", quantity: 1, options: { size: "M", colour: "Black", frontLines: ["ORKHAN"] } }
  ];
  for (const shipping of [undefined, { mode: SHIPPING_MODES.ANIMOCO_LIGHT_FR }, { mode: "pickup" }]) {
    assert.deepEqual(quote(items, shipping), { error: "red_dingo_separate_order", status: 409, availableModes: [] });
  }
});

test("étape 2 : le prix public unique est recalculé depuis le catalogue, même avec un bénéfice Famille transmis", () => {
  const publicQuote = quote([{ productId: "animoco", quantity: 1 }], { mode: "pickup" });
  const familyQuote = quote([{ productId: "animoco", quantity: 1, priceCents: 1 }], { mode: "pickup" }, {
    benefits: { dynastieFamily: true }, priceCents: 1, shippingCents: 1, totalCents: 1
  });
  assert.equal(publicQuote.quote.totalCents, 1999);
  assert.equal(familyQuote.quote.totalCents, 1999);
  assert.equal(familyQuote.quote.lines[0].unitPriceCents, 1999);
});

test("un produit colis prend la bonne tranche relais/Locker", () => {
  const result = quote([{ productId: "test-colis", quantity: 1 }], {
    mode: "mondial-relay-pickup", relayPoint: { id: "FR-12345", address: "1 rue du Test", country: "FR" }
  });
  assert.equal(result.quote.shipping.priceCents, 420);
  assert.equal(result.quote.totalCents, 1710);
});

test("un produit colis prend la bonne tranche domicile", () => {
  const result = quote([{ productId: "test-colis", quantity: 2 }], {
    mode: "mondial-relay-home",
    address: { line1: "1 rue du Test", postalCode: "75001", city: "Paris", country: "FR" }
  });
  assert.equal(result.quote.shipping.priceCents, 990);
  assert.equal(result.quote.totalCents, 3570);
});

test("Red Dingo refuse une référence inconnue", () => {
  assert.equal(quoteCart({ items: [{ productId: "red-dingo:INCONNUE", quantity: 1 }] }).error, "unknown_product");
});

test("Red Dingo refuse une taille interdite", () => {
  const result = quote([{ productId: "red-dingo:01-FI", quantity: 1,
    options: { size: "M", colour: "Black", frontLines: ["CHAT"] } }]);
  assert.equal(result.error, "red_dingo_size_not_allowed");
});

test("Red Dingo refuse une couleur invalide", () => {
  const result = quote([{ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "S", colour: "Chartreuse", frontLines: ["CHIEN"] } }]);
  assert.equal(result.error, "red_dingo_invalid_colour");
});

test("Red Dingo refuse le verso d'un modèle simple face", () => {
  const result = quote([{ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "S", colour: "Black", frontLines: ["CHIEN"], backLines: ["TEL"] } }]);
  assert.equal(result.error, "red_dingo_back_not_allowed");
});

test("Red Dingo refuse trop de lignes", () => {
  const result = quote([{ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "S", colour: "Black", frontLines: ["1", "2", "3", "4"] } }]);
  assert.equal(result.error, "front_too_many_lines");
});

test("Red Dingo refuse une ligne trop longue selon le moteur de gravure", () => {
  const result = quote([{ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "S", colour: "Black", frontLines: ["W".repeat(20)] } }]);
  assert.equal(result.error, "front_line_too_long");
  assert.equal(result.line, 1);
});

test("Diamante : face aux zircons limitée, prix et référence fabricant du modèle", () => {
  const ok = quote([{ productId: "red-dingo:08-CL", quantity: 1,
    options: { size: "M", colour: "Stainless Steel", frontLines: ["LUNA"], backLines: ["Je suis perdue"] } }]);
  assert.equal(ok.quote.lines[0].options.sku, "08-CL-ZZ-ME");
  assert.equal(ok.quote.lines[0].unitPriceCents, 2795);
  const tooMany = quote([{ productId: "red-dingo:08-CL", quantity: 1,
    options: { size: "S", colour: "Stainless Steel", frontLines: ["LUNA"], backLines: ["A", "B"] } }]);
  assert.equal(tooMany.error, "back_too_many_lines");
});

test("le catalogue de couleurs contient les listes du catalogue Red Dingo", () => {
  assert.equal(colours.enamel.length, 11);
  assert.equal(colours.glitter.length, 7);
});

test("les croquettes sont reconnues mais refusées en V1", () => {
  assert.equal(quote([{ productId: "test-croquettes", quantity: 1 }]).error, "kibble_not_available_v1");
});

for (const quantity of [0, -1, 1.5, 21]) {
  test(`la quantité ${quantity} est refusée`, () => {
    assert.equal(quote([{ productId: "animoco", quantity }]).error, "invalid_quantity");
  });
}

test("la limite de quantité ne se contourne pas avec des lignes dupliquées", () => {
  assert.equal(quote([
    { productId: "animoco", quantity: 20 },
    { productId: "animoco", quantity: 1 }
  ]).error, "invalid_quantity");
});

test("les montants forgés par le navigateur sont ignorés", () => {
  const result = quoteCart({
    items: [{ productId: "animoco", quantity: 1, unitPriceCents: 1, subtotalCents: 1 }],
    shipping: { mode: "animoco-light-fr", priceCents: 1 },
    subtotalCents: 1,
    shippingCents: 1,
    totalCents: 2
  }, { catalog: TEST_CATALOG, shippingConfig: TEST_SHIPPING_CONFIG });
  assert.equal(result.quote.lines[0].unitPriceCents, 1999);
  assert.equal(result.quote.shipping.priceCents, 350);
  assert.equal(result.quote.totalCents, 2349);
});

test("un point relais invalide et une adresse domicile incomplète sont refusés", () => {
  const items = [{ productId: "test-colis", quantity: 1 }];
  assert.equal(quote(items, { mode: "mondial-relay-pickup", relayPoint: { id: "!", address: "x" } }).error,
    "invalid_relay_point");
  assert.equal(quote(items, { mode: "mondial-relay-home", address: { city: "Paris" } }).error,
    "invalid_home_address");
  assert.equal(quote(items, {
    mode: "mondial-relay-home",
    address: { line1: "1 rue Test", postalCode: "1000", city: "Bruxelles", country: "NL" }
  }).error, "unsupported_shipping_country");
});

test("les grilles Production vides échouent explicitement pour un colis", () => {
  const result = quoteCart({
    items: [{ productId: "test-colis", quantity: 1 }],
    shipping: { mode: "mondial-relay-pickup", relayPoint: { id: "FR-123", address: "1 rue Test", country: "FR" } }
  }, { catalog: TEST_CATALOG });
  assert.equal(result.error, "shipping_unavailable");
  assert.deepEqual(result.availableModes, ["pickup"]);
});

function responseRecorder() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test("cart-quote expose uniquement POST, sans cache", async () => {
  const methodResponse = responseRecorder();
  await cartQuoteHandler({ method: "GET" }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);
  assert.equal(methodResponse.headers["Cache-Control"], "no-store");

  const quoteResponse = responseRecorder();
  await cartQuoteHandler({
    method: "POST",
    body: { items: [{ productId: "animoco", quantity: 1 }], shipping: { mode: "animoco-light-fr" } }
  }, quoteResponse);
  assert.equal(quoteResponse.statusCode, 200);
  assert.equal(quoteResponse.body.quote.totalCents, 2349);
});

test("cart-quote répond 503 quand Mondial Relay réel est indisponible", async () => {
  const response = responseRecorder();
  await cartQuoteHandler({
    method: "POST",
    body: {
      items: [{ productId: "animoco", quantity: 3 }],
      shipping: { mode: "mondial-relay-home", address: { line1: "1 rue", postalCode: "75001", city: "Paris", country: "FR" } }
    }
  }, response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.error, "shipping_unavailable");
  assert.deepEqual(response.body.availableModes, ["pickup"]);
});

test("cart-quote applique l'avantage Famille global uniquement après vérification serveur", async () => {
  const input = {
    items: [{ productId: "animoco", quantity: 1, options: { chipNumber: "250123456789012" } }],
    shipping: { mode: "animoco-light-fr" }
  };
  const calls = [];
  const recognized = await quoteCartRequest(input, {
    manager: fakePricingManager({ calls }),
    verifyFamilyChip: async () => ({ status: "ok", recognized: true }),
    quoteOptions: { catalog: TEST_CATALOG, shippingConfig: TEST_SHIPPING_CONFIG }
  });
  const unknown = await quoteCartRequest(input, {
    manager: fakePricingManager({ calls }),
    verifyFamilyChip: async () => ({ status: "ok", recognized: false }),
    quoteOptions: { catalog: TEST_CATALOG, shippingConfig: TEST_SHIPPING_CONFIG }
  });
  // Prix public unique ; 5 % de 19,99 € = 1,00 € (arrondi au centime le plus proche, une seule fois) ; livraison non remisée.
  assert.equal(recognized.quote.lines[0].unitPriceCents, 1999);
  assert.deepEqual(recognized.quote.pricing.family, { basisPoints: 500, discountCents: 100 });
  assert.equal(recognized.quote.discountCents, 100);
  assert.equal(recognized.quote.totalCents, 2249);
  // Panier historique sans Famille reconnue : aucune remise possible, aucun appel au Manager.
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].dynastieFamilyEligible, true);
  assert.equal(unknown.quote.lines[0].unitPriceCents, 1999);
  assert.equal(unknown.quote.totalCents, 2349);
});

test("cart-quote ignore un bénéfice Famille forgé sans puce", async () => {
  const result = await quoteCartRequest({
    items: [{ productId: "animoco", quantity: 1 }],
    shipping: { mode: "pickup", pickupTiming: "appointment" },
    benefits: { dynastieFamily: true }
  }, { quoteOptions: { catalog: TEST_CATALOG, shippingConfig: TEST_SHIPPING_CONFIG } });
  assert.equal(result.quote.lines[0].unitPriceCents, 1999);
});

test("cart-quote propage les erreurs de vérification Famille sans appel multiple", async () => {
  let calls = 0;
  const item = (chipNumber) => ({ productId: "animoco", quantity: 1, options: { chipNumber } });
  const invalid = await quoteCartRequest({ items: [item("invalide")] }, {
    verifyFamilyChip: async () => { calls += 1; return { status: "invalid" }; }
  });
  const multiple = await quoteCartRequest({ items: [item("250123456789012"), item("250123456789013")] }, {
    verifyFamilyChip: async () => { calls += 1; return { status: "ok", recognized: true }; }
  });
  const unavailable = await quoteCartRequest({ items: [item("250123456789012")] }, {
    verifyFamilyChip: async () => { calls += 1; return { status: "unavailable" }; }
  });
  assert.deepEqual(invalid, { error: "invalid_chip", status: 400 });
  assert.deepEqual(multiple, { error: "multiple_family_chips", status: 400 });
  assert.deepEqual(unavailable, { error: "family_verification_unavailable", status: 503 });
  assert.equal(calls, 2);
});
