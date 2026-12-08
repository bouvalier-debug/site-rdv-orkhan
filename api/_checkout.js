const { quoteCart } = require("./_cart");
const { cartCatalog } = require("./_cart-catalogue");
const { applyCommercialPricing } = require("./_cart-pricing");
const { chipNumbers, resolveFamilyEligibility } = require("./_family-benefit");
const { createManagerClient } = require("./_orkhan-shop-orders");
const { createPaymentProvider } = require("./_payment");
const { cancelUrl } = require("./_checkout-cancel");
const { PICKUP_TIMINGS, SHIPPING_CONFIG } = require("./_shipping");
const { checkoutPresentation, presentLines, publicBases } = require("./_stripe-presentation");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DELIVERY_FIELDS = ["address", "postalCode", "city", "country"];
// Phase 4 : version des CGV en vigueur (à l'identique dans
// legal/, assets/cart.js et orkhan-manager). Un panier ouvert sur l'ancienne version reçoit legal_version_outdated.
const SHOP_LEGAL_CURRENT_VERSION = "cgv-2026-12-01";
// Pays acceptés : ceux de la livraison Red Dingo (UE 27), qui contiennent la France des envois Animoco.
const SHOP_COUNTRIES = SHIPPING_CONFIG.redDingo.servedCountries;
// Lot 2, décision 3 : la session de paiement d'une commande avec des produits du catalogue expire après 30 minutes
// (minimum imposé par Stripe), plus une minute de tolérance d'horloge ; la réservation du Manager dure 40 minutes.
const CATALOGUE_CHECKOUT_EXPIRY_SECONDS = 31 * 60;
// Refus du Manager à la création de la commande, traduits pour le panier sans détail technique.
// Lot 2, correctif de l'étape 7 : échec de création de la session de paiement d'un panier avec des produits du catalogue.
// - Échec DÉFINITIF : la requête n'a pas pu partir (clé absente ou Live hors Production) ou Stripe l'a explicitement
//   refusée (réponse 4xx, sauf 409 : une requête concurrente avec la même clé d'idempotence peut être en cours). Aucune
//   session n'existe : le Manager libère la réservation, et le panier repart d'une nouvelle tentative.
// - Résultat INCERTAIN (délai dépassé, coupure, réponse 5xx, illisible ou incomplète) : une session a pu être créée. Le
//   stock reste réservé et la commande est signalée « À vérifier » ; l'expiration de la session, si elle existe, la
//   libérera automatiquement.
function definitiveCheckoutFailure(error) {
  if (error?.message === "stripe_not_configured" || error?.message === "stripe_live_key_outside_production") return true;
  return error?.message === "stripe_checkout_failed" && Number.isInteger(error.status) && error.status >= 400 && error.status < 500 && error.status !== 409;
}

async function checkoutCreationFailed(manager, reference, error) {
  if (definitiveCheckoutFailure(error)) {
    try {
      await manager.releaseFailedCheckout(reference, { provider: "STRIPE", outcome: "definitive", providerStatus: Number.isInteger(error?.status) ? error.status : null });
    } catch (releaseError) {
      console.error("checkout_failure_release_failed", JSON.stringify({ reference, status: releaseError?.status ?? null }));
    }
    return { error: "payment_unavailable", status: 503 };
  }
  try {
    await manager.flagCheckoutCancelUncertain(reference, { provider: "STRIPE", stage: "creation" });
  } catch (flagError) {
    console.error("checkout_creation_flag_failed", JSON.stringify({ reference, status: flagError?.status ?? null }));
  }
  throw error;
}

const MANAGER_ORDER_REFUSALS = {
  OUT_OF_STOCK: { error: "out_of_stock", status: 409 },
  PRODUCT_NOT_PURCHASABLE: { error: "product_not_purchasable", status: 409 },
  PRICE_MISMATCH: { error: "price_changed", status: 409 },
  // Article réservé aux cadeaux qui n'est plus offert : le panier est recalculé (et le cadeau retiré).
  GIFT_NOT_ELIGIBLE: { error: "price_changed", status: 409 },
  UNKNOWN_PRODUCT: { error: "unknown_product", status: 400 },
  // Chantier 5 : conditions de livraison locale modifiées ou devenues impossibles entre le devis et le paiement.
  DELIVERY_CHANGED: { error: "delivery_changed", status: 409 },
  DELIVERY_UNAVAILABLE: { error: "delivery_changed", status: 409 },
  DELIVERY_ADDRESS_MISMATCH: { error: "delivery_address_mismatch", status: 409 }
};

