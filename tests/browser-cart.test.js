const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  STORAGE_KEY,
  CUSTOMER_STORAGE_KEY,
  EMPTY_SHIPPING_MESSAGE,
  autoInit,
  buildCheckoutPayload,
  buildQuotePayload,
  createCartStore,
  createCustomerStore,
  countryForShippingMode,
  displayOptionRows,
  parseStoredCart,
  quoteStatusMessage,
  requestQuote,
  requestCheckout,
  requiredCustomerFields,
  shippingModesForCountry
} = require("../assets/cart");

const cartPage = fs.readFileSync(path.join(__dirname, "..", "panier", "index.html"), "utf8");

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  };
}

const NOW = Date.parse("2026-10-06T12:00:00.000Z");

function storeWithIds(storage = memoryStorage()) {
  let nextId = 0;
  return createCartStore({ storage, idFactory: () => `line-${++nextId}` });
}

test("un panier vide est restauré sans erreur", () => {
  const store = storeWithIds();
  assert.deepEqual(store.getItems(), []);
  assert.equal(store.count(), 0);
});

test("plusieurs lignes sont ajoutées et conservées dans localStorage", () => {
  const storage = memoryStorage();
  const store = storeWithIds(storage);
  store.add({ productId: "animoco", quantity: 2 });
  store.add({ productId: "red-dingo:01-BN", quantity: 1, options: { size: "S", colour: "Black" } });
  assert.equal(store.getItems().length, 2);
  assert.equal(store.count(), 3);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).items.length, 2);
});

test("la simple lecture du panier ne prolonge pas sa durée de conservation", () => {
  const updatedAt = "2026-10-01T12:00:00.000Z";
  const stored = JSON.stringify({
    version: 1,
    updatedAt,
    items: [{ lineId: "line-1", productId: "animoco", quantity: 1 }]
  });
  const storage = memoryStorage({ [STORAGE_KEY]: stored });
  const store = createCartStore({ storage, now: () => NOW });
  assert.equal(store.count(), 1);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).updatedAt, updatedAt);
});

test("le compteur additionne les quantités et se resynchronise entre onglets", () => {
  const storage = memoryStorage();
  const badges = [{ textContent: "", hidden: true, setAttribute(name, value) { this[name] = value; } }];
  const listeners = {};
  const root = {
    localStorage: storage,
    document: {
      querySelector: () => null,
      querySelectorAll: (selector) => selector === "[data-cart-count]" ? badges : []
    },
    addEventListener(type, listener) { listeners[type] = listener; }
  };
  autoInit(root);
  const otherTab = storeWithIds(storage);
  otherTab.add({ productId: "animoco", quantity: 1 });
  otherTab.add({ productId: "cosmetics:bye-bye", quantity: 1 });
  otherTab.add({ productId: "cosmetics:samba", quantity: 1 });
  otherTab.add({ productId: "cosmetics:block", quantity: 2 });
  listeners.storage({ key: STORAGE_KEY });
  assert.equal(badges[0].textContent, "5");
  assert.equal(badges[0].hidden, false);
  assert.equal(badges[0]["aria-label"], "5 articles dans le panier");
});

test("les quantités sont modifiables uniquement de 1 à 20", () => {
  const store = storeWithIds();
  store.add({ productId: "animoco", quantity: 1 });
  store.updateQuantity("line-1", 20);
  assert.equal(store.getItems()[0].quantity, 20);
  assert.throws(() => store.updateQuantity("line-1", 0), /invalid_quantity/);
  assert.throws(() => store.updateQuantity("line-1", 1.5), /invalid_quantity/);
});

test("deux Red Dingo gardent des personnalisations et identités distinctes", () => {
  const store = storeWithIds();
  store.add({ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "S", colour: "Black", frontLines: ["NALA", "0600000000"] } });
  store.add({ productId: "red-dingo:01-BN", quantity: 1,
    options: { size: "M", colour: "Red", frontLines: ["ORKHAN"] } });
  const items = store.getItems();
  assert.notEqual(items[0].lineId, items[1].lineId);
  assert.deepEqual(items[0].options.frontLines, ["NALA", "0600000000"]);
  assert.deepEqual(items[1].options.frontLines, ["ORKHAN"]);
});

test("une ligne peut être supprimée", () => {
  const store = storeWithIds();
  store.add({ productId: "animoco", quantity: 1 });
  store.add({ productId: "red-dingo:01-BN", quantity: 1, options: { size: "S", colour: "Black" } });
  store.remove("line-1");
  assert.deepEqual(store.getItems().map((item) => item.lineId), ["line-2"]);
});

