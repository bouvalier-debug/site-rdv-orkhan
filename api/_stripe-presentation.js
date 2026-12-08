// Présentation de la page de paiement Stripe (Checkout hébergé) des commandes de la Boutique.
// Affichage seulement : aucun montant, aucune quantité, aucun identifiant ni aucune métadonnée n'est calculé ici.
// Les lignes reçues sont celles que le paiement transmettait déjà à Stripe (api/_checkout.js, stripeLines) : on leur
// ajoute une désignation commerciale, une description et une photo, sans toucher à leur prix ni à leur quantité.
// Le Manager, le webhook et les factures n'utilisent jamais ces textes (ils lisent la commande du Manager).
const { getProduct, redDingoColour, redDingoData } = require("./_catalog");

const SHOP_URL = "https://boutique.dynastiedorkhan.com";

// Habillage propre aux sessions de la Boutique (branding_settings) : les réglages globaux du compte Stripe, utilisés
// par les paiements de l'élevage, ne changent pas.
const BRANDING = Object.freeze({
  displayName: "Boutique Dynastie d'Orkhan",
  backgroundColor: "#F8F2E8",
  buttonColor: "#731D32",
  fontFamily: "inter",
  borderStyle: "pill",
  logoPath: "/assets/paiement/logo-boutique-stripe.png"
});

const SUBMIT_TEXT = "**Paiement sécurisé par Stripe.** Vos données bancaires sont saisies et traitées directement par Stripe. "
  + "Elles ne transitent pas par la boutique et ne sont jamais conservées par nos soins.";
const AFTER_SUBMIT_TEXT = "Une question sur votre commande ? 03 27 99 03 64 · contact@dynastiedorkhan.com  \n"
  + `[Conditions générales de vente](${SHOP_URL}/conditions-generales-de-vente/) · `
  + `[Politique de confidentialité](${SHOP_URL}/confidentialite/)`;

const ANIMOCO_IMAGE = "/medailles-connectees/assets/medaille-animoco-recto-verso.webp";
const DESCRIPTION_MAX = 480;

const euro = (cents) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
const clip = (text, max = DESCRIPTION_MAX) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// Adresses publiques des images. En Production : l'origine de la boutique. Hors Production, la Preview est protégée
// (Vercel) et Stripe ne peut pas y lire les images : les fichiers statiques sont lus depuis le dépôt public (jsDelivr,
// au commit déployé), les photos du catalogue depuis le relais public de la boutique.
function publicBases(origin, env = {}) {
  if (env.VERCEL_ENV === "production" || !env.VERCEL_GIT_COMMIT_SHA) return { assets: origin, api: origin };
  const owner = env.VERCEL_GIT_REPO_OWNER || "bouvalier-debug";
  const slug = env.VERCEL_GIT_REPO_SLUG || "site-rdv-orkhan";
  return { assets: `https://cdn.jsdelivr.net/gh/${owner}/${slug}@${env.VERCEL_GIT_COMMIT_SHA}`, api: SHOP_URL };
}

