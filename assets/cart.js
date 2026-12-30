(function cartModule(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.OrkhanCart = api;
  if (root && root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", () => api.autoInit(root));
    } else {
      api.autoInit(root);
    }
  }
}(typeof globalThis !== "undefined" ? globalThis : this, function createCartModule() {
  "use strict";

  const STORAGE_KEY = "orkhan-shop-cart-v1";
  const LEGACY_CUSTOMER_STORAGE_KEY = "orkhan-shop-customer-v1";
  const CUSTOMER_STORAGE_KEY = "orkhan-shop-customer-v2";
  const SHOP_LEGAL_CURRENT_VERSION = "cgv-2026-12-29"; // Phase 5 : version des CGV en vigueur (identique côté serveur et Manager).
  const STORAGE_VERSION = 1;
  const MAX_QUANTITY = 20;
  const EMPTY_SHIPPING_MESSAGE = "Les modes de livraison disponibles s’afficheront selon le contenu de votre panier.";
  const PRICE_KEYS = /^(price|priceCents|unitPrice|unitPriceCents|subtotal|subtotalCents|shipping|shippingCents|total|totalCents)$/i;
  const MODE_LABELS = Object.freeze({
    pickup: "Retrait à l’élevage (gratuit)",
    "local-delivery": "Livraison locale selon le calendrier des tournées",
    "animoco-light-fr": "France — La Poste, Lettre verte suivie",
    "animoco-light-be": "Belgique — Mondial Relay, Point Relais ou Locker choisi par email après la commande",
    "mondial-relay-pickup": "Mondial Relay — Point Relais ou Locker",
    "mondial-relay-home": "Mondial Relay — Livraison à domicile",
    "red-dingo-free": "Livraison Red Dingo comprise, expédition directe par Red Dingo"
  });
  const CUSTOMER_FIELDS = Object.freeze([
    "firstName", "lastName", "email", "phone", "address", "addressExtra", "postalCode", "city", "country"
  ]);
  const ADDRESS_FIELDS = Object.freeze(["address", "addressExtra", "postalCode", "city"]);

  function validQuantity(value) {
    return Number.isInteger(value) && value >= 1 && value <= MAX_QUANTITY;
  }

  function safeOptionValue(value, depth = 0) {
    if (depth > 5) return undefined;
    if (value === null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (Array.isArray(value)) {
      return value.map((entry) => safeOptionValue(entry, depth + 1)).filter((entry) => entry !== undefined);
    }
    if (value && typeof value === "object") {
      const clean = {};
      for (const [key, entry] of Object.entries(value)) {
        if (key === "__proto__" || key === "constructor" || key === "prototype" || PRICE_KEYS.test(key)) continue;
        const sanitized = safeOptionValue(entry, depth + 1);
        if (sanitized !== undefined) clean[key] = sanitized;
      }
      return clean;
    }
    return undefined;
  }

  function sanitizeLine(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const productId = typeof value.productId === "string" ? value.productId.trim() : "";
    const lineId = typeof value.lineId === "string" ? value.lineId.trim() : "";
    if (!productId || !lineId || !validQuantity(value.quantity)) return null;
    const options = safeOptionValue(value.options || {});
    return { lineId, productId, quantity: value.quantity, ...(Object.keys(options).length ? { options } : {}), ...(value.gift === true ? { gift: true } : {}) };
  }

  function validStoredDate(value, maximumAgeDays, now = Date.now()) {
    const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
    return Number.isFinite(timestamp) && timestamp <= now && now - timestamp <= maximumAgeDays * 86_400_000;
  }

  function parseStoredCart(raw, now = Date.now()) {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.items) || !validStoredDate(parsed.updatedAt, 30, now)) return [];
      return parsed.items.map(sanitizeLine).filter(Boolean);
    } catch {
      return [];
    }
  }

  function createLineId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  // Vérification Familles Dynastie unique, au niveau du panier commun : un seul numéro de puce ou code Famille (phase 5),
  // conservé dans ce navigateur au plus 30 jours, envoyé seulement au calcul du devis et au paiement (jamais dans les
  // lignes de commande).
  const FAMILY_CHIP_STORAGE_KEY = "orkhan-shop-family-chip-v1";
  const FAMILY_CHIP_MAX_AGE_DAYS = 30;
  const FAMILY_IDLE_MESSAGE = "Indiquez le numéro de puce d’un chien issu de l’élevage, ou le code Famille remis lors de votre réservation : l’Avantage Famille s’applique à votre panier.";

  // Étape 2 : taux de l'avantage Famille (points de base, transmis par le devis du serveur) : « 5 % ».
  function familyRateText(basisPoints) {
    if (!Number.isInteger(basisPoints) || basisPoints <= 0) return "";
    return `${(basisPoints / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}\u00a0%`;
  }

  function plural(count, word) {
    return `${count} ${word}${count > 1 ? "s" : ""}`;
  }

  // Remises du devis, dans l'ordre du calcul du Manager : une ligne par offre appliquée, puis une seule ligne Avantage
  // Famille. La répartition par article reste invisible.
  function discountRows(quote) {
    const pricing = quote && quote.pricing;
    if (!pricing) return [];
    const rows = (pricing.offers || []).filter((offer) => offer.discountCents > 0).map((offer) => ({
      kind: "offer",
      label: offerDiscountLabel(offer),
      amountCents: offer.discountCents
    }));
    if (pricing.family && pricing.family.discountCents > 0) {
      rows.push({ kind: "family", label: `Avantage Famille : −${familyRateText(pricing.family.basisPoints)}`, amountCents: pricing.family.discountCents });
    }
    return rows;
  }

  function offerDiscountLabel(offer) {
    if (offer.kind === "GIFT") return `${offer.name} (cadeau offert)`;
    if (offer.kind === "BUNDLE") return `${offer.name} (pack${offer.packs > 1 ? ` ×${offer.packs}` : ""}${offer.discountPercent ? ` −${offer.discountPercent}\u00a0%` : ""})`;
    if (offer.discountPercent) return `${offer.name} (${offer.buyQuantity} + ${offer.freeQuantity} à −${offer.discountPercent}\u00a0%)`;
    return `${offer.name} (${offer.buyQuantity} + ${offer.freeQuantity} offert${offer.freeQuantity > 1 ? "s" : ""})`;
  }

  // Message d'une offre « produit offert » ou d'un pack ; choices : cadeaux à ajouter en un clic.
  function newOfferMessage(offer) {
    const parts = [];
    if (offer.kind === "GIFT") {
      if (offer.freeItems > 0) parts.push(`${plural(offer.freeItems, "cadeau")} offert${offer.freeItems > 1 ? "s" : ""}`);
      if (offer.giftsAvailable > 0) parts.push(offer.giftChoices && offer.giftChoices.length ? `choisissez ${offer.giftsAvailable > 1 ? `vos ${offer.giftsAvailable} cadeaux` : "votre cadeau"} ci-dessous, il sera offert` : "le cadeau n’est plus disponible pour le moment");
      else if (offer.missingForNextFree > 0) parts.push(`ajoutez encore ${plural(offer.missingForNextFree, "produit")} de l’offre pour ${offer.freeItems > 0 ? "un cadeau de plus" : "obtenir votre cadeau"}`);
      const text = parts.join(" ; ");
      return { name: offer.name, text: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, complete: offer.freeItems > 0 && !offer.giftsAvailable && !offer.missingForNextFree, choices: offer.giftsAvailable > 0 ? (offer.giftChoices || []) : [] };
    }
    if (offer.packs > 0) parts.push(`${plural(offer.packs, "pack")} complet${offer.packs > 1 ? "s" : ""} : remise appliquée`);
    if (offer.missingForNextFree > 0) parts.push(`ajoutez encore ${plural(offer.missingForNextFree, "produit")} du pack pour ${offer.packs > 0 ? "un pack de plus" : "bénéficier de la remise"}`);
    const text = parts.join(" ; ");
    return { name: offer.name, text: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, complete: offer.packs > 0 && !offer.missingForNextFree, choices: [] };
  }

  // Cadeaux à réduire ou retirer : ligne ajoutée comme cadeau, ou article réservé aux cadeaux, dont le devis du Manager
  // n'offre plus toutes les unités (condition d'achat retirée, plafond, offre terminée). Renvoie [{ lineId, quantity }],
  // quantity = unités encore offertes (0 = retirer la ligne).
  function giftAdjustments(items, quote) {
    const free = quote && quote.pricing && Array.isArray(quote.pricing.lineFreeQuantities) ? quote.pricing.lineFreeQuantities : null;
    if (!free || free.length !== items.length) return [];
    return items.flatMap((item, index) => {
      const giftLine = item.gift === true || (quote.lines && quote.lines[index] && quote.lines[index].giftOnly === true);
      const covered = Number.isInteger(free[index]) ? free[index] : 0;
      return giftLine && covered < item.quantity ? [{ lineId: item.lineId, quantity: covered }] : [];
    });
  }

  // Progression de chaque offre présente au panier : produits offerts et produits manquants pour le prochain.
  function offerProgressMessages(quote) {
    const offers = (quote && quote.pricing && quote.pricing.offers) || [];
    return offers.map((offer) => {
      if (offer.kind === "GIFT" || offer.kind === "BUNDLE") return newOfferMessage(offer);
      const word = offer.discountPercent ? "remisé" : "offert";
      const offered = offer.freeItems > 0 ? `${plural(offer.freeItems, "produit")} ${word}${offer.freeItems > 1 ? "s" : ""}` : "";
      const next = offer.freeItems > 0 ? "en obtenir un de plus" : `en obtenir ${offer.freeQuantity} ${word}${offer.freeQuantity > 1 ? "s" : ""}`;
      const missing = offer.missingForNextFree > 0 ? `ajoutez encore ${plural(offer.missingForNextFree, "produit")} de l’offre pour ${next}` : "";
      const text = [offered, missing].filter(Boolean).join(" ; ");
      return { name: offer.name, text: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`, complete: offer.freeItems > 0 && !missing };
    });
  }

  function cleanFamilyChip(value) {
    return typeof value === "string" ? value.trim().slice(0, 32) : "";
  }

  function createFamilyChipStore(options = {}) {
    const storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    let chipNumber = "";
    try {
      const saved = storage ? JSON.parse(storage.getItem(FAMILY_CHIP_STORAGE_KEY) || "null") : null;
      if (saved && saved.version === 1 && validStoredDate(saved.savedAt, FAMILY_CHIP_MAX_AGE_DAYS, options.now?.() || Date.now())) {
        chipNumber = cleanFamilyChip(saved.chipNumber);
      } else if (saved && storage) storage.removeItem(FAMILY_CHIP_STORAGE_KEY);
    } catch { chipNumber = ""; }
    function set(value) {
      chipNumber = cleanFamilyChip(value);
      try {
        if (!storage) return chipNumber;
        if (chipNumber) storage.setItem(FAMILY_CHIP_STORAGE_KEY, JSON.stringify({ version: 1, savedAt: new Date(options.now?.() || Date.now()).toISOString(), chipNumber }));
        else storage.removeItem(FAMILY_CHIP_STORAGE_KEY);
      } catch { /* stockage indisponible : la puce reste valable pour cette page */ }
      return chipNumber;
    }
    return { get: () => chipNumber, set, clear: () => set("") };
  }

  // Paniers enregistrés avant la vérification commune : la puce rangée sur une ligne Animoco en est retirée et
  // devient la puce du panier (si aucune n'est déjà enregistrée).
  function extractLegacyFamilyChip(items) {
    let chip = "";
    let changed = false;
    const cleaned = items.map((item) => {
      if (item.productId !== "animoco" || !item.options || !("chipNumber" in item.options || "familyEligible" in item.options)) return item;
      changed = true;
      chip ||= cleanFamilyChip(item.options.chipNumber);
      const { chipNumber: _chip, familyEligible: _eligible, ...rest } = item.options;
      const { options: _options, ...line } = item;
      return Object.keys(rest).length ? { ...line, options: rest } : line;
    });
    return { items: cleaned, chip, changed };
  }

  function createCartStore(options = {}) {
    const storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const idFactory = options.idFactory || createLineId;
    const listeners = new Set();
    let items = storage ? parseStoredCart(storage.getItem(STORAGE_KEY), options.now?.() || Date.now()) : [];
    if (storage && !items.length && storage.getItem(STORAGE_KEY)) storage.removeItem(STORAGE_KEY);
    let legacyFamilyChip = "";
    const legacy = extractLegacyFamilyChip(items);
    if (legacy.changed) {
      items = legacy.items;
      legacyFamilyChip = legacy.chip;
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, updatedAt: new Date(options.now?.() || Date.now()).toISOString(), items }));
    }

    function snapshot() {
      return items.map((item) => ({ ...item, ...(item.options ? { options: safeOptionValue(item.options) } : {}) }));
    }

    function persist() {
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, updatedAt: new Date(options.now?.() || Date.now()).toISOString(), items }));
      const state = snapshot();
      listeners.forEach((listener) => listener(state));
      return state;
    }

    function add(input) {
      const sanitized = sanitizeLine({
        lineId: typeof input?.lineId === "string" ? input.lineId : idFactory(),
        productId: input?.productId,
        quantity: input?.quantity === undefined ? 1 : input.quantity,
        options: input?.options,
        gift: input?.gift === true
      });
      if (!sanitized) throw new TypeError("invalid_cart_line");
      const legacyLine = extractLegacyFamilyChip([sanitized]);
      if (legacyLine.chip) legacyFamilyChip ||= legacyLine.chip;
      items.push(legacyLine.items[0]);
      return persist();
    }

    function updateQuantity(lineId, quantity) {
      if (!validQuantity(quantity)) throw new RangeError("invalid_quantity");
      const index = items.findIndex((item) => item.lineId === lineId);
      if (index < 0) return snapshot();
      items[index] = { ...items[index], quantity };
      return persist();
    }

    function remove(lineId) {
      items = items.filter((item) => item.lineId !== lineId);
      return persist();
    }

    function clear() {
      items = [];
      return persist();
    }

    function syncFromStorage() {
      items = storage ? parseStoredCart(storage.getItem(STORAGE_KEY), options.now?.() || Date.now()) : [];
      const state = snapshot();
      listeners.forEach((listener) => listener(state));
      return state;
    }

    return {
      add,
      clear,
      count: () => items.reduce((sum, item) => sum + item.quantity, 0),
      getItems: snapshot,
      remove,
      syncFromStorage,
      takeLegacyFamilyChip() { const chip = legacyFamilyChip; legacyFamilyChip = ""; return chip; },
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      updateQuantity
    };
  }

  function sanitizeCustomer(value) {
    const customer = {};
    for (const field of CUSTOMER_FIELDS) {
      customer[field] = typeof value?.[field] === "string" ? value[field].slice(0, 300) : "";
    }
    return customer;
  }

  // Lot A (K3) : les coordonnées restent en mémoire le temps de la page, sans enregistrement dans le navigateur. Les
  // coordonnées enregistrées par l'ancienne option « Enregistrer mes coordonnées » (v1 et v2) sont effacées ; le panier
  // et la puce Famille ne sont pas touchés.
  function createCustomerStore(options = {}) {
    const storage = options.storage || (typeof localStorage !== "undefined" ? localStorage : null);
    try {
      if (storage) { storage.removeItem(LEGACY_CUSTOMER_STORAGE_KEY); storage.removeItem(CUSTOMER_STORAGE_KEY); }
    } catch { /* stockage indisponible : rien à effacer */ }
    let customer = sanitizeCustomer({});
    return {
      get: () => ({ ...customer }),
      setField(field, value) {
        if (!CUSTOMER_FIELDS.includes(field)) return { ...customer };
        customer = { ...customer, [field]: typeof value === "string" ? value.slice(0, 300) : "" };
        return { ...customer };
      },
      replace(value) { customer = sanitizeCustomer(value); return { ...customer }; }
    };
  }

  function requiredCustomerFields(shippingMode) {
    const identity = ["firstName", "lastName", "email", "phone"];
    return shippingMode === "pickup"
      ? identity
      : [...identity, "address", "postalCode", "city", "country"];
  }

  function quoteItem(item) {
    const clean = sanitizeLine(item);
    if (!clean) return null;
    return {
      productId: clean.productId,
      quantity: clean.quantity,
      ...(clean.options ? { options: clean.options } : {})
    };
  }

  // Phase 5 (FAM-06) : un seul champ, une seule preuve. Une saisie avec des lettres est un code Famille
  // (DYN-XXXX-XXXX), sinon un numéro de puce ; le serveur refuse les deux à la fois.
  function familyProofPayload(value) {
    const proof = cleanFamilyChip(value);
    if (!proof) return {};
    return /[a-z]/i.test(proof) ? { familyCode: proof } : { familyChipNumber: proof };
  }

  // Livraison locale : le mode n'est envoyé au devis qu'une fois la commune choisie (les frais en dépendent).
  function quotableShipping(shipping) {
    if (!shipping || typeof shipping.mode !== "string") return null;
    if (shipping.mode === "local-delivery" && !shipping.inseeCode) return null;
    return shipping;
  }

  function buildQuotePayload(items, shipping, familyChipNumber = "") {
    const payload = { items: items.map(quoteItem).filter(Boolean) };
    if (quotableShipping(shipping)) payload.shipping = safeOptionValue(shipping);
    return { ...payload, ...familyProofPayload(familyChipNumber) };
  }

  // Adresse de livraison différente (livraison locale seulement) : jointe à la commande, jamais au devis.
  function deliveryAddressPayload(shipping, delivery) {
    if (!shipping || shipping.mode !== "local-delivery" || !delivery) return null;
    const clean = (value) => String(value == null ? "" : value).trim();
    const address = { address: clean(delivery.address), postalCode: clean(delivery.postalCode), city: clean(delivery.city), country: "FR" };
    if (clean(delivery.addressExtra)) address.addressExtra = clean(delivery.addressExtra);
    return address;
  }

  function buildCheckoutPayload(items, shipping, customer, checkoutAttemptId, familyChipNumber = "", deliveryAddress = null) {
    const payload = buildQuotePayload(items, shipping, familyChipNumber);
    const different = deliveryAddressPayload(shipping, deliveryAddress);
    if (different && payload.shipping) payload.shipping = { ...payload.shipping, address: different };
    payload.customer = sanitizeCustomer(customer);
    payload.checkoutAttemptId = checkoutAttemptId;
    payload.legalAcceptance = { version: SHOP_LEGAL_CURRENT_VERSION, accepted: true };
    if (items.some((item) => /^red-dingo:/i.test(item.productId))) payload.engravingConfirmed = true;
    return payload;
  }

  async function requestCheckout(payload, options = {}) {
    const response = await (options.fetch || fetch)(options.url || "/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    let result;
    try { result = await response.json(); } catch { result = { error: "invalid_server_response" }; }
    if (!response.ok && !result.error) result.error = "checkout_unavailable";
    return result;
  }

  function money(cents) {
    return Number.isInteger(cents)
      ? new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100)
      : "—";
  }

  function quoteStatusMessage(result) {
    const code = result?.error || result?.quote?.shippingStatus;
    if (code === "shipping_unavailable") {
      return "Pour cette commande, seul le retrait à l’élevage est proposé.";
    }
    if (code === "family_verification_unavailable") {
      return "Le service de vérification de l’Avantage Famille est momentanément indisponible. Réessayez dans quelques instants, ou retirez le numéro de puce ou le code Famille pour commander sans l’Avantage Famille.";
    }
    if (code === "invalid_chip") return "Le numéro de puce Famille Dynastie saisi est invalide. Corrigez-le ou retirez-le pour continuer.";
    if (code === "invalid_family_code") return "Le code Famille Dynastie saisi est invalide. Corrigez-le ou retirez-le pour continuer.";
    if (code === "multiple_family_chips") return "Un seul numéro de puce Famille Dynastie peut être utilisé par panier.";
    if (code === "family_proof_conflict") return "Utilisez soit le code Famille, soit le numéro de puce, pas les deux.";
    if (code === "shipping_country_mismatch") {
      return "Le pays de l’adresse ne correspond pas au mode de livraison choisi. Vérifiez le pays ou choisissez le mode de livraison correspondant.";
    }
    if (code === "shipping_weight_missing") return "Le poids nécessaire au calcul de livraison est indisponible.";
    if (code === "invalid_relay_point") return "Choisissez un Point Relais ou Locker valide.";
    if (code === "invalid_home_address") return "Complétez l’adresse de livraison à domicile.";
    if (code === "unsupported_shipping_country") return "Ce pays n’est pas desservi pour ce mode de livraison.";
    if (code === "out_of_stock") return "Un produit de votre panier n’est plus disponible dans la quantité demandée. Réduisez la quantité ou retirez-le du panier.";
    if (code === "product_not_purchasable") return "Un produit de votre panier n’est plus en vente. Retirez-le du panier pour continuer.";
    if (code === "catalogue_unavailable") return "Les nouveaux produits sont momentanément indisponibles. Réessayez dans quelques instants ou retirez-les du panier.";
    if (code === "price_changed") return "Le prix d’un produit ou une offre a changé. Vérifiez votre panier avant de continuer.";
    if (code === "pricing_unavailable") return "Le calcul des offres et des remises est momentanément indisponible. Réessayez dans quelques instants.";
    // Phase 4 : commande Red Dingo séparée (CGV 5.6) et moment du retrait (CGV 7.5).
    if (code === "red_dingo_separate_order") return "Les médailles Red Dingo se commandent séparément des autres articles. Retirez-les du panier pour commander les autres articles, puis passez une seconde commande pour les médailles.";
    if (code === "pickup_timing_required" || code === "invalid_pickup_timing") return "Indiquez quand vous souhaitez retirer vos achats.";
    // Chantier 5 : livraison locale.
    if (code === "delivery_changed") return "Les conditions de livraison ont changé (date, tournée ou frais). Le nouveau montant est affiché : vérifiez-le avant de payer.";
    if (code === "delivery_address_mismatch") return "L’adresse de livraison doit se trouver dans la commune choisie. Vérifiez le code postal et la ville.";
    if (code === "local_delivery_unavailable") return "La livraison locale n’est pas possible pour ce panier. Vous pouvez choisir le retrait gratuit à l’élevage.";
    if (code === "local_delivery_commune_required") return "Choisissez votre commune pour la livraison locale.";
    if (result?.error) return "Le devis n’a pas pu être calculé. Vérifiez votre panier puis réessayez.";
    return "";
  }

  async function requestQuote(items, shipping, options = {}) {
    const fetchImpl = options.fetch || fetch;
    const response = await fetchImpl(options.url || "/api/cart-quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildQuotePayload(items, shipping, options.familyChipNumber))
    });
    let result;
    try { result = await response.json(); } catch { result = { error: "invalid_server_response" }; }
    if (!response.ok && !result.error) result.error = "quote_unavailable";
    return result;
  }

  function optionRows(options, prefix = "") {
    const rows = [];
    for (const [key, value] of Object.entries(options || {})) {
      if (value === "" || value === null || value === undefined || (Array.isArray(value) && !value.length)) continue;
      const label = `${prefix}${key}`;
      if (Array.isArray(value)) rows.push([label, value.join(" · ")]);
      else if (typeof value === "object") rows.push(...optionRows(value, `${label} `));
      else rows.push([label, String(value)]);
    }
    return rows;
  }

  function humanizeOption(key) {
    const labels = {
      size: "Taille", colour: "Couleur", color: "Couleur", frontLines: "Gravure face principale",
      backLines: "Gravure seconde face", recto: "Gravure face principale", verso: "Gravure seconde face", reference: "Référence",
      sku: "Référence fabricant", dimension: "Dimensions", font: "Police"
    };
    return labels[key] || key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
  }

  // Libellés d'affichage d'une médaille (couleur en français, nom de chaque face) : fournis par le devis du serveur,
  // jamais affichés comme des options à part. Tant qu'ils manquent, les noms neutres restent.
  const DISPLAY_KEYS = ["colourLabel", "frontLabel", "backLabel"];

  function displayOptionRows(item, serverOptions) {
    if (item?.productId === "animoco") return [];
    const labels = serverOptions || {};
    const faces = { frontLines: labels.frontLabel, recto: labels.frontLabel, backLines: labels.backLabel, verso: labels.backLabel };
    const options = { ...item?.options };
    DISPLAY_KEYS.forEach((key) => delete options[key]);
    Object.keys(faces).forEach((key) => {
      if (!Array.isArray(options[key])) return;
      // Une ligne vide voulue reste visible ; une face entièrement vide n'est pas affichée.
      options[key] = options[key].some((line) => String(line).trim()) ? options[key].map((line) => (String(line).trim() ? line : "[ligne vide]")) : [];
    });
    return optionRows(options).map(([key, value]) => [
      faces[key] || humanizeOption(key),
      (key === "colour" || key === "color") && labels.colourLabel ? labels.colourLabel : value
    ]);
  }

  // Phase 4 : l'envoi Animoco est réservé à la France ; Red Dingo livre les 27 pays de l'UE choisis dans le formulaire.
  function countryForShippingMode(mode) {
    return mode === "animoco-light-fr" ? "FR" : null;
  }

  function shippingModesForCountry(modes, country) {
    return country && country !== "FR" ? modes.filter((mode) => mode !== "animoco-light-fr") : [...modes];
  }

  // Moment du retrait (CGV 7.5), libellés de la feuille de route V1.2.4.
  // Lot A5 : le rendez-vous de retrait est fixé avec le client après la commande (pas de formulaire de visite).
  const PICKUP_APPOINTMENT_NOTE = "La date de retrait sera convenue avec vous après votre commande, en fonction de vos disponibilités.";
  const PICKUP_TIMING_QUESTION = "Quand souhaitez-vous retirer vos achats ?";
  const PICKUP_TIMING_LABELS = Object.freeze({
    "puppy-departure": "Lors du départ de mon chiot",
    appointment: "À une autre date, sur rendez-vous"
  });

  function element(document, tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Miniature et lien vers la fiche, fournis par le devis du serveur (affichage seulement). Seuls les chemins internes à la
  // Boutique sont acceptés ; sans photo, un cadre de secours avec l'initiale du produit.
  function internalPath(value) {
    return typeof value === "string" && /^\/(?!\/)[^\s"'<>\\]*$/.test(value) ? value : null;
  }

  function lineDisplayOf(serverLine) {
    if (!serverLine) return null;
    const url = internalPath(serverLine.photo && serverLine.photo.url);
    return {
      photo: url ? { url, altText: typeof serverLine.photo.altText === "string" ? serverLine.photo.altText : "" } : null,
      href: internalPath(serverLine.href)
    };
  }

  function lineThumbnail(document, display, name) {
    const frame = element(document, display && display.href ? "a" : "span", "cart-line__thumb");
    if (display && display.href) {
      frame.href = display.href;
      frame.tabIndex = -1;
      frame.setAttribute("aria-hidden", "true");
    }
    if (display && display.photo) {
      const image = element(document, "img");
      image.src = display.photo.url;
      image.alt = "";
      image.width = 80;
      image.height = 80;
      image.loading = "lazy";
      image.decoding = "async";
      frame.append(image);
    } else {
      frame.classList.add("cart-line__thumb--empty");
      frame.append(element(document, "span", "", (String(name || "").trim().charAt(0) || "·").toUpperCase()));
    }
    return frame;
  }

  // Nom de repli tant que le devis n'a pas donné le nom du produit (devis en cours ou refusé).
  function fallbackLineName(productId) {
    if (/^red-dingo:/i.test(productId)) return "Médaille Red Dingo gravée";
    if (productId === "animoco") return "Médaille connectée Animoco";
    return "Article du panier";
  }

  function updateCounters(document, count) {
    document.querySelectorAll("[data-cart-count]").forEach((node) => {
      node.textContent = String(count);
      node.hidden = count === 0;
      node.setAttribute("aria-label", `${count} article${count > 1 ? "s" : ""} dans le panier`);
    });
  }

  // Phase 4 : une commande Red Dingo ne contient que des médailles Red Dingo, livrées par le fabricant (CGV 7.3).
  // Médailles gravées : le délai de 15 jours ouvrés (CGV 7.3) ne vaut que pour la France, et le dit tant que le pays est inconnu.
  function redDingoDelayLine(country) {
    if (country && country !== "FR") return "Médailles gravées : transmission à Red Dingo sous 24 h ouvrées, puis fabrication et expédition par Red Dingo sous 7 à 10 jours ouvrés (indicatif). Livraison comprise.";
    const scope = country ? "" : "pour la France, ";
    return `Médailles gravées Red Dingo : ${scope}livraison gratuite sous 15 jours ouvrés à compter de la validation du paiement, par courrier postal sans suivi.`;
  }

  function deliveryDelayLines({ hasRedDingo, hasOther, mode, localDate, country }) {
    const result = [];
    if (hasRedDingo && mode === "red-dingo-free") result.push(redDingoDelayLine(country));
    if (hasOther && mode === "local-delivery" && localDate) result.push(`Livraison prévue le ${localDate}, selon la tournée choisie. Je vous contacte en cas d’imprévu.`);
    if (hasOther && mode === "animoco-light-fr") result.push("Préparation et expédition sous 48 h ouvrées, puis La Poste Lettre verte suivie : 3 à 5 jours ouvrés (indicatif).");
    return result;
  }

  function mountCartPage(root, options = {}) {
    const document = root.document;
    const container = document.querySelector("[data-cart-page]");
    if (!container) return null;
    const store = options.store || createCartStore();
    const customerStore = options.customerStore || createCustomerStore();
    const linesNode = container.querySelector("[data-cart-lines]");
    const emptyNode = container.querySelector("[data-cart-empty]");
    const modesNode = container.querySelector("[data-shipping-modes]");
    const statusNode = container.querySelector("[data-cart-status]");
    const subtotalNode = container.querySelector("[data-cart-subtotal]");
    const shippingNode = container.querySelector("[data-cart-shipping]");
    const totalNode = container.querySelector("[data-cart-total]");
    const discountsNode = container.querySelector("[data-cart-discounts]");
    const savingsNode = container.querySelector("[data-cart-savings]");
    const offersNode = container.querySelector("[data-cart-offers]");
    const customerForm = container.querySelector("[data-customer-form]");
    const checkoutButton = container.querySelector("[data-checkout-button]");
    const checkoutStatus = container.querySelector("[data-checkout-status]");
    const legalCheckbox = container.querySelector("[data-legal-acceptance]");
    const engravingWrap = container.querySelector("[data-engraving-confirmation-wrap]");
    const engravingCheckbox = container.querySelector("[data-engraving-confirmation]");
    const familyStore = options.familyStore || createFamilyChipStore({ storage: root.localStorage });
    const legacyChip = store.takeLegacyFamilyChip?.();
    if (legacyChip && !familyStore.get()) familyStore.set(legacyChip);
    const familyInput = container.querySelector("[data-family-chip]");
    const familyVerify = container.querySelector("[data-family-chip-verify]");
    const familyRemove = container.querySelector("[data-family-chip-remove]");
    const familyStatus = container.querySelector("[data-family-status]");
    const familyHelp = container.querySelector("[data-family-help]");
    if (familyInput) familyInput.value = familyStore.get();
    const delaysNode = container.querySelector("[data-delivery-delays]");
    const onRequestNotice = container.querySelector("[data-on-request-notice]");
    const countryField = customerForm.querySelector('[name="country"]');
    const knownNames = new Map();
    const knownDisplays = new Map();
    let selectedShipping = null;
    let pickupTiming = "";
    // Chantier 5 : livraison locale (commune choisie, date de tournée, résultats de recherche, idées complémentaires).
    let localCommune = null;
    let localDate = "";
    let localCommunes = null;
    // Commune de l'adresse choisie dans les suggestions (code INSEE géré en arrière-plan), pour la livraison locale.
    let addressCommune = null;
    let complements = null;
    let lastResult = null;
    let requestSequence = 0;
    let checkoutAttempt = null;

    function newAttemptId() {
      if (root.crypto && typeof root.crypto.randomUUID === "function") return root.crypto.randomUUID();
      const bytes = new Uint8Array(16);
      if (root.crypto && typeof root.crypto.getRandomValues === "function") root.crypto.getRandomValues(bytes);
      else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    function attemptFor(payload) {
      const signature = JSON.stringify({ items: payload.items, shipping: payload.shipping, customer: payload.customer, expectedTotalCents: payload.expectedTotalCents });
      if (!checkoutAttempt || checkoutAttempt.signature !== signature) {
        checkoutAttempt = { signature, id: newAttemptId() };
      }
      return checkoutAttempt.id;
    }

    function updateCustomerRequirements() {
      const required = new Set(requiredCustomerFields(selectedShipping?.mode));
      const pickup = selectedShipping?.mode === "pickup";
      // Adresse de facturation affichée quel que soit le mode de remise. Facultative en retrait : un client peut préférer
      // qu'aucune adresse ne figure sur sa facture ; obligatoire pour une livraison.
      customerForm.querySelectorAll("[name]").forEach((field) => { field.required = required.has(field.name); });
      const addressHint = customerForm.querySelector("[data-address-hint]");
      if (addressHint) addressHint.textContent = !selectedShipping
        ? "Adresse de facturation : obligatoire pour une livraison, facultative pour un retrait à l’élevage (si vous préférez qu’aucune adresse ne figure sur votre facture, choisissez le retrait et laissez ces champs vides). En commençant à la saisir, vous pouvez choisir une proposition ; la saisie manuelle fonctionne toujours."
        : pickup
        ? "Adresse de facturation facultative pour un retrait à l’élevage : elle figurera sur votre facture. Si vous préférez qu’aucune adresse n’y figure, laissez ces champs vides. En commençant à la saisir, vous pouvez choisir une proposition ; la saisie manuelle fonctionne toujours (adresse récente, étrangère…)."
        : "Adresse requise pour une livraison. En commençant à la saisir, vous pouvez choisir une proposition : les champs restent modifiables et la saisie manuelle fonctionne toujours (adresse récente, étrangère…).";
      // Livraison locale : l'adresse de facturation sert de livraison, sauf demande d'une autre adresse.
      const local = selectedShipping?.mode === "local-delivery";
      if (deliveryBlock) deliveryBlock.hidden = !local;
      const different = Boolean(local && deliveryToggle?.checked);
      if (deliveryFields) deliveryFields.hidden = !different;
      deliveryFields?.querySelectorAll("input[name]").forEach((field) => { field.required = different && field.name !== "deliveryAddressExtra"; });
    }

    const deliveryBlock = customerForm.querySelector("[data-delivery-different]");
    const deliveryToggle = customerForm.querySelector("[data-delivery-toggle]");
    const deliveryFields = customerForm.querySelector("[data-delivery-fields]");
    const deliveryValue = (name) => customerForm.querySelector(`[name="${name}"]`)?.value || "";
    const deliveryAddress = () => deliveryToggle?.checked ? { address: deliveryValue("deliveryAddress"), addressExtra: deliveryValue("deliveryAddressExtra"), postalCode: deliveryValue("deliveryPostalCode"), city: deliveryValue("deliveryCity") } : null;

    function restoreCustomer() {
      const customer = customerStore.get();
      customerForm.querySelectorAll("[name]").forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(customer, field.name)) field.value = customer[field.name];
      });
      updateCustomerRequirements();
    }

    // Derniers libellés reçus par ligne : le panier les garde pendant un nouveau calcul du devis.
    const knownLabels = new Map();

    function renderLines(items, quote, state = "pending") {
      linesNode.replaceChildren();
      emptyNode.hidden = items.length > 0;
      items.forEach((item, index) => {
        const serverLine = quote?.lines?.[index];
        const card = element(document, "article", "cart-line");
        card.dataset.lineId = item.lineId;
        const info = element(document, "div", "cart-line__info");
        if (serverLine?.name) knownNames.set(item.productId, serverLine.displayName || serverLine.name);
        const lineName = serverLine?.displayName || serverLine?.name || knownNames.get(item.productId) || fallbackLineName(item.productId);
        const fresh = lineDisplayOf(serverLine);
        if (fresh) knownDisplays.set(item.productId, fresh);
        const display = fresh || knownDisplays.get(item.productId) || null;
        const title = element(document, "h2", "cart-line__title");
        if (display && display.href) {
          const link = element(document, "a", "cart-line__link", lineName);
          link.href = display.href;
          title.append(link);
        } else title.textContent = lineName;
        info.append(title);
        const optionsList = element(document, "dl", "cart-line__options");
        const labelsKey = `${item.lineId}|${item.options?.colour}|${item.options?.size}`;
        if (serverLine?.options?.colourLabel) knownLabels.set(labelsKey, serverLine.options);
        displayOptionRows(item, serverLine?.options || knownLabels.get(labelsKey)).forEach(([label, value]) => {
          optionsList.append(element(document, "dt", "", label), element(document, "dd", "", value));
        });
        if (optionsList.children.length) info.append(optionsList);
        if (serverLine?.onRequest) info.append(element(document, "p", "on-request-line", "Produit sur commande"));
        if (/^red-dingo:/i.test(item.productId)) info.append(element(document, "p", "engraving-warning", "Produit personnalisé : pas de droit de rétractation. Vérifiez le texte de gravure, il sera reproduit exactement."));
        const controls = element(document, "div", "cart-line__controls");
        const quantityLabel = element(document, "label", "cart-quantity", "Quantité");
        const quantity = element(document, "input");
        quantity.type = "number";
        quantity.min = "1";
        quantity.max = String(MAX_QUANTITY);
        quantity.step = "1";
        quantity.value = String(item.quantity);
        quantity.dataset.quantity = item.lineId;
        quantityLabel.append(quantity);
        const remove = element(document, "button", "cart-remove", "Retirer");
        remove.type = "button";
        remove.dataset.remove = item.lineId;
        remove.setAttribute("aria-label", `Retirer ${lineName} du panier`);
        controls.append(quantityLabel, remove);
        const price = element(document, "div", "cart-line__price");
        price.append(element(document, "span", "cart-line__unit", serverLine ? `${money(serverLine.unitPriceCents)} l’unité` : (state === "failed" ? "Prix non calculé" : "Prix en cours de calcul")));
        price.append(element(document, "strong", "", serverLine ? money(serverLine.subtotalCents) : "—"));
        const product = element(document, "div", "cart-line__product");
        product.append(lineThumbnail(document, display, lineName), info);
        card.append(product, controls, price);
        linesNode.append(card);
      });
    }

    // Phase 4 : le moment du retrait accompagne le mode « retrait » ; il est conservé d'un devis à l'autre.
    function shippingSelection(mode) {
      if (mode === "local-delivery") return { mode, ...(localCommune ? { inseeCode: localCommune.inseeCode } : {}), ...(localCommune && localDate ? { date: localDate } : {}) };
      return mode === "pickup" && pickupTiming ? { mode, pickupTiming } : { mode };
    }

    const longDay = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
    const cutoffText = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso));

    // OM reste la seule source des communes desservies : on lui demande si la commune (code INSEE) l'est.
    async function servedCommuneFor(commune) {
      try {
        const data = await postAction({ action: "delivery-communes", query: commune.postalCode });
        return data.enabled ? (data.communes || []).find((item) => item.inseeCode === commune.inseeCode) || null : null;
      } catch { return null; }
    }
    // Commune connue (adresse ou suggestion de commune) : desservie, les dates s'affichent sans nouvelle recherche ;
    // sinon l'explication habituelle est donnée et le retrait gratuit reste possible.
    const localDeliveryOffered = () => (lastResult?.quote?.availableShippingModes || lastResult?.availableModes || []).includes("local-delivery");
    async function adoptCommune(commune, { onlyIfServed = false } = {}) {
      const served = await servedCommuneFor(commune);
      if (onlyIfServed && !served && selectedShipping?.mode !== "local-delivery") return;
      localCommune = served;
      localCommunes = served ? null : [];
      localDate = "";
      selectedShipping = shippingSelection("local-delivery");
      refresh();
    }

    async function postAction(body) {
      const response = await (options.fetch || root.fetch || fetch)("/api/cart-quote", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({ error: "invalid" }));
      if (!response.ok || data.error) throw new Error(data.error || "unavailable");
      return data;
    }

    async function loadComplements() {
      if (complements !== null) return;
      complements = [];
      try {
        const response = await (options.fetch || root.fetch || fetch)("/api/catalogue-produits?vue=complements", { cache: "no-store" });
        const data = await response.json();
        complements = Array.isArray(data.products) ? data.products : [];
      } catch { complements = []; }
      if (lastResult) renderModes(lastResult);
    }

    // Seuil de gratuité : montant restant (calculé par le Manager) et, au plus, trois idées d'articles livrables.
    function thresholdNode(local) {
      if (!local || !Number.isInteger(local.thresholdCents) || local.thresholdCents <= 0) return null;
      const box = element(document, "div", "local-threshold");
      // Panier mixte : aucune promesse de gratuité tant que des articles ne sont pas livrables ; rien n'est retiré.
      if (local.ineligibleProductIds && local.ineligibleProductIds.length) {
        const names = local.ineligibleProductIds.map((id) => knownNames.get(id) || fallbackLineName(id));
        box.append(element(document, "p", "", `La livraison locale n’est pas proposée pour : ${names.join(", ")}. Le retrait gratuit à l’élevage reste possible pour toute la commande, ou vous pouvez passer deux commandes séparées.`));
        return box;
      }
      if (local.missingCents > 0) {
        box.append(element(document, "p", "", `Plus que ${money(local.missingCents)} d’articles livrables pour bénéficier de la livraison gratuite${Number.isInteger(local.feeCents) && local.feeCents > 0 ? ` (sinon ${money(local.feeCents)} de frais)` : ""}.`));
        if (complements === null) loadComplements();
        const inCart = new Set(store.getItems().map((item) => item.productId));
        const ideas = (complements || []).filter((product) => !inCart.has(product.id)).slice(0, 3);
        if (ideas.length) {
          const list = element(document, "div", "local-ideas");
          list.append(element(document, "span", "", "Quelques idées :"));
          ideas.forEach((product) => {
            const button = element(document, "button", "", `Ajouter : ${product.name} (${money(product.publicPriceCents)})`);
            button.type = "button";
            button.dataset.addComplement = product.id;
            list.append(button);
          });
          box.append(list);
        }
      } else box.append(element(document, "p", "", "Livraison gratuite pour ce panier."));
      return box;
    }

    function localDeliveryPanel(quote) {
      const local = quote?.localDelivery;
      const panel = element(document, "div", "local-delivery-panel");
      if (localCommune) {
        const row = element(document, "p", "local-commune");
        row.append(element(document, "span", "", `Commune : ${localCommune.name} (${localCommune.postalCode})`));
        const change = element(document, "button", "link-button", "Changer");
        change.type = "button";
        change.dataset.localChange = "";
        row.append(" ", change);
        panel.append(row);
      } else {
        const search = element(document, "div", "local-search");
        const label = element(document, "label", "", "Votre commune ou code postal");
        const input = element(document, "input");
        input.type = "search";
        input.dataset.localQuery = "";
        input.maxLength = 60;
        input.autocomplete = "address-level2";
        label.append(input);
        if (root.OrkhanAddress) root.OrkhanAddress.attachSuggestions(input, { minChars: 2, fetchItems: root.OrkhanAddress.fetchCommuneSuggestions, onPick: (item) => adoptCommune(item), messages: { empty: "Aucune commune trouvée : utilisez « Rechercher » ou le retrait gratuit à l’élevage.", unavailable: "Suggestions indisponibles : utilisez « Rechercher » après avoir saisi votre commune." } });
        const button = element(document, "button", "", "Rechercher");
        button.type = "button";
        button.dataset.localSearch = "";
        search.append(label, button);
        panel.append(search);
        if (Array.isArray(localCommunes)) {
          if (!localCommunes.length) panel.append(element(document, "p", "local-warning", "Cette commune n’est pas desservie pour le moment. Le retrait gratuit à l’élevage reste possible."));
          localCommunes.forEach((commune) => {
            const choice = element(document, "label", "shipping-choice");
            const radio = element(document, "input");
            radio.type = "radio";
            radio.name = "local-commune";
            radio.value = commune.inseeCode;
            choice.append(radio, element(document, "span", "", `${commune.name} (${commune.postalCode}) – ${commune.tours.join(", ")}`));
            panel.append(choice);
          });
        }
      }
      if (local && localCommune) {
        if (local.status === "INELIGIBLE") {
          const names = local.ineligibleProductIds.map((id) => knownNames.get(id) || fallbackLineName(id));
          panel.append(element(document, "p", "local-warning", `Ces articles ne sont pas proposés en livraison locale : ${names.join(", ")}. Vous pouvez choisir le retrait gratuit à l’élevage pour toute la commande, ou passer deux commandes séparées (les articles livrables d’un côté, les autres en retrait). Rien n’est retiré de votre panier.`));
        } else if (local.status === "UNKNOWN_COMMUNE") {
          panel.append(element(document, "p", "local-warning", "Cette commune n’est plus desservie. Le retrait gratuit à l’élevage reste possible."));
        } else if (local.status === "NO_DATE") {
          panel.append(element(document, "p", "local-warning", "Aucune tournée des quatre prochaines semaines ne permet de livrer l’ensemble de ce panier (disponibilité des articles, places ou heures limites). Le retrait gratuit à l’élevage reste possible ; vous pouvez aussi me contacter."));
        } else if (local.status === "OK" && local.dates.length) {
          const label = element(document, "label", "local-date", "Date de livraison");
          const select = element(document, "select");
          select.dataset.localDate = "";
          local.dates.forEach((item) => {
            const option = element(document, "option", "", `${longDay(item.date)} – ${item.tourName}`);
            option.value = item.date;
            option.selected = item.date === local.date;
            select.append(option);
          });
          label.append(select);
          panel.append(label);
          const chosen = local.dates.find((item) => item.date === local.date);
          panel.append(element(document, "p", "local-note", `Première date possible pour l’ensemble de vos articles.${chosen?.cutoffAt ? ` Commande à valider avant le ${cutoffText(chosen.cutoffAt)}.` : ""}`));
        }
      }
      const threshold = thresholdNode(local);
      if (threshold) panel.append(threshold);
      return panel;
    }

    function pickupTimingFieldset() {
      const fieldset = element(document, "fieldset", "pickup-timing");
      fieldset.append(element(document, "legend", "", PICKUP_TIMING_QUESTION));
      for (const [value, text] of Object.entries(PICKUP_TIMING_LABELS)) {
        const label = element(document, "label", "shipping-choice");
        const input = element(document, "input");
        input.type = "radio";
        input.name = "pickup-timing";
        input.value = value;
        input.checked = pickupTiming === value;
        label.append(input, element(document, "span", "", text));
        fieldset.append(label);
      }
      const note = element(document, "p", "pickup-note", PICKUP_APPOINTMENT_NOTE);
      note.dataset.pickupNote = "";
      note.hidden = pickupTiming !== "appointment";
      fieldset.append(note);
      return fieldset;
    }

    function renderModes(result) {
      const quote = result?.quote;
      const modes = shippingModesForCountry(quote?.availableShippingModes || result?.availableModes || [], countryField?.value);
      modesNode.replaceChildren();
      if (!modes.length) modesNode.append(element(document, "p", "shipping-empty", EMPTY_SHIPPING_MESSAGE));
      for (const mode of modes) {
        const label = element(document, "label", "shipping-choice");
        const input = element(document, "input");
        input.type = "radio";
        input.name = "shipping-mode";
        input.value = mode;
        input.checked = selectedShipping?.mode === mode;
        const copy = element(document, "span", "");
        copy.append(element(document, "strong", "", MODE_LABELS[mode] || mode));
        if (quote?.shipping?.mode === mode) copy.append(element(document, "small", "", quote.shipping.priceCents === 0 && mode === "local-delivery" ? "Gratuite" : money(quote.shipping.priceCents)));
        else if (mode === "local-delivery") copy.append(element(document, "small", "", "Date et frais selon votre commune"));
        label.append(input, copy);
        modesNode.append(label);
      }
      if (selectedShipping && !modes.includes(selectedShipping.mode)) selectedShipping = null;
      if (selectedShipping?.mode === "pickup") modesNode.append(pickupTimingFieldset());
      if (selectedShipping?.mode === "local-delivery") modesNode.append(localDeliveryPanel(quote));
      else if (modes.includes("local-delivery")) {
        const threshold = thresholdNode(quote?.localDelivery);
        if (threshold) modesNode.append(threshold);
      }
      // Lot A (K1) : un seul mode possible est présélectionné ; le devis est alors redemandé avec ce mode pour afficher
      // le total sans clic. Le serveur recalcule et valide comme pour un choix manuel.
      let autoSelected = false;
      if (!selectedShipping && modes.length === 1) {
        selectedShipping = shippingSelection(modes[0]);
        modesNode.querySelector('input[name="shipping-mode"]').checked = true;
        if (selectedShipping.mode === "pickup") modesNode.append(pickupTimingFieldset());
        const expectedCountry = countryForShippingMode(modes[0]);
        if (expectedCountry && countryField) {
          countryField.value = expectedCountry;
          customerStore.setField("country", expectedCountry);
        }
        autoSelected = true;
      }
      updateCustomerRequirements();
      return autoSelected;
    }

    function trimUnpaidGifts(items, quote) {
      const adjustments = giftAdjustments(items, quote);
      adjustments.forEach(({ lineId, quantity }) => { if (quantity > 0) store.updateQuantity(lineId, quantity); else store.remove(lineId); });
      return adjustments.length > 0;
    }

    function renderResult(items, result) {
      if (trimUnpaidGifts(items, result?.quote)) {
        statusNode.hidden = false;
        statusNode.textContent = "Un cadeau a été retiré du panier : la condition d’achat de l’offre n’est plus remplie.";
        refresh();
        return;
      }
      lastResult = result;
      container.querySelectorAll("[data-wallet-logo]").forEach((node) => { node.hidden = result?.walletPayments !== true; });
      const quote = result?.quote;
      // Livraison locale : la date retenue est celle du Manager ; une date devenue impossible est abandonnée et le devis
      // redemandé (première date compatible), sans jamais annoncer une date que la tournée ne peut tenir.
      if (selectedShipping?.mode === "local-delivery" && localCommune) {
        const local = quote?.localDelivery;
        if (local?.status === "OK" && local.date && local.date !== localDate) { localDate = local.date; selectedShipping = shippingSelection("local-delivery"); }
        else if (local?.status === "NO_DATE" && localDate && local.dates?.length) { localDate = ""; selectedShipping = shippingSelection("local-delivery"); refresh(); return; }
      }
      renderLines(items, quote, "failed");
      const autoSelected = renderModes(result);
      subtotalNode.textContent = money(quote?.subtotalCents);
      renderPricing(quote);
      shippingNode.textContent = quote?.shipping ? money(quote.shipping.priceCents) : "À choisir";
      totalNode.textContent = money(quote?.totalCents);
      if (checkoutButton) checkoutButton.disabled = !quote;
      renderFamilyStatus(result);
      const message = quoteStatusMessage(result);
      statusNode.textContent = message;
      statusNode.hidden = !message;
      statusNode.dataset.kind = result?.error || quote?.shippingStatus || "ok";
      const hasRedDingo = items.some((item) => /^red-dingo:/i.test(item.productId));
      const hasOther = items.some((item) => !/^red-dingo:/i.test(item.productId));
      if (engravingWrap) engravingWrap.hidden = !hasRedDingo;
      container.querySelectorAll("[data-red-dingo-only]").forEach((node) => { node.hidden = !hasRedDingo; });
      // Rappel avant le paiement dès qu'une ligne est « Sur commande » (information fournie par le devis du serveur).
      if (onRequestNotice) onRequestNotice.hidden = !quote?.lines?.some((line) => line.onRequest);
      if (delaysNode) {
        const delays = selectedShipping ? deliveryDelayLines({ hasRedDingo, hasOther, mode: selectedShipping.mode, localDate: quote?.shipping?.date ? longDay(quote.shipping.date) : "", country: countryField?.value || "" }) : [];
        delaysNode.textContent = delays.join(" ");
        if (delaysNode.parentElement) delaysNode.parentElement.hidden = !delays.length;
      }
      if (autoSelected) refresh();
    }

    async function refresh() {
      const items = store.getItems();
      updateCounters(document, store.count());
      container.toggleAttribute("data-empty", !items.length);
      if (checkoutButton) checkoutButton.disabled = true;
      if (!items.length) {
        selectedShipping = null;
        lastResult = null;
        renderLines(items, null);
        modesNode.replaceChildren(element(document, "p", "shipping-empty", EMPTY_SHIPPING_MESSAGE));
        statusNode.hidden = true;
        if (engravingWrap) engravingWrap.hidden = true;
        container.querySelectorAll("[data-red-dingo-only]").forEach((node) => { node.hidden = true; });
        if (onRequestNotice) onRequestNotice.hidden = true;
        subtotalNode.textContent = money(0);
        renderPricing(null);
        shippingNode.textContent = "—";
        totalNode.textContent = money(0);
        return;
      }
      const sequence = ++requestSequence;
      // Les lignes s'affichent tout de suite (jamais « panier vide » avec un compteur non nul) ; les prix suivent le devis.
      renderLines(items, lastResult?.quote?.lines?.length === items.length ? lastResult.quote : null, "pending");
      statusNode.hidden = false;
      statusNode.textContent = "Calcul en cours…";
      try {
        const result = await requestQuote(items, selectedShipping, { ...options, familyChipNumber: familyStore.get() });
        if (sequence === requestSequence) renderResult(items, result);
      } catch {
        if (sequence === requestSequence) renderResult(items, { error: "quote_unavailable" });
      }
    }

    // Étape 2 : remises du devis (une ligne par offre, une ligne Avantage Famille), montant total économisé et
    // progression des offres. Les prix des lignes restent les prix publics.
    function renderPricing(quote) {
      const rows = discountRows(quote);
      if (discountsNode) {
        discountsNode.replaceChildren(...rows.map((row) => {
          const node = element(document, "div", `total-row total-row--discount total-row--${row.kind}`);
          node.append(element(document, "span", "", row.label), element(document, "strong", "", `−${money(row.amountCents)}`));
          return node;
        }));
      }
      if (savingsNode) {
        // Remises ciblées : écart entre le prix de référence (barré en boutique) et le prix payé, en plus des remises du devis.
        const targeted = (quote?.lines || []).reduce((sum, line) => (Number.isInteger(line.referencePriceCents) && line.referencePriceCents > line.unitPriceCents ? sum + (line.referencePriceCents - line.unitPriceCents) * line.quantity : sum), 0);
        const saved = (Number.isInteger(quote?.discountCents) ? quote.discountCents : 0) + targeted;
        savingsNode.hidden = saved <= 0;
        const amount = savingsNode.querySelector("strong");
        if (amount) amount.textContent = money(saved);
      }
      if (offersNode) {
        const messages = offerProgressMessages(quote);
        offersNode.replaceChildren(...messages.map((message) => {
          const node = element(document, "p", `cart-offer${message.complete ? " cart-offer--complete" : ""}`);
          node.append(element(document, "strong", "", message.name), element(document, "span", "", message.text));
          if (message.choices && message.choices.length) {
            const choices = element(document, "div", "cart-gift-choices");
            message.choices.forEach((choice) => {
              const button = element(document, "button", "", `Ajouter : ${choice.name}`);
              button.type = "button";
              button.dataset.addGift = choice.productId;
              choices.append(button);
            });
            node.append(choices);
          }
          return node;
        }));
        offersNode.hidden = !messages.length;
      }
    }

    function renderFamilyStatus(result) {
      if (!familyStatus) return;
      const chip = familyStore.get();
      if (familyRemove) familyRemove.hidden = !chip;
      const rate = familyRateText(result?.quote?.familyDiscountBasisPoints);
      let text = rate ? FAMILY_IDLE_MESSAGE.replace("l’Avantage Famille s’applique", `l’Avantage Famille de ${rate} s’applique`) : FAMILY_IDLE_MESSAGE;
      let kind = "idle";
      if (chip && result?.error === "invalid_chip") { text = "Numéro de puce invalide : saisissez les 15 chiffres, ou retirez-le."; kind = "error"; }
      else if (chip && result?.error === "invalid_family_code") { text = "Code Famille invalide : vérifiez sa saisie (DYN-XXXX-XXXX), ou retirez-le."; kind = "error"; }
      else if (chip && result?.error === "family_proof_conflict") { text = "Utilisez soit le code Famille, soit le numéro de puce, pas les deux."; kind = "error"; }
      else if (chip && result?.error === "family_verification_unavailable") { text = "Vérification momentanément indisponible. Réessayez, ou retirez le numéro pour commander sans l’Avantage Famille."; kind = "error"; }
      else if (chip && result?.quote?.benefits?.dynastieFamily === true) { text = `Famille Dynastie reconnue : Avantage Famille${rate ? ` de ${rate}` : ""} appliqué à votre panier.`; kind = "ok"; }
      else if (chip && result?.quote) { text = familyProofPayload(chip).familyCode ? "Code Famille non reconnu ou expiré : aucune remise Famille n’est appliquée." : "Puce non reconnue : aucune remise Famille n’est appliquée."; kind = "warn"; }
      familyStatus.textContent = text;
      familyStatus.dataset.kind = kind;
      if (familyHelp) familyHelp.hidden = kind !== "error" && kind !== "warn";
    }
    if (familyVerify) familyVerify.addEventListener("click", () => {
      familyStore.set(familyInput ? familyInput.value : "");
      if (familyInput) familyInput.value = familyStore.get();
      refresh();
    });
    if (familyRemove) familyRemove.addEventListener("click", () => {
      familyStore.clear();
      if (familyInput) familyInput.value = "";
      refresh();
    });
    if (familyInput) familyInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); familyVerify?.click(); }
    });

    linesNode.addEventListener("change", (event) => {
      const lineId = event.target.dataset.quantity;
      if (!lineId) return;
      const quantity = Number(event.target.value);
      try { store.updateQuantity(lineId, quantity); } catch { event.target.value = "1"; }
      refresh();
    });
    linesNode.addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove]");
      if (!button) return;
      store.remove(button.dataset.remove);
      refresh();
    });
    modesNode.addEventListener("change", (event) => {
      if (event.target.name === "pickup-timing") {
        // Pas de nouveau devis : le moment du retrait ne change ni le prix ni les modes proposés.
        pickupTiming = event.target.value;
        const appointmentNote = modesNode.querySelector("[data-pickup-note]");
        if (appointmentNote) appointmentNote.hidden = pickupTiming !== "appointment";
        if (selectedShipping?.mode === "pickup") selectedShipping = shippingSelection("pickup");
        checkoutStatus.hidden = true;
        return;
      }
      if (event.target.name === "local-commune") {
        const commune = (localCommunes || []).find((item) => item.inseeCode === event.target.value);
        if (!commune) return;
        localCommune = commune;
        localDate = "";
        // L'adresse de livraison doit être dans cette commune : code postal, ville et pays sont préremplis.
        if (deliveryToggle?.checked) {
          // Autre adresse de livraison : la commune choisie renseigne la livraison, jamais la facturation.
          for (const [field, value] of [["deliveryPostalCode", commune.postalCode], ["deliveryCity", commune.name]]) {
            const input = customerForm.querySelector(`[name="${field}"]`);
            if (input) input.value = value;
          }
        } else for (const [field, value] of [["postalCode", commune.postalCode], ["city", commune.name], ["country", "FR"]]) {
          const input = customerForm.querySelector(`[name="${field}"]`);
          if (input) input.value = value;
          customerStore.setField(field, value);
        }
        selectedShipping = shippingSelection("local-delivery");
        refresh();
        return;
      }
      if (event.target.dataset.localDate !== undefined) {
        localDate = event.target.value;
        selectedShipping = shippingSelection("local-delivery");
        refresh();
        return;
      }
      if (event.target.name !== "shipping-mode") return;
      selectedShipping = shippingSelection(event.target.value);
      if (event.target.value === "local-delivery" && !localCommune && addressCommune) { adoptCommune(addressCommune); return; }
      const expectedCountry = countryForShippingMode(event.target.value);
      if (expectedCountry && countryField) {
        countryField.value = expectedCountry;
        customerStore.setField("country", expectedCountry);
      }
      refresh();
    });
    async function searchCommunes() {
      const input = modesNode.querySelector("[data-local-query]");
      const query = input ? input.value.trim() : "";
      if (query.length < 2) { input?.focus(); return; }
      try {
        const data = await postAction({ action: "delivery-communes", query });
        localCommunes = data.enabled ? data.communes : [];
      } catch { localCommunes = []; }
      if (lastResult) renderModes(lastResult);
      const first = modesNode.querySelector('input[name="local-commune"]');
      if (first) first.focus(); else modesNode.querySelector("[data-local-query]")?.focus();
    }
    modesNode.addEventListener("click", (event) => {
      if (event.target.closest?.("[data-local-search]")) { searchCommunes(); return; }
      if (event.target.closest?.("[data-local-change]")) {
        localCommune = null; localDate = ""; localCommunes = null;
        selectedShipping = shippingSelection("local-delivery");
        refresh();
        return;
      }
      const add = event.target.closest?.("[data-add-complement]");
      if (add) {
        add.disabled = true;
        const existing = store.getItems().find((item) => item.productId === add.dataset.addComplement && !item.gift);
        if (existing) store.updateQuantity(existing.lineId, Math.min(existing.quantity + 1, MAX_QUANTITY));
        else store.add({ productId: add.dataset.addComplement, quantity: 1 });
        refresh();
      }
    });
    modesNode.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target.dataset?.localQuery !== undefined) { event.preventDefault(); searchCommunes(); }
    });
    customerForm.addEventListener("input", (event) => {
      const editsDelivery = ["deliveryAddress", "deliveryPostalCode", "deliveryCity"].includes(event.target.name);
      if (["address", "postalCode", "city", "country"].includes(event.target.name) ? !deliveryToggle?.checked : editsDelivery) addressCommune = null;
      if (event.target.name && !event.target.name.startsWith("delivery")) customerStore.setField(event.target.name, event.target.value);
    });
    if (countryField) countryField.addEventListener("change", () => {
      if (selectedShipping && !shippingModesForCountry([selectedShipping.mode], countryField.value).length) {
        selectedShipping = null;
      }
      refresh();
    });
    customerForm.addEventListener("submit", (event) => event.preventDefault());
    if (checkoutButton) checkoutButton.addEventListener("click", async () => {
      checkoutStatus.hidden = true;
      if (!store.getItems().length || !selectedShipping || !lastResult?.quote?.totalCents) {
        checkoutStatus.textContent = "Complétez le panier et choisissez un mode de livraison disponible.";
        checkoutStatus.hidden = false;
        return;
      }
      if (selectedShipping.mode === "pickup" && !selectedShipping.pickupTiming) {
        checkoutStatus.textContent = quoteStatusMessage({ error: "pickup_timing_required" });
        checkoutStatus.hidden = false;
        modesNode.querySelector('input[name="pickup-timing"]')?.focus();
        return;
      }
      if (!customerForm.checkValidity()) {
        customerForm.reportValidity();
        return;
      }
      if (!legalCheckbox?.checked) { checkoutStatus.textContent = "Veuillez accepter les conditions générales de vente pour continuer."; checkoutStatus.hidden = false; return; }
      if (!engravingWrap?.hidden && !engravingCheckbox?.checked) { checkoutStatus.textContent = "Veuillez confirmer avoir vérifié le texte de gravure de vos médailles Red Dingo."; checkoutStatus.hidden = false; return; }
      if (selectedShipping.mode === "local-delivery" && (!localCommune || lastResult.quote.shipping?.mode !== "local-delivery")) {
        checkoutStatus.textContent = quoteStatusMessage({ error: localCommune ? "local_delivery_unavailable" : "local_delivery_commune_required" });
        checkoutStatus.hidden = false;
        return;
      }
      const basePayload = buildCheckoutPayload(store.getItems(), selectedShipping, customerStore.get(), "", familyStore.get(), deliveryAddress());
      // Chantier 5 : montant confirmé par le client ; s'il a changé côté serveur, le paiement n'est pas préparé. Il entre
      // dans la signature de la tentative : un nouveau montant accepté crée une nouvelle tentative de paiement.
      basePayload.expectedTotalCents = lastResult.quote.totalCents;
      basePayload.checkoutAttemptId = attemptFor(basePayload);
      checkoutButton.disabled = true;
      checkoutStatus.textContent = "Préparation du paiement sécurisé…";
      checkoutStatus.hidden = false;
      try {
        const result = await requestCheckout(basePayload, options);
        if (!result.ok || typeof result.checkoutUrl !== "string") throw new Error(result.error || "checkout_unavailable");
        root.location.assign(result.checkoutUrl);
      } catch (error) {
        if (error.message === "legal_version_outdated") {
          legalCheckbox.checked = false;
          checkoutStatus.innerHTML = 'Les conditions générales de vente ont été mises à jour. Merci de les relire et de les accepter à nouveau. <button type="button" data-reload>Recharger la page</button>';
          checkoutStatus.querySelector("[data-reload]")?.addEventListener("click", () => root.location.reload());
        } else if (["out_of_stock", "product_not_purchasable", "catalogue_unavailable", "price_changed", "unknown_product", "delivery_changed", "delivery_address_mismatch", "local_delivery_unavailable"].includes(error.message)) {
          checkoutStatus.textContent = quoteStatusMessage({ error: error.message }) || "Votre panier a changé. Vérifiez-le avant de continuer.";
          refresh();
        } else if (error.message === "payment_unavailable") {
          // Session de paiement refusée : la commande précédente est abandonnée, un nouvel essai crée une nouvelle tentative.
          checkoutAttempt = null;
          checkoutStatus.textContent = "Le paiement n’a pas pu être préparé ; aucun montant n’a été débité. Réessayez dans quelques instants.";
        } else checkoutStatus.textContent = "Le paiement ne peut pas être préparé pour le moment. Réessayez dans quelques instants.";
        checkoutButton.disabled = false;
      }
    });

    if (offersNode) {
      offersNode.addEventListener("click", (event) => {
        const button = event.target.closest?.("[data-add-gift]");
        if (!button) return;
        button.disabled = true;
        const existing = store.getItems().find((item) => item.productId === button.dataset.addGift && item.gift === true);
        if (existing) store.updateQuantity(existing.lineId, Math.min(existing.quantity + 1, MAX_QUANTITY));
        else store.add({ productId: button.dataset.addGift, quantity: 1, gift: true });
        refresh();
      });
    }

    store.subscribe(() => updateCounters(document, store.count()));
    restoreCustomer();
    if (root.OrkhanAddress) {
      // Facturation : sa commune sert à la livraison tant qu'aucune autre adresse de livraison n'est demandée.
      root.OrkhanAddress.mountAddressField(customerForm, { onPick: (commune) => { if (deliveryToggle?.checked) return; addressCommune = commune; if (!localCommune && localDeliveryOffered()) adoptCommune(commune, { onlyIfServed: true }); } });
      root.OrkhanAddress.mountAddressField(customerForm, { names: { address: "deliveryAddress", postalCode: "deliveryPostalCode", city: "deliveryCity", country: null }, onPick: (commune) => { addressCommune = commune; adoptCommune(commune, { onlyIfServed: true }); } });
    }
    deliveryToggle?.addEventListener("change", () => {
      if (deliveryToggle.checked) {
        // Préremplit la commune déjà choisie pour la livraison ; la rue reste à saisir.
        if (localCommune) { for (const [name, value] of [["deliveryPostalCode", localCommune.postalCode], ["deliveryCity", localCommune.name]]) { const input = customerForm.querySelector(`[name="${name}"]`); if (input && !input.value) input.value = value; } }
        addressCommune = null;
      }
      updateCustomerRequirements();
    });
    if (options.deferInitialQuote) {
      // Retour d'une annulation signée : le devis attend que l'annulation soit traitée (voir initCartPage).
      container.toggleAttribute("data-empty", !store.getItems().length);
      renderLines(store.getItems(), null);
      statusNode.hidden = false;
      statusNode.textContent = "Calcul en cours…";
    } else refresh();
    return { customerStore, refresh, store, getLastResult: () => lastResult };
  }

  // Lot 2, étape 6 : retour de Stripe après annulation du paiement. Le panier est toujours conservé. Si le lien porte une
  // annulation signée (panier avec des produits du catalogue), le serveur demande à Stripe d’expirer la session et ne
  // libère le stock réservé qu’après confirmation. Le message ne dit « annulé » que sur cette confirmation. Le jeton est
  // retiré de l’adresse aussitôt. Un retour sans lien signé (paniers historiques) n’affiche rien, comme avant.
  const CHECKOUT_CANCEL_MESSAGES = {
    pending: "Vérification de l’annulation de votre paiement en cours…",
    cancelled: "Paiement annulé : aucun montant n’a été débité. Votre panier est conservé.",
    payment_received: "Votre paiement a déjà été reçu : cette commande n’est pas annulée. Vous recevrez une confirmation par e-mail ; pour toute question, contactez l’élevage.",
    uncertain: "Nous n’avons pas pu confirmer l’état de votre paiement. Avant tout nouveau paiement, vérifiez vos e-mails et votre relevé bancaire, ou contactez l’élevage. Votre panier est conservé."
  };

  function checkoutCancelOutcome(outcome) {
    return outcome === "cancelled" || outcome === "payment_received" ? outcome : "uncertain";
  }

  function checkoutCancelMessage(outcome) {
    return CHECKOUT_CANCEL_MESSAGES[checkoutCancelOutcome(outcome)];
  }

  async function handleCheckoutCancel(root) {
    const location = root.location;
    if (!location || typeof URLSearchParams !== "function") return null;
    const params = new URLSearchParams(location.search || "");
    if (params.get("payment") !== "cancelled") return null;
    const order = params.get("order");
    const cancel = params.get("cancel");
    if (!order || !cancel || typeof root.fetch !== "function") return null;
    try { root.history?.replaceState(null, "", `${location.pathname}?payment=cancelled`); } catch { /* adresse inchangée */ }
    const status = root.document.querySelector("[data-checkout-status]");
    const show = (text) => { if (status) { status.textContent = text; status.hidden = false; } };
    show(CHECKOUT_CANCEL_MESSAGES.pending);
    let outcome = "uncertain";
    try {
      const response = await root.fetch("/api/checkout-cancel", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order, cancel })
      });
      const body = await response.json();
      if (response.ok && body?.ok === true) outcome = checkoutCancelOutcome(body.outcome);
    } catch { outcome = "uncertain"; }
    show(checkoutCancelMessage(outcome));
    return outcome;
  }

  // Lot 2, correctif A1 : au retour d'une annulation signée, le stock réservé n'est libéré par le serveur qu'au terme de
  // l'annulation. Un devis demandé avant serait calculé sur un stock encore réservé et afficherait à tort « plus
  // disponible ». Le premier devis attend donc la fin de l'annulation, quelle qu'en soit l'issue.
  function hasSignedCheckoutCancel(root) {
    const location = root.location;
    if (!location || typeof URLSearchParams !== "function" || typeof root.fetch !== "function") return false;
    const params = new URLSearchParams(location.search || "");
    return params.get("payment") === "cancelled" && Boolean(params.get("order")) && Boolean(params.get("cancel"));
  }

  async function initCartPage(root, { store, mount = mountCartPage, cancel = handleCheckoutCancel } = {}) {
    const deferInitialQuote = hasSignedCheckoutCancel(root);
    const page = mount(root, { store, deferInitialQuote });
    let outcome = null;
    try {
      outcome = await cancel(root);
    } finally {
      if (deferInitialQuote) await page.refresh();
    }
    return outcome;
  }

  // Lien « Renouveler ma commande » reçu d'Orkhan Nutrition : ouvre le panier avec l'article (référence du catalogue,
  // même format que le Manager). La quantité reste dans la limite commerciale d'une ligne (MAX_QUANTITY, identique au devis
  // serveur). Aucun prix dans le lien : le devis calcule prix, stock, promotions, Avantage Famille et livraison à la
  // commande. Le panier existant n'est jamais modifié : article déjà présent = rien n'est ajouté ; médailles Red Dingo =
  // rien n'est ajouté (commande séparée). Jamais de commande automatique.
  const RENEWAL_REFERENCE = /^[a-z0-9]+([-:][a-z0-9]+)*$/;
  function applyRenewalLink(root, store) {
    const search = root && root.location && root.location.search;
    if (!search) return "none";
    const params = new URLSearchParams(search);
    const reference = (params.get("renouveler") || "").trim();
    if (!reference) return "none";
    if (root.history && typeof root.history.replaceState === "function") root.history.replaceState(null, "", root.location.pathname + (root.location.hash || ""));
    if (!RENEWAL_REFERENCE.test(reference) || reference.length > 80 || reference === "animoco" || /^(cosmetics|red-dingo):/.test(reference)) return "invalid";
    const items = store.getItems();
    if (items.some((item) => /^red-dingo:/i.test(item.productId))) return "conflict";
    if (items.some((item) => item.productId === reference)) return "present";
    const quantity = Number(params.get("qte"));
    store.add({ productId: reference, quantity: Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : 1 });
    return "added";
  }

  const RENEWAL_MESSAGES = Object.freeze({
    added: "J’ai préparé votre panier pour renouveler ces croquettes. Vérifiez la quantité, le prix du jour et la livraison : rien n’est commandé tant que vous ne validez pas.",
    present: "Ces croquettes sont déjà dans votre panier : je n’ai rien modifié. Vérifiez la quantité avant de valider.",
    conflict: "Votre panier contient des médailles Red Dingo gravées, qui se commandent séparément. Je n’ai pas ajouté les croquettes : finalisez d’abord cette commande, puis renouvelez avec le même lien.",
    invalid: "Ce lien de renouvellement n’est pas valide. Vous pouvez retrouver les croquettes dans la boutique."
  });

  function autoInit(root) {
    const store = createCartStore({ storage: root.localStorage });
    updateCounters(root.document, store.count());
    const cartPage = root.document.querySelector("[data-cart-page]");
    // Lien de renouvellement : appliqué avant l'affichage du panier, qui calcule ensuite prix, stock et livraison.
    const renewal = cartPage ? applyRenewalLink(root, store) : "none";
    if (RENEWAL_MESSAGES[renewal] && typeof root.document.createElement === "function") {
      const notice = root.document.createElement("p");
      notice.className = "cart-status";
      notice.setAttribute("role", "status");
      notice.textContent = RENEWAL_MESSAGES[renewal];
      cartPage.before(notice);
    }
    if (root.document.querySelector("[data-cart-page]")) initCartPage(root, { store });
    if (typeof root.addEventListener === "function") {
      root.addEventListener("storage", (event) => {
        if (event.key !== STORAGE_KEY && event.key !== null) return;
        store.syncFromStorage();
        updateCounters(root.document, store.count());
      });
    }
  }

  return {
    MAX_QUANTITY,
    CUSTOMER_FIELDS,
    CUSTOMER_STORAGE_KEY,
    LEGACY_CUSTOMER_STORAGE_KEY,
    SHOP_LEGAL_CURRENT_VERSION,
    EMPTY_SHIPPING_MESSAGE,
    MODE_LABELS,
    PICKUP_APPOINTMENT_NOTE,
    PICKUP_TIMING_LABELS,
    PICKUP_TIMING_QUESTION,
    STORAGE_KEY,
    STORAGE_VERSION,
    autoInit,
    applyRenewalLink,
    buildQuotePayload,
    buildCheckoutPayload,
    countryForShippingMode,
    createCartStore,
    createFamilyChipStore,
    FAMILY_CHIP_STORAGE_KEY,
    createCustomerStore,
    deliveryDelayLines,
    discountRows,
    displayOptionRows,
    lineDisplayOf,
    familyRateText,
    offerProgressMessages,
    giftAdjustments,
    checkoutCancelMessage,
    handleCheckoutCancel,
    hasSignedCheckoutCancel,
    initCartPage,
    validStoredDate,
    money,
    mountCartPage,
    optionRows,
    parseStoredCart,
    quoteStatusMessage,
    requestQuote,
    requestCheckout,
    requiredCustomerFields,
    shippingModesForCountry,
    safeOptionValue,
    sanitizeLine,
    sanitizeCustomer,
    updateCounters,
    validQuantity
  };
}));
