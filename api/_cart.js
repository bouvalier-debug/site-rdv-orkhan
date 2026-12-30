const engraving = require("../assets/engraving-engine.js");
const { buildCatalog, getProduct, legacyCosmeticsForSale, redDingoColour, redDingoData } = require("./_catalog");
const { availableShippingModes, calculateShipping, mondialRelayConfigured, shippingProfile } = require("./_shipping");

function validQuantity(value) {
  return Number.isInteger(value) && value >= 1 && value <= 20;
}

function normalizeLines(value) {
  if (value === undefined) return [];
  return Array.isArray(value) && value.every((line) => typeof line === "string") ? value : null;
}

const formatMm = (value) => String(value).replace(".", ",");

// Médailles Red Dingo : même moteur de gravure que la page (assets/engraving-engine.js), même catalogue.
// Codes d'erreur inchangés pour le panier : *_too_many_lines, *_line_too_long (avec le numéro de ligne).
function validateRedDingo(product, options = {}) {
  const model = product.model;
  const size = typeof options.size === "string" ? options.size.trim().toUpperCase() : "";
  const sizeEntry = model.sizes.find((entry) => entry.size === size);
  if (!sizeEntry) return { error: "red_dingo_size_not_allowed" };

  const colour = redDingoColour(model, typeof options.colour === "string" ? options.colour : options.color);
  if (!colour) return { error: "red_dingo_invalid_colour" };
  if (!engraving.isAvailable(model, colour.code, size)) return { error: "red_dingo_variant_unavailable" };

  const frontLines = normalizeLines(options.frontLines ?? options.recto);
  const backLines = normalizeLines(options.backLines ?? options.verso);
  if (frontLines === null) return { error: "invalid_front_engraving" };
  if (backLines === null) return { error: "invalid_back_engraving" };

  const sku = engraving.skuFor(model, colour.code, size);
  const result = engraving.evaluateEngraving(redDingoData, sku, { main: frontLines, second: backLines });
  const first = result.errors && result.errors[0];
  if (first) {
    const side = first.face === "second" ? "back" : "front";
    if (first.code === "face_not_engravable") return { error: "red_dingo_back_not_allowed" };
    if (first.code === "too_many_lines") return { error: `${side}_too_many_lines` };
    if (first.code === "line_too_long") return { error: `${side}_line_too_long`, line: first.line };
    if (first.code === "unsupported_characters") return { error: "red_dingo_unsupported_characters", line: first.line };
    if (first.code === "engraving_required") return { error: "red_dingo_engraving_required" };
    return { error: "red_dingo_invalid_engraving" };
  }
  // Libellés d'affichage, toujours recalculés d'après le catalogue (jamais repris du navigateur). Les valeurs
  // techniques (colour, frontLines = face principale, backLines = seconde face, sku) restent telles quelles.
  const { faces } = engraving.resolveVariant(redDingoData, sku);
  return {
    size,
    colour: colour.name,
    colourLabel: colour.label,
    frontLabel: faces.main.label,
    ...(faces.second ? { backLabel: faces.second.label } : {}),
    frontLines,
    backLines,
    sku: result.sku,
    dimension: `${formatMm(sizeEntry.width)} × ${formatMm(sizeEntry.height)} mm`,
    ...(result.mode === "unicode" ? { font: "Police de secours (caractères accentués)" } : {})
  };
}

function validateCart(input, options = {}) {
  if (!input || !Array.isArray(input.items) || input.items.length === 0) return { error: "invalid_cart" };
  const catalog = options.catalog || buildCatalog();
  const lines = [];
  const quantitiesByProduct = new Map();
  for (const item of input.items) {
    if (!item || typeof item.productId !== "string") return { error: "invalid_line" };
    if (!validQuantity(item.quantity)) return { error: "invalid_quantity" };
    const combinedQuantity = (quantitiesByProduct.get(item.productId) || 0) + item.quantity;
    if (!validQuantity(combinedQuantity)) return { error: "invalid_quantity" };
    quantitiesByProduct.set(item.productId, combinedQuantity);
    const product = getProduct(item.productId, catalog);
    if (!product) return { error: "unknown_product" };
    if (product.family === "croquettes") return { error: "kibble_not_available_v1" };
    // Artero retiré de la vente : aucun nouvel achat d'une ancienne référence cosmétique, même depuis un ancien panier.
    if (typeof product.id === "string" && product.id.startsWith("cosmetics:") && !legacyCosmeticsForSale()) return { error: "product_not_purchasable", productId: product.id };

    // Produit du catalogue Manager : achetable seulement si le Manager l'indique, dans la limite du stock disponible.
    if (product.catalogue) {
      if (!product.purchasable) return { error: "product_not_purchasable" };
      if (combinedQuantity > product.maxOrderQuantity) return { error: "out_of_stock", productId: product.id };
    }

    // Étape 2 : prix public unique pour tous les clients. L'avantage Famille est une remise globale sur le panier,
    // calculée par le Manager (api/_cart-pricing.js) ; les prix Famille individuels ne sont plus appliqués.
    let unitPriceCents = product.priceCents;
    let validatedOptions;
    if (product.family === "animoco" || product.catalogue) unitPriceCents = product.publicPriceCents;
    if (product.family === "red-dingo") {
      validatedOptions = validateRedDingo(product, item.options);
      if (validatedOptions.error) return validatedOptions;
    }
    if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) return { error: "catalog_price_missing" };
    lines.push({
      productId: product.id,
      name: product.name,
      family: product.family,
      quantity: item.quantity,
      unitPriceCents,
      subtotalCents: unitPriceCents * item.quantity,
      // Affichage seulement : prix de référence barré d'une remise ciblée, pour le montant économisé du panier.
      ...(product.catalogue && product.promotion ? { referencePriceCents: product.promotion.referencePriceCents } : {}),
      weightGrams: product.weightGrams,
      // Affichage seulement (rappel « Produit sur commande » au panier) : non transmis au Manager.
      ...(product.catalogue && product.onRequest ? { onRequest: true } : {}),
      ...(validatedOptions ? { options: validatedOptions } : {})
    });
  }
  return { lines };
}

function quoteCart(input, options = {}) {
  const validated = validateCart(input, options);
  if (validated.error) return validated;
  const profile = shippingProfile(validated.lines);
  // Phase 4 : refus dès le devis, même sans mode choisi, pour inviter à passer deux commandes (CGV 5.6).
  if (profile.kind === "red-dingo-mixed") return { error: "red_dingo_separate_order", status: 409, availableModes: [] };
  const shippingConfig = options.shippingConfig;
  const availableModes = availableShippingModes(profile, shippingConfig);
  const shippingStatus = profile.kind === "parcel" && !mondialRelayConfigured(profile, shippingConfig)
    ? "shipping_unavailable" : "available";
  const subtotalCents = validated.lines.reduce((sum, line) => sum + line.subtotalCents, 0);
  const base = {
    currency: "EUR",
    lines: validated.lines,
    subtotalCents,
    shippingProfile: profile,
    availableShippingModes: availableModes,
    shippingStatus,
    benefits: { dynastieFamily: Boolean(input.benefits && input.benefits.dynastieFamily) }
  };
  if (!input.shipping) return { quote: { ...base, shipping: null, totalCents: null } };
  const shipping = calculateShipping(profile, input.shipping, options.shippingConfig);
  if (shipping.error) return shipping;
  return { quote: { ...base, shipping, totalCents: subtotalCents + shipping.priceCents } };
}

module.exports = {
  quoteCart,
  validQuantity,
  validateCart,
  validateRedDingo
};
