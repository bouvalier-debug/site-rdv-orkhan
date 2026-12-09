// Page produit « prestige » smith&burton : même route, même données Manager (prix, stock, photos, disponibilité),
// même panier (data-fiche-*, product-cart.js, vitrine.js). Seul le rendu éditorial change.
// Pour une future référence smith&burton : ajouter une entrée dans PREMIUM_PAGES (textes, pas de logique).

const BRAND_KEY = "smith&burton";

const INCI_SHAMPOO = "Aqua, Laurylglucoside, Sodium Coco-Sulfate, Aloe Barbadensis Leaf Extract, Mel, Parfum, Actinidia Chinensis Fruit Extract, Cocos Nucifera Oil, Panax Ginseng Root Extract, Avena Sativa Kernel Extract, Panthenol, Phormium Tenax Leaf Extract, Simmondsia Chinensis Seed Oil, Metrosideros Excelsa Bark/Leaf Extract, Tocopheryl Acetate, Argania Spinosa Kernel Oil, Linum Usitatissimum Seed Oil, Dehydroacetic Acid, Benzyl Alcohol, Citric Acid.";
const INCI_CONDITIONER = "Aqua, Cetearyl Alcohol, Aloe Barbadensis Leaf Extract, Prunus Amygdalus Dulcis Oil, Behentrimonium Methosulfate, Parfum, Mel, Actinidia Chinensis Fruit Extract, Panax Ginseng Root Extract, Cocos Nucifera Oil, Phormium Tenax Leaf Extract, Avena Sativa Kernel Extract, Metrosideros Excelsa Bark/Leaf Extract, Tocopheryl Acetate, Simmondsia Chinensis Seed Oil, Panthenol, Linum Usitatissimum Seed Oil, Phenoxyethanol, Ethylhexylglycerin.";

const ASSETS = "/smith-burton/assets";

