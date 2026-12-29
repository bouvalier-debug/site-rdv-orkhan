"use strict";

// Phase 6 : vitrine de la Boutique rendue côté serveur (accueil, six rayons, Sur demande, fiches produit, 404), à
// partir du catalogue administré dans Orkhan Manager (déjà filtré par _orkhan-catalog.js). Aucune règle d'achat n'est
// ajoutée ici : le panier, le devis et la commande recontrôlent prix, stock et disponibilité côté serveur.
const { productJsonLd } = require("./_product-jsonld");
const { ficheSummary, ficheTitle } = require("./_meta-fiche");
const { CATALOG_CONFIG, RED_DINGO_PRICE_CENTS } = require("./_catalog");
const { BACK_TO_TOP, FACEBOOK_FAB, RAYONS, SHOP_FOOTER, SHOP_HEADER, VERCEL_ANALYTICS } = require("../scripts/shop-layout");
const { RUBRIQUES, brandKey, cardsFor, fichesForCard, fichesOf, rubriqueByKey } = require("./_alimentation");
const { familyRateOf, ficheOfferHtml, offerBannerHtml, offerForReference, offersAmong, runningOffers, tileBadgeHtml, tileNoteHtml, tileOffer } = require("./_offers");

const ORIGIN = "https://boutique.dynastiedorkhan.com";
const FICHE_SLUG = /^[a-z0-9]+([-:][a-z0-9]+)*$/;

// Calculateur de ration du site public. L'énergie métabolisable est une donnée de la recette (kcal/kg, recopiée par le
// Manager sur tous ses formats) et non du sac : seule une valeur renseignée et plausible est transmise ; sinon le
// calculateur s'ouvre sans préremplissage, pour une saisie manuelle.
const RATION_CALCULATOR_URL = "https://www.dynastiedorkhan.com/outils/calculateur-ration/";

function rationEnergy(energyKcalPerKg) {
  return Number.isSafeInteger(energyKcalPerKg) && energyKcalPerKg >= 2500 && energyKcalPerKg <= 5500 ? energyKcalPerKg : null;
}

// La référence du format accompagne le lien : elle identifie la recette pour un retour vers « Mon budget croquettes »,
// sans jamais la déduire de l'énergie (plusieurs recettes peuvent avoir la même valeur).
function rationCalculatorHref(energyKcalPerKg, reference) {
  const params = new URLSearchParams();
  const energy = rationEnergy(energyKcalPerKg);
  if (energy) { params.set("energie", String(energy)); params.set("unite", "kcal-kg"); }
  if (reference) params.set("format", reference);
  const query = params.toString();
  return query ? `${RATION_CALCULATOR_URL}?${query}` : RATION_CALCULATOR_URL;
}

// Mon budget croquettes (api/_budget-croquettes.js) : seule la référence du format est transmise, les prix sont relus.
const BUDGET_PATH = "/budget-croquettes/";

function budgetHref(reference) {
  return `${BUDGET_PATH}?format=${encodeURIComponent(reference)}`;
}

function rationLinkHtml(variant) {
  return `<div class="fiche-ration"><a class="btn-voir" href="${escapeHtml(variant.rationHref)}" data-fiche-ration>Calculer la ration avec ces croquettes</a>`
    + `<p data-fiche-ration-manual${variant.rationEnergy ? " hidden" : ""}>L’énergie de cette recette n’est pas encore renseignée : saisissez la valeur indiquée sur l’emballage (kcal/kg ou kcal/100 g).</p>`
    + `<a class="btn-voir fiche-budget-link" href="${escapeHtml(variant.budgetHref)}" data-fiche-budget>Calculer mon budget croquettes</a></div>`;
}

// Scène interactive de l'accueil (VIS-02), image validée par le porteur le 21/10/2026 et conservée telle quelle
// (seulement recompressée). Les zones, en % de l'image, entourent le produit représentatif de chaque rayon ; les
// libellés et interactions sont dans le code, jamais sur l'image. labelAt : position du libellé dans la zone.
const SCENE = {
  image: "/assets/accueil/scene-boutique-1586.webp",
  sources: [["/assets/accueil/scene-boutique-800.webp", 800], ["/assets/accueil/scene-boutique-1586.webp", 1586]],
  width: 1586,
  height: 992,
  alt: "Un chiot Cavalier King Charles et un chiot Bullmastiff entourés de six produits de la boutique : croquettes, gamelles, collier, médaille, shampooing et peluche.",
  zones: {
    ALIMENTATION: { product: "les croquettes", left: 5.7, top: 6.9, width: 23.5, height: 52.6, labelAt: "bottom" },
    ACCESSOIRES: { product: "les gamelles", left: 0.5, top: 60, width: 34.9, height: 22.9, labelAt: "center" },
    SELLERIE: { product: "le collier", left: 37.5, top: 70.6, width: 22.4, height: 15.1, labelAt: "below" },
    IDENTIFICATION: { product: "la médaille", left: 62.4, top: 75.6, width: 7.9, height: 12.6, labelAt: "below" },
    HYGIENE_SOINS: { product: "le shampooing", left: 78.1, top: 17.6, width: 8.7, height: 46.4, labelAt: "bottom" },
    JOUETS: { product: "la peluche", left: 73.1, top: 64.5, width: 26.9, height: 25.7, labelAt: "center" }
  }
};

// Parcours spéciaux conservés (Identification). Les cosmétiques Artero ne sont plus proposés (aucun stock à l'élevage).
const PARCOURS = {
  IDENTIFICATION: [
    { href: "/medailles-connectees/", name: "Médaille connectée Animoco", photo: "/medailles-connectees/assets/medaille-animoco-recto-verso.webp", price: CATALOG_CONFIG.animoco.publicPriceCents, note: "Livraison en France ou retrait à l’élevage" },
    { href: "/medailles-gravees/", name: "Médailles gravées Red Dingo", photo: "/medailles-gravees/assets/medaille-chien-plage-red-dingo.jpg", price: RED_DINGO_PRICE_CENTS, note: "Dès 16,95 € · 169 modèles · gravure et livraison comprises" }
  ]
};

// Phase 7 : photographies Artero d'origine (déjà publiées sur l'ancienne page cosmétiques), utilisées tant qu'un produit
// du catalogue n'a pas de photo téléversée dans le Manager ; les photos du Manager ont toujours priorité.
const ARTERO_PHOTOS = Object.freeze({
  "artero-block": [["/cosmetiques/assets/artero-block.webp", "Spray solaire Artero Block"], ["/cosmetiques/assets/artero-block-ete.jpg", "Artero Block en situation, protection du pelage au soleil"]],
  "artero-bye-bye-300-ml": [["/cosmetiques/assets/artero-bye-bye.jpg", "Shampooing répulsif Artero Bye Bye 300 ml"], ["/cosmetiques/assets/bye-bye-usage.jpg", "Shampooing Artero Bye Bye en usage"]],
  "artero-samba": [["/cosmetiques/assets/artero-samba.jpg", "Serviette ultra-absorbante Artero Samba"], ["/cosmetiques/assets/artero-samba-ete.jpg", "Serviette Artero Samba après la baignade"]],
  "artero-dfender": [["/cosmetiques/assets/artero-dfender.jpg", "Baume Artero Dfender pour coussinets et truffe"], ["/cosmetiques/assets/dfender-usage.jpg", "Artero Dfender en usage"], ["/cosmetiques/assets/dfender-ingredients.jpg", "Composition du baume Artero Dfender"]],
  "artero-pack-ete-complet": [["/assets/artero/routine-ete-artero.webp", "Pack Été complet : Artero Block, Bye Bye, Samba et Dfender"]]
});

function fallbackPhotos(reference) {
  return (ARTERO_PHOTOS[reference] || []).map(([url, altText]) => ({ url, width: null, height: null, altText }));
}

const AVAILABILITY_LABELS = {
  in_stock: "En stock",
  low_stock: "Stock faible",
  out_of_stock: "Rupture de stock",
  on_request: "Sur commande",
  soon: "Bientôt disponible"
};
const AVAILABILITY_RANK = ["in_stock", "low_stock", "out_of_stock", "soon", "on_request"];

// Message commun à tous les produits « Sur commande », sur la fiche et au panier ; aucune date ni délai calculé.
const ON_REQUEST_NOTICE = [
  "Produit sur commande",
  "Cet article est disponible sur commande, sous réserve de disponibilité auprès de notre fournisseur.",
  "La date de disponibilité pour le retrait à l'élevage vous sera communiquée par SMS ou par e-mail."
];

// Chantier 5 : modes de remise d'une fiche. Retrait gratuit toujours ; livraison locale seulement si le service est
// ouvert dans Orkhan Manager et le format autorisé. Seuil et frais ne sont pas écrits ici : ils viennent du Manager, en
// direct, dans le panier et sur la page Croquettes (aucun montant figé dans une page mise en cache).
const LOCAL_DELIVERY_ANCHOR = "/rayons/alimentation/croquettes/#livraison-locale";

function leadTimeText(variant) {
  if (!Number.isSafeInteger(variant.supplyLeadDays) || variant.supplyLeadDays <= 0) return "";
  return `Approvisionnement spécifique : prévoir environ ${variant.supplyLeadDays} jours avant la remise si l’article n’est pas en stock.`;
}

function remiseModesHtml(catalogue, variants, current) {
  const anyLocal = variants.some((variant) => variant.localDelivery);
  const local = anyLocal
    ? `<li data-fiche-local${current.localDelivery ? "" : " hidden"}><strong>Livraison locale</strong> selon le calendrier des tournées, dans les communes desservies. <a href="${LOCAL_DELIVERY_ANCHOR}">Vérifier ma commune et les prochaines dates</a></li>`
    : "";
  const lead = current.leadText || variants.some((variant) => variant.leadText) ? `<p class="fiche-lead" data-fiche-lead${current.leadText ? "" : " hidden"}>${escapeHtml(current.leadText || "")}</p>` : "";
  return `<div class="fiche-remise"><p class="fiche-remise-title">Modes de remise</p><ul><li class="fiche-pickup"><strong>Retrait gratuit à l’élevage</strong>, sans minimum d’achat, sur rendez-vous.</li>${local}</ul>${lead}</div>`;
}

