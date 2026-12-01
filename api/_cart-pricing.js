const { createManagerClient } = require("./_orkhan-shop-orders");

// Étape 2 : prix public unique, offres « X achetés + Y offerts » et avantage Famille global.
// Le calcul commercial est celui d'Orkhan Manager (POST /api/shop-catalog/pricing) : la Boutique ne le refait jamais.
// Ordre : prix publics → offres en cours → sous-total après offres → avantage Famille (taux enregistré, une seule
// ligne) → livraison, jamais remisée. La répartition par ligne reste interne au Manager : elle n'est pas renvoyée au
// navigateur.

const PRICING_VERSION = 2;
const MANAGER_PRICING_REFUSALS = {
  UNKNOWN_PRODUCT: { error: "unknown_product", status: 400 },
  PRODUCT_NOT_PURCHASABLE: { error: "product_not_purchasable", status: 409 }
};

const isCents = (value) => Number.isSafeInteger(value) && value >= 0;

// Panier sans produit du catalogue et sans Famille reconnue : aucune offre ni remise possible, pas d'appel au Manager
// (les paniers historiques gardent leur indépendance vis-à-vis du Manager pour le devis).
function needsManagerPricing(lines, familyEligible) {
  return familyEligible || lines.some((line) => line.family === "catalogue");
}

function noDiscountPricing(subtotalCents) {
  return { offers: [], offersDiscountCents: 0, subtotalAfterOffersCents: subtotalCents, family: null, discountCents: 0, netSubtotalCents: subtotalCents };
}

// Ne garde que ce que le panier affiche ; tout écart de cohérence est traité comme une indisponibilité.
function publicPricing(raw, subtotalCents) {
  const pricing = raw?.pricing;
  if (!pricing || typeof pricing !== "object" || pricing.version !== PRICING_VERSION) return null;
  if (![pricing.itemsSubtotalCents, pricing.offersDiscountCents, pricing.subtotalAfterOffersCents, pricing.discountCents, pricing.netSubtotalCents].every(isCents)) return null;
  // Prix public différent entre le catalogue lu par la Boutique et le Manager : le panier doit être recalculé.
  if (pricing.itemsSubtotalCents !== subtotalCents) return { priceChanged: true };
  const offers = (Array.isArray(pricing.offers) ? pricing.offers : []).map((offer) => ({
    offerId: String(offer?.offerId || ""),
    name: typeof offer?.name === "string" ? offer.name.slice(0, 120) : "",
    buyQuantity: offer?.buyQuantity,
    freeQuantity: offer?.freeQuantity,
    eligibleQuantity: offer?.eligibleQuantity,
    freeItems: offer?.freeItems,
    discountCents: offer?.discountCents,
    missingForNextFree: offer?.missingForNextFree,
    // Produits offerts et packs (Manager à jour) ; valeurs neutres pour un Manager antérieur.
    kind: ["GIFT", "BUNDLE"].includes(offer?.kind) ? offer.kind : "QUANTITY",
    discountPercent: Number.isSafeInteger(offer?.discountPercent) && offer.discountPercent > 0 && offer.discountPercent < 100 ? offer.discountPercent : null,
    packs: isCents(offer?.packs) ? offer.packs : 0,
    giftsAvailable: isCents(offer?.giftsAvailable) ? offer.giftsAvailable : 0,
    giftReferences: Array.isArray(offer?.giftProductIds) ? offer.giftProductIds.filter((reference) => typeof reference === "string" && reference.length <= 80).slice(0, 200) : []
  }));
  if (offers.some((offer) => !offer.offerId || !offer.name || ![offer.buyQuantity, offer.freeQuantity, offer.eligibleQuantity, offer.freeItems, offer.discountCents, offer.missingForNextFree].every(isCents))) return null;
  const family = pricing.family && isCents(pricing.family.basisPoints) && isCents(pricing.family.discountCents)
    ? { basisPoints: pricing.family.basisPoints, discountCents: pricing.family.discountCents } : null;
  if (pricing.family && !family) return null;
  const offersDiscountCents = offers.reduce((sum, offer) => sum + offer.discountCents, 0);
  if (offersDiscountCents !== pricing.offersDiscountCents
    || pricing.subtotalAfterOffersCents !== subtotalCents - offersDiscountCents
    || pricing.discountCents !== offersDiscountCents + (family ? family.discountCents : 0)
    || pricing.netSubtotalCents !== subtotalCents - pricing.discountCents) return null;
  // Unités offertes par ligne (ordre des lignes du devis) : le panier retire un cadeau qui n'est plus offert.
  const rawLines = Array.isArray(pricing.lines) ? pricing.lines : null;
  const lineFreeQuantities = rawLines ? rawLines.map((line) => (isCents(line?.freeQuantity) ? line.freeQuantity : 0)) : null;
  return {
    offers,
    ...(lineFreeQuantities ? { lineFreeQuantities } : {}),
    offersDiscountCents,
    subtotalAfterOffersCents: pricing.subtotalAfterOffersCents,
    family,
    discountCents: pricing.discountCents,
    netSubtotalCents: pricing.netSubtotalCents
  };
}