const HYDRATING_DUO = {
  eyebrow: "smith&burton · Canine Collection",
  title: "Duo Hydrating",
  subtitle: "Shampooing et après-shampooing, 2 × 250 ml",
  totalMl: 500,
  // Tarif du fabricant pour les deux soins achetés séparément (smithandburton.fr, 25 € chacun). Ce n'est pas un prix de la Boutique.
  manufacturerValueCents: 5000,
  offerLabel: "Offre découverte de Noël",
  lead: "Un rituel en deux gestes pour un poil propre, souple et brillant. Une formule botanique de Nouvelle-Zélande, au miel de Manuka, au kiwi, à l’aloe vera et au ginseng, signée du parfum Scent N°1.",
  video: { src: `${ASSETS}/duo-noel.mp4`, poster: `${ASSETS}/duo-noel-poster.jpg`, caption: "Le film du Duo Hydrating" },
  products: [
    {
      id: "shampooing",
      name: "Le shampooing Hydrating",
      size: "250 ml",
      natural: 99,
      image: { src: `${ASSETS}/shampooing-250ml.webp`, alt: "Flacon de shampooing Hydrating smith&burton, 250 ml" },
      text: "Une base lavante douce d’origine végétale, pour nettoyer sans dépouiller et hydrater le poil. Il convient à un usage fréquent.",
      points: ["Miel de Manuka, humectant", "Kiwi, vitamine C et antioxydants", "Aloe vera, hydratant et apaisant", "Huile de jojoba, aide à réguler le sébum", "Huile d’argan, extrait de racine de ginseng, panthénol"],
      usage: "Diluez, appliquez de la base du poil vers les longueurs en massant de la nuque vers la queue, rincez abondamment et terminez à l’eau fraîche.",
      inci: INCI_SHAMPOO
    },
    {
      id: "apres-shampooing",
      name: "L’après-shampooing Hydrating",
      size: "250 ml",
      natural: 97,
      image: { src: `${ASSETS}/conditionneur-250ml.webp`, alt: "Flacon d’après-shampooing Hydrating Conditioner smith&burton, 250 ml" },
      text: "Il referme les écailles du poil, fixe l’hydratation du shampooing, facilite le démêlage et apporte un éclat naturel sans alourdir la fibre. Selon la marque, il convient au pelage simple, sans sous-poil.",
      points: ["Huile d’amande douce, propre à l’après-shampooing", "Aloe vera, miel de Manuka et kiwi", "Huiles de jojoba et de noix de coco, panthénol", "Graines de lin, avoine, vitamine E"],
      usage: "Après le shampooing, essorez le pelage, appliquez sur tout le corps en évitant les yeux et les oreilles, massez, laissez poser 2 minutes puis rincez à l’eau claire.",
      inci: INCI_CONDITIONER
    }
  ],
  complement: [
    ["Le shampooing", "nettoie en douceur et hydrate la fibre."],
    ["L’après-shampooing", "fixe cette hydratation, démêle et fait briller."]
  ],
  ingredients: {
    title: "Des actifs botaniques de Nouvelle-Zélande",
    text: "Miel de Manuka, kiwi, aloe vera, ginseng : la formule associe des actifs végétaux à une approche cosmétique inspirée de celle de l’humain. Selon la marque, 99 % des ingrédients du shampooing et 97 % de ceux de l’après-shampooing sont d’origine naturelle.",
    actives: ["Miel de Manuka", "Kiwi", "Aloe vera", "Ginseng", "Huile de jojoba", "Huile d’amande douce", "Noix de coco", "Graines de lin", "Avoine"],
    photos: [
      { src: `${ASSETS}/aloe-vera.webp`, alt: "Gros plan sur une feuille d’aloe vera" },
      { src: `${ASSETS}/noix-de-coco.webp`, alt: "Flacon Hydrating Conditioner smith&burton posé à côté d’une noix de coco ouverte" }
    ]
  },
  dilution: {
    title: "La concentration d’un soin professionnel",
    text: "Ces soins sont conçus pour le toilettage professionnel. Ils se diluent : un flacon de 250 ml prépare jusqu’à environ 5 litres de bain.",
    ratios: [
      ["1 pour 10", "Pelage très sale ou épais"],
      ["1 pour 15 à 20", "Entretien d’un poil propre ou fin"]
    ],
    note: "En cas de doute, commencez à 1 pour 20. Dans un flacon doseur gradué, versez l’eau tiède puis le produit, mélangez doucement sans secouer. Préparez la dilution au moment du bain et ne conservez pas le surplus. Pour l’après-shampooing, le guide professionnel de la marque indique la même plage de dilution, à adapter au poil."
  },
  coats: {
    title: "Pour quels pelages ?",
    text: "La gamme Hydrating s’adresse en particulier aux pelages courts, lisses, durs et mixtes, sans autre limite que celles de la marque.",
    groups: [
      ["Courts et lisses", "Boxer, Dobermann, Dalmatien"],
      ["Durs", "Border Terrier, Cairn Terrier"],
      ["Mixtes", "Labrador, Golden Retriever, Beagle, Cavalier King Charles"]
    ],
    note: "Pour un poil sec, terne ou abîmé, la marque conseille sa gamme Nourishing. Pour une peau sensible, sa gamme Soothing."
  },
  scent: {
    title: "Scent N°1, la signature olfactive",
    text: "Un bouquet marin frais aux notes vertes et boisées, avec du santal, de la vanille, du musc et du vétiver. Parfum certifié 100 % naturel, créé en Nouvelle-Zélande et développé à Grasse, qui tient compte de l’odorat du chien, selon la marque.",
    notes: ["Marin", "Vert", "Boisé", "Santal", "Vanille", "Musc", "Vétiver"]
  },
  awards: {
    title: "Une maison distinguée dans le monde",
    text: "Distinctions reçues par la marque smith&burton. Elles ne concernent pas spécifiquement les deux soins du duo.",
    items: [
      { src: `${ASSETS}/recompense-2023.webp`, alt: "Pet Innovation Award 2023, Grooming Spray Product of the Year" },
      { src: `${ASSETS}/recompense-2024.webp`, alt: "Pet Innovation Award 2024, Natural Grooming Product of the Year" },
      { src: `${ASSETS}/recompense-2025.webp`, alt: "Pet Innovation Award 2025, Wipes Product of the Year" },
      { src: `${ASSETS}/recompense-global100-2022.webp`, alt: "Global 100 2022, Best Eco-Luxury Grooming Brand, New Zealand" },
      { src: `${ASSETS}/recompense-luxlife-2022.webp`, alt: "LUXlife Pet Product & Services Awards 2022, Best Eco-Luxury Dog Grooming Brand, APAC" }
    ]
  },
  tips: {
    title: "Conseils d’utilisation",
    steps: [
      ["Brossez", "Démêlez le poil à sec avant le bain."],
      ["Lavez", "Appliquez le shampooing dilué, de la base du poil vers les longueurs, en massant de la nuque vers la queue."],
      ["Rincez", "Rincez abondamment à l’eau tiède."],
      ["Nourrissez", "Appliquez l’après-shampooing sur tout le corps, en évitant les yeux et les oreilles. Laissez poser 2 minutes."],
      ["Terminez", "Rincez à l’eau claire, puis finissez par un jet frais."]
    ]
  },
  formulation: "Sans silicones, parabènes, SLS ni SLES, colorants artificiels ou parfums de synthèse. pH équilibré, selon le fabricant. Évitez le contact avec les yeux et les oreilles.",
  reviews: "Sur le site officiel, le shampooing affiche 5,0 sur 5 pour 3 avis, recueillis par la marque et non par la Boutique. L’après-shampooing n’a pas encore d’avis."
};