function onRequestNoticeHtml(hidden) {
  return `<div class="fiche-on-request" data-fiche-on-request${hidden ? " hidden" : ""}><p><strong>${ON_REQUEST_NOTICE[0]}</strong></p><p>${escapeHtml(ON_REQUEST_NOTICE[1])}</p><p>${escapeHtml(ON_REQUEST_NOTICE[2])}</p></div>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function money(cents) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100).replace(/\u202f/g, "\u00a0");
}

function rayonBySlug(slug) {
  return RAYONS.find((rayon) => rayon.slug === slug) || null;
}

function rayonByKey(key) {
  return RAYONS.find((rayon) => rayon.key === key) || null;
}

// L'état transmis par le Manager fait foi ; le repli conserve les anciennes réponses dépourvues d'availability.
function variantAvailability(product) {
  if (product.onRequest) return "on_request";
  if (["in_stock", "low_stock", "out_of_stock", "on_request"].includes(product.availability)) return product.availability;
  if (!product.purchasable) return "soon";
  if (product.maxOrderQuantity <= 0) return "out_of_stock";
  return product.availability === "low_stock" ? "low_stock" : "in_stock";
}

// CAT-02 / C5 : une fiche par groupe de variantes (chaque format garde sa référence, son prix et son stock), sinon une
// fiche par produit. Seuls les produits visibles sont présentés.
// Étape 2 : prix public unique ; offers (catalogue.commercial) sert seulement à la pastille « X + Y offert » des cartes.
// Remise ciblée : la carte annonce la remise de la variante la moins chère qui en porte une (état vendable).
function tilePromo(fiche) {
  if (fiche.showcase) return null;
  const promoted = fiche.variants.filter((variant) => variant.promotion && variant.state !== "out_of_stock" && variant.state !== "soon");
  if (!promoted.length) return null;
  const best = promoted.sort((a, b) => a.publicPriceCents - b.publicPriceCents)[0];
  return { ...best.promotion, priceCents: best.publicPriceCents };
}

// « Offre jusqu'au… » : la fin de promotion est exclusive côté Manager (minuit de Paris du lendemain), on affiche donc la veille.
function promoUntilText(endsAt) {
  const last = new Date(Date.parse(endsAt) - 60000);
  return `Offre jusqu’au ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(last)}`;
}

function promoNoteText(promo) {
  return `Prix de référence : prix le plus bas des 30 derniers jours.${promo.until ? ` ${promo.until}.` : ""}`;
}

// Bonus de conditionnement (« +2 kg offerts ») d'une variante encore vendable ; une variante épuisée ne l'annonce plus.
function bonusOf(variant) {
  return variant && variant.packagingBonus && variant.state !== "out_of_stock" && variant.state !== "soon" ? variant.packagingBonus : null;
}

function bonusBadgeHtml(bonus, dynamic) {
  if (!bonus && !dynamic) return "";
  return `<span class="tile-bonus"${dynamic ? " data-tile-bonus" : ""}${bonus ? "" : " hidden"}>${bonus ? escapeHtml(bonus) : ""}</span>`;
}

function promoBadgeHtml(promo) {
  return promo ? `<span class="tile-promo">−${promo.percent} %</span>` : "";
}

function promoPriceHtml(promo, priceCents, from) {
  if (!promo) return priceText(priceCents, from);
  return `<s class="price-ref"><span class="sr-only">Prix de référence : </span>${money(promo.referencePriceCents)}</s> <span class="price-now">${from ? "À partir de " : ""}${money(priceCents)}</span>`;
}

function buildFiches(products, offers = []) {
  const groups = new Map();
  for (const product of products) {
    if (!product || !product.listed) continue;
    const key = product.variantGroup ? `g:${product.variantGroup}` : `r:${product.reference}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(product);
  }
  return [...groups.values()].map((items) => {
    const variants = items.slice().sort((a, b) => {
      const orderA = Number.isSafeInteger(a.displayOrder) ? a.displayOrder : null;
      const orderB = Number.isSafeInteger(b.displayOrder) ? b.displayOrder : null;
      if (orderA !== null || orderB !== null) {
        if (orderA === null) return 1;
        if (orderB === null) return -1;
        if (orderA !== orderB) return orderA - orderB;
        return 0;
      }
      return a.publicPriceCents - b.publicPriceCents || a.reference.localeCompare(b.reference);
    })
      .map((product) => ({ ...product, state: variantAvailability(product) }));
    const first = variants[0];
    const prices = variants.map((variant) => variant.publicPriceCents);
    const fiche = {
      slug: first.variantGroup || first.reference,
      name: first.name,
      shelf: first.shelf,
      subcategory: first.subcategory,
      onRequest: variants.every((variant) => variant.onRequest),
      // Vitrine sans paiement : Sur commande sans aucune variante ouverte à l'achat (prise de contact).
      showcase: variants.every((variant) => variant.onRequest) && !variants.some((variant) => variant.purchasable),
      isNew: variants.some((variant) => variant.isNew && !variant.onRequest),
      publishedAt: variants.map((variant) => variant.publishedAt).filter(Boolean).sort().at(-1) || null,
      description: variants.find((variant) => variant.description)?.description || "",
      photos: variants.find((variant) => variant.photos.length)?.photos || fallbackPhotos(first.reference),
      variants,
      recipe: recipeOf(variants),
      price: Math.min(...prices),
      priceFrom: new Set(prices).size > 1,
      state: AVAILABILITY_RANK.find((state) => variants.some((variant) => variant.state === state))
    };
    return { ...fiche, offer: tileOffer(fiche, offers), promo: tilePromo(fiche) };
  });
}

function catalogueFiches(catalogue) {
  return catalogue.available ? buildFiches(catalogue.products, runningOffers(catalogue)) : [];
}

// Filtres Marque et Profil des croquettes. Un produit non renseigné n'a ni marque ni profil : il reste visible sous « Tous ».
const PROFILE_CHIPS = [["puppy", "Chiot"], ["adult", "Adulte"], ["diet", "Stérilisé / light"], ["senior", "Senior"], ["active", "Actif"]];

function profileTokens(recipe) {
  const tokens = [...recipe.lifeStages];
  if (recipe.traits.includes("sterilised") || recipe.traits.includes("light")) tokens.push("diet");
  if (recipe.traits.includes("active")) tokens.push("active");
  return tokens;
}

function recipeOf(variants) {
  const source = variants.find((variant) => variant.brand || variant.lifeStages.length || variant.traits.length) || variants[0];
  return { brand: source.brand || null, lifeStages: source.lifeStages || [], traits: source.traits || [], dogSize: source.dogSize || null, energyKcalPerKg: source.energyKcalPerKg || null };
}

