// Catalogue des médailles Red Dingo (généré par scripts/build-red-dingo-catalogue.mjs) : modèles, couleurs et tailles
// réellement commercialisées, prix par modèle, gabarits de gravure. Le même fichier alimente la page Médailles.
const redDingoData = require("../data/red-dingo/catalogue.json");

const PRODUCT_FAMILIES = Object.freeze(["animoco", "red-dingo", "colis", "croquettes"]);
// Prix d'appel des médailles gravées (« à partir de ») ; chaque modèle porte son propre prix dans le catalogue.
const RED_DINGO_PRICE_CENTS = 1695;

// Product data still expected from David is deliberately null/empty here. A null
// weight prevents a made-up Mondial Relay quote from reaching a customer.
const CATALOG_CONFIG = Object.freeze({
  animoco: Object.freeze({
    id: "animoco",
    name: "Médaille connectée Animoco",
    family: "animoco",
    publicPriceCents: 1999,
    familyPriceCents: 1799,
    weightGrams: null
  }),
  parcelProducts: Object.freeze([
    Object.freeze({ id: "cosmetics:block", name: "Artero Block", family: "colis", priceCents: 2140, weightGrams: null }),
    Object.freeze({ id: "cosmetics:bye-bye", name: "Artero Bye Bye 300 ml", family: "colis", priceCents: 1995, weightGrams: null }),
    Object.freeze({ id: "cosmetics:samba", name: "Artero Samba", family: "colis", priceCents: 1145, weightGrams: null }),
    Object.freeze({ id: "cosmetics:dfender", name: "Artero Dfender", family: "colis", priceCents: 2265, weightGrams: null }),
    Object.freeze({ id: "cosmetics:pack-ete", name: "Pack Été complet", family: "colis", priceCents: 6995, weightGrams: null })
  ]),
  futureKibbleProducts: Object.freeze([])
});

function normalizeReference(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

function redDingoModel(reference) {
  const normalized = normalizeReference(reference);
  return redDingoData.catalogue.models.find((model) => model.reference === normalized) || null;
}

function redDingoProduct(reference) {
  const model = redDingoModel(reference);
  if (!model) return null;
  return {
    id: `red-dingo:${model.reference}`,
    name: model.name,
    family: "red-dingo",
    priceCents: Number.isInteger(model.priceCents) ? model.priceCents : RED_DINGO_PRICE_CENTS,
    weightGrams: 0,
    reference: model.reference,
    model
  };
}

function buildCatalog(extraProducts = []) {
  const configured = [CATALOG_CONFIG.animoco, ...CATALOG_CONFIG.parcelProducts,
    ...CATALOG_CONFIG.futureKibbleProducts, ...extraProducts];
  return new Map(configured.map((product) => [product.id, product]));
}

function getProduct(productId, catalog = buildCatalog()) {
  if (catalog.has(productId)) return catalog.get(productId);
  if (typeof productId === "string" && productId.startsWith("red-dingo:")) {
    return redDingoProduct(productId.slice("red-dingo:".length));
  }
  return null;
}

// Retrait de la vente des cosmétiques Artero (aucun stock à l'élevage) : les anciens identifiants « cosmetics:* » sont
// refusés côté serveur (devis et commande), y compris pour un panier déjà enregistré. Les produits restent dans cette
// liste et dans les commandes historiques. Interrupteur réservé aux tests ; ne pas le poser en Production.
function legacyCosmeticsForSale() {
  return process.env.ORKHAN_LEGACY_COSMETICS_FOR_SALE === "true";
}

// Identifiants historiques servis par ce fichier ; tout autre identifiant est une référence du catalogue Manager.
function isLegacyProductId(productId) {
  if (productId === "animoco") return true;
  return ["cosmetics:", "red-dingo:"].some((prefix) => typeof productId === "string" && productId.startsWith(prefix) && productId.slice(prefix.length).trim());
}

// Couleur choisie (nom anglais historique, code fabricant ou libellé français) → couleur du modèle. Un modèle à
// couleur unique accepte une couleur vide, comme les paniers enregistrés avant la généralisation.
function redDingoColour(model, value) {
  const wanted = typeof value === "string" ? value.trim() : "";
  if (!wanted) return model.colours.length === 1 ? model.colours[0] : null;
  const lower = wanted.toLowerCase();
  return model.colours.find((colour) => [colour.name, colour.code, colour.label].some((name) => name && name.toLowerCase() === lower)) || null;
}

module.exports = {
  CATALOG_CONFIG,
  PRODUCT_FAMILIES,
  RED_DINGO_PRICE_CENTS,
  buildCatalog,
  getProduct,
  isLegacyProductId,
  legacyCosmeticsForSale,
  normalizeReference,
  redDingoColour,
  redDingoData,
  redDingoModel,
  redDingoProduct
};