const PREMIUM_PAGES = Object.freeze({ "smith-burton-duo-hydrating-2x250ml": HYDRATING_DUO });

function premiumContentFor(fiche) {
  if (!fiche || !fiche.recipe || String(fiche.recipe.brand || "").toLowerCase() !== BRAND_KEY) return null;
  return PREMIUM_PAGES[fiche.slug] || (fiche.variants || []).map((variant) => PREMIUM_PAGES[variant.reference]).find(Boolean) || null;
}

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function productBlock(product, index) {
  return `<article class="sb-product" id="${esc(product.id)}">
    <figure class="sb-product-fig"><img src="${esc(product.image.src)}" alt="${esc(product.image.alt)}" width="700" height="700" loading="lazy"></figure>
    <div class="sb-product-body">
      <p class="sb-eyebrow">${index === 0 ? "Le premier geste" : "Le second geste"} · ${esc(product.size)}</p>
      <h3>${esc(product.name)}</h3>
      <p class="sb-natural"><strong>${product.natural} %</strong><span>d’ingrédients d’origine naturelle, selon le fabricant</span></p>
      <p>${esc(product.text)}</p>
      <ul class="sb-points">${product.points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>
      <p class="sb-usage"><strong>Utilisation.</strong> ${esc(product.usage)}</p>
      <details class="sb-details"><summary>Composition complète (INCI)</summary><p>${esc(product.inci)}</p></details>
    </div>
  </article>`;
}