test("les données localStorage invalides ou corrompues donnent un panier vide", () => {
  assert.deepEqual(parseStoredCart("pas du json"), []);
  assert.deepEqual(parseStoredCart(JSON.stringify({ version: 99, items: [] })), []);
  assert.deepEqual(parseStoredCart(JSON.stringify({ version: 1, items: [{ productId: "animoco", quantity: 0 }] })), []);
});

test("shipping_unavailable produit un message clair sans tarif inventé", () => {
  const result = { error: "shipping_unavailable", availableModes: ["pickup"] };
  assert.match(quoteStatusMessage(result), /seul le retrait à l’élevage est proposé/i);
  assert.deepEqual(result.availableModes, ["pickup"]);
});

test("aucun prix navigateur n'entre dans le payload de devis", () => {
  const payload = buildQuotePayload([{
    lineId: "line-1",
    productId: "animoco",
    quantity: 1,
    priceCents: 1,
    subtotalCents: 1,
    options: { engraving: "ORKHAN", priceCents: 1, nested: { totalCents: 2 } }
  }], { mode: "animoco-light-fr", priceCents: 1 }, { dynastieFamily: true, totalCents: 1 });
  assert.deepEqual(payload, {
    items: [{ productId: "animoco", quantity: 1, options: { engraving: "ORKHAN", nested: {} } }],
    shipping: { mode: "animoco-light-fr" }
  });
  assert.doesNotMatch(JSON.stringify(payload), /price|subtotal|total/i);
});

test("requestQuote envoie uniquement le payload assaini à cart-quote", async () => {
  let request;
  const result = await requestQuote([{
    lineId: "line-1", productId: "animoco", quantity: 1, unitPriceCents: 1
  }], null, {
    fetch: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ quote: { totalCents: 1999 } }) };
    }
  });
  assert.equal(request.url, "/api/cart-quote");
  assert.deepEqual(JSON.parse(request.options.body), { items: [{ productId: "animoco", quantity: 1 }] });
  assert.equal(result.quote.totalCents, 1999);
});

test("le rendu Animoco masque les options techniques et le numéro de puce", () => {
  const rows = displayOptionRows({
    productId: "animoco",
    options: { chipNumber: "250123456789012", familyEligible: true }
  });
  // Vérification Familles Dynastie au niveau du panier : la ligne Animoco n'affiche plus rien de la puce.
  assert.deepEqual(rows, []);
  const rendered = JSON.stringify(rows);
  assert.doesNotMatch(rendered, /Chip Number|Family Eligible|250123456789012|true/);
  assert.deepEqual(displayOptionRows({
    productId: "red-dingo:01-BN",
    options: { size: "S", colour: "Black", frontLines: ["NALA"] }
  }), [["Taille", "S"], ["Couleur", "Black"], ["Gravure recto", "NALA"]]);
});

test("une indisponibilité Famille bloque le total et le paiement avec le message prévu", () => {
  const result = { error: "family_verification_unavailable", status: 503 };
  assert.equal(quoteStatusMessage(result), "Le service de vérification de l’Avantage Famille est momentanément indisponible. Réessayez dans quelques instants, ou retirez le numéro de puce ou le code Famille pour commander sans l’Avantage Famille.");
  const source = fs.readFileSync(path.join(__dirname, "..", "assets", "cart.js"), "utf8");
  assert.match(source, /checkoutButton\.disabled = !quote/, "sans devis valide (dont Famille indisponible ou panier vide), le paiement est bloqué");
});

test("K3 : les coordonnées ne sont jamais enregistrées et les anciennes coordonnées locales sont effacées", () => {
  const storage = memoryStorage({
    "orkhan-shop-customer-v1": "ancienne",
    [CUSTOMER_STORAGE_KEY]: JSON.stringify({ version: 2, savedAt: "2026-10-01T00:00:00.000Z", customer: { firstName: "David" } }),
    [STORAGE_KEY]: "panier",
    "orkhan-shop-family-chip-v1": "puce"
  });
  const customer = createCustomerStore({ storage, now: () => NOW });
  assert.equal(customer.get().firstName, "");
  customer.setField("firstName", "David");
  assert.equal(customer.get().firstName, "David");
  assert.equal(storage.getItem("orkhan-shop-customer-v1"), null);
  assert.equal(storage.getItem(CUSTOMER_STORAGE_KEY), null);
  assert.equal(storage.getItem(STORAGE_KEY), "panier");
  assert.equal(storage.getItem("orkhan-shop-family-chip-v1"), "puce");
});

test("le retrait conserve les contacts obligatoires mais rend l’adresse facultative", () => {
  assert.deepEqual(requiredCustomerFields("pickup"), ["firstName", "lastName", "email", "phone"]);
  assert.deepEqual(requiredCustomerFields("animoco-light-fr"), [
    "firstName", "lastName", "email", "phone", "address", "postalCode", "city", "country"
  ]);
});

