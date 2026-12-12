const { quoteCart } = require("./_cart");
const { CATALOG_CONFIG, buildCatalog, getProduct, redDingoColour } = require("./_catalog");
const { cartCatalog } = require("./_cart-catalogue");
const { applyCommercialPricing } = require("./_cart-pricing");
const { chipNumbers, familyCodeInput, resolveFamilyEligibility } = require("./_family-benefit");
const { clientIp, consumeRequest } = require("./_family-eligibility");
const { createManagerClient } = require("./_orkhan-shop-orders");
const { walletPaymentsEnabled } = require("./_payment/stripe");

function send(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function displayVariantName(product) {
  const normalize = (value) => value.trim().replace(/(\d)\s*(kg|g|ml|cl|l)\b/gi, "$1 $2");
  const values = Array.isArray(product.variantOptions) && product.variantOptions.length
    ? product.variantOptions.map((option) => option.value)
    : product.variantLabel?.split(/\s*·\s*/) || [];
  const missing = values.map(normalize).filter((value) => {
    if (!value) return false;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return !new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "iu").test(normalize(product.name));
  });
  return missing.length ? `${product.name} – ${missing.join(" · ")}` : product.name;
}

// Affichage du panier : miniature (photo réelle de la référence choisie) et lien vers sa fiche. Données d'affichage
// seulement : ni la commande, ni Stripe, ni le Manager ne les reçoivent (le paiement recalcule son propre devis).
const ANIMOCO_DISPLAY = { photo: { url: "/medailles-connectees/assets/medaille-animoco-recto-verso.webp", altText: CATALOG_CONFIG.animoco.name }, href: "/medailles-connectees/" };

function lineDisplay(line, catalog) {
  if (line.productId === "animoco") return ANIMOCO_DISPLAY;
  const product = getProduct(line.productId, catalog || buildCatalog());
  if (!product) return {};
  if (product.catalogue) {
    return { ...(product.photo ? { photo: product.photo } : {}), href: `/produits/${encodeURIComponent(product.id)}/` };
  }
  if (product.family === "red-dingo") {
    const chosen = redDingoColour(product.model, line.options && line.options.colour);
    const colour = chosen || product.model.colours[0];
    // Retour depuis le panier : la couleur commandée (quand elle est connue) est rouverte, jamais la couleur de présentation du catalogue.
    const colourParam = chosen ? `&couleur=${encodeURIComponent(chosen.code)}` : "";
    return { photo: { url: `/medailles-gravees/${colour.front}`, altText: `Médaille ${product.name} ${colour.label}` }, href: `/medailles-gravees/?modele=${encodeURIComponent(product.reference)}${colourParam}` };
  }
  return {};
}

async function quoteCartRequest(input, options = {}) {
  const eligibility = await resolveFamilyEligibility(input?.items, { ...options, familyChipNumber: input?.familyChipNumber, familyCode: input?.familyCode });
  if (eligibility.error) return eligibility;
  const catalogue = await (options.cartCatalog || cartCatalog)(input?.items, options);
  if (catalogue.error) return catalogue;
  const result = (options.quoteCart || quoteCart)({
    items: catalogue.items || input?.items,
    shipping: input?.shipping,
    benefits: { dynastieFamily: eligibility.familyEligible }
  }, { ...options.quoteOptions, ...(catalogue.catalog ? { catalog: catalogue.catalog } : {}) });
  if (!result.quote) return result;
  // Étape 2 : offres en cours et avantage Famille global, calculés par le Manager.
  const priced = await (options.applyCommercialPricing || applyCommercialPricing)(result.quote, eligibility.familyEligible, options);
  if (priced.error) return priced;
  // Offres « produit offert » : cadeaux proposés au panier (achetables et en stock), avec leur nom d'affichage.
  const pricing = priced.quote.pricing && Array.isArray(priced.quote.pricing.offers) ? {
    ...priced.quote.pricing,
    offers: priced.quote.pricing.offers.map(({ giftReferences = [], ...offer }) => {
      if (offer.kind !== "GIFT") return offer;
      const giftChoices = giftReferences.map((reference) => catalogue.catalog && catalogue.catalog.get(reference))
        .filter((product) => product && product.purchasable && product.maxOrderQuantity > 0)
        .slice(0, 6)
        .map((product) => ({ productId: product.id, name: product.variantGroup ? displayVariantName(product) : product.name }));
      return { ...offer, giftChoices };
    })
  } : priced.quote.pricing;
  return { ...result, quote: { ...priced.quote, ...(pricing ? { pricing } : {}), lines: priced.quote.lines.map((line) => {
    const display = lineDisplay(line, catalogue.catalog);
    const product = catalogue.catalog && catalogue.catalog.get(line.productId);
    const displayName = product?.variantGroup ? displayVariantName(product) : line.name;
    return { ...line, ...(displayName !== line.name ? { displayName } : {}), ...(product && product.giftOnly ? { giftOnly: true } : {}), ...display };
  }) } };
}