function recipeFilters(fiches, { showBrand = true } = {}) {
  if (!fiches.length || !fiches.every((fiche) => fiche.subcategory === "croquettes")) return "";
  const brands = showBrand ? [...new Set(fiches.map((fiche) => fiche.recipe.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")) : [];
  const present = new Set(fiches.flatMap((fiche) => profileTokens(fiche.recipe)));
  const chips = PROFILE_CHIPS.filter(([token]) => present.has(token));
  if (!brands.length && !chips.length) return "";
  return `<form class="recipe-filters" data-recipe-filters hidden aria-label="Filtrer les croquettes">`
    + (brands.length ? `<label class="recipe-filter-brand"><span>Marque</span><select name="brand"><option value="">Toutes</option>${brands.map((brand) => `<option value="${escapeHtml(brand)}">${escapeHtml(brand)}</option>`).join("")}</select></label>` : "")
    + (chips.length ? `<fieldset class="recipe-filter-profile"><legend>Profil</legend>${chips.map(([token, label]) => `<label class="recipe-chip"><input type="checkbox" name="profile" value="${token}"><span>${label}</span></label>`).join("")}</fieldset>` : "")
    + `<button class="recipe-filter-reset" type="button" data-recipe-reset>Réinitialiser</button><p class="recipe-filter-count" data-recipe-count role="status" aria-live="polite"></p></form>`;
}

function findFiche(fiches, slug) {
  return fiches.find((fiche) => fiche.slug === slug)
    || fiches.find((fiche) => fiche.variants.some((variant) => variant.reference === slug))
    || null;
}

// Prix à l'unité de mesure (arrêté du 16 novembre 1999 : aliments pour animaux domestiques, produits d'hygiène et
// d'entretien préemballés). Alimentation : poids réel saisi dans le Manager (12 000 g pour un sac « 10 kg + 2 kg
// offerts »). Hygiène et soins : contenance lue dans le libellé du format, sinon dans le nom (« 250 ml » ; « 500 ml +
// 100 ml offerts » = 600 ml). Sans quantité connue, aucun prix à l'unité n'est affiché.
const UNIT_QUANTITY = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)(?![a-z])/gi;
const TO_BASE = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
function netQuantity(variant) {
  if (!variant) return null;
  if (variant.shelf === "ALIMENTATION") return Number.isSafeInteger(variant.weightGrams) && variant.weightGrams > 0 ? { amount: variant.weightGrams, unit: "kg" } : null;
  if (variant.shelf !== "HYGIENE_SOINS") return null;
  for (const text of [variant.variantLabel, variant.name]) {
    const matches = typeof text === "string" ? [...text.matchAll(UNIT_QUANTITY)] : [];
    if (!matches.length) continue;
    const used = text.includes("+") ? matches : matches.slice(0, 1);
    const units = new Set(used.map((match) => (/l$/i.test(match[2]) ? "L" : "kg")));
    if (units.size !== 1) return null;
    const amount = used.reduce((sum, match) => sum + Number(match[1].replace(",", ".")) * TO_BASE[match[2].toLowerCase()], 0);
    return amount > 0 ? { amount, unit: [...units][0] } : null;
  }
  return null;
}

function unitPriceText(variant, priceCents = variant && variant.publicPriceCents) {
  const quantity = netQuantity(variant);
  if (!quantity || !Number.isSafeInteger(priceCents) || priceCents <= 0) return null;
  const perUnit = Math.round((priceCents * 1000) / quantity.amount);
  return `soit ${money(perUnit)}/${quantity.unit}`;
}

function priceText(cents, from) {
  return `${from ? "À partir de " : ""}${money(cents)}`;
}

function variantAxes(variants) {
  const first = variants[0]?.variantOptions;
  if (!Array.isArray(first) || !first.length) return null;
  const axes = first.map((option) => option.axis);
  if (!variants.every((variant) => Array.isArray(variant.variantOptions) && variant.variantOptions.length === axes.length
    && variant.variantOptions.every((option, index) => option.axis === axes[index]))) return null;
  const combinations = variants.map((variant) => JSON.stringify(variant.variantOptions.map((option) => option.value)));
  return new Set(combinations).size === variants.length ? axes : null;
}

function variantChoices(variants, current) {
  if (variants.length < 2) return "";
  const axes = variantAxes(variants);
  if (!axes) return `<fieldset class="fiche-variants"><legend>Format</legend>${variants.map((variant) => `<label><input type="radio" name="variant" value="${escapeHtml(variant.reference)}"${variant.reference === current.reference ? " checked" : ""}><span>${escapeHtml(variant.label)}</span><small>${variant.price}</small></label>`).join("")}</fieldset>`;
  return `<div class="fiche-variant-axes" data-variant-axes>${axes.map((axis, index) => {
    const values = [...new Set(variants.map((variant) => variant.variantOptions[index].value))];
    return `<fieldset class="fiche-variants" data-variant-axis="${index}"><legend>${escapeHtml(axis)}</legend>${values.map((value) => {
      const possible = variants.some((variant) => variant.variantOptions[index].value === value
        && variant.variantOptions.slice(0, index).every((option, previous) => option.value === current.variantOptions[previous].value));
      return `<label><input type="radio" name="variant-axis-${index}" value="${escapeHtml(value)}"${value === current.variantOptions[index].value ? " checked" : ""}${possible ? "" : " disabled"}><span>${escapeHtml(value)}</span></label>`;
    }).join("")}</fieldset>`;
  }).join("")}</div>`;
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"]);

// Les adresses https:// de la description deviennent des liens (nouvel onglet) ; tout le reste du texte reste échappé.
// La ponctuation finale (« . », « ) », « » »…) n'est pas incluse dans le lien ; une vidéo YouTube reçoit un libellé propre.
function linkedText(text) {
  return String(text).split(/(https:\/\/[^\s<>"'«»]+)/).map((part, index) => {
    if (index % 2 === 0) return escapeHtml(part);
    const [, address, trailing] = part.match(/^(.*?)([.,;:!?)\]]*)$/);
    let url;
    try { url = new URL(address); } catch { return escapeHtml(part); }
    if (url.protocol !== "https:" || !url.hostname) return escapeHtml(part);
    const label = YOUTUBE_HOSTS.has(url.hostname.toLowerCase()) ? "Voir la vidéo de démonstration" : address;
    return `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>${escapeHtml(trailing)}`;
  }).join("");
}

// B6 : la description du Manager (un seul champ texte) peut contenir des paragraphes, des intertitres (ligne courte se
// terminant par « : ») et des listes (« - » ou « • »), pour présenter caractéristiques, composition et conseils.
function isCapsHeading(line) {
  return line.length >= 4 && line.length <= 60 && /\p{Lu}{3}/u.test(line) && !/\p{Ll}/u.test(line) && !/https:|[.!?]$/.test(line);
}

function descriptionHtml(text) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return blocks.map((block) => {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const out = [];
    let list = [];
    const paragraph = [];
    const flush = () => { if (list.length) out.push(`<ul>${list.map((item) => `<li>${linkedText(item)}</li>`).join("")}</ul>`); list = []; };
    const flushParagraph = () => { if (paragraph.length) out.push(`<p>${paragraph.map(linkedText).join("<br>")}</p>`); paragraph.length = 0; };
    for (const line of lines) {
      const item = line.match(/^[-•*]\s+(.*)$/);
      if (item) { flushParagraph(); list.push(item[1]); continue; }
      flush();
      if (line.length <= 60 && line.endsWith(":")) { flushParagraph(); out.push(`<h3>${escapeHtml(line.slice(0, -1).trim())}</h3>`); }
      else if (isCapsHeading(line)) { flushParagraph(); out.push(`<h3>${escapeHtml(line)}</h3>`); }
      else paragraph.push(line);
    }
    flush();
    flushParagraph();
    return out.join("");
  }).join("");
}

function photoHtml(photo, className, loading = "lazy") {
  const size = photo.width && photo.height ? ` width="${photo.width}" height="${photo.height}"` : "";
  return `<img class="${className}" src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.altText)}" loading="${loading}"${size}>`;
}

// C1 à C4 : carte compacte, sans description ni achat ; photo, nom, prix public unique (ou « À partir de »), pastille
// d'offre éventuelle, disponibilité et seul bouton « Voir le produit ».
function ficheCard(fiche) {
  return ficheTile(fiche, null);
}

// Rayon Alimentation : la carte porte de quoi trier côté navigateur (prix public, publication, nom, rang par défaut).
// Ajout rapide depuis la carte : seulement si un seul format est commandable (aucun choix de taille, couleur ou
// conditionnement), en stock ou sur commande ouvert à l'achat. Le panier, le devis et la commande recontrôlent tout.
const QUICK_ADD_STATES = new Set(["in_stock", "low_stock", "on_request"]);
function quickAddVariant(fiche) {
  if (fiche.showcase) return null;
  const orderable = fiche.variants.filter((variant) => variant.purchasable && QUICK_ADD_STATES.has(variant.state) && variant.maxOrderQuantity > 0);
  if (orderable.length !== 1) return null;
  if (fiche.variants.length > 1 && fiche.variants.some((variant) => variant !== orderable[0] && QUICK_ADD_STATES.has(variant.state))) return null;
  return orderable[0];
}

function quickAddHtml(fiche) {
  const variant = quickAddVariant(fiche);
  if (!variant) return "";
  const label = fiche.variants.length > 1 && variant.variantLabel ? `${fiche.name} – ${variant.variantLabel}` : fiche.name;
  return `<button type="button" class="btn-add" data-quick-add="${escapeHtml(variant.reference)}" data-quick-max="${variant.maxOrderQuantity}" data-quick-name="${escapeHtml(label)}" aria-label="Ajouter au panier : ${escapeHtml(label)}">Ajouter au panier</button>`;
}

// Choix de variante sur les cartes. Pastilles de coloris pour tout modèle dont un axe est une couleur : axe nommé Couleur,
// Coloris ou Teinte, ou portant une teinte transmise par le Manager. Petits boutons textuels pour un axe unique d'un
// autre type (poids, conditionnement, taille, contenance…) ou, sans axe déclaré, pour les libellés des formats. Une
// entrée par valeur, dans l'ordre des variantes, avec ce que la carte affiche quand elle est choisie (photo, prix, remise,
// disponibilité, lien vers la fiche de ce choix, référence ajoutée au panier). Plusieurs axes sans couleur : pas de
// sélecteur, le parcours reste celui de la fiche.
const COLOR_AXIS_NAMES = new Set(["couleur", "couleurs", "coloris", "teinte", "color", "colour"]);
const FORMAT_NOUNS = { taille: "tailles", tailles: "tailles", contenance: "contenances", contenances: "contenances", motif: "motifs", motifs: "motifs" };
const FORMAT_GROUP_LABELS = { formats: "Format", tailles: "Taille", contenances: "Contenance", motifs: "Motif" };
const IN_STOCK_STATES = new Set(["in_stock", "low_stock"]);
const FORMAT_LABEL_MAX = 24;
function axisKey(name) {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function colorAxisIndex(variants) {
  const axes = variants.length > 1 ? variantAxes(variants) : null;
  if (!axes) return -1;
  return axes.findIndex((axis, index) => COLOR_AXIS_NAMES.has(axisKey(axis)) || variants.some((variant) => variant.variantOptions[index].hex));
}

// Variante ajoutable en un clic pour un choix : la seule de ce choix si elle est commandable, sinon la seule commandable
// du modèle (règle d'origine, pour un coloris qui regroupe encore plusieurs tailles).
function entryQuickVariant(fiche, variants, quickVariant) {
  if (fiche.showcase) return null;
  if (variants.length === 1) {
    const [variant] = variants;
    return variant.purchasable && QUICK_ADD_STATES.has(variant.state) && variant.maxOrderQuantity > 0 ? variant : null;
  }
  return quickVariant && variants.includes(quickVariant) ? quickVariant : null;
}

function tileEntries(fiche, groups) {
  const quickVariant = quickAddVariant(fiche);
  return groups.map(({ value, hex = null, variants }) => {
    const preferred = variants.find((variant) => IN_STOCK_STATES.has(variant.state)) || variants[0];
    const prices = variants.map((variant) => variant.publicPriceCents);
    const quick = entryQuickVariant(fiche, variants, quickVariant);
    return {
      value, hex, reference: preferred.reference,
      photo: preferred.photos[0] || variants.find((variant) => variant.photos.length)?.photos[0] || fiche.photos[0] || null,
      price: Math.min(...prices), priceFrom: new Set(prices).size > 1,
      promo: tilePromo({ showcase: fiche.showcase, variants }),
      bonus: bonusOf(preferred),
      unit: unitPriceText(preferred),
      state: AVAILABILITY_RANK.find((state) => variants.some((variant) => variant.state === state)),
      inStock: variants.some((variant) => IN_STOCK_STATES.has(variant.state)),
      quick: quick ? { reference: quick.reference, max: quick.maxOrderQuantity, name: `${fiche.name} – ${quick.variantLabel || value}` } : null
    };
  });
}

function tileColors(fiche) {
  const index = colorAxisIndex(fiche.variants);
  if (index < 0) return null;
  const groups = [];
  for (const variant of fiche.variants) {
    const option = variant.variantOptions[index];
    let group = groups.find((candidate) => candidate.value === option.value);
    if (!group) groups.push(group = { value: option.value, hex: null, variants: [] });
    group.variants.push(variant);
    if (!group.hex && option.hex) group.hex = option.hex;
  }
  return groups.length < 2 ? null : tileEntries(fiche, groups);
}

function tileFormats(fiche) {
  const variants = fiche.variants;
  if (variants.length < 2) return null;
  const axes = variantAxes(variants);
  let noun = "formats";
  let values;
  if (axes) {
    if (axes.length !== 1) return null;
    noun = FORMAT_NOUNS[axisKey(axes[0])] || noun;
    values = variants.map((variant) => variant.variantOptions[0].value);
  } else {
    values = variants.map((variant) => (typeof variant.variantLabel === "string" ? variant.variantLabel.trim() : ""));
    if (values.some((value) => !value)) return null;
  }
  if (new Set(values).size !== values.length || values.some((value) => value.length > FORMAT_LABEL_MAX)) return null;
  return { noun, entries: tileEntries(fiche, variants.map((variant, index) => ({ value: values[index], variants: [variant] }))) };
}

// Poids ou volume lu dans le libellé (« 2,5 kg », « 500 ml »), pour préférer le plus petit conditionnement en stock ;
// libellé illisible : le moins cher des formats en stock.
const SIZE_UNITS = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
function formatSize(value) {
  const match = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l)(?![a-z])/i.exec(value);
  return match ? Number(match[1].replace(",", ".")) * SIZE_UNITS[match[2].toLowerCase()] : null;
}

// Plus petit format en stock ; à défaut, plus petit format commandable (sur commande) ; à défaut, le premier.
function defaultFormat(entries) {
  const inStock = entries.filter((entry) => entry.inStock);
  const pool = inStock.length ? inStock : entries.filter((entry) => entry.quick);
  if (!pool.length) return entries[0];
  const sizes = pool.map((entry) => formatSize(entry.value));
  const key = sizes.every((size) => size !== null) ? (index) => sizes[index] : (index) => pool[index].price;
  let best = 0;
  pool.forEach((entry, index) => { if (key(index) < key(best)) best = index; });
  return pool[best];
}

function tilePriceHtml(promo, price, priceFrom) {
  return promoPriceHtml(promo, promo ? promo.priceCents : price, priceFrom);
}

function choiceData(entry) {
  const photo = entry.photo ? ` data-photo="${escapeHtml(entry.photo.url)}" data-photo-alt="${escapeHtml(entry.photo.altText)}"${entry.photo.width && entry.photo.height ? ` data-photo-w="${entry.photo.width}" data-photo-h="${entry.photo.height}"` : ""}` : "";
  return ` data-href="/produits/${encodeURIComponent(entry.reference)}/"${photo}`
    + ` data-price="${escapeHtml(tilePriceHtml(entry.promo, entry.price, entry.priceFrom))}" data-badge="${entry.promo ? `−${entry.promo.percent} %` : ""}"`
    + ` data-bonus="${entry.bonus ? escapeHtml(entry.bonus) : ""}" data-unit="${entry.unit ? escapeHtml(entry.unit) : ""}" data-until="${entry.promo && entry.promo.endsAt ? escapeHtml(promoUntilText(entry.promo.endsAt)) : ""}" data-state="${entry.state}" data-state-label="${escapeHtml(AVAILABILITY_LABELS[entry.state])}"`
    + ` data-quick="${entry.quick ? "1" : ""}"${entry.quick ? ` data-quick-ref="${escapeHtml(entry.quick.reference)}" data-quick-max="${entry.quick.max}" data-quick-name="${escapeHtml(entry.quick.name)}"` : ""}`;
}

function isOut(entry) {
  return entry.state === "out_of_stock" || entry.state === "soon";
}

function swatchesHtml(colors, selected) {
  const buttons = colors.map((color) => {
    const name = `${color.value}${isOut(color) ? " (rupture)" : ""}`;
    return `<button type="button" class="tile-swatch${color.hex ? "" : " is-plain"}${isOut(color) ? " is-out" : ""}"${color.hex ? ` style="--swatch:${color.hex}"` : ""} aria-pressed="${color === selected}" aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}"`
      + ` data-swatch="${escapeHtml(color.value)}"${choiceData(color)}></button>`;
  }).join("");
  return `<div class="tile-colors" data-tile-colors><p class="tile-colors-count">${colors.length} coloris<span class="tile-colors-current" data-tile-color-name> · ${escapeHtml(selected.value)}</span></p>`
    + `<div class="tile-swatches" role="group" aria-label="Coloris">${buttons}</div></div>`;
}

function formatsHtml(formats, selected) {
  const buttons = formats.entries.map((entry) => {
    const out = isOut(entry);
    return `<button type="button" class="tile-format${out ? " is-out" : ""}" aria-pressed="${entry === selected}"${out ? ` title="${escapeHtml(`${entry.value} (rupture)`)}"` : ""}`
      + ` data-format="${escapeHtml(entry.value)}"${choiceData(entry)}>${escapeHtml(entry.value)}${out ? '<span class="sr-only"> (rupture)</span>' : ""}</button>`;
  }).join("");
  return `<div class="tile-colors tile-formats" data-tile-colors><p class="tile-colors-count">${formats.entries.length} ${formats.noun} disponibles</p>`
    + `<div class="tile-format-list" role="group" aria-label="${FORMAT_GROUP_LABELS[formats.noun]}">${buttons}</div></div>`;
}

// Conditionnement d'un produit à variante unique : même pastille que les formats d'un produit à choix, sans
// compteur ni « 1 format disponible ». Libellé du format, sinon valeur de son axe.
function singlePackagingHtml(fiche, className) {
  if (fiche.variants.length !== 1) return "";
  const [variant] = fiche.variants;
  const label = (typeof variant.variantLabel === "string" && variant.variantLabel.trim())
    || (Array.isArray(variant.variantOptions) && typeof variant.variantOptions[0]?.value === "string" && variant.variantOptions[0].value.trim())
    || "";
  return label ? `<p class="${className}"><span class="tile-packaging">${escapeHtml(label)}</span></p>` : "";
}

function quickButtonHtml(quick, hidden) {
  return `<button type="button" class="btn-add"${hidden ? " hidden" : ""} data-quick-add="${escapeHtml(quick.reference)}" data-quick-max="${quick.max}" data-quick-name="${escapeHtml(quick.name)}" aria-label="Ajouter au panier : ${escapeHtml(quick.name)}">Ajouter au panier</button>`;
}

function ficheTile(fiche, order) {
  const colors = tileColors(fiche);
  const formats = colors ? null : tileFormats(fiche);
  const entries = colors || (formats ? formats.entries : null);
  const selected = colors ? colors.find((color) => color.inStock) || colors[0] : formats ? defaultFormat(formats.entries) : null;
  const href = selected ? `/produits/${encodeURIComponent(selected.reference)}/` : `/produits/${encodeURIComponent(fiche.slug)}/`;
  const photo = selected ? selected.photo : fiche.photos[0];
  const promo = selected ? selected.promo : fiche.promo;
  // Avec un sélecteur, le bouton existe dès qu'un choix est ajoutable ; il suit le choix affiché (masqué sinon).
  const firstQuick = entries ? selected.quick || entries.find((entry) => entry.quick)?.quick : null;
  const quickAdd = entries ? (firstQuick ? quickButtonHtml(firstQuick, !selected.quick) : "") : quickAddHtml(fiche);
  const recipe = fiche.recipe;
  const filterData = recipe && recipe.brand ? ` data-brand="${escapeHtml(recipe.brand)}"` : "";
  const profileData = recipe && profileTokens(recipe).length ? ` data-profile="${profileTokens(recipe).join(" ")}"` : "";
  const sortData = order === null ? "" : ` data-order="${order}" data-name="${escapeHtml(fiche.name)}" data-price="${fiche.price}"${fiche.publishedAt ? ` data-published="${escapeHtml(fiche.publishedAt)}"` : ""}`;
  const brand = recipe && recipe.brand && !fiche.name.toLocaleLowerCase("fr").startsWith(recipe.brand.toLocaleLowerCase("fr")) ? `<p class="tile-brand">${escapeHtml(recipe.brand)}</p>` : "";
  return `<article class="product-tile"${filterData}${profileData}${sortData}><a class="product-tile-photo" href="${href}" tabindex="-1" aria-hidden="true">${photo ? photoHtml(photo, "") : `<span class="product-tile-placeholder">Photo à venir</span>`}${fiche.isNew ? '<span class="tile-badge">Nouveauté</span>' : ""}${tileBadgeHtml(fiche.offer)}${entries ? bonusBadgeHtml(selected.bonus, true) : bonusBadgeHtml(bonusOf(fiche.variants[0]), false)}${selected ? `<span class="tile-promo" data-tile-promo${promo ? "" : " hidden"}>${promo ? `−${promo.percent} %` : ""}</span>` : promoBadgeHtml(promo)}</a>`
    + `<div class="product-tile-body">${colors ? swatchesHtml(colors, selected) : formats ? formatsHtml(formats, selected) : singlePackagingHtml(fiche, "tile-packaging-row")}${brand}<h3><a href="${href}">${escapeHtml(fiche.name)}</a></h3>`
    + (fiche.showcase ? "" : `<p class="product-price"${selected ? " data-tile-price" : ""}>${selected ? tilePriceHtml(promo, selected.price, selected.priceFrom) : tilePriceHtml(promo, fiche.price, fiche.priceFrom)}</p>`)
    + (fiche.showcase ? "" : selected ? `<p class="unit-price" data-tile-unit${selected.unit ? "" : " hidden"}>${selected.unit ? escapeHtml(selected.unit) : ""}</p>` : fiche.variants.length === 1 && unitPriceText(fiche.variants[0]) ? `<p class="unit-price">${escapeHtml(unitPriceText(fiche.variants[0]))}</p>` : "")
    + (selected ? `<p class="tile-promo-until" data-tile-until${promo && promo.endsAt ? "" : " hidden"}>${promo && promo.endsAt ? promoUntilText(promo.endsAt) : ""}</p>` : promo && promo.endsAt ? `<p class="tile-promo-until">${promoUntilText(promo.endsAt)}</p>` : "")
    + tileNoteHtml(fiche.offer)
    + `<p class="availability availability-${selected ? selected.state : fiche.state}"${selected ? " data-tile-availability" : ""}>${AVAILABILITY_LABELS[selected ? selected.state : fiche.state]}</p>`
    + `<div class="tile-actions">${quickAdd}<a class="btn-voir" href="${href}">Voir le produit</a></div><p class="tile-added" data-quick-status role="status" aria-live="polite"></p></div></article>`;
}

function parcoursCard(item) {
  return `<article class="product-tile"><a class="product-tile-photo" href="${item.href}" tabindex="-1" aria-hidden="true"><img src="${item.photo}" alt="" loading="lazy"></a>`
    + `<div class="product-tile-body"><h3><a href="${item.href}">${escapeHtml(item.name)}</a></h3><p class="product-price">${priceText(item.price, item.fromPrice)}</p>`
    + `<p class="availability availability-parcours">${escapeHtml(item.note)}</p><a class="btn-voir" href="${item.href}">Voir le produit</a></div></article>`;
}

function page({ title, description, canonical, body, robots, hero, scripts = "" }) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  ${canonical ? `<link rel="canonical" href="${ORIGIN}${canonical}">` : ""}${robots ? `<meta name="robots" content="${robots}">` : ""}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,500;0,600;0,700;1,500&amp;family=Manrope:wght@400;600;700;800;900&amp;display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/orkhan-design.css">
  <link rel="stylesheet" href="/assets/vitrine.css">
  ${VERCEL_ANALYTICS}
</head>
<body>
<main class="vitrine">
  ${SHOP_HEADER}
  ${hero || ""}
  ${body}
  ${SHOP_FOOTER}
</main>
${FACEBOOK_FAB}${BACK_TO_TOP}
<script src="/assets/cart.js"></script>
<script src="/assets/boutique-motion.js" defer></script>
${scripts}${body.includes("data-tile-colors") ? '<script src="/assets/tile-colors.js" defer></script>\n' : ""}${body.includes("data-quick-add") ? `${scripts.includes("/assets/product-cart.js") ? "" : '<script src="/assets/product-cart.js"></script>\n'}<script src="/assets/quick-add.js" defer></script>` : ""}
</body>
</html>
`;
}

const BANNER = { src: "/assets/banniere-dynastie-orkhan.webp", width: 2032, height: 774, alt: "Deux Bullmastiffs et quatre Cavaliers King Charles de l’élevage, posés sur une pelouse." };
const WAVE = '<svg class="fil-or" viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path pathLength="1" d="M-20 368C220 404 430 398 610 362S900 236 1010 132 1160 30 1230 14"/></svg>';

// Jusqu'à trois photos réelles du catalogue, pour donner à chaque rayon son propre visuel sans image dédiée.
function shotsOf(fiches, max = 3) {
  const seen = new Set();
  const shots = [];
  for (const fiche of fiches) {
    const photo = fiche.photos && fiche.photos[0];
    if (!photo || seen.has(photo.url)) continue;
    seen.add(photo.url);
    shots.push(photo);
    if (shots.length === max) break;
  }
  return shots;
}

function shotsHtml(shots, className) {
  if (!shots.length) return "";
  return `<i class="${className}" aria-hidden="true">${shots.map((photo) => `<span><img src="${escapeHtml(photo.url)}" alt="" loading="lazy" decoding="async"></span>`).join("")}</i>`;
}

// Vitrine d'un rayon dans l'armoire de l'accueil : ses photos, sa légende, et un état soigné s'il n'a pas encore de photo.
function rayonShotsHtml(shots, label) {
  const initial = escapeHtml(label.trim().charAt(0).toLocaleUpperCase("fr"));
  return `<i class="rayon-shots${shots.length ? "" : " is-empty"}" data-initial="${initial}" aria-hidden="true">${shots.map((photo) => `<span><img src="${escapeHtml(photo.url)}" alt="" loading="lazy" decoding="async"></span>`).join("")}<small class="rayon-cap"><b>${escapeHtml(label)}</b>Découvrir le rayon</small></i>`;
}

// Avantage Famille (étape 2) : le cartouche existant (présentation, dimensions, couleurs et pictogramme inchangés), sans
// bouton : l'activation reste celle du panier. Le taux est celui enregistré dans Orkhan Manager ; sans taux publié, le
// texte reste exact sans pourcentage.
function familleHtml(rate) {
  const title = rate ? `${rate} de remise toute l’année pour nos familles adoptantes` : "Une remise toute l’année pour nos familles adoptantes";
  const text = "Lors des opérations promotionnelles non cumulables, le tarif le plus avantageux est automatiquement appliqué.";
  return FAMILLE_BADGE + `<div class="famille-copy"><p class="kicker">Réservé aux familles de l’élevage</p><h2 id="famille-title">${title}</h2><p>${text}</p><p class="famille-note">Activez votre avantage dans le panier avec le numéro de puce de votre chien ou votre Code Famille, avant le paiement.</p></div></section>`;
}
const FAMILLE_BADGE = '<section class="famille" aria-labelledby="famille-title" data-tilt><span class="home-promise-badge" aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false"><path d="M9 7h35l16 25-16 25H9a5 5 0 0 1-5-5V12a5 5 0 0 1 5-5Z"/><circle cx="13" cy="32" r="3"/><text x="34" y="42" text-anchor="middle">%</text></svg></span>';

// Bandeau des offres en cours parmi des fiches ; lien vers la page de marque quand toutes les offres concernent une seule
// marque qui a sa page (sauf sur cette page même).
function offerBanner(catalogue, fiches, { linkToBrand = true } = {}) {
  const offers = offersAmong(runningOffers(catalogue), fiches);
  if (!offers.length) return "";
  const references = new Set(offers.flatMap((offer) => offer.productReferences));
  const brands = new Map();
  for (const fiche of fiches) {
    if (fiche.recipe && fiche.recipe.brand && fiche.variants.some((variant) => references.has(variant.reference))) brands.set(brandKey(fiche.recipe.brand), fiche.recipe.brand);
  }
  const brand = brands.size === 1 ? [...brands.values()][0] : null;
  let href = null;
  if (brand && linkToBrand) {
    for (const rubrique of Object.values(RUBRIQUES)) {
      const card = cardsFor(rubrique, fiches, catalogue.brandCards).find((candidate) => brandKey(candidate.brand) === brandKey(brand));
      if (card) { href = `${ALIMENTATION_PATH}${rubrique.key}/${card.slug}/`; break; }
    }
  }
  return offerBannerHtml(offers, { brand, href });
}

function stageHtml(title, subtitle, options = {}) {
  const heading = escapeHtml(title).replace(/ (pour chiens)$/, " <em>$1</em>");
  const budget = options.budget === true;
  const eyebrow = budget ? "Élevage de la Dynastie d’Orkhan" : "La boutique de la Dynastie d’Orkhan";
  return `<section class="stage${budget ? " stage-budget" : ""}">${WAVE}<div class="stage-copy"><p class="eyebrow">${eyebrow}</p><h1>${heading}</h1>${subtitle ? `<p class="stage-lede">${escapeHtml(subtitle)}</p>` : ""}`
    + (budget ? '</div>' : `<p class="stage-actions"><a class="btn-gold" href="#rayons-title">Découvrir les rayons</a><a class="btn-ghost" href="${ALIMENTATION_PATH}">Toute l’alimentation</a></p></div>`)
    + `<figure class="stage-tableau"><img src="${BANNER.src}" alt="${escapeHtml(BANNER.alt)}" width="${BANNER.width}" height="${BANNER.height}" fetchpriority="high" decoding="async">${budget ? "<figcaption>Nos Cavaliers King Charles &amp; nos Bullmastiffs</figcaption>" : ""}</figure></section>`;
}

function heroHtml(title, subtitle, compact, subtitleHtml, extra = {}) {
  if (!compact) return stageHtml(title, subtitle, extra);
  const shots = shotsHtml(extra.shots || [], "page-head-shots");
  return `<section class="page-head${shots ? " has-shots" : ""}">${WAVE}<div class="page-head-copy"><p class="eyebrow">${extra.eyebrow || "Élevage de la Dynastie d’Orkhan"}</p><h1>${escapeHtml(title)}</h1>${subtitle ? `<p class="page-head-sub">${subtitleHtml || escapeHtml(subtitle)}</p>` : ""}</div>${shots}</section>`;
}

// Outils existants (calculateur de ration du site public, Mon budget croquettes), rappelés là où ils sont utiles.
function toolsHtml(compact) {
  const cards = `<a class="tool-card" href="${RATION_CALCULATOR_URL}"><span class="tool-num" aria-hidden="true">01</span><strong>Calculateur de ration</strong><span>La ration quotidienne de votre chien, selon son poids et l’énergie de ses croquettes.</span><em>Calculer la ration <b aria-hidden="true">→</b></em></a>`
    + `<a class="tool-card" href="${BUDGET_PATH}"><span class="tool-num" aria-hidden="true">02</span><strong>Mon budget croquettes</strong><span>Durée d’un sac, coût par jour et sur 30 jours, prochain achat à anticiper.</span><em>Estimer mon budget <b aria-hidden="true">→</b></em></a>`;
  if (compact) return `<aside class="tool-strip" aria-label="Outils croquettes">${cards}</aside>`;
  return `<section class="home-section home-tools" aria-labelledby="outils-title">${WAVE}<div class="home-tools-copy"><p class="kicker">Bien nourrir</p><h2 id="outils-title">Deux outils pour bien gérer <em>son alimentation</em></h2><p class="home-tools-lede">Calculez la ration quotidienne de votre chien et estimez votre budget croquettes en quelques instants.</p></div><div class="tool-grid">${cards}</div></section>`;
}

// Sélection de l'accueil : articles en stock avec photo, pris à tour de rôle dans chaque rayon, dans l'ordre du Manager.
function selectionFiches(fiches, max = 8) {
  const pools = RAYONS.map((rayon) => fiches.filter((fiche) => fiche.shelf === rayon.key && !fiche.onRequest && fiche.photos.length && (fiche.state === "in_stock" || fiche.state === "low_stock")));
  const picked = [];
  for (let rank = 0; picked.length < max && pools.some((pool) => pool[rank]); rank += 1) {
    for (const pool of pools) if (pool[rank] && picked.length < max) picked.push(pool[rank]);
  }
  return picked;
}

function rayonsNav(current) {
  return `<nav class="rayon-chips" aria-label="Rayons">${RAYONS.map((rayon) => `<a href="/rayons/${rayon.slug}/"${rayon.key === current ? ' aria-current="page"' : ""}>${rayon.label}</a>`).join("")}</nav>`;
}

function emptyRayon() {
  return '<p class="rayon-empty">Produits prochainement disponibles.</p>';
}

// Chaque zone est un lien ordinaire (clic, clavier, toucher) ; aucun accès ne dépend du survol.
function sceneHtml(scene) {
  if (!scene) return "";
  const zones = RAYONS.filter((rayon) => scene.zones?.[rayon.key]).map((rayon) => {
    const zone = scene.zones[rayon.key];
    const label = `Rayon ${rayon.label}${zone.product ? ` : ${zone.product}` : ""}`;
    // Petits produits (médaille, flacon) : zone tactile élargie sur mobile pour atteindre environ 44 px.
    return `<a class="scene-zone scene-label-${zone.labelAt || "bottom"}${zone.width < 10 ? " scene-zone-small" : ""}" href="/rayons/${rayon.slug}/" aria-label="${escapeHtml(label)}" style="left:${zone.left}%;top:${zone.top}%;width:${zone.width}%;height:${zone.height}%"><span aria-hidden="true">${rayon.label}</span></a>`;
  }).join("");
  const srcset = (scene.sources || []).map(([url, width]) => `${url} ${width}w`).join(", ");
  return `<section class="home-section home-scene" aria-labelledby="scene-title"><h2 id="scene-title">Explorez la boutique</h2><p class="scene-hint">Chaque produit de cette image ouvre son rayon : cliquez ou touchez un repère numéroté.</p>`
    + `<div class="scene-frame"><img src="${scene.image}"${srcset ? ` srcset="${srcset}" sizes="(max-width: 1220px) calc(100vw - 28px), 1180px"` : ""} alt="${escapeHtml(scene.alt)}" width="${scene.width}" height="${scene.height}" decoding="async">${zones}</div><ol class="scene-legend">${RAYONS.filter((rayon) => scene.zones?.[rayon.key]).map((rayon) => `<li><a href="/rayons/${rayon.slug}/">${rayon.label}</a></li>`).join("")}</ol></section>`;
}

function latestFiches(fiches) {
  return fiches.filter((fiche) => fiche.isNew && fiche.shelf && !fiche.onRequest)
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
}

function renderAccueil(catalogue) {
  const fiches = catalogueFiches(catalogue);
  const nouveautes = latestFiches(fiches).slice(0, 12);
  const selection = selectionFiches(fiches);
  const parcoursShots = (key) => (PARCOURS[key] || []).map((item) => ({ url: item.photo }));
  const tiles = RAYONS.map((rayon) => {
    const shots = [...parcoursShots(rayon.key), ...shotsOf(fiches.filter((fiche) => fiche.shelf === rayon.key && !fiche.showcase))].slice(0, 3);
    return `<a class="rayon-tile" href="/rayons/${rayon.slug}/"><strong>${rayon.label}</strong><span>${Object.values(rayon.subcategories).join(" · ")}</span>`
      + `<em aria-hidden="true"><b>→</b></em>${rayonShotsHtml(shots, rayon.label)}</a>`;
  }).join("");
  const onRequestShots = rayonShotsHtml(shotsOf(fiches.filter((fiche) => fiche.onRequest)), "Sur commande");
  const body = `<section class="home-section home-rayons" aria-labelledby="rayons-title"><div class="section-head"><p class="kicker">La boutique en six univers</p><h2 id="rayons-title">Nos rayons</h2></div><div class="rayon-grid">${tiles}<a class="rayon-tile" href="/sur-demande/"><strong>Produits sur commande</strong><span>Découvrez les produits proposés sur commande.</span><em aria-hidden="true"><b>→</b></em>${onRequestShots}</a></div></section>`
    + familleHtml(familyRateOf(catalogue))
    + offerBanner(catalogue, fiches)
    + (nouveautes.length ? `<section class="home-section" id="nouveautes" aria-labelledby="nouveautes-title"><div class="nouveautes-heading"><div class="section-head"><p class="kicker">Tout juste arrivés</p><h2 id="nouveautes-title">Nos nouveautés</h2></div><div class="nouveautes-controls"><button type="button" class="nouveautes-arrow" data-carousel-prev aria-label="Nouveautés précédentes" aria-controls="nouveautes-list" disabled>←</button><button type="button" class="nouveautes-arrow" data-carousel-next aria-label="Nouveautés suivantes" aria-controls="nouveautes-list">→</button></div></div><div class="nouveautes-carousel" id="nouveautes-list" role="region" aria-label="Derniers produits publiés" tabindex="0">${nouveautes.map(ficheCard).join("")}</div><a class="nouveautes-all" href="/nouveautes/">Voir toutes les nouveautés</a></section>` : "")
    + (selection.length ? `<section class="home-section home-selection" id="selection" aria-labelledby="selection-title"><div class="section-head"><p class="kicker">En stock à l’élevage</p><h2 id="selection-title">La sélection de l’élevage</h2><p class="section-lede">Un aperçu de chaque rayon, parmi les produits que nous utilisons et recommandons.</p></div><div class="product-grid">${selection.map(ficheCard).join("")}</div></section>` : "")
    + sceneHtml(SCENE)
    + toolsHtml(false)
    + '<section class="home-section home-promises"><p><strong>Retrait gratuit à l’élevage</strong> pour les articles de la boutique</p><p><strong>Paiement sécurisé</strong> en ligne</p></section>';
  return page({
    title: "Boutique Dynastie d’Orkhan | Alimentation et accessoires pour chiens",
    description: "Découvrez notre boutique pour chiens : croquettes, friandises, médailles, colliers, jouets, accessoires et produits de soin.",
    canonical: "/",
    hero: heroHtml("Alimentation, soins et accessoires pour chiens", "Croquettes, friandises, médailles, colliers, jouets et produits de soin."),
    body,
    scripts: nouveautes.length ? '<script src="/assets/nouveautes-carousel.js" defer></script>' : ""
  });
}

// Onglet Promotions : mêmes cartes, articles avec remise ciblée ou offre X + Y en cours ; message si aucune.
function renderPromotions(catalogue) {
  if (!catalogue.available) return null;
  // Remises, offres et conditionnements avec bonus encore disponibles.
  const items = catalogueFiches(catalogue).filter((fiche) => !fiche.showcase && (fiche.promo || fiche.offer || fiche.variants.some(bonusOf)));
  return page({
    title: "Promotions | Boutique Dynastie d'Orkhan",
    description: "Les remises et offres en cours à la boutique de l'Élevage de la Dynastie d'Orkhan.",
    canonical: "/promotions/",
    hero: heroHtml("Promotions", "Les remises et les offres en cours.", true),
    body: `<section class="rayon-listing"><h2>Promotions en cours</h2>${items.length ? `<div class="product-grid">${items.map(ficheCard).join("")}</div>` : '<p class="rayon-empty">Aucune promotion en cours actuellement.</p>'}</section>`
  });
}

function renderNouveautes(catalogue, requestedPage = 1) {
  const items = latestFiches(catalogueFiches(catalogue));
  const pageNumber = Number(requestedPage);
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) return null;
  const pageSize = 24;
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  if (pageNumber > pages) return null;
  const pageItems = items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize);
  const link = (number, label) => `<a href="/nouveautes/${number > 1 ? `?page=${number}` : ""}">${label}</a>`;
  const pagination = pages > 1 ? `<nav class="pagination" aria-label="Pages des nouveautés">${pageNumber > 1 ? link(pageNumber - 1, "← Précédente") : ""}<span>Page ${pageNumber} sur ${pages}</span>${pageNumber < pages ? link(pageNumber + 1, "Suivante →") : ""}</nav>` : "";
  return page({
    title: `Toutes les nouveautés${pageNumber > 1 ? ` — page ${pageNumber}` : ""} | Boutique Dynastie d'Orkhan`,
    description: "Retrouvez tous les produits récemment publiés dans la boutique de l'Élevage de la Dynastie d'Orkhan.",
    canonical: `/nouveautes/${pageNumber > 1 ? `?page=${pageNumber}` : ""}`,
    hero: heroHtml("Toutes les nouveautés", "Les derniers produits publiés dans la boutique.", true),
    body: `<section class="rayon-listing"><h2>Nos nouveautés</h2>${pageItems.length ? `<div class="product-grid">${pageItems.map(ficheCard).join("")}</div>` : '<p class="rayon-empty">Aucune nouveauté pour le moment.</p>'}${pagination}</section>`
  });
}

