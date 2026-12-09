const crypto = require("node:crypto");

const STRIPE_API_URL = "https://api.stripe.com/v1/checkout/sessions";
const SIGNATURE_TOLERANCE_SECONDS = 300;

function appendLineItem(params, index, line, currency) {
  const prefix = `line_items[${index}]`;
  params.set(`${prefix}[price_data][currency]`, currency.toLowerCase());
  // Affichage seulement (api/_stripe-presentation.js) : désignation, description et photo ; prix et quantité inchangés.
  params.set(`${prefix}[price_data][product_data][name]`, line.displayName || line.name);
  if (typeof line.description === "string" && line.description) params.set(`${prefix}[price_data][product_data][description]`, line.description);
  (Array.isArray(line.images) ? line.images.slice(0, 1) : []).forEach((url, imageIndex) => {
    params.set(`${prefix}[price_data][product_data][images][${imageIndex}]`, url);
  });
  params.set(`${prefix}[price_data][unit_amount]`, String(line.unitPriceCents));
  params.set(`${prefix}[quantity]`, String(line.quantity));
}

// Habillage de la page Stripe, propre aux sessions de la Boutique : rien n'est modifié dans les réglages du compte.
function appendPresentation(params, presentation) {
  if (!presentation) return;
  if (presentation.locale) params.set("locale", presentation.locale);
  const branding = presentation.branding || {};
  if (branding.displayName) params.set("branding_settings[display_name]", branding.displayName);
  if (branding.backgroundColor) params.set("branding_settings[background_color]", branding.backgroundColor);
  if (branding.buttonColor) params.set("branding_settings[button_color]", branding.buttonColor);
  if (branding.fontFamily) params.set("branding_settings[font_family]", branding.fontFamily);
  if (branding.borderStyle) params.set("branding_settings[border_style]", branding.borderStyle);
  if (branding.logoUrl) {
    params.set("branding_settings[logo][type]", "url");
    params.set("branding_settings[logo][url]", branding.logoUrl);
  }
  if (presentation.submitText) params.set("custom_text[submit][message]", presentation.submitText);
  if (presentation.afterSubmitText) params.set("custom_text[after_submit][message]", presentation.afterSubmitText);
}

// Moyens de paiement : par défaut la carte seule, comme avant. Si STRIPE_PAYMENT_METHOD_CONFIGURATION désigne une
// configuration de moyens de paiement réservée à la Boutique (carte, Apple Pay, Google Pay, Bancontact, Link), elle la remplace.
// Retour arrière : supprimer la variable d'environnement.
function paymentMethodConfiguration(input) {
  const value = typeof input.paymentMethodConfiguration === "string" ? input.paymentMethodConfiguration.trim() : "";
  return /^pmc_[A-Za-z0-9]{8,255}$/.test(value) ? value : null;
}

function checkoutParameters(input) {
  const params = new URLSearchParams();
  params.set("mode", "payment");
  const configuration = paymentMethodConfiguration(input);
  if (configuration) params.set("payment_method_configuration", configuration);
  else params.set("payment_method_types[0]", "card");
  params.set("client_reference_id", input.orderReference);
  params.set("metadata[orderReference]", input.orderReference);
  params.set("customer_email", input.customerEmail);
  params.set("success_url", input.successUrl);
  params.set("cancel_url", input.cancelUrl);
  if (Number.isSafeInteger(input.expiresAt)) params.set("expires_at", String(input.expiresAt));
  input.lines.forEach((line, index) => appendLineItem(params, index, line, input.currency));
  appendPresentation(params, input.presentation);
  if (input.shippingCents > 0) {
    appendLineItem(params, input.lines.length, {
      name: "Livraison",
      quantity: 1,
      unitPriceCents: input.shippingCents
    }, input.currency);
  }
  return params;
}

// Isolation des environnements : hors Production (VERCEL_ENV côté serveur), seule une clé Stripe de test est acceptée.
// Toutes les opérations Stripe de la Boutique, écritures comme lectures, obtiennent leur clé par cette fonction.
function stripeSecretKey(options = {}) {
  const secretKey = (options.secretKey || process.env.STRIPE_SECRET_KEY || "").trim();
  if (!secretKey) throw new Error("stripe_not_configured");
  const environment = options.environment || process.env.VERCEL_ENV || "development";
  if (environment !== "production" && /^(sk|rk)_live_/.test(secretKey)) throw new Error("stripe_live_key_outside_production");
  return secretKey;
}

