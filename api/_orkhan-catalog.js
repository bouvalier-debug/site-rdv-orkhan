const { endpoint } = require("./_orkhan-shop-orders");

// Lecture du catalogue administré dans Orkhan Manager, uniquement côté serveur.
// Le secret Boutique ne quitte jamais ce module : il n'est ni renvoyé au navigateur, ni journalisé.
// Lot 2 : un produit n'est achetable que si le Manager l'indique (verrou levé, produit ouvert à l'achat). Le Manager
// reste seul juge des prix et du stock : il recontrôle tout à la création de la commande.

const REQUEST_TIMEOUT_MS = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MANAGER_PHOTO_PATH = /^\/api\/shop-catalog\/photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const FAMILIES = new Set(["ANIMOCO", "RED_DINGO", "COLIS", "CROQUETTES"]);
const MAX_PRICE_CENTS = 10_000_000;
const MAX_ORDER_QUANTITY = 20;
const MAX_WEIGHT_GRAMS = 100_000;
// Profil de recette (croquettes) publié par le Manager ; tout est facultatif et tolère un Manager antérieur.
const LIFE_STAGES = ["puppy", "adult", "senior"];
const TRAITS = ["active", "sterilised", "light"];
const DOG_SIZES = ["small", "medium", "large", "giant"];
const codeList = (value, allowed) => (Array.isArray(value) ? allowed.filter((code) => value.includes(code)) : []);
// Phase 3 : référentiel des rayons et états de disponibilité calculés par le Manager.
const SHELVES = new Set(["ALIMENTATION", "SELLERIE", "IDENTIFICATION", "JOUETS", "ACCESSOIRES", "HYGIENE_SOINS"]);
const AVAILABILITIES = new Set(["in_stock", "low_stock", "out_of_stock", "on_request"]);
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Couleur de pastille d'un coloris (Manager), seule forme acceptée : « #rrggbb ».
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function configuration(options = {}) {
  const baseUrl = options.baseUrl || process.env.ORKHAN_MANAGER_URL;
  const secret = options.secret || process.env.ORKHAN_SHOP_ORDERS_SECRET;
  const vercelBypassSecret = options.vercelBypassSecret || process.env.ORKHAN_MANAGER_VERCEL_BYPASS_SECRET;
  if (!baseUrl || !secret) throw new Error("orkhan_catalog_not_configured");
  return { baseUrl, secret, vercelBypassSecret, fetch: options.fetch || fetch, timeoutMs: options.timeoutMs || REQUEST_TIMEOUT_MS };
}

