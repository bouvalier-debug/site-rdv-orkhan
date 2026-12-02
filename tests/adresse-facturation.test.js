// Panier : « Coordonnées et facturation ». Adresse de facturation quel que soit le mode de remise, facultative en
// retrait (opposition possible), livraison locale à l'adresse de facturation par défaut ou à une autre adresse.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildCheckoutPayload, requiredCustomerFields } = require("../assets/cart");
const { executeCheckout } = require("../api/_checkout");
const { fakePricingManager } = require("./helpers/manager-pricing");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const CROQ = { reference: "croq-12kg", name: "Croquettes test 12 kg", family: "CROQUETTES", publicPriceCents: 4500, purchasable: true, maxOrderQuantity: 5, localDelivery: true };
const ATTEMPT = "123e4567-e89b-42d3-a456-426614174000";
const CUSTOMER = { firstName: "Paul", lastName: "Test", email: "paul@example.test", phone: "0600000000", address: "1 rue de la Gare", addressExtra: "", postalCode: "59234", city: "Monchecourt", country: "FR" };
const COMMUNE = { name: "Monchecourt", postalCode: "59234", inseeCode: "59409" };
const LOCAL = { enabled: true, status: "OK", baseCents: 4500, thresholdCents: 4900, feeCents: 490, missingCents: 400, ineligibleProductIds: [], commune: COMMUNE, dates: [{ date: "2026-12-12", tourName: "Samedi", cutoffAt: "2026-12-10T11:00:00.000Z" }], date: "2026-12-12", tourName: "Samedi" };
const DELIVERY = { address: "8 rue des Écoles", addressExtra: "Bât. C", postalCode: "59234", city: "Monchecourt" };

function manager(calls = []) {
  const pricing = fakePricingManager({ calls });
  return {
    async quotePricing(payload) { return { ...(await pricing.quotePricing(payload)), localDelivery: LOCAL }; },
    async createOrder(payload, key) { calls.push(["create", payload, key]); return { reference: "BOUT-TEST" }; },
    async attachPaymentReference() { return {}; }
  };
}
const payment = { provider: "STRIPE", async createCheckout() { return { providerRef: "cs_test", checkoutUrl: "https://checkout.stripe.test/x" }; } };
const deps = (calls) => ({ listCatalogue: async () => ({ available: true, products: [CROQ] }), manager: manager(calls), payment, origin: "https://boutique.test", env: { ORKHAN_SHOP_ORDERS_SECRET: "secret-boutique-test" } });
const base = { checkoutAttemptId: ATTEMPT, items: [{ productId: "croq-12kg", quantity: 1 }], legalAcceptance: { version: "cgv-2026-12-01", accepted: true } };
const local = { mode: "local-delivery", inseeCode: "59409", date: "2026-12-12" };

test("formulaire : « Coordonnées et facturation », adresse de facturation affichée en toutes circonstances", () => {
  const html = read("panier/index.html");
  assert.match(html, /<h2>Coordonnées et facturation<\/h2>/);
  for (const label of ["Adresse de facturation", "Complément d’adresse", "Code postal", "Commune", "Pays"]) assert.ok(html.includes(label), label);
  const cart = read("assets/cart.js");
  assert.doesNotMatch(cart, /field\.closest\("label"\)\.hidden = pickup/);
  // Autre adresse de livraison : bloc propre, masqué tant que la livraison locale n'est pas choisie.
  assert.match(html, /data-delivery-different hidden/);
  assert.match(html, /name="deliveryAddress"/);
});

test("retrait : identité obligatoire, adresse de facturation facultative (opposition possible) ; livraison : adresse obligatoire", () => {
  assert.deepEqual(requiredCustomerFields("pickup"), ["firstName", "lastName", "email", "phone"]);
  assert.ok(["address", "postalCode", "city", "country"].every((field) => requiredCustomerFields("local-delivery").includes(field)));
});

test("charge utile : l'adresse de livraison différente n'est jointe qu'à la commande de livraison locale", () => {
  const items = [{ productId: "croq-12kg", quantity: 1 }];
  const withDelivery = buildCheckoutPayload(items, local, CUSTOMER, "", "", DELIVERY);
  assert.deepEqual(withDelivery.shipping.address, { address: "8 rue des Écoles", postalCode: "59234", city: "Monchecourt", country: "FR", addressExtra: "Bât. C" });
  assert.equal(withDelivery.customer.address, "1 rue de la Gare");
  assert.equal(buildCheckoutPayload(items, local, CUSTOMER, "", "", null).shipping.address, undefined);
  assert.equal(buildCheckoutPayload(items, { mode: "pickup", pickupTiming: "appointment" }, CUSTOMER, "", "", DELIVERY).shipping.address, undefined);
});

test("paiement : facturation enregistrée avec la commande ; livraison identique = aucune adresse en double", async () => {
  const calls = [];
  const result = await executeCheckout({ ...base, shipping: local, customer: CUSTOMER }, deps(calls));
  assert.equal(result.ok, true);
  const order = calls.find((call) => call[0] === "create")[1];
  assert.equal(order.customer.address, "1 rue de la Gare");
  assert.equal(order.customer.postalCode, "59234");
  assert.equal(order.customer.city, "Monchecourt");
  assert.equal(order.shipping.address, undefined);
});

test("paiement : autre adresse de livraison transmise dans l'instantané de livraison, facturation conservée", async () => {
  const calls = [];
  const result = await executeCheckout({ ...base, shipping: { ...local, address: { ...DELIVERY, injected: "x" } }, customer: CUSTOMER }, deps(calls));
  assert.equal(result.ok, true);
  const order = calls.find((call) => call[0] === "create")[1];
  assert.deepEqual(order.shipping.address, { address: "8 rue des Écoles", postalCode: "59234", city: "Monchecourt", country: "FR", addressExtra: "Bât. C" });
  assert.equal(order.customer.address, "1 rue de la Gare");
});

test("paiement : facturation à l'étranger et livraison locale en France acceptées ; adresse de livraison incomplète refusée", async () => {
  const calls = [];
  const abroad = { ...CUSTOMER, address: "Rue de la Loi 16", postalCode: "1000", city: "Bruxelles", country: "BE" };
  assert.equal((await executeCheckout({ ...base, shipping: { ...local, address: DELIVERY }, customer: abroad }, deps(calls))).ok, true);
  assert.equal((await executeCheckout({ ...base, shipping: local, customer: abroad }, deps([]))).error, "shipping_country_mismatch");
  for (const bad of [{ address: "", postalCode: "59234", city: "Monchecourt" }, { address: "8 rue", postalCode: "", city: "Monchecourt" }, "8 rue des Écoles", ["x"]]) {
    assert.equal((await executeCheckout({ ...base, shipping: { ...local, address: bad }, customer: CUSTOMER }, deps([]))).error, "delivery_address_mismatch");
  }
});

test("retrait : adresse de facturation transmise si renseignée, commande possible sans adresse", async () => {
  const calls = [];
  const pickup = { mode: "pickup", pickupTiming: "appointment" };
  assert.equal((await executeCheckout({ ...base, shipping: pickup, customer: CUSTOMER }, deps(calls))).ok, true);
  assert.equal(calls.find((call) => call[0] === "create")[1].customer.address, "1 rue de la Gare");
  const blank = { ...CUSTOMER, address: "", addressExtra: "", postalCode: "", city: "", country: "" };
  const calls2 = [];
  assert.equal((await executeCheckout({ ...base, shipping: pickup, customer: blank }, deps(calls2))).ok, true);
  assert.equal(calls2.find((call) => call[0] === "create")[1].customer.address, "");
});