test("les coordonnées ne sont jamais envoyées à cart-quote", () => {
  const payload = buildQuotePayload([{ lineId: "line-1", productId: "animoco", quantity: 1 }], null, null, {
    firstName: "David", email: "david@example.test"
  });
  assert.equal("customer" in payload, false);
  assert.doesNotMatch(JSON.stringify(payload), /David|example\.test/);
});

test("la page affiche l'aide livraison, sans option de mémorisation des coordonnées", () => {
  assert.ok(cartPage.includes(EMPTY_SHIPPING_MESSAGE));
  assert.doesNotMatch(cartPage, /data-remember-customer|Enregistrer mes coordonnées|data-clear-customer/);
  assert.doesNotMatch(cartPage, />Vérifier mes coordonnées<\/button>/);
});

test("le pays est un select stable limité à France et Belgique", () => {
  assert.match(cartPage, /<select name="country"[^>]*>/);
  assert.match(cartPage, /<option value="FR">France<\/option>/);
  assert.match(cartPage, /<option value="BE">Belgique<\/option>/);
  assert.doesNotMatch(cartPage, /<input name="country"/);
});

test("phase 4 : l'envoi Animoco est réservé à la France et présélectionne ce pays", () => {
  const modes = ["pickup", "animoco-light-fr"];
  assert.deepEqual(shippingModesForCountry(modes, "FR"), modes);
  assert.deepEqual(shippingModesForCountry(modes, "BE"), ["pickup"]);
  assert.deepEqual(shippingModesForCountry(modes, ""), modes);
  assert.deepEqual(shippingModesForCountry(["red-dingo-free"], "DE"), ["red-dingo-free"]);
  assert.equal(countryForShippingMode("animoco-light-fr"), "FR");
  assert.equal(countryForShippingMode("red-dingo-free"), null);
  assert.equal(countryForShippingMode("pickup"), null);
  assert.equal(quoteStatusMessage({ error: "shipping_country_mismatch" }), "Le pays de l’adresse ne correspond pas au mode de livraison choisi. Vérifiez le pays ou choisissez le mode de livraison correspondant.");
});

test("le checkout navigateur ne transmet aucun montant stocké", async () => {
  const payload = buildCheckoutPayload([{
    lineId: "line-1", productId: "animoco", quantity: 1, priceCents: 1,
    options: { chipNumber: "250123456789012", totalCents: 1 }
  }], { mode: "animoco-light-fr", priceCents: 1 }, {
    firstName: "David", lastName: "Test", email: "david@example.test", phone: "0600000000",
    address: "1 rue Test", postalCode: "59000", city: "Lille", country: "FR"
  }, "123e4567-e89b-42d3-a456-426614174000");
  assert.doesNotMatch(JSON.stringify(payload), /priceCents|totalCents/);
  assert.equal(payload.items[0].options.chipNumber, "250123456789012");
  assert.deepEqual(payload.legalAcceptance, { version: "cgv-2026-12-01", accepted: true });

  let request;
  const result = await requestCheckout(payload, { fetch: async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ ok: true, checkoutUrl: "https://checkout.stripe.test/x" }) };
  } });
  assert.equal(request.url, "/api/checkout");
  assert.deepEqual(JSON.parse(request.options.body), payload);
  assert.equal(result.ok, true);
});

test("la page panier propose un consentement explicite avant paiement sans exposer de secret", () => {
  assert.match(cartPage, /data-legal-acceptance/);
  assert.match(cartPage, /data-checkout-button[^>]*>Commander et payer<\/button>/);
  assert.match(cartPage, /obligation de paiement/i);
  assert.doesNotMatch(cartPage, /STRIPE_SECRET_KEY|ORKHAN_SHOP_ORDERS_SECRET/);
});

test("récapitulatif : sans encadré, case CGV non précochée juste avant le bouton, informations légales accessibles par lien", () => {
  // Le menu Rayons de l'en-tête commun (phase 6) est un <details> : seul le récapitulatif est contrôlé ici.
  assert.doesNotMatch(cartPage.replace(require("../scripts/shop-layout").SHOP_HEADER, ""), /<details|Avant de commander/);
  assert.match(cartPage, /<p class="summary-delays"[^>]*>[\s\S]*?data-delivery-delays/);
  assert.match(cartPage, /<input type="checkbox" data-legal-acceptance autocomplete="off">/);
  assert.match(cartPage, /data-legal-acceptance[\s\S]*?<\/div>\s*<button class="customer-submit checkout-submit" type="button" data-checkout-button>/);
  const reminder = cartPage.match(/<p class="legal-reminder">([\s\S]*?)<\/p>/)[1];
  for (const term of ["rétractation", "data-red-dingo-only", "Red Dingo gravées", "/conditions-generales-de-vente/", "/mentions-legales/", "/renoncer-au-contrat/"]) assert.ok(reminder.includes(term), term);
});

