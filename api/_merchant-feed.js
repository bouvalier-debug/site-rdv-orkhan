const engine = require("../assets/engraving-engine.js");
const { redDingoData } = require("./_catalog");
const selection = require("../data/red-dingo/merchant-selection.json");
// Images haute résolution hébergées sur la boutique (scripts/build-red-dingo-hd.mjs). Une image absente de cette liste
// reste celle de la boutique.
const hd = require("../data/red-dingo/hd-images.json");

// Flux Google Merchant Center (fiches gratuites, France) des médailles Red Dingo sélectionnées.
// Tout vient du catalogue généré (prix, couleur, taille, matière, images, disponibilité) ; la sélection n'apporte que
// la liste des références et leurs identifiants fabricant vérifiés. Une référence absente du catalogue ou devenue
// indisponible sort du flux. Servi par api/vitrine.js (vue=merchant-red-dingo) : le plan Hobby limite le nombre de fonctions.
const ORIGIN = "https://boutique.dynastiedorkhan.com";
const MIN_IMAGE_SIDE = 500;
// Taxonomie Google : Animaux et articles pour animaux de compagnie > Articles pour animaux de compagnie > Médailles pour animaux de compagnie.
const GOOGLE_PRODUCT_CATEGORY = "5093";
// Livraison des médailles en France. Un prix de livraison dans l'offre fait ignorer à Google les réglages de livraison du
// compte : les délais (jours ouvrés) sont donc donnés ici. Traitement : transmission sous 24 h puis 1 à 2 jours chez
// Red Dingo ; acheminement : courrier sans suivi depuis l'Autriche. Le maximum (3 + 10 = 13) reste sous les 15 jours
// ouvrés annoncés au client (CGV, article 7.3).
const SHIPPING_FR = [["g:country", "FR"], ["g:price", "0.00 EUR"], ["g:min_handling_time", "1"], ["g:max_handling_time", "3"], ["g:min_transit_time", "5"], ["g:max_transit_time", "10"]];
// Jours ouvrés du lundi au vendredi pour la préparation et l’acheminement (CGV, article 7.2), indiqués car Google se
// contredit sur sa valeur par défaut.
const BUSINESS_DAYS = "M;T;W;R;F";

const hdSizes = new Map([...[hd.images, hd.gravures, hd.gravuresParReference].flatMap(Object.values), ...Object.values(hd.situations).flat()]
  .map((entry) => [entry.file, { width: entry.w, height: entry.h }]));
const best = (file) => hd.images[file]?.file || file;