function recipeEmpty(fiches, options) {
  return recipeFilters(fiches, options) ? '<p class="rayon-empty" data-recipe-empty hidden>Aucune recette ne correspond à ces filtres. Réinitialisez-les pour revoir toutes les croquettes.</p>' : "";
}

// Menu « Trier par » (assets/product-sort.js) : révélé par JavaScript, l'ordre par défaut est celui du Manager.
const SORT_CHOICES = [["defaut", "Par défaut"], ["prix-asc", "Prix : du moins cher au plus cher"], ["prix-desc", "Prix : du plus cher au moins cher"], ["recents", "Plus récents"], ["nom-asc", "Nom : A à Z"], ["nom-desc", "Nom : Z à A"]];

function sortBar(fiches) {
  if (fiches.length < 2) return "";
  return `<div class="sort-bar" data-sort-bar hidden><label><span>Trier par</span><select name="tri">${SORT_CHOICES.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label><p class="sort-note" data-sort-note role="status" aria-live="polite"></p></div>`;
}

const ALIMENTATION_PATH = "/rayons/alimentation/";

function brandCardHtml(rubrique, card) {
  const photo = card.photo ? photoHtml(card.photo, "") : `<span class="product-tile-placeholder">Photo à venir</span>`;
  return `<a class="brand-card" href="${ALIMENTATION_PATH}${rubrique.key}/${card.slug}/"><span class="brand-card-photo">${photo}</span><span class="brand-card-name">${escapeHtml(card.name)}</span><span class="brand-card-count">${card.count} produit${card.count > 1 ? "s" : ""}</span></a>`;
}