// Complète un devis de la Boutique (lignes au prix public, livraison) avec le calcul commercial du Manager.
// Renvoie { quote } ou { error, status }.
async function applyCommercialPricing(quote, familyEligible, options = {}) {
  let pricing = noDiscountPricing(quote.subtotalCents);
  let familyDiscountBasisPoints = null;
  let localDelivery = null;
  const hasCatalogue = quote.lines.some((line) => line.family === "catalogue");
  const wantsLocal = quote.shipping && quote.shipping.mode === "local-delivery";
  if (needsManagerPricing(quote.lines, familyEligible)) {
    let raw;
    try {
      const manager = options.manager || createManagerClient(options.managerOptions);
      raw = await manager.quotePricing({
        lines: quote.lines.map((line) => ({ productId: line.productId, quantity: line.quantity, unitPriceCents: line.unitPriceCents })),
        dynastieFamilyEligible: familyEligible === true,
        // Chantier 5 : livraison locale (seuil, frais, éligibilité, dates) calculée par le Manager à chaque devis.
        ...(hasCatalogue ? { localDeliveryInfo: true } : {}),
        ...(wantsLocal ? { localDelivery: { inseeCode: quote.shipping.inseeCode, ...(quote.shipping.date ? { date: quote.shipping.date } : {}) } } : {})
      });
    } catch (error) {
      const refusal = MANAGER_PRICING_REFUSALS[error?.response?.error];
      if (refusal) return { ...refusal };
      console.error("Calcul commercial du Manager indisponible", error?.status || error?.name || "erreur");
      return { error: "pricing_unavailable", status: 503 };
    }
    const checked = publicPricing(raw, quote.subtotalCents);
    if (!checked) return { error: "pricing_unavailable", status: 503 };
    if (checked.priceChanged) return { error: "price_changed", status: 409 };
    pricing = checked;
    familyDiscountBasisPoints = isCents(raw.familyDiscountBasisPoints) ? raw.familyDiscountBasisPoints : null;
    localDelivery = publicLocalDelivery(raw.localDelivery);
  }
  let shipping = quote.shipping;
  let availableShippingModes = quote.availableShippingModes;
  // Livraison locale fermée (interrupteur OM) ou Manager antérieur : le mode n'est pas proposé.
  if (!localDelivery || !localDelivery.enabled || localDelivery.status === "NO_CATALOGUE") {
    if (Array.isArray(availableShippingModes)) availableShippingModes = availableShippingModes.filter((mode) => mode !== "local-delivery");
    if (wantsLocal) return { error: "local_delivery_unavailable", status: 409 };
  }
  if (wantsLocal) {
    // Frais du Manager, seuls retenus ; sans date possible, aucun total n'est annoncé.
    shipping = localDelivery.status === "OK"
      ? { ...shipping, pendingManager: undefined, priceCents: localDelivery.feeCents, date: localDelivery.date, tourName: localDelivery.tourName }
      : null;
  }
  const shippingCents = shipping ? shipping.priceCents : null;
  return {
    quote: {
      ...quote,
      shipping,
      ...(availableShippingModes ? { availableShippingModes } : {}),
      ...(localDelivery ? { localDelivery } : {}),
      pricingVersion: PRICING_VERSION,
      pricing,
      ...(familyDiscountBasisPoints !== null ? { familyDiscountBasisPoints } : {}),
      discountCents: pricing.discountCents,
      totalCents: Number.isInteger(shippingCents) ? pricing.netSubtotalCents + shippingCents : null
    }
  };
}

// Livraison locale renvoyée par le Manager : seulement ce que le panier affiche (aucun identifiant interne).
const LOCAL_STATUSES = new Set(["OK", "DISABLED", "NO_CATALOGUE", "UNKNOWN_COMMUNE", "INELIGIBLE", "NO_DATE"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
function publicLocalDelivery(raw) {
  if (!raw || typeof raw !== "object" || !LOCAL_STATUSES.has(raw.status)) return null;
  const text = (value, max = 100) => (typeof value === "string" ? value.slice(0, max) : "");
  const commune = raw.commune && typeof raw.commune === "object"
    ? { name: text(raw.commune.name), postalCode: text(raw.commune.postalCode, 5), inseeCode: text(raw.commune.inseeCode, 5) } : null;
  const dates = (Array.isArray(raw.dates) ? raw.dates : [])
    .filter((item) => item && ISO_DAY.test(item.date))
    .slice(0, 20)
    .map((item) => ({ date: item.date, tourName: text(item.tourName, 80), cutoffAt: text(item.cutoffAt, 40) }));
  const result = {
    enabled: raw.enabled === true,
    status: raw.status,
    baseCents: isCents(raw.baseCents) ? raw.baseCents : 0,
    thresholdCents: isCents(raw.thresholdCents) ? raw.thresholdCents : null,
    feeCents: isCents(raw.feeCents) ? raw.feeCents : null,
    missingCents: isCents(raw.missingCents) ? raw.missingCents : 0,
    ineligibleProductIds: (Array.isArray(raw.ineligibleProductIds) ? raw.ineligibleProductIds : []).filter((id) => typeof id === "string").slice(0, 100),
    commune,
    dates,
    date: ISO_DAY.test(raw.date) ? raw.date : null,
    tourName: raw.tourName ? text(raw.tourName, 80) : null
  };
  if (result.status === "OK" && (result.feeCents === null || !result.date)) return { ...result, status: "NO_DATE" };
  return result;
}

module.exports = { PRICING_VERSION, applyCommercialPricing, needsManagerPricing, publicLocalDelivery, publicPricing };