async function managerGet(config, pathname) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    return await config.fetch(endpoint(config.baseUrl, pathname), {
      method: "GET",
      headers: {
        "X-Orkhan-Shop-Orders-Secret": config.secret,
        ...(config.vercelBypassSecret ? { "x-vercel-protection-bypass": config.vercelBypassSecret } : {})
      },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

function text(value, max) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

function cents(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_PRICE_CENTS ? value : null;
}

function catalogueDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT/.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

// Liste blanche des champs affichés : tout autre champ renvoyé par le Manager est ignoré.
function publicProduct(raw) {
  if (!raw || typeof raw !== "object") return null;
  const reference = text(raw.reference, 80);
  const name = text(raw.name, 200);
  const publicPriceCents = cents(raw.publicPriceCents);
  if (!reference || !name || publicPriceCents === null) return null;
  // Achetable uniquement sur indication explicite du Manager, pour une famille vendable et un prix non nul.
  // Familles vendables : les mêmes que dans le Manager (CATALOG_SELLABLE_FAMILIES) ; Red Dingo reste exclu.
  const maxOrderQuantity = Number.isSafeInteger(raw.maxOrderQuantity) ? Math.min(Math.max(raw.maxOrderQuantity, 0), MAX_ORDER_QUANTITY) : 0;
  // « Sur commande » : achetable si le Manager l'a ouvert à l'achat, sans stock (le Manager transmet la quantité commandable).
  const onRequest = raw.onRequest === true;
  // Article réservé aux cadeaux : jamais listé, il n'entre au panier que comme produit offert (prix nul possible).
  const giftOnly = raw.giftOnly === true;
  const purchasable = raw.purchasable === true && ["COLIS", "ANIMOCO", "CROQUETTES"].includes(raw.family) && (publicPriceCents > 0 || giftOnly);
  const shelf = SHELVES.has(raw.shelf) ? raw.shelf : null;
  const variantGroup = typeof raw.variantGroup === "string" && raw.variantGroup.length <= 80 && SLUG.test(raw.variantGroup) ? raw.variantGroup : null;
  const variantOptions = variantGroup && Array.isArray(raw.variantOptions) && raw.variantOptions.length > 0 && raw.variantOptions.length <= 3
    ? raw.variantOptions.map((option) => ({ axis: text(option?.axis, 60), value: text(option?.value, 60), ...(typeof option?.hex === "string" && HEX_COLOR.test(option.hex) ? { hex: option.hex.toLowerCase() } : {}) })) : null;
  const validVariantOptions = variantOptions && variantOptions.every((option) => option.axis && option.value)
    && new Set(variantOptions.map((option) => option.axis)).size === variantOptions.length ? variantOptions : null;
  const photos = (Array.isArray(raw.photos) ? raw.photos : []).map((photo) => {
    const match = typeof photo?.url === "string" ? photo.url.match(MANAGER_PHOTO_PATH) : null;
    if (!match) return null;
    return {
      url: `/api/catalogue-photo?id=${match[1].toLowerCase()}`,
      width: Number.isSafeInteger(photo.width) ? photo.width : null,
      height: Number.isSafeInteger(photo.height) ? photo.height : null,
      altText: text(photo.altText, 300) || name
    };
  }).filter(Boolean);
  // Remise ciblée en cours (Manager) : publicPriceCents est déjà le prix remisé. Le prix barré et le badge ne
  // s'affichent que si le Manager fournit un prix de référence (prix le plus bas des 30 jours précédents).
  const rawPromo = raw.promotion && typeof raw.promotion === "object" ? raw.promotion : null;
  const rawReduction = rawPromo && rawPromo.reduction && typeof rawPromo.reduction === "object" ? rawPromo.reduction : null;
  const referencePriceCents = rawReduction ? cents(rawReduction.referencePriceCents) : null;
  const reductionPercent = rawReduction && Number.isSafeInteger(rawReduction.percent) ? rawReduction.percent : null;
  const promotion = rawPromo && referencePriceCents !== null && referencePriceCents > publicPriceCents && reductionPercent >= 1 && reductionPercent <= 90
    ? { referencePriceCents, percent: reductionPercent, endsAt: catalogueDate(rawPromo.endsAt) }
    : null;
  return {
    reference,
    name,
    ...(promotion ? { promotion } : {}),
    family: FAMILIES.has(raw.family) ? raw.family : null,
    description: text(raw.description, 5000),
    publicPriceCents,
    familyPriceCents: raw.familyPriceCents === null || raw.familyPriceCents === undefined ? null : cents(raw.familyPriceCents),
    weightGrams: Number.isSafeInteger(raw.weightGrams) && raw.weightGrams > 0 && raw.weightGrams <= MAX_WEIGHT_GRAMS ? raw.weightGrams : null,
    purchasable,
    maxOrderQuantity: purchasable ? maxOrderQuantity : 0,
    photos,
    // Phase 3 : rayon, variante (chaque format garde sa référence, son prix et son stock), Nouveauté, Sur demande,
    // disponibilité et visibilité. Un Manager antérieur à la phase 3 n'envoie pas ces champs : le produit reste alors
    // listé et compté comme nouveauté, comme avant.
    shelf,
    subcategory: shelf ? text(raw.subcategory, 60) : null,
    variantGroup,
    variantLabel: variantGroup ? text(raw.variantLabel, 60) : null,
    variantOptions: validVariantOptions,
    displayOrder: Number.isSafeInteger(raw.displayOrder) ? raw.displayOrder : null,
    onRequest,
    brand: text(raw.brand, 60),
    lifeStages: codeList(raw.lifeStages, LIFE_STAGES),
    traits: codeList(raw.traits, TRAITS),
    dogSize: DOG_SIZES.includes(raw.dogSize) ? raw.dogSize : null,
    energyKcalPerKg: Number.isSafeInteger(raw.energyKcalPerKg) && raw.energyKcalPerKg >= 2500 && raw.energyKcalPerKg <= 5500 ? raw.energyKcalPerKg : null,
    isNew: raw.isNew === undefined ? true : raw.isNew === true,
    // La date de création ne garantit pas l'ordre de publication ; le Manager possède firstPublishedAt.
    publishedAt: catalogueDate(raw.publishedAt) || catalogueDate(raw.firstPublishedAt),
    availability: AVAILABILITIES.has(raw.availability) ? raw.availability : null,
    listed: giftOnly ? false : raw.listed === undefined ? true : raw.listed === true,
    giftOnly,
    // Bonus de conditionnement de cette variante (« +2 kg offerts ») : pastille seulement, sans effet sur le prix.
    packagingBonus: text(raw.packagingBonus, 30),
    // Chantier 5 : livraison locale autorisée sur la fiche OM, et délai propre d'approvisionnement (en jours) d'un
    // produit à circuit indépendant. Paramètres d'OM, jamais fixés dans la Boutique.
    localDelivery: raw.localDelivery === true && raw.family !== "RED_DINGO",
    supplyLeadDays: Number.isSafeInteger(raw.supplyLeadDays) && raw.supplyLeadDays > 0 && raw.supplyLeadDays <= 90 ? raw.supplyLeadDays : null
  };
}

// Cartes « marque » du rayon Alimentation (Manager) : liste blanche, visuel servi par la route photo de la Boutique.
function publicBrandCard(raw) {
  if (!raw || typeof raw !== "object") return null;
  const slug = typeof raw.slug === "string" && raw.slug.length <= 80 && SLUG.test(raw.slug) ? raw.slug : null;
  const name = text(raw.name, 60);
  const brand = text(raw.brand, 60);
  if (!slug || !name || !brand) return null;
  const match = typeof raw.photo?.url === "string" ? raw.photo.url.match(MANAGER_PHOTO_PATH) : null;
  return {
    slug, name, brand,
    croquettes: raw.croquettes === true,
    friandises: raw.friandises === true,
    displayOrder: Number.isSafeInteger(raw.displayOrder) ? raw.displayOrder : 0,
    photo: match ? {
      url: `/api/catalogue-photo?id=${match[1].toLowerCase()}`,
      width: Number.isSafeInteger(raw.photo.width) ? raw.photo.width : null,
      height: Number.isSafeInteger(raw.photo.height) ? raw.photo.height : null,
      altText: text(raw.photo.altText, 300) || name
    } : null
  };
}

// Étape 2 : taux de l'avantage Famille et offres « X achetés + Y offerts » en cours, publiés par le Manager avec le
// catalogue. Le Manager ne publie que les offres activées et dans leurs dates ; une offre dont la fin est passée est
// tout de même écartée ici (page restée en cache). null si le Manager ne publie pas ces données : la Boutique affiche
// alors l'avantage Famille sans pourcentage et aucune offre.
const MAX_FAMILY_BASIS_POINTS = 2000;
const OFFER_KINDS = new Set(["QUANTITY", "GIFT", "BUNDLE"]);
const referenceList = (value) => (Array.isArray(value) ? [...new Set(value.map((reference) => text(reference, 80)).filter(Boolean))] : []);
const whole = (value, min, max) => (Number.isSafeInteger(value) && value >= min && value <= max ? value : null);

// kind absent (Manager antérieur) : offre « X achetés + Y offerts ». GIFT : produits achetés (productReferences) et
// produits offerts (giftReferences). BUNDLE : pack, un produit de chaque composant (components), remise % ou euros.
function publicOffer(raw, now) {
  if (!raw || typeof raw !== "object") return null;
  const kind = OFFER_KINDS.has(raw.kind) ? raw.kind : "QUANTITY";
  const id = text(raw.id, 80);
  const name = text(raw.name, 120);
  const buyQuantity = whole(raw.buyQuantity, 1, 20);
  const freeQuantity = kind === "BUNDLE" ? 0 : whole(raw.freeQuantity, 1, 20);
  const productReferences = referenceList(raw.productReferences);
  if (!id || !name || !buyQuantity || freeQuantity === null || !productReferences.length) return null;
  const endsAt = catalogueDate(raw.endsAt);
  if (endsAt && Date.parse(endsAt) <= now) return null;
  const giftReferences = kind === "GIFT" ? referenceList(raw.giftReferences) : [];
  const components = kind === "BUNDLE" && Array.isArray(raw.components) ? raw.components.map(referenceList).filter((list) => list.length) : [];
  const discountPercent = kind === "GIFT" ? null : whole(raw.discountPercent, 1, kind === "BUNDLE" ? 90 : 99);
  const discountCents = kind === "BUNDLE" ? whole(raw.discountCents, 1, 100000) : null;
  if (kind === "GIFT" && !giftReferences.length) return null;
  if (kind === "BUNDLE" && (components.length < 2 || (discountPercent === null) === (discountCents === null))) return null;
  return {
    id, name, kind, buyQuantity, freeQuantity, lotQuantity: buyQuantity + freeQuantity,
    lotPriceCents: kind === "QUANTITY" && discountPercent === null ? cents(raw.lotPriceCents) : null, endsAt, productReferences,
    discountPercent, discountCents, maxPerOrder: whole(raw.maxPerOrder, 1, 20), giftReferences, components
  };
}

function publicCommercial(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object") return null;
  const basisPoints = raw.familyDiscountBasisPoints;
  return {
    familyDiscountBasisPoints: Number.isSafeInteger(basisPoints) && basisPoints >= 0 && basisPoints <= MAX_FAMILY_BASIS_POINTS ? basisPoints : null,
    offers: (Array.isArray(raw.offers) ? raw.offers : []).map((offer) => publicOffer(offer, now)).filter(Boolean)
  };
}

// Nouveautés (CAT-08, CAT-10) : produits visibles, publiés depuis moins de 14 jours, hors « Sur demande ».
function isNouveaute(product) {
  return product.listed && product.isNew && !product.onRequest;
}

function logFailure(scope, error) {
  console.error(`Catalogue Manager indisponible (${scope})`, error?.status || error?.name || "erreur");
}

// Sitemap seulement : la liste reçue suffit-elle à établir toutes les fiches ? Non si le Manager signale un échec, ou
// si un produit destiné à être listé est illisible. Un produit masqué (listed: false) ou réservé aux cadeaux n'a pas de
// fiche : son contenu ne compte pas. La Boutique et le panier, eux, continuent avec les produits lisibles.
function completeForSitemap(body) {
  if (body.ok === false) return false;
  return body.products.every((raw) => raw?.listed === false || raw?.giftOnly === true
    || (publicProduct(raw) !== null && (raw.listed === undefined || raw.listed === true)));
}

async function listCatalogue(options = {}) {
  try {
    const config = configuration(options);
    const response = await managerGet(config, "/api/shop-catalog/products");
    if (!response.ok) throw Object.assign(new Error("orkhan_catalog_error"), { status: response.status });
    const body = await response.json();
    // Une réponse sans liste, ou dont aucun produit n'est lisible, est un échec de lecture et non un catalogue vide.
    if (!Array.isArray(body?.products)) throw Object.assign(new Error("orkhan_catalog_invalid"), { status: response.status });
    const products = body.products.map(publicProduct).filter(Boolean);
    if (body.products.length && !products.length) throw Object.assign(new Error("orkhan_catalog_invalid"), { status: response.status });
    // brandCards : null si le Manager ne les transmet pas (antérieur ou table absente) ; la Boutique déduit alors les cartes des marques.
    const brandCards = Array.isArray(body?.brandCards) ? body.brandCards.map(publicBrandCard).filter(Boolean) : null;
    return { available: true, completeForSitemap: completeForSitemap(body), products, brandCards, commercial: publicCommercial(body?.commercial, options.now ? options.now() : Date.now()), localDeliveryEnabled: body?.localDeliveryEnabled === true };
  } catch (error) {
    logFailure("liste", error);
    return { available: false, products: [], brandCards: null, commercial: null, localDeliveryEnabled: false };
  }
}

async function fetchCataloguePhoto(id, options = {}) {
  if (typeof id !== "string" || !UUID.test(id)) return { status: "not_found" };
  try {
    const config = configuration(options);
    const response = await managerGet(config, `/api/shop-catalog/photos/${id.toLowerCase()}`);
    if (response.status === 404) return { status: "not_found" };
    const contentType = response.headers?.get?.("content-type") || "";
    if (!response.ok || !/^image\/(webp|jpeg|png)$/.test(contentType)) throw Object.assign(new Error("orkhan_catalog_photo_error"), { status: response.status });
    return { status: "ok", contentType, bytes: Buffer.from(await response.arrayBuffer()) };
  } catch (error) {
    logFailure("photo", error);
    return { status: "unavailable" };
  }
}

module.exports = { fetchCataloguePhoto, isNouveaute, listCatalogue, publicBrandCard, publicCommercial, publicProduct };