let manifest = null;
function imageSize(file) {
  if (hdSizes.has(file)) return hdSizes.get(file);
  manifest ??= require("../data/red-dingo/sources/image-manifest.json");
  const entry = manifest[String(file).replace(/^rd\//, "")];
  return entry ? { width: entry.w, height: entry.h } : null;
}

function largeEnough(file) {
  const size = imageSize(file);
  return Boolean(size && size.width >= MIN_IMAGE_SIDE && size.height >= MIN_IMAGE_SIDE);
}

function xml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const mm = (value) => String(value).replace(".", ",");
const euros = (cents) => `${(cents / 100).toFixed(2)} EUR`;

const lines = (count) => `${count} ligne${count > 1 ? "s" : ""}`;
const facePlace = (label) => (label === "Dos gravé" ? "au dos" : `sur la ${lower(label)}`);

function engravingText(variant) {
  const faces = ["main", "second"].map((key) => variant.faces[key]).filter(Boolean);
  // Faces de capacités différentes (Diamante) : chacune est annoncée avec la sienne, d'après le catalogue.
  if (faces.length === 2 && faces[0].maxLines !== faces[1].maxLines) {
    return `Gravure personnalisée sur les deux faces, jusqu'à ${faces.map((face) => `${lines(face.maxLines)} ${facePlace(face.label)}`).join(" et ")}`;
  }
  if (faces.length === 2) return `Gravure personnalisée sur les deux faces, jusqu'à ${variant.faces.main.maxLines} lignes par face`;
  return `Gravure personnalisée au dos, jusqu'à ${faces[0].maxLines} lignes`;
}

function merchantItem(entry, data = redDingoData) {
  const variant = engine.resolveVariant(data, entry.sku);
  if (!variant) return null;
  const { model, colour, size } = variant;
  const collection = data.catalogue.collections.find((item) => item.id === model.collection);
  const material = lower(collection.material);
  const back = model.backImages?.[size.size];
  // Vue principale : celle du coloris, sauf vue propre à la taille désignée par la sélection.
  const front = entry.face || colour.front;
  // Dos vierge puis exemple de gravure de ce même dos, ou de cette référence pour une médaille sans dos distinct.
  const additional = [...[back, model.sizeImages?.[size.size]]
    .filter((file) => file && file !== colour.front && file !== front).map(best), (hd.gravures[back] || hd.gravuresParReference[entry.sku])?.file]
    .filter((file) => file && largeEnough(file));
  const lifestyle = [
    ...(Array.isArray(entry.lifestyleImages) ? entry.lifestyleImages : []),
    ...(hd.situations[colour.front] || []).map((photo) => `medailles-gravees/${photo.file}`)
  ];
  const link = `${ORIGIN}/medailles-gravees/?modele=${encodeURIComponent(model.reference)}&couleur=${encodeURIComponent(colour.code)}&taille=${size.size}`;
  const title = `Médaille personnalisée gravée Red Dingo ${model.name}, ${lower(colour.label)}, ${material}, taille ${size.size}`;
  const description = [
    `Médaille personnalisée Red Dingo ${model.name}, coloris ${lower(colour.label)}, collection ${collection.label} : ${material}, épaisseur ${collection.thickness}.`,
    `Taille ${size.size} : ${mm(size.width)} × ${mm(size.height)} mm.`,
    `${engravingText(variant)}, avec aperçu en direct avant la commande. Chaque texte est vérifié avant transmission à Red Dingo, qui fabrique et expédie la médaille.`,
    "Elle se fixe au collier d'un chien ou d'un chat, et sert aussi de porte-clés ou d'étiquette d'identification pour un sac, un cartable, un sac à dos ou une valise.",
    `Anneau fendu, gravure et livraison comprises dans le prix. ${collection.warranty}.`
  ].join(" ");
  const fields = [
    ["g:id", entry.sku],
    ["g:item_group_id", model.reference],
    // Titre rédigé avec une IA générative : Google demande structured_title, sans title (qui l'emporterait).
    entry.aiTitle
      ? ["g:structured_title", [["g:digital_source_type", "trained_algorithmic_media"], ["g:content", entry.aiTitle]]]
      : ["g:title", title],
    ["g:description", description],
    ["g:link", link],
    ["g:image_link", `${ORIGIN}/medailles-gravees/${best(front)}`],
    ...additional.map((file) => ["g:additional_image_link", `${ORIGIN}/medailles-gravees/${file}`]),
    ...lifestyle.map((file) => ["g:lifestyle_image_link", `${ORIGIN}/${file}`]),
    ["g:availability", "in_stock"],
    ["g:price", euros(model.priceCents)],
    ["g:condition", "new"],
    ["g:brand", "Red Dingo"],
    ...(entry.gtin ? [["g:gtin", entry.gtin]] : []),
    ...(entry.mpn ? [["g:mpn", entry.mpn]] : []),
    // Produit fabricant personnalisé par gravure : consigne Google pour les produits personnalisés.
    ["g:is_bundle", "yes"],
    ["g:color", colour.label],
    ["g:size", size.size],
    ["g:material", collection.material],
    ["g:google_product_category", GOOGLE_PRODUCT_CATEGORY],
    ["g:product_type", `Identification > Médailles gravées Red Dingo > ${collection.label}`],
    ["g:custom_label_0", collection.label],
    // Politique de retour Merchant Center propre aux médailles gravées (produits personnalisés).
    ["g:return_policy_label", "red-dingo-personnalise"]
  ];
  return { sku: entry.sku, fields };
}

const element = ([tag, value]) => `<${tag}>${Array.isArray(value) ? value.map(element).join("") : xml(value)}</${tag}>`;

function redDingoMerchantFeed(data = redDingoData, items = selection.items) {
  const entries = items.map((entry) => merchantItem(entry, data)).filter(Boolean);
  const body = entries.map(({ fields }) => [
    "    <item>",
    ...fields.map((field) => `      ${element(field)}`),
    `      <g:shipping>${SHIPPING_FR.map(([tag, value]) => `<${tag}>${value}</${tag}>`).join("")}</g:shipping>`,
    `      <g:shipping_handling_business_days>${BUSINESS_DAYS}</g:shipping_handling_business_days>`,
    `      <g:shipping_transit_business_days>${BUSINESS_DAYS}</g:shipping_transit_business_days>`,
    "    </item>"
  ].join("\n")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Boutique Dynastie d'Orkhan : médailles gravées Red Dingo</title>
    <link>${ORIGIN}/medailles-gravees/</link>
    <description>Médailles personnalisées gravées Red Dingo</description>
${body}
  </channel>
</rss>
`;
}

module.exports = { MIN_IMAGE_SIDE, imageSize, merchantItem, redDingoMerchantFeed };