// Chantier 5 : calendrier des tournées et recherche de commune, servis par cette même fonction (pas de fonction
// Vercel supplémentaire). Paramètres lus en direct dans Orkhan Manager, sans cache ; aucune donnée enregistrée.
async function localDeliveryRequest(body, options = {}) {
  const action = body.action === "delivery-communes" ? "communes" : body.action === "delivery-map" ? "map" : "overview";
  const query = typeof body.query === "string" ? body.query.trim().slice(0, 60) : "";
  try {
    const manager = options.manager || createManagerClient(options.managerOptions);
    const raw = await manager.localDelivery(action === "communes" ? { action, query } : { action });
    const money = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null);
    const text = (value, max = 100) => (typeof value === "string" ? value.slice(0, max) : "");
    if (action === "map") {
      // Carte des secteurs : relais en lecture seule de ce que le Manager sert ; seuls les champs publics sont gardés.
      const day = (value) => (Number.isInteger(value) && value >= 1 && value <= 7 ? value : null);
      return {
        enabled: raw.enabled === true,
        tours: (Array.isArray(raw.tours) ? raw.tours : []).slice(0, 14).map((tour) => ({ name: text(tour.name, 80), weekday: day(tour.weekday), cutoffWeekday: day(tour.cutoffWeekday), cutoffTime: /^\d{2}:\d{2}$/.test(tour.cutoffTime) ? tour.cutoffTime : "" })).filter((tour) => tour.weekday),
        communes: (Array.isArray(raw.communes) ? raw.communes : []).slice(0, 1500).map((item) => ({
          inseeCode: text(item.inseeCode, 5), name: text(item.name), postalCode: text(item.postalCode, 5),
          freeThresholdCents: money(item.freeThresholdCents), feeCents: money(item.feeCents),
          weekdays: (Array.isArray(item.weekdays) ? item.weekdays : []).map(day).filter(Boolean).slice(0, 7)
        })).filter((item) => item.inseeCode && item.weekdays.length)
      };
    }
    if (action === "communes") {
      return { enabled: raw.enabled === true, communes: (Array.isArray(raw.communes) ? raw.communes : []).slice(0, 20).map((item) => ({
        name: text(item.name), postalCode: text(item.postalCode, 5), inseeCode: text(item.inseeCode, 5),
        freeThresholdCents: money(item.freeThresholdCents), feeCents: money(item.feeCents),
        tours: (Array.isArray(item.tours) ? item.tours : []).map((tour) => text(tour, 80)).slice(0, 10)
      })) };
    }
    return {
      enabled: raw.enabled === true,
      calendar: (Array.isArray(raw.calendar) ? raw.calendar : []).slice(0, 60).map((item) => ({
        date: text(item.date, 10), tourName: text(item.tourName, 80), status: text(item.status, 12), cutoffAt: text(item.cutoffAt, 40), extra: item.extra === true
      })),
      zones: (Array.isArray(raw.zones) ? raw.zones : []).slice(0, 10).map((zone) => ({ name: text(zone.name, 80), freeThresholdCents: money(zone.freeThresholdCents), feeCents: money(zone.feeCents) }))
    };
  } catch (error) {
    console.error("Livraison locale du Manager indisponible", error?.status || error?.name || "erreur");
    return { error: "local_delivery_info_unavailable", status: 503 };
  }
}

async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });
  if (req.body?.action === "delivery-overview" || req.body?.action === "delivery-communes" || req.body?.action === "delivery-map") {
    const result = await localDeliveryRequest(req.body);
    return send(res, result.error ? result.status : 200, result);
  }
  const familyProof = chipNumbers(req.body?.items, req.body?.familyChipNumber).length || familyCodeInput(req.body?.familyCode);
  if (familyProof && !consumeRequest(clientIp(req))) {
    return send(res, 429, { error: "rate_limited" });
  }
  const result = await quoteCartRequest(req.body);
  if (result.error) return send(res, result.status || (result.error === "shipping_unavailable" ? 503 : result.error === "out_of_stock" || result.error === "product_not_purchasable" ? 409 : 400), result);
  // Affichage seulement : logos Apple Pay / Google Pay / Bancontact / Link du panier selon l'activation effective de ces moyens de paiement.
  return send(res, 200, { ...result, walletPayments: walletPaymentsEnabled() });
}

module.exports = handler;
module.exports.quoteCartRequest = quoteCartRequest;
module.exports.localDeliveryRequest = localDeliveryRequest;