// ctx : { fiche, current, photos, content, familyNote } ; price, stock et disponibilité viennent du Manager.
function premiumBody(ctx) {
  const { fiche, current, photos, content: c, helpers } = ctx;
  const { escapeHtml, money, photoHtml } = helpers;
  const priceCents = current.rawPriceCents;
  const savingPercent = priceCents < c.manufacturerValueCents ? Math.round((1 - priceCents / c.manufacturerValueCents) * 100) : 0;
  const perLitre = money(Math.round(priceCents / (c.totalMl / 1000)));
  const buy = current.maxQuantity > 0
    ? `<div class="sb-buy"><label>Quantité<input type="number" data-fiche-quantity min="1" max="${Math.max(current.maxQuantity, 1)}" value="1"></label><button type="button" class="sb-cta" data-fiche-add>Ajouter au panier</button></div>`
    : `<div class="sb-buy"><label>Quantité<input type="number" data-fiche-quantity min="1" max="1" value="1" disabled></label><button type="button" class="sb-cta" data-fiche-add disabled>Ajouter au panier</button></div>`;
  const hero = photos.length
    ? `<div class="sb-hero-media"><div class="sb-plate">${photoHtml(photos[0], "sb-hero-photo", "eager").replace("<img", "<img data-fiche-photo")}</div><div class="sb-thumbs" data-fiche-thumbs${photos.length > 1 ? "" : " hidden"}>${photos.map((photo, index) => `<button type="button" data-photo-index="${index}"${index === 0 ? ' aria-current="true"' : ""}>${photoHtml(photo, "")}</button>`).join("")}</div></div>`
    : "";
  return `<nav class="breadcrumb sb-breadcrumb" aria-label="Fil d’Ariane"><a href="/">Accueil</a> › <a href="/rayons/hygiene-et-soins/">Hygiène et soins</a> › <span>${escapeHtml(c.title)}</span></nav>
<article class="fiche sb" data-fiche>
  <section class="sb-hero">
    ${hero}
    <div class="sb-hero-info">
      <img class="sb-logo" src="${ASSETS}/logo-smith-burton.svg" alt="smith&burton" width="260" height="44">
      <p class="sb-eyebrow">${esc(c.eyebrow)}</p>
      <h1>${esc(c.title)}</h1>
      <p class="sb-subtitle">${esc(c.subtitle)}</p>
      <p class="sb-lead">${esc(c.lead)}</p>
      <div class="sb-offer" id="top-achat">
        <p class="sb-offer-tag">${esc(c.offerLabel)}${savingPercent ? ` · −${savingPercent} %` : ""}</p>
        <p class="sb-price" data-fiche-price>${esc(current.price)}</p>
        ${savingPercent ? `<p class="sb-value">Valeur des deux soins achetés séparément chez smith&amp;burton : <s>${esc(money(c.manufacturerValueCents))}</s></p>` : ""}
        <p class="sb-litre">${esc(c.totalMl)} ml au total, soit ${esc(perLitre)}/L</p>
      </div>
      <p class="availability availability-${esc(current.state)} sb-availability" data-fiche-availability>${esc(current.availability)}</p>
      ${buy}
      <p class="sb-pickup">Retrait gratuit à l’élevage, sur rendez-vous.</p>
      <p class="fiche-ref sb-ref">Référence : <span data-fiche-ref>${esc(current.reference)}</span></p>
    </div>
  </section>

  <section class="sb-section sb-ritual">
    <p class="sb-eyebrow">Le rituel</p>
    <h2>Deux soins, un rituel de beauté</h2>
    <div class="sb-ritual-grid">${c.complement.map(([name, text]) => `<p><strong>${esc(name)}</strong> ${esc(text)}</p>`).join("")}</div>
  </section>

  <section class="sb-section sb-film">
    <div class="sb-film-copy"><p class="sb-eyebrow">En images</p><h2>${esc(c.video.caption)}</h2><p>Moins d’une minute pour découvrir la maison, ses actifs et son offre de Noël.</p></div>
    <div class="sb-phone"><video controls playsinline preload="none" poster="${esc(c.video.poster)}" width="360" height="640"><source src="${esc(c.video.src)}" type="video/mp4">Votre navigateur ne lit pas cette vidéo.</video></div>
  </section>

  <section class="sb-section sb-products">
    <p class="sb-eyebrow">Les deux soins</p>
    <h2>Chacun son rôle</h2>
    ${c.products.map(productBlock).join("")}
  </section>

  <section class="sb-section sb-ingredients">
    <p class="sb-eyebrow">Les ingrédients</p>
    <h2>${esc(c.ingredients.title)}</h2>
    <p class="sb-section-lead">${esc(c.ingredients.text)}</p>
    <ul class="sb-actives">${c.ingredients.actives.map((name) => `<li>${esc(name)}</li>`).join("")}</ul>
    <div class="sb-ingredient-photos">${c.ingredients.photos.map((photo) => `<figure${photo.wide ? ' class="wide"' : ""}><img src="${esc(photo.src)}" alt="${esc(photo.alt)}" loading="lazy"></figure>`).join("")}</div>
  </section>

  <section class="sb-section sb-split sb-dilution">
    <div class="sb-split-head"><p class="sb-eyebrow">Concentration et dilution</p><h2>${esc(c.dilution.title)}</h2><p class="sb-section-lead">${esc(c.dilution.text)}</p></div>
    <div class="sb-split-body"><div class="sb-ratios">${c.dilution.ratios.map(([ratio, label]) => `<div><strong>${esc(ratio)}</strong><span>${esc(label)}</span></div>`).join("")}</div>
    <p class="sb-note">${esc(c.dilution.note)}</p></div>
  </section>

  <section class="sb-section sb-split sb-coats">
    <div class="sb-split-head"><p class="sb-eyebrow">Les pelages</p><h2>${esc(c.coats.title)}</h2><p class="sb-section-lead">${esc(c.coats.text)}</p></div>
    <div class="sb-split-body"><div class="sb-coat-grid">${c.coats.groups.map(([name, breeds]) => `<div><strong>${esc(name)}</strong><span>${esc(breeds)}</span></div>`).join("")}</div>
    <p class="sb-note">${esc(c.coats.note)}</p></div>
  </section>

  <section class="sb-section sb-split sb-scent">
    <div class="sb-split-head"><p class="sb-eyebrow">La signature olfactive</p><h2>${esc(c.scent.title)}</h2></div>
    <div class="sb-split-body"><p class="sb-section-lead">${esc(c.scent.text)}</p>
    <ul class="sb-notes">${c.scent.notes.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></div>
  </section>

  <section class="sb-section sb-awards">
    <p class="sb-eyebrow">Les récompenses</p>
    <h2>${esc(c.awards.title)}</h2>
    <p class="sb-section-lead">${esc(c.awards.text)}</p>
    <ul class="sb-badges">${c.awards.items.map((badge) => `<li><img src="${esc(badge.src)}" alt="${esc(badge.alt)}" loading="lazy" width="160" height="160"></li>`).join("")}</ul>
  </section>

  <section class="sb-section sb-split sb-tips">
    <div class="sb-split-head"><p class="sb-eyebrow">Au quotidien</p><h2>${esc(c.tips.title)}</h2></div>
    <div class="sb-split-body"><ol class="sb-steps">${c.tips.steps.map(([name, text]) => `<li><strong>${esc(name)}</strong><span>${esc(text)}</span></li>`).join("")}</ol></div>
  </section>

  <section class="sb-section sb-split sb-formulation">
    <div class="sb-split-head"><p class="sb-eyebrow">Formulation</p><h2>Compositions et précautions</h2><p class="sb-section-lead">${esc(c.formulation)}</p></div>
    <div class="sb-split-body">${c.products.map((product) => `<details class="sb-details"><summary>${esc(product.name)}, composition complète</summary><p>${esc(product.inci)}</p></details>`).join("")}
    <p class="sb-note">${esc(c.reviews)}</p></div>
  </section>

  <section class="sb-section sb-final">
    <p class="sb-eyebrow">${esc(c.offerLabel)}</p>
    <h2>${esc(c.title)}</h2>
    <p class="sb-final-price">${esc(current.price)}${savingPercent ? ` <small>au lieu de <s>${esc(money(c.manufacturerValueCents))}</s></small>` : ""}</p>
    <a class="sb-cta sb-cta-link" href="#top-achat">Commander le duo</a>
    <p class="sb-note">Pour toute question sur le choix d’un soin, contactez-moi.</p>
  </section>
</article>`;
}

function premiumJsonLd(ctx) {
  const { fiche, current, photos, content: c, origin } = ctx;
  return {
    "@context": "https://schema.org", "@type": "Product", name: fiche.name, sku: current.reference,
    brand: { "@type": "Brand", name: "smith&burton" },
    description: `${c.title} smith&burton : shampooing et après-shampooing Hydrating, 2 × 250 ml. ${c.lead}`.slice(0, 500),
    ...(photos.length ? { image: photos.map((photo) => `${origin}${photo.url}`) } : {}),
    offers: { "@type": "Offer", priceCurrency: "EUR", price: (current.rawPriceCents / 100).toFixed(2), availability: current.maxQuantity > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: `${origin}/produits/${encodeURIComponent(fiche.slug)}/` }
  };
}

module.exports = { HYDRATING_DUO, PREMIUM_PAGES, premiumBody, premiumContentFor, premiumJsonLd };