function createStripeAdapter(options = {}) {
  const secretKey = stripeSecretKey(options);
  const fetchImpl = options.fetch || fetch;
  return {
    provider: "STRIPE",
    async createCheckout(input) {
      const response = await fetchImpl(options.apiUrl || STRIPE_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": input.idempotencyKey
        },
        body: checkoutParameters(input).toString()
      });
      let body;
      try { body = await response.json(); } catch { body = {}; }
      if (!response.ok || typeof body.id !== "string" || typeof body.url !== "string") {
        const error = new Error("stripe_checkout_failed");
        error.status = response.status;
        error.stripeCode = [body?.error?.type, body?.error?.code].filter(Boolean).join(":") || null;
        throw error;
      }
      return { providerRef: body.id, checkoutUrl: body.url };
    },
    // Lot 2, étape 6 : expiration d'une session ouverte (annulation par le client), et relecture d'une session.
    // Une réponse en erreur ou incomplète est levée : l'appelant ne libère alors rien.
    async expireCheckout(sessionId) {
      return sessionRequest(`${sessionPath(sessionId)}/expire`, "POST");
    },
    async retrieveCheckout(sessionId) {
      return sessionRequest(sessionPath(sessionId), "GET");
    }
  };

  function sessionPath(sessionId) {
    if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]{8,255}$/.test(sessionId)) throw new Error("invalid_checkout_session");
    return `${options.apiUrl || STRIPE_API_URL}/${encodeURIComponent(sessionId)}`;
  }

  async function sessionRequest(url, method) {
    const response = await fetchImpl(url, { method, headers: { Authorization: `Bearer ${secretKey}` } });
    let body;
    try { body = await response.json(); } catch { body = {}; }
    if (!response.ok || typeof body.id !== "string") {
      const error = new Error("stripe_session_request_failed");
      error.status = response.status;
      error.stripeCode = [body?.error?.type, body?.error?.code].filter(Boolean).join(":") || null;
      throw error;
    }
    return body;
  }
}

async function findCheckoutSessionByPaymentIntent(paymentIntent, options = {}) {
  const secretKey = stripeSecretKey(options);
  const fetchImpl = options.fetch || fetch;
  const url = new URL(options.apiUrl || STRIPE_API_URL);
  url.searchParams.set("payment_intent", paymentIntent);
  url.searchParams.set("limit", "2");
  const response = await fetchImpl(url.toString(), {
    method: "GET",
    headers: { Authorization: `Bearer ${secretKey}` }
  });
  let body;
  try { body = await response.json(); } catch { body = {}; }
  if (!response.ok || !Array.isArray(body.data)) {
    const error = new Error("stripe_session_lookup_failed");
    error.status = response.status;
    throw error;
  }
  return body.data;
}

function parseSignatureHeader(header) {
  const values = {};
  for (const part of String(header || "").split(",")) {
    const separator = part.indexOf("=");
    if (separator > 0) {
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      (values[key] ||= []).push(value);
    }
  }
  return values;
}

function safeHexEqual(left, right) {
  if (!/^[a-f0-9]{64}$/i.test(left || "") || !/^[a-f0-9]{64}$/i.test(right || "")) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function verifyStripeSignature(rawBody, signatureHeader, secret, options = {}) {
  if (!Buffer.isBuffer(rawBody) || !signatureHeader || !secret) return false;
  const values = parseSignatureHeader(signatureHeader);
  const timestamp = Number(values.t?.[0]);
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = options.toleranceSeconds ?? SIGNATURE_TOLERANCE_SECONDS;
  if (!Number.isInteger(timestamp) || Math.abs(nowSeconds - timestamp) > tolerance) return false;
  const expected = crypto.createHmac("sha256", secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), rawBody]))
    .digest("hex");
  return (values.v1 || []).some((signature) => safeHexEqual(signature, expected));
}

// Apple Pay et Google Pay sont proposés seulement si la configuration Boutique est posée (même règle que le paiement).
function walletPaymentsEnabled(env = process.env) {
  return paymentMethodConfiguration({ paymentMethodConfiguration: env.STRIPE_PAYMENT_METHOD_CONFIGURATION }) !== null;
}

module.exports = {
  SIGNATURE_TOLERANCE_SECONDS,
  walletPaymentsEnabled,
  checkoutParameters,
  createStripeAdapter,
  findCheckoutSessionByPaymentIntent,
  parseSignatureHeader,
  stripeSecretKey,
  verifyStripeSignature
};