// Accès commerciaux vers Orkhan Nutrition et la livraison locale (page du rayon et pages de marque). Le seuil de
// livraison gratuite n'est pas écrit ici : assets/alimentation-acces.js le lit en direct dans le Manager.
const NUTRITION_ANCHOR = "/rayons/alimentation/croquettes/#orkhan-nutrition";
function accessCardsHtml(catalogue, { products = 0, brands = 0, compact = false } = {}) {
  const local = catalogue.localDeliveryEnabled === true;
  if (compact) {
    return `<div class="access-compact"><a href="${NUTRITION_ANCHOR}"><strong>Orkhan Nutrition</strong><span>Accompagnement alimentaire personnalisé et gratuit</span></a>`
      + (local ? `<a href="${LOCAL_DELIVERY_ANCHOR}"><strong>Livraison locale</strong><span>Vérifiez si votre commune est desservie</span></a>` : "") + "</div>";
  }
  const brandLabel = brands > 1 ? `${brands} marques` : `${brands} marque`;
  return `<div class="access-cards"><a class="access-card" href="${ALIMENTATION_PATH}croquettes/"><strong>Toutes nos croquettes</strong><span>${products} produit${products > 1 ? "s" : ""} · ${brandLabel}</span><em>Découvrir toutes les croquettes</em></a>`
    + `<a class="access-card" href="${NUTRITION_ANCHOR}"><strong>Orkhan Nutrition</strong><span>Votre accompagnement alimentaire personnalisé et gratuit.</span><em>Découvrir le service</em></a>`
    + (local ? `<a class="access-card" href="${LOCAL_DELIVERY_ANCHOR}"><strong>Livraison locale</strong><span data-access-threshold>Livraison gratuite dans les communes desservies, selon le montant d’achat.</span><em>Vérifier ma commune</em></a>` : "")
    + "</div>";
}