// URL absolue et publique d'une image de la boutique ; rien n'est transmis si l'adresse n'est pas en https.
function absoluteUrl(bases, path) {
  if (typeof path !== "string" || !path) return null;
  if (/^https:\/\//i.test(path)) return path;
  const base = typeof bases === "string" ? bases : (path.startsWith("/api/") ? bases?.api : bases?.assets);
  if (typeof base !== "string" || !/^https:\/\//i.test(base) || !path.startsWith("/")) return null;
  return `${base.replace(/\/+$/, "")}${path}`;
}

function redDingoDetails(line) {
  const product = getProduct(line.productId);
  const model = product?.model;
  if (!model) return null;
  const options = line.options || {};
  const colour = redDingoColour(model, options.colour);
  const collection = redDingoData.catalogue.collections.find((entry) => entry.id === model.collection);
  // Le texte gravé (souvent un numéro de téléphone) n'est pas transmis à Stripe : collecte minimale.
  const engraved = [...(options.frontLines || []), ...(options.backLines || [])].some((text) => String(text).trim());
  const parts = [
    collection?.label,
    colour?.label ? `couleur ${colour.label.toLowerCase()}` : null,
    options.size ? `taille ${options.size}${options.dimension ? ` (${options.dimension})` : ""}` : null,
    engraved ? "gravure personnalisée" : null,
    "gravure et livraison comprises"
  ].filter(Boolean);
  return {
    name: `Médaille gravée Red Dingo ${model.name}`,
    description: parts.join(" · "),
    image: colour?.front ? `/medailles-gravees/${colour.front}` : null
  };
}

function catalogueDetails(line, catalog) {
  const product = catalog?.get?.(line.productId);
  if (!product) return null;
  const parts = [];
  if (product.variantLabel && !String(line.name || "").toLowerCase().includes(String(product.variantLabel).toLowerCase())) {
    parts.push(product.variantLabel);
  }
  if (product.onRequest) parts.push("Produit sur commande, disponibilité confirmée par SMS ou e-mail");
  return { name: line.name, description: parts.join(" · "), image: product.photo?.url || null };
}

function lineDetails(line, catalog) {
  if (line.family === "red-dingo" || /^red-dingo:/i.test(line.productId || "")) return redDingoDetails(line);
  if (line.productId === "animoco") return { name: line.name, description: "", image: ANIMOCO_IMAGE };
  return catalogueDetails(line, catalog);
}

// Lignes transmises à Stripe, complétées pour l'affichage. Le prix, la quantité et l'ordre restent ceux de `stripeLines`.
// Panier remisé : la ligne unique « Articles » (montant net validé par le Manager) reçoit un libellé et le détail des
// articles, avec la remise déjà déduite ; son montant ne change pas.
function presentLines(stripeLines, quoteLines, options = {}) {
  const { catalog } = options;
  const bases = options.bases || options.origin;
  return stripeLines.map((line) => {
    if (line.productId === "articles") {
      const items = quoteLines.filter((entry) => entry.quantity > 0);
      const count = items.reduce((sum, entry) => sum + entry.quantity, 0);
      const detail = items.map((entry) => `${entry.quantity} × ${lineDetails(entry, catalog)?.name || entry.name}${entry.unitPriceCents === 0 ? " (offert)" : ""}`).join(" ; ");
      // Remise affichée = prix publics des articles − montant net payé sur cette ligne : toujours cohérente avec Stripe.
      const publicCents = items.reduce((sum, entry) => sum + entry.subtotalCents, 0);
      const discountCents = publicCents - line.unitPriceCents * line.quantity;
      const discount = discountCents > 0 ? ` Remises déjà déduites : ${euro(discountCents)}.` : "";
      const firstImage = items.map((entry) => absoluteUrl(bases, lineDetails(entry, catalog)?.image)).find(Boolean);
      return {
        ...line,
        displayName: `Votre commande : ${count} article${count > 1 ? "s" : ""}`,
        description: clip(`${detail}.${discount}`),
        images: firstImage ? [firstImage] : []
      };
    }
    const details = lineDetails(line, catalog);
    if (!details) return line;
    const image = absoluteUrl(bases, details.image);
    return {
      ...line,
      displayName: details.name || line.name,
      ...(details.description ? { description: clip(details.description) } : {}),
      ...(image ? { images: [image] } : {})
    };
  });
}

// Paramètres d'habillage communs à toutes les sessions de la Boutique.
function checkoutPresentation(bases) {
  const logoUrl = absoluteUrl(bases, BRANDING.logoPath);
  return {
    locale: "fr",
    branding: { ...BRANDING, logoUrl },
    submitText: SUBMIT_TEXT,
    afterSubmitText: AFTER_SUBMIT_TEXT
  };
}

module.exports = { AFTER_SUBMIT_TEXT, BRANDING, SUBMIT_TEXT, absoluteUrl, checkoutPresentation, presentLines, publicBases };