test("le panier expiré est supprimé", () => {
  const oldCart = JSON.stringify({ version: 1, updatedAt: "2026-09-01T00:00:00.000Z", items: [{ lineId: "1", productId: "animoco", quantity: 1 }] });
  assert.deepEqual(parseStoredCart(oldCart, NOW), []);
});

test("Renouveler ma commande : le lien prérempli le panier sans prix, une seule fois, puis nettoie l'adresse", () => {
  const { applyRenewalLink } = require("../assets/cart");
  const store = storeWithIds();
  const replaced = [];
  const root = { location: { search: "?renouveler=ownat-10kg&qte=2", pathname: "/panier/", hash: "" }, history: { replaceState: (...args) => replaced.push(args[2]) } };
  assert.equal(applyRenewalLink(root, store), "added");
  assert.deepEqual(store.getItems().map(({ productId, quantity }) => ({ productId, quantity })), [{ productId: "ownat-10kg", quantity: 2 }]);
  assert.deepEqual(replaced, ["/panier/"]);
  assert.equal(applyRenewalLink(root, store), "present");
  assert.equal(store.count(), 2);
});

test("Renouveler ma commande : un panier existant n'est ni écrasé ni dupliqué", () => {
  const { applyRenewalLink } = require("../assets/cart");
  const at = (search) => ({ location: { search, pathname: "/panier/", hash: "" }, history: { replaceState() {} } });
  const store = storeWithIds();
  store.add({ productId: "soopa-friandises", quantity: 3 });
  store.add({ productId: "opti-life-12kg", quantity: 1 });
  assert.equal(applyRenewalLink(at("?renouveler=ownat-10kg&qte=2"), store), "added");
  assert.deepEqual(store.getItems().map(({ productId, quantity }) => [productId, quantity]), [["soopa-friandises", 3], ["opti-life-12kg", 1], ["ownat-10kg", 2]]);
  // Article déjà au panier (quantité choisie par le client) : conservé tel quel, sans ligne en double.
  assert.equal(applyRenewalLink(at("?renouveler=opti-life-12kg&qte=5"), store), "present");
  assert.equal(store.getItems().filter((item) => item.productId === "opti-life-12kg").length, 1);
  assert.equal(store.getItems().find((item) => item.productId === "opti-life-12kg").quantity, 1);
});

test("Renouveler ma commande : médailles Red Dingo, références invalides et quantités hors limites", () => {
  const { applyRenewalLink, MAX_QUANTITY } = require("../assets/cart");
  const at = (search) => ({ location: { search, pathname: "/panier/", hash: "" }, history: { replaceState() {} } });
  const dingo = storeWithIds();
  dingo.add({ productId: "red-dingo:rd-1", quantity: 1, options: { size: "S" } });
  assert.equal(applyRenewalLink(at("?renouveler=ownat-10kg"), dingo), "conflict");
  assert.equal(dingo.count(), 1);
  const bad = storeWithIds();
  for (const search of ["?renouveler=../../etc", "?renouveler=Animoco", "?renouveler=animoco", "?renouveler=cosmetics:bye", "?renouveler=red-dingo:x"]) assert.equal(applyRenewalLink(at(search), bad), "invalid", search);
  assert.equal(applyRenewalLink(at("?renouveler="), bad), "none");
  assert.equal(applyRenewalLink(at("?autre=1"), bad), "none");
  assert.equal(bad.count(), 0);
  const big = storeWithIds();
  assert.equal(applyRenewalLink(at("?renouveler=opti-life-12kg&qte=" + (MAX_QUANTITY + 1)), big), "added");
  assert.equal(big.count(), 1);
  assert.equal(applyRenewalLink(at("?renouveler=ownat:12kg&qte=" + MAX_QUANTITY), big), "added");
  assert.equal(big.count(), 1 + MAX_QUANTITY);
});

test("Renouveler ma commande : branché sur le démarrage de la page panier, avec message d'information", () => {
  const storage = memoryStorage();
  const notices = [];
  const page = { before: (node) => notices.push(node), dataset: {} };
  const root = {
    localStorage: storage,
    location: { search: "?renouveler=ownat-10kg&qte=3", pathname: "/panier/", hash: "" },
    history: { replaceState() {} },
    document: {
      querySelector: (selector) => selector === "[data-cart-page]" ? page : null,
      querySelectorAll: () => [],
      createElement: () => ({ setAttribute() {}, className: "", textContent: "" }),
      getElementById: () => null
    },
    addEventListener() {}
  };
  try { autoInit(root); } catch { /* l'affichage détaillé du panier n'est pas simulé ici */ }
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)).items.map((item) => [item.productId, item.quantity]), [["ownat-10kg", 3]]);
  assert.match(notices[0].textContent, /rien n’est commandé/);
});