// Page du rayon Alimentation : deux entrées, Croquettes et Friandises, chacune avec ses cartes par marque et un accès à
// tous les produits de la rubrique. Les autres sous-catégories (pâtées, compléments…) restent listées en dessous.
function renderAlimentationRayon(catalogue, rayon) {
  const fiches = catalogueFiches(catalogue).filter((fiche) => fiche.shelf === rayon.key && !fiche.showcase);
  const blocks = Object.values(RUBRIQUES).map((rubrique) => {
    const items = fichesOf(fiches, rubrique);
    if (!items.length) return "";
    const cards = cardsFor(rubrique, fiches, catalogue.brandCards);
    return `<section class="rubrique-block" aria-labelledby="rubrique-${rubrique.key}"><div class="rubrique-heading"><h2 class="subcategory-title" id="rubrique-${rubrique.key}">${rubrique.label}</h2><a class="rubrique-all" href="${ALIMENTATION_PATH}${rubrique.key}/">${rubrique.all} (${items.length})</a></div>`
      + (rubrique.key === "croquettes" ? accessCardsHtml(catalogue, { products: items.length, brands: cards.length }) + '<h3 class="access-brands-title">Acheter par marque</h3>' : "")
      + (cards.length ? `<div class="brand-grid">${cards.map((card) => brandCardHtml(rubrique, card)).join("")}</div>` : "") + "</section>";
  }).join("");
  const others = fiches.filter((fiche) => !RUBRIQUES[fiche.subcategory]);
  let listing = blocks + (others.length ? `<h2 class="subcategory-title">Alimentation humide</h2><div class="product-grid">${others.map(ficheCard).join("")}</div>` : "");
  if (!catalogue.available) listing = '<p class="rayon-empty">Le catalogue est momentanément indisponible. Merci de réessayer dans quelques instants.</p>';
  else if (!listing) listing = emptyRayon();
  return page({
    title: `${rayon.label} | Boutique Dynastie d'Orkhan`,
    description: "Rayon Alimentation de la boutique de l'Élevage de la Dynastie d'Orkhan : croquettes et friandises, à parcourir par marque.",
    canonical: ALIMENTATION_PATH,
    hero: heroHtml(rayon.label, "Croquettes · Friandises", true, '<a href="#rubrique-croquettes">Croquettes</a> · <a href="#rubrique-friandises">Friandises</a>', { eyebrow: "Rayon", shots: shotsOf(fiches) }),
    body: `${rayonsNav(rayon.key)}${catalogue.available ? offerBanner(catalogue, fiches) : ""}<section class="rayon-listing" aria-label="Articles du rayon ${escapeHtml(rayon.label)}">${listing}</section>`,
    scripts: blocks.includes("data-access-threshold") ? '<script src="/assets/alimentation-acces.js" defer></script>' : ""
  });
}

// Lot 3 : présentation commerciale d'Orkhan Nutrition dans le rayon Croquettes. Texte statique (aucun prix, aucun stock),
// accès existants vers l'espace client. Service gratuit et facultatif : l'achat de croquettes reste possible sans compte.
const ACCOUNT_URL = "https://compte.dynastiedorkhan.com";
const NUTRITION_ICONS = {
  fiche: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  ration: '<path d="M4 11h16l-1.6 7.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z"/><path d="M8 11c0-2.4 1.6-4 4-4s4 1.6 4 4M12 4v3"/>',
  budget: '<circle cx="12" cy="12" r="8.5"/><path d="M15.4 8.8a4 4 0 1 0 0 6.4M7.5 11h5M7.5 13.4h5"/>',
  comparaison: '<path d="M12 4v16M6 20h12M12 7 5 9l-2.4 5a3.4 3.4 0 0 0 6.8 0L7 9m5-2 7 2 2.4 5a3.4 3.4 0 0 1-6.8 0L17 9"/>',
  transition: '<path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5"/>',
  suivi: '<path d="M4 19V5M4 19h16"/><path d="m7 15 3.5-4 3 2.5L19 7"/>',
  renouvellement: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 15l2 2 4-4"/>',
  actualisation: '<path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12A7.5 7.5 0 0 1 17.5 6.9"/><path d="M17.5 3v4h-4M6.5 21v-4h4"/>',
  espace: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6"/>'
};
// [pictogramme, intitulé complet (ordinateur), intitulé court (smartphone : grille de deux colonnes)]
const NUTRITION_BENEFITS = [
  ["fiche", "Fiche alimentaire personnalisée", "Fiche personnalisée"],
  ["ration", "Ration quotidienne et répartition des repas", "Ration et repas"],
  ["budget", "Budget journalier, mensuel et annuel", "Budget jour, mois, an"],
  ["comparaison", "Comparaison des aliments", "Comparaison des aliments"],
  ["transition", "Plan de transition alimentaire", "Plan de transition"],
  ["suivi", "Suivi du poids et du stock de croquettes", "Suivi poids et stock"],
  ["renouvellement", "Prévision du prochain renouvellement", "Prochain renouvellement"],
  ["actualisation", "Actualisation gratuite de la fiche alimentaire", "Fiche actualisée gratuitement"],
  ["espace", "Espace client personnel accessible à tout moment", "Espace client permanent"]
];
const NUTRITION_STEPS = [
  ["Présentez-nous votre chien", "Renseignez son profil depuis votre espace personnel."],
  ["Demandez votre fiche alimentaire", "Nous préparons une fiche adaptée à ses besoins et à votre budget."],
  ["Profitez d’un suivi personnalisé", "Retrouvez votre fiche, vos informations alimentaires et vos outils de suivi dans votre espace client."]
];
function nutritionShowcaseHtml() {
  const icon = (key) => `<svg class="nutri-icon" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${NUTRITION_ICONS[key]}</svg>`;
  const benefits = NUTRITION_BENEFITS.map(([key, label, short]) => `<li>${icon(key)}<span class="nutri-full">${escapeHtml(label)}</span><span class="nutri-short">${escapeHtml(short)}</span></li>`).join("");
  const steps = NUTRITION_STEPS.map(([title, text], index) => `<li><span class="nutri-step-num" aria-hidden="true">${index + 1}</span><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></div></li>`).join("");
  return `<p class="rayon-jump"><a class="btn-primary" href="#catalogue-croquettes">Voir les croquettes <span aria-hidden="true">↓</span></a></p><section class="nutrition-showcase" id="orkhan-nutrition" aria-labelledby="nutrition-title"><div class="nutri-main"><div class="nutri-copy"><p class="nutri-kicker">Orkhan Nutrition</p><h2 id="nutrition-title">Bien plus qu’un sac de croquettes.</h2>`
    + `<p class="nutri-lede">Parce que chaque chien est différent, nous vous proposons un accompagnement alimentaire personnalisé et gratuit.</p>`
    + `<p>Nous vous aidons à choisir son alimentation, à déterminer sa ration quotidienne et à maîtriser votre budget, tout en tenant compte de ses besoins.</p>`
    + `<p class="nutri-signature">Ses croquettes. Ses besoins. Votre budget.</p>`
    + `<p class="nutri-actions"><a class="btn-gold" href="${ACCOUNT_URL}/nutrition/demande">Demander ma fiche alimentaire</a><a class="btn-ghost" href="${ACCOUNT_URL}/">Accéder à mon espace personnel</a></p>`
    + `<p class="nutri-reassure">Service gratuit et facultatif, sans abonnement et sans engagement. L’achat de croquettes reste possible sans compte.</p></div>`
    + `<ul class="nutri-benefits" aria-label="Les avantages d’Orkhan Nutrition">${benefits}</ul></div>`
    + `<div class="nutri-how"><h3>Comment ça marche ?</h3><ol class="nutri-steps">${steps}</ol></div></section>`;
}