function cleanString(value, maximum = 300) {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function validateCustomer(value, shippingMode) {
  const customer = {
    firstName: cleanString(value?.firstName, 100),
    lastName: cleanString(value?.lastName, 100),
    email: cleanString(value?.email, 200).toLowerCase(),
    phone: cleanString(value?.phone, 50),
    address: cleanString(value?.address),
    addressExtra: cleanString(value?.addressExtra),
    postalCode: cleanString(value?.postalCode, 20),
    city: cleanString(value?.city, 120),
    country: cleanString(value?.country, 2).toUpperCase()
  };
  if (!customer.firstName || !customer.lastName || !EMAIL.test(customer.email)
    || customer.phone.replace(/\D/g, "").length < 8) return { error: "invalid_customer" };
  if (shippingMode !== "pickup" && DELIVERY_FIELDS.some((field) => !customer[field])) {
    return { error: "invalid_customer" };
  }
  if (customer.country && !SHOP_COUNTRIES.includes(customer.country)) return { error: "invalid_customer" };
  return { customer };
}

// Adresse de livraison différente de la facturation (livraison locale, France) : champs nettoyés, jamais transmis tels quels.
function validDeliveryAddress(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const address = { address: cleanString(value.address), postalCode: cleanString(value.postalCode, 20), city: cleanString(value.city, 120), country: "FR" };
  const extra = cleanString(value.addressExtra);
  if (!address.address || !address.postalCode || !address.city) return null;
  return extra ? { ...address, addressExtra: extra } : address;
}

function shippingCountryMatches(mode, country) {
  if (mode === "animoco-light-fr") return country === "FR";
  if (mode === "animoco-light-be") return country === "BE";
  if (mode === "local-delivery") return country === "FR";
  if (mode === "red-dingo-free") return SHIPPING_CONFIG.redDingo.servedCountries.includes(country);
  return true;
}

function orderLines(lines) {
  return lines.map((line) => ({
    productId: line.productId,
    name: line.name,
    quantity: line.quantity,
    unitPriceCents: line.unitPriceCents,
    subtotalCents: line.subtotalCents,
    ...(line.options ? { options: line.options } : {})
  }));
}

// Lignes transmises à Stripe. Panier remisé (offre ou avantage Famille) : une seule ligne « Articles » au montant net,
// sans coupon Stripe, pour que le montant payé soit exactement le total validé par le Manager ; la ligne « Livraison »
// est ajoutée par l'adaptateur Stripe. Sans remise : lignes détaillées, comme avant.
// Un article offert à prix public nul (échantillon réservé aux cadeaux) n'est jamais transmis seul à Stripe ; il reste
// dans la commande du Manager, qui en réserve le stock.
function stripeLines(lines, quote) {
  if (!quote.discountCents) return lines.filter((line) => line.subtotalCents > 0);
  const net = quote.pricing.netSubtotalCents;
  return [{ productId: "articles", name: "Articles", quantity: 1, unitPriceCents: net, subtotalCents: net }];
}

function shippingSnapshot(selection, quoteShipping, deliveryAddress = null) {
  return {
    mode: quoteShipping.mode,
    priceCents: quoteShipping.priceCents,
    ...(quoteShipping.country ? { country: quoteShipping.country } : {}),
    ...(quoteShipping.weightGrams ? { weightGrams: quoteShipping.weightGrams } : {}),
    ...(quoteShipping.pickupTiming ? { pickupTiming: quoteShipping.pickupTiming } : {}),
    ...(quoteShipping.mode === "local-delivery" ? { inseeCode: quoteShipping.inseeCode, date: quoteShipping.date } : {}),
    ...(selection?.relayPoint ? { relayPoint: selection.relayPoint } : {}),
    ...(quoteShipping.mode === "local-delivery" && deliveryAddress ? { address: deliveryAddress } : {})
  };
}

function requestOrigin(req) {
  const host = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  const proto = req?.headers?.["x-forwarded-proto"] || "https";
  return host ? `${proto}://${host}` : null;
}

async function executeCheckout(input, options = {}) {
  const attemptId = cleanString(input?.checkoutAttemptId, 36);
  if (!UUID_V4.test(attemptId)) return { error: "invalid_checkout_attempt", status: 400 };
  if (!input?.shipping || typeof input.shipping.mode !== "string") {
    return { error: "shipping_required", status: 400 };
  }
  if (input?.legalAcceptance?.accepted !== true) return { error: "legal_acceptance_required", status: 400 };
  if (input.legalAcceptance.version !== SHOP_LEGAL_CURRENT_VERSION) return { error: "legal_version_outdated", status: 409 };
  if (input.shipping.mode === "pickup" && !PICKUP_TIMINGS.includes(input.shipping.pickupTiming)) {
    return { error: "pickup_timing_required", status: 400 };
  }
  const customerResult = validateCustomer(input.customer, input.shipping.mode);
  if (customerResult.error) return { ...customerResult, status: 400 };
  // Livraison locale à une autre adresse : cette adresse (France) remplace la facturation pour le contrôle du pays.
  let deliveryAddress = null;
  if (input.shipping.mode === "local-delivery" && input.shipping.address !== undefined) {
    deliveryAddress = validDeliveryAddress(input.shipping.address);
    if (!deliveryAddress) return { error: "delivery_address_mismatch", status: 409 };
  }
  if (!shippingCountryMatches(input.shipping.mode, deliveryAddress ? "FR" : customerResult.customer.country)) {
    return { error: "shipping_country_mismatch", status: 400 };
  }

  const eligibility = await resolveFamilyEligibility(input.items, { ...options, familyChipNumber: input.familyChipNumber, familyCode: input.familyCode });
  if (eligibility.error) return eligibility;
  const familyEligible = eligibility.familyEligible;

  const catalogue = await (options.cartCatalog || cartCatalog)(input.items, options);
  if (catalogue.error) return catalogue;
  const quoteResult = (options.quoteCart || quoteCart)({
    items: catalogue.items || input.items,
    shipping: input.shipping,
    benefits: { dynastieFamily: familyEligible }
  }, { ...options.quoteOptions, ...(catalogue.catalog ? { catalog: catalogue.catalog } : {}) });
  if (quoteResult.error) {
    const status = quoteResult.error === "shipping_unavailable" ? 503
      : quoteResult.error === "out_of_stock" || quoteResult.error === "product_not_purchasable" ? 409 : 400;
    return { error: quoteResult.error, status };
  }
  if (!quoteResult.quote.shipping || !Number.isInteger(quoteResult.quote.totalCents)) return { error: "shipping_required", status: 400 };
  // Étape 2 : offres en cours et avantage Famille global, calculés par le Manager ; le Manager refait ce calcul à la
  // création de la commande et refuse tout écart (PRICE_MISMATCH, traduit en price_changed).
  const priced = await (options.applyCommercialPricing || applyCommercialPricing)(quoteResult.quote, familyEligible, { manager: options.manager, managerOptions: options.managerOptions });
  if (priced.error) return priced;
  const quote = priced.quote;
  if (input.shipping.mode === "local-delivery" && !quote.shipping) return { error: "local_delivery_unavailable", status: 409 };
  if (!Number.isInteger(quote.totalCents)) return { error: "shipping_required", status: 400 };
  // Chantier 5 : le client confirme le montant affiché. Si le devis a changé depuis (paramètres modifiés dans OM,
  // offre terminée, date complète…), aucun paiement n'est préparé : le panier présente le nouveau montant.
  if (input.shipping.mode === "local-delivery" && input.shipping.date && input.shipping.date !== quote.shipping.date) return { error: "delivery_changed", status: 409 };
  if (Number.isInteger(input.expectedTotalCents) && input.expectedTotalCents !== quote.totalCents) return { error: "price_changed", status: 409 };
  if (quote.lines.some((line) => line.family === "red-dingo" || /^red-dingo:/i.test(line.productId)) && input.engravingConfirmed !== true) {
    return { error: "engraving_confirmation_required", status: 400 };
  }

  const lines = orderLines(quote.lines);
  const orderPayload = {
    // Format de commande de l'étape 2 : lignes au prix public, remises totales (offres + avantage Famille) à part.
    pricingVersion: quote.pricingVersion,
    discountCents: quote.discountCents,
    currency: quote.currency,
    subtotalCents: quote.subtotalCents,
    shippingCents: quote.shipping.priceCents,
    totalCents: quote.totalCents,
    lines,
    shipping: shippingSnapshot(input.shipping, quote.shipping, deliveryAddress),
    customer: customerResult.customer,
    dynastieFamilyEligible: familyEligible,
    legalVersion: SHOP_LEGAL_CURRENT_VERSION,
    legalAcceptedAt: (options.now ? options.now() : new Date()).toISOString()
  };
  const manager = options.manager || createManagerClient(options.managerOptions);
  let created;
  try {
    created = await manager.createOrder(orderPayload, attemptId);
  } catch (error) {
    const refusal = MANAGER_ORDER_REFUSALS[error?.response?.error];
    if (refusal) return { ...refusal };
    throw error;
  }
  const orderReference = created.reference || created.order?.reference;
  if (!orderReference) throw new Error("invalid_manager_order_response");

  const origin = options.origin;
  if (!origin) throw new Error("boutique_origin_unavailable");
  const hasCatalogueLines = quote.lines.some((line) => line.family === "catalogue");
  let payment;
  let session;
  try {
    payment = options.payment || createPaymentProvider("STRIPE", options.paymentOptions);
    session = await payment.createCheckout({
    idempotencyKey: attemptId,
    orderReference,
    currency: quote.currency,
    // Lignes, montants et références inchangés ; seules la désignation, la description et la photo sont ajoutées.
    lines: presentLines(stripeLines(lines, quote), quote.lines, { catalog: catalogue.catalog, bases: publicBases(origin, options.env || process.env) }),
    presentation: checkoutPresentation(publicBases(origin, options.env || process.env)),
    paymentMethodConfiguration: (options.env || process.env).STRIPE_PAYMENT_METHOD_CONFIGURATION,
    shippingCents: quote.shipping.priceCents,
    customerEmail: customerResult.customer.email,
    ...(hasCatalogueLines
      ? { expiresAt: Math.floor((options.now ? options.now() : new Date()).getTime() / 1000) + CATALOGUE_CHECKOUT_EXPIRY_SECONDS } : {}),
    successUrl: `${origin}/panier/confirmation/?session_id={CHECKOUT_SESSION_ID}`,
    // Lot 2, étape 6 : seul un panier avec des produits du catalogue reçoit un lien d'annulation signé, qui libère son
    // stock réservé ; le lien des paniers historiques ne change pas.
    cancelUrl: hasCatalogueLines ? cancelUrl(origin, orderReference, options.env || process.env) : `${origin}/panier/?payment=cancelled`
    });
  } catch (error) {
    // Paniers historiques : comportement inchangé.
    if (!hasCatalogueLines) throw error;
    return checkoutCreationFailed(manager, orderReference, error);
  }
  try {
    await manager.attachPaymentReference(orderReference, {
      provider: payment.provider,
      providerRef: session.providerRef
    });
  } catch (error) {
    // Commande dont la réservation a été libérée faute de session (tentative rejouée) : le panier repart à zéro.
    if (error?.response?.error === "CHECKOUT_FAILED") return { error: "payment_unavailable", status: 503 };
    throw error;
  }
  return { ok: true, orderReference, checkoutUrl: session.checkoutUrl };
}

module.exports = {
  CATALOGUE_CHECKOUT_EXPIRY_SECONDS,
  UUID_V4,
  chipNumbers,
  executeCheckout,
  orderLines,
  requestOrigin,
  shippingSnapshot,
  shippingCountryMatches,
  stripeLines,
  validateCustomer,
  SHOP_LEGAL_CURRENT_VERSION
};