// Chantier 5 : présentation permanente du service Croquettes (décision 01) et, si le service est ouvert dans Orkhan
// Manager, vérification de commune et calendrier des quatre prochaines semaines (assets/livraison-locale.js, données
// lues en direct : aucun seuil, frais, commune ni date n'est écrit dans cette page mise en cache). Aucun fournisseur,
// aucune promesse médicale ou nutritionnelle, aucun abonnement.
function croquettesServiceHtml(catalogue) {
  const local = catalogue.localDeliveryEnabled === true;
  const points = [
    ["Des prix compétitifs", "Des tarifs étudiés, sans abonnement ni engagement : vous commandez quand vous le souhaitez."],
    ...(local ? [["La livraison locale", "Livraison à domicile selon le calendrier des tournées, dans les communes desservies. Livraison gratuite dès un montant d’achat, sinon une petite participation : les conditions exactes s’affichent ci-dessous et au panier."]] : []),
    ["Le retrait gratuit à l’élevage", "Sans minimum d’achat, sur rendez-vous."],
    ["Un accompagnement personnalisé", "Calcul de ration, estimation du budget et fiche Orkhan Nutrition pour vous aider à choisir. Ce sont des repères informatifs : pour toute question de santé, votre vétérinaire reste votre interlocuteur."],
    ["Ouvert à tous les propriétaires de chiens", "Quelle que soit sa race, que votre chien vienne de mon élevage ou non."]
  ];
  const list = points.map(([title, text]) => `<li><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></li>`).join("");
  const delivery = local
    ? `<section class="local-delivery" id="livraison-locale" aria-labelledby="livraison-locale-title" data-local-delivery><h2 id="livraison-locale-title">Livraison locale : votre commune est-elle desservie ?</h2>`
      + `<div class="ld-layout"><div class="ld-panel">`
      + `<div class="ld-figures" data-ld-figures aria-live="polite" hidden></div>`
      + `<div class="ld-filters" data-ld-filters role="group" aria-label="Afficher les tournées" hidden></div>`
      + `<div class="ld-search"><form class="local-delivery-search" data-local-delivery-form role="search"><label for="livraison-commune">Commune ou code postal</label><div><input id="livraison-commune" name="commune" type="search" autocomplete="off" inputmode="search" minlength="2" maxlength="60" placeholder="Ex. 59234 ou Monchecourt" required><button type="submit" class="btn-primary">Vérifier</button></div><ul class="ld-suggest" id="ld-suggest" data-ld-suggest role="listbox" hidden></ul></form>`
      + `<div class="local-delivery-result" data-local-delivery-result aria-live="polite"></div></div>`
      + `<div class="ld-terms" data-ld-terms hidden></div></div>`
      + `<div class="ld-map" data-ld-map hidden><svg class="ld-plan" data-ld-plan role="img" aria-label="Carte des communes livrées, par jour de tournée"><g data-ld-world><g data-ld-communes></g><path class="ld-border" data-ld-border></path><path class="ld-hover" data-ld-hover></path><path class="ld-selection" data-ld-selection></path></g><g class="ld-marks" data-ld-marks></g></svg>`
      + `<div class="ld-legend" data-ld-legend aria-hidden="true"></div>`
      + `<div class="ld-zoom"><button type="button" data-ld-zoom-in aria-label="Zoomer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" data-ld-zoom-out aria-label="Dézoomer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button><button type="button" data-ld-zoom-reset aria-label="Recentrer la carte"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div>`
      + `<div class="ld-scale" aria-hidden="true"><span data-ld-scale-text>5 km</span><div class="ld-scale-bar" data-ld-scale-bar></div></div><div class="ld-source">Contours : IGN Admin Express · noms et codes postaux : API géographique</div><div class="ld-hint" data-ld-hint aria-hidden="true">Ctrl + molette pour zoomer</div>`
      + `<div class="ld-tooltip" data-ld-tooltip role="tooltip"></div>`
      + `<div class="ld-card" data-ld-card aria-live="polite"><button type="button" class="ld-card-close" data-ld-card-close aria-label="Fermer la fiche"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button><h3 data-ld-card-name></h3><p class="ld-card-cp" data-ld-card-cp></p><span class="ld-badge" data-ld-card-badge></span><p class="ld-card-detail" data-ld-card-detail></p></div></div></div>`
      + `<h3>Prochaines tournées</h3><div class="local-delivery-calendar" data-local-delivery-calendar aria-live="polite"><p>Chargement du calendrier…</p></div>`
      + `<p class="local-delivery-note">Les dates tiennent compte des heures limites de commande, des fermetures et des places disponibles. La date de livraison de votre commande est confirmée au panier, selon la disponibilité de tous vos articles.</p></section>`
    : "";
  return `<section class="croquettes-service" aria-labelledby="croquettes-service-title"><p class="kicker">Le service Croquettes</p><h2 id="croquettes-service-title">Prix, retrait, livraison : un service simple.</h2><ul class="croquettes-service-points">${list}</ul>`
    + `<p class="croquettes-service-contact">Une question ? Contactez-moi au <a href="tel:+33327990364">03 27 99 03 64</a> ou via <a href="https://www.dynastiedorkhan.com/contact/">le formulaire de contact</a>. <a href="/conditions-generales-de-vente/">Conditions générales de vente</a>.</p></section>${delivery}`;
}

// /rayons/alimentation/<rubrique>/ (toute la rubrique) et /rayons/alimentation/<rubrique>/<marque>/ (une marque).
function renderAlimentation(catalogue, rubriqueKey, brandSlug) {
  const rubrique = rubriqueByKey(rubriqueKey);
  const rayon = rayonBySlug("alimentation");
  if (!rubrique || !rayon) return null;
  const fiches = catalogueFiches(catalogue).filter((fiche) => fiche.shelf === rayon.key && !fiche.showcase);
  let items = fichesOf(fiches, rubrique);
  let card = null;
  if (brandSlug) {
    card = cardsFor(rubrique, fiches, catalogue.brandCards).find((candidate) => candidate.slug === brandSlug);
    if (!card) return null;
    items = fichesForCard(rubrique, fiches, card);
  }
  const base = `${ALIMENTATION_PATH}${rubrique.key}/`;
  const title = card ? `${rubrique.label} ${card.name}` : rubrique.all;
  const crumbs = `<nav class="breadcrumb" aria-label="Fil d’Ariane"><a href="/">Accueil</a> › <a href="${ALIMENTATION_PATH}">${rayon.label}</a> › ${card ? `<a href="${base}">${rubrique.label}</a> › <span>${escapeHtml(card.name)}</span>` : `<span>${rubrique.label}</span>`}</nav>`;
  let listing;
  if (!catalogue.available) listing = '<p class="rayon-empty">Le catalogue est momentanément indisponible. Merci de réessayer dans quelques instants.</p>';
  else if (!items.length) listing = emptyRayon();
  else {
    const filters = rubrique.key === "croquettes" ? recipeFilters(items, { showBrand: !card }) : "";
    listing = `${rubrique.key === "croquettes" && card ? accessCardsHtml(catalogue, { compact: true }) : ""}${filters}${sortBar(items)}<div class="product-grid">${items.map((fiche, index) => ficheTile(fiche, index)).join("")}</div>${filters ? recipeEmpty(items, { showBrand: !card }) : ""}`;
  }
  const service = rubrique.key === "croquettes" && !card ? nutritionShowcaseHtml() + croquettesServiceHtml(catalogue) : "";
  const scripts = (listing.includes("data-recipe-filters") ? '<script src="/assets/recipe-filters.js" defer></script>' : "") + (listing.includes("data-sort-bar") ? '<script src="/assets/product-sort.js" defer></script>' : "")
    + (service.includes("data-local-delivery") ? '<script src="/assets/livraison-locale.js" defer></script>' : "");
  return page({
    title: `${title} | Boutique Dynastie d'Orkhan`,
    description: card ? `${rubrique.label} ${card.name} : tous les produits de la marque à la boutique de l'Élevage de la Dynastie d'Orkhan.` : `${rubrique.all} de la boutique de l'Élevage de la Dynastie d'Orkhan, toutes marques.`,
    canonical: card ? `${base}${card.slug}/` : base,
    hero: heroHtml(title, card ? `Tous les produits ${card.name} en ${rubrique.label.toLocaleLowerCase("fr")}` : "Toutes les marques", true, null, { eyebrow: `Rayon ${rayon.label}`, shots: shotsOf(items) }),
    body: `${rayonsNav(rayon.key)}${crumbs}${card ? offerBanner(catalogue, items, { linkToBrand: false }) : ""}${service}<section class="rayon-listing"${rubrique.key === "croquettes" && !card ? ' id="catalogue-croquettes"' : ""} aria-label="${escapeHtml(title)}">${listing}</section>${rubrique.key === "croquettes" && items.length ? toolsHtml(true) : ""}`,
    scripts
  });
}

function renderRayon(catalogue, slug) {
  const rayon = rayonBySlug(slug);
  if (!rayon) return null;
  if (rayon.key === "ALIMENTATION") return renderAlimentationRayon(catalogue, rayon);
  const fiches = catalogueFiches(catalogue).filter((fiche) => fiche.shelf === rayon.key && !fiche.showcase);
  const parcours = PARCOURS[rayon.key] || [];
  let listing;
  let anchors = null;
  if (!catalogue.available && !parcours.length) listing = '<p class="rayon-empty">Le catalogue est momentanément indisponible. Merci de réessayer dans quelques instants.</p>';
  else if (!fiches.length && !parcours.length) listing = emptyRayon();
  else {
    const sections = Object.entries(rayon.subcategories).map(([key, label]) => [label, fiches.filter((fiche) => fiche.subcategory === key)]).filter(([, items]) => items.length);
    const others = fiches.filter((fiche) => !rayon.subcategories[fiche.subcategory]);
    const grouped = sections.length > 1 || (sections.length === 1 && others.length);
    if (grouped) anchors = sections.map(([label], index) => `<a href="#section-${index + 1}">${escapeHtml(label)}</a>`).join(" · ");
    listing = (parcours.length ? `<div class="product-grid">${parcours.map(parcoursCard).join("")}</div>` : "")
      + (grouped
        ? sections.map(([label, items], index) => `<span class="anchor" id="section-${index + 1}"></span><h2 class="subcategory-title">${escapeHtml(label)}</h2>${recipeFilters(items)}<div class="product-grid">${items.map(ficheCard).join("")}</div>${recipeEmpty(items)}`).join("")
          + (others.length ? `<h2 class="subcategory-title">Autres articles</h2><div class="product-grid">${others.map(ficheCard).join("")}</div>` : "")
        : fiches.length ? `${recipeFilters(fiches)}<div class="product-grid">${fiches.map(ficheCard).join("")}</div>${recipeEmpty(fiches)}` : "");
  }
  return page({
    title: `${rayon.label} | Boutique Dynastie d'Orkhan`,
    description: `Rayon ${rayon.label} de la boutique de l'Élevage de la Dynastie d'Orkhan : ${Object.values(rayon.subcategories).join(", ").toLocaleLowerCase("fr")}.`,
    canonical: `/rayons/${rayon.slug}/`,
    hero: heroHtml(rayon.label, Object.values(rayon.subcategories).join(" · "), true, anchors, { eyebrow: "Rayon", shots: [...parcours.map((item) => ({ url: item.photo })), ...shotsOf(fiches)].slice(0, 3) }),
    body: `${rayonsNav(rayon.key)}<section class="rayon-listing" aria-label="Articles du rayon ${escapeHtml(rayon.label)}">${listing}</section>`,
    scripts: listing.includes("data-recipe-filters") ? '<script src="/assets/recipe-filters.js" defer></script>' : ""
  });
}

function renderSurDemande(catalogue) {
  const fiches = catalogueFiches(catalogue).filter((fiche) => fiche.onRequest);
  return page({
    title: "Produits sur commande | Boutique Dynastie d'Orkhan",
    description: "Produits sur commande de l'Élevage de la Dynastie d'Orkhan : commandés auprès de notre fournisseur après votre achat, retrait à l'élevage.",
    canonical: "/sur-demande/",
    hero: heroHtml("Produits sur commande", "Découvrez les produits proposés sur commande. Pour connaître les disponibilités et les modalités, contactez l’élevage.", true, 'Découvrez les produits proposés sur commande. Pour connaître les disponibilités et les modalités, <a href="https://www.dynastiedorkhan.com/contact/">contactez l’élevage</a>.', { shots: shotsOf(fiches) }),
    body: `${rayonsNav(null)}<section class="rayon-listing">${fiches.length ? `<div class="product-grid">${fiches.map(ficheCard).join("")}</div>` : '<p class="rayon-empty">Aucun produit sur commande pour le moment.</p>'}</section>`
  });
}

// C5 / CAT-02 : chaque variante garde sa référence, son prix, son stock et sa galerie résolue par le Manager.
function renderFiche(catalogue, slug) {
  if (!catalogue.available || typeof slug !== "string" || !FICHE_SLUG.test(slug)) return null;
  const fiche = findFiche(catalogueFiches(catalogue), slug);
  if (!fiche) return null;
  const rayon = rayonByKey(fiche.shelf);
  const croquettes = fiche.subcategory === "croquettes";
  const offers = runningOffers(catalogue);
  const selected = fiche.variants.find((variant) => variant.reference === slug) || fiche.variants.find((variant) => variant.state === "in_stock" || variant.state === "low_stock") || fiche.variants[0];
  const variants = fiche.variants.map((variant) => ({
    reference: variant.reference,
    label: variant.variantLabel || variant.name,
    // Bonus de conditionnement de ce format, tant qu'il est disponible ; la pastille disparaît pour un format standard.
    bonus: bonusOf(variant),
    // Prix à l'unité de mesure du format, calculé sur le prix effectivement affiché (remise ciblée comprise).
    unitPrice: unitPriceText(variant),
    price: money(variant.publicPriceCents),
    rawPriceCents: variant.publicPriceCents,
    promo: variant.promotion ? { referencePriceCents: variant.promotion.referencePriceCents, referencePrice: money(variant.promotion.referencePriceCents), percent: variant.promotion.percent, until: variant.promotion.endsAt ? promoUntilText(variant.promotion.endsAt) : null } : null,
    // Étape 2 : offre en cours de ce format (encart affiché pour la variante choisie), jamais de prix Famille individuel.
    offerId: (fiche.showcase ? null : offerForReference(offers, variant.reference))?.id || null,
    state: variant.state,
    availability: AVAILABILITY_LABELS[variant.state],
    maxQuantity: variant.purchasable && ["in_stock", "low_stock", "on_request"].includes(variant.state) ? variant.maxOrderQuantity : 0,
    variantOptions: variant.variantOptions,
    photos: variant.photos.length ? variant.photos : fiche.photos,
    // Chantier 5 : livraison locale possible pour ce format (service ouvert dans OM et fiche autorisée), délai propre.
    localDelivery: catalogue.localDeliveryEnabled === true && variant.localDelivery === true && !variant.giftOnly,
    leadText: leadTimeText(variant),
    // Énergie du format affiché, jamais déduite d'un autre format ni du poids du sac.
    ...(croquettes ? { rationHref: rationCalculatorHref(variant.energyKcalPerKg, variant.reference), rationEnergy: rationEnergy(variant.energyKcalPerKg), budgetHref: budgetHref(variant.reference) } : {})
  }));
  const current = variants.find((variant) => variant.reference === selected.reference);
  const photos = current.photos;
  const promoBadgePlaceholder = `<span class="tile-promo" data-fiche-promo-badge${current.promo ? "" : " hidden"}>${current.promo ? `−${current.promo.percent} %` : ""}</span>`
    + (variants.some((variant) => variant.bonus) ? `<span class="tile-bonus fiche-bonus-badge" data-fiche-bonus-badge${current.bonus ? "" : " hidden"}>${current.bonus ? escapeHtml(current.bonus) : ""}</span>` : "");
  // Noms des produits du catalogue (cadeaux, composants d'un pack) pour les encarts d'offre.
  const productNames = new Map(catalogue.products.map((product) => [product.reference, product.name]));
  const gallery = photos.length
    ? `<div class="fiche-gallery"><div class="fiche-plate">${photoHtml(photos[0], "fiche-photo", "eager").replace("<img", '<img data-fiche-photo')}${promoBadgePlaceholder}</div><div class="fiche-thumbs" data-fiche-thumbs${photos.length > 1 ? "" : " hidden"}>${photos.map((photo, index) => `<button type="button" data-photo-index="${index}"${index === 0 ? ' aria-current="true"' : ""}>${photoHtml(photo, "")}</button>`).join("")}</div></div>`
    : `<div class="fiche-gallery"><span class="product-tile-placeholder fiche-photo">Photo à venir</span></div>`;
  const choice = variantChoices(variants, current);
  const ficheOffers = [...new Set(variants.map((variant) => variant.offerId).filter(Boolean))]
    .map((id) => ficheOfferHtml(offers.find((offer) => offer.id === id), id !== current.offerId, productNames)).join("");
  const purchase = fiche.showcase
    ? '<p class="fiche-on-request">Produit sur commande, non achetable directement en ligne. <a href="https://www.dynastiedorkhan.com/contact/">Contactez-moi</a> pour en parler.</p>'
    : `<div class="fiche-buy"><label>Quantité<input type="number" data-fiche-quantity min="1" max="${Math.max(current.maxQuantity, 1)}" value="1"${current.maxQuantity ? "" : " disabled"}></label><button type="button" class="btn-primary" data-fiche-add${current.maxQuantity ? "" : " disabled"}>Ajouter au panier</button></div>`
      + (fiche.variants.some((variant) => variant.onRequest) ? onRequestNoticeHtml(current.state !== "on_request") : "")
      + remiseModesHtml(catalogue, variants, current);
  const jsonLd = productJsonLd({
    origin: ORIGIN, slug: fiche.slug, name: fiche.name, description: fiche.description, showcase: fiche.showcase,
    variants: fiche.variants.map((product, index) => ({
      reference: product.reference, label: product.variantLabel, options: product.variantOptions, brand: product.brand,
      priceCents: product.publicPriceCents, state: product.state,
      orderable: product.purchasable === true && product.maxOrderQuantity > 0,
      // Jamais la photo d'une autre référence (autre coloris, autre format) : sans photo propre, pas d'image annoncée.
      photos: product.photos.length ? product.photos : fallbackPhotos(variants[index].reference)
    }))
  });
  const kickerParts = [rayon ? rayon.label : fiche.onRequest ? "Sur commande" : "", fiche.recipe.brand || ""].filter(Boolean);
  const kicker = kickerParts.length ? `<p class="fiche-kicker">${kickerParts.map(escapeHtml).join(" · ")}</p>` : "";
  const body = `<nav class="breadcrumb" aria-label="Fil d’Ariane"><a href="/">Accueil</a>${rayon ? ` › <a href="/rayons/${rayon.slug}/">${rayon.label}</a>` : fiche.onRequest ? ' › <a href="/sur-demande/">Produits sur commande</a>' : ""} › <span>${escapeHtml(fiche.name)}</span></nav>`
    + `<article class="fiche" data-fiche><div class="fiche-media">${gallery}</div><div class="fiche-info">${kicker}<h1>${escapeHtml(fiche.name)}</h1>${fiche.showcase ? "" : singlePackagingHtml(fiche, "fiche-packaging")}${choice}`
    + (fiche.showcase ? "" : `<p class="product-price fiche-price" data-fiche-price>${current.promo ? promoPriceHtml(current.promo, current.rawPriceCents) : current.price}</p><p class="fiche-promo-note" data-fiche-promo-note${current.promo ? "" : " hidden"}>${current.promo ? promoNoteText(current.promo) : ""}</p>`)
    + (fiche.showcase || !variants.some((variant) => variant.unitPrice) ? "" : `<p class="unit-price fiche-unit-price" data-fiche-unit${current.unitPrice ? "" : " hidden"}>${current.unitPrice ? escapeHtml(current.unitPrice) : ""}</p>`)
    + (variants.some((variant) => variant.bonus) ? `<p class="fiche-bonus" data-fiche-bonus${current.bonus ? "" : " hidden"}><strong data-fiche-bonus-text>${current.bonus ? escapeHtml(current.bonus) : ""}</strong> <span>Quantité offerte dans ce conditionnement, au prix indiqué, dans la limite des stocks.</span></p>` : "")
    + ficheOffers
    + `<p class="availability availability-${current.state}" data-fiche-availability>${current.availability}</p>${purchase}`
    + (croquettes ? rationLinkHtml(current) : "")
    + (fiche.showcase ? "" : `<p class="fiche-family-note"><strong>Avantage Famille</strong> : les familles adoptantes bénéficient ${familyRateOf(catalogue) ? `de ${familyRateOf(catalogue)} de remise` : "d’une remise"} toute l’année. Lors des opérations promotionnelles non cumulables, le tarif le plus avantageux est automatiquement appliqué. Vérification dans le panier avec votre numéro de puce ou votre Code Famille.</p>`)
    + `<p class="fiche-ref">Référence : <span data-fiche-ref>${escapeHtml(current.reference)}</span></p></div></article>`
    + (fiche.description ? `<section class="fiche-description"><h2>Description</h2>${descriptionHtml(fiche.description)}</section>` : "")
    + `<script type="application/json" id="fiche-variants">${JSON.stringify(variants).replace(/</g, "\\u003c")}</script>`
    + `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`;
  // Lot 4 : titre et résumé stables d'une fiche, quel que soit le format présélectionné, le prix ou le stock.
  const stable = [...fiche.variants].sort((a, b) => a.reference.localeCompare(b.reference));
  const colorIndex = colorAxisIndex(fiche.variants);
  const meta = {
    name: fiche.name, brand: fiche.recipe.brand, subcategory: fiche.subcategory, rayon: rayon ? rayon.label : "",
    description: stable.find((variant) => variant.description)?.description || "",
    variants: stable.map((variant) => ({ label: variant.variantLabel, color: colorIndex >= 0 ? variant.variantOptions[colorIndex].value : null }))
  };
  return page({
    title: ficheTitle(meta),
    description: ficheSummary(meta),
    canonical: `/produits/${encodeURIComponent(fiche.slug)}/`,
    body,
    scripts: '<script src="/assets/product-cart.js"></script>\n<script src="/assets/vitrine.js"></script>'
  });
}

function renderNotFound() {
  return page({
    title: "Page introuvable | Boutique Dynastie d'Orkhan",
    description: "Cette page de la boutique n'existe pas ou n'est plus disponible.",
    robots: "noindex",
    body: `<section class="not-found"><h1>Page introuvable</h1><p>Cette page n’existe pas ou n’est plus disponible.</p><a class="btn-primary" href="/">Retour à la Boutique</a></section>${rayonsNav(null)}`
  });
}

module.exports = {
  ARTERO_PHOTOS, AVAILABILITY_LABELS, BUDGET_PATH, ON_REQUEST_NOTICE, PARCOURS, RATION_CALCULATOR_URL, SCENE, budgetHref, buildFiches, descriptionHtml, escapeHtml, findFiche, ficheCard, heroHtml, money,
  page, rationCalculatorHref, rayonBySlug, renderAccueil, renderAlimentation, renderFiche, renderNotFound, renderNouveautes, renderPromotions, renderRayon, renderSurDemande, sceneHtml, variantAvailability
};
