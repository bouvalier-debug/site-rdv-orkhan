// Lot 3 : données structurées d'une fiche produit, à partir de ce que la fiche affiche. Une référence visible donne un
// Product ; plusieurs donnent un ProductGroup (page unique, variantes présélectionnées par leur URL). Rien n'est déduit
// ni inventé : marque du Manager seulement, ni code-barres, ni avis, ni livraison, ni conditions de retour.
const COLOR_AXES = new Set(["couleur", "couleurs", "coloris", "teinte", "color", "colour"]);
const SIZE_AXES = new Set(["taille", "tailles"]);
// Conditionnement de vente lisible tel quel : « 7,5 kg », « 250 ml », « 6 × 400 g ». Tout autre libellé (bonus, recette,
// texte libre) n'est pas présenté comme une taille. Le poids logistique n'est jamais utilisé.
const MEASURE = /^(\d+\s*[x×]\s*)?\d+([.,]\d+)?\s*(kg|g|ml|cl|l|litres?|cm|mm|m)$/i;
const SCHEMA = "https://schema.org/";
const AVAILABILITY = { in_stock: "InStock", low_stock: "LimitedAvailability", out_of_stock: "OutOfStock" };
const DESCRIPTION_MAX = 500;

const simplify = (value) => String(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "");

// Couleur et taille d'une référence : d'abord ses axes déclarés, sinon le libellé public de son conditionnement.
function attributes(variant) {
  const found = {};
  for (const option of variant.options || []) {
    const axis = simplify(option.axis);
    if (!found.color && (COLOR_AXES.has(axis) || option.hex)) found.color = option.value;
    else if (!found.size && (SIZE_AXES.has(axis) || MEASURE.test(option.value.trim()))) found.size = option.value;
  }
  const label = (variant.label || "").trim();
  if (!variant.options && MEASURE.test(label)) found.size = label;
  return found;
}

function variantName(name, label) {
  return label && !simplify(name).includes(simplify(label)) ? `${name} – ${label}` : name;
}

// Offre d'une référence, ou rien : une vitrine, un article non ouvert à la vente ou « Bientôt disponible » n'en ont pas.
// Une rupture reste annoncée avec son prix affiché. « Sur commande » : aucune disponibilité, faute de réapprovisionnement
// établi (ni InStock ni BackOrder).
function offerOf(variant, url) {
  const sold = variant.state === "out_of_stock" || (variant.orderable && (variant.state in AVAILABILITY || variant.state === "on_request"));
  if (!sold || !Number.isSafeInteger(variant.priceCents) || variant.priceCents <= 0) return null;
  return {
    "@type": "Offer", url, priceCurrency: "EUR", price: (variant.priceCents / 100).toFixed(2),
    ...(AVAILABILITY[variant.state] ? { availability: `${SCHEMA}${AVAILABILITY[variant.state]}` } : {})
  };
}

// fiche : { origin, slug, name, description, showcase, variants: [{ reference, label, options, brand, priceCents,
// state, orderable, photos }] } ; variants = références visibles, photos = celles qui appartiennent à la référence.
function productJsonLd(fiche) {
  const urlOf = (slug) => `${fiche.origin}/produits/${encodeURIComponent(slug)}/`;
  const description = fiche.description ? { description: fiche.description.slice(0, DESCRIPTION_MAX) } : {};
  const single = fiche.variants.length === 1;
  const product = (variant) => {
    const offer = fiche.showcase ? null : offerOf(variant, urlOf(single ? fiche.slug : variant.reference));
    return {
      "@type": "Product",
      name: single ? fiche.name : variantName(fiche.name, variant.label),
      sku: variant.reference,
      ...description,
      ...(variant.photos.length ? { image: variant.photos.map((photo) => `${fiche.origin}${photo.url}`) } : {}),
      ...(variant.brand ? { brand: { "@type": "Brand", name: variant.brand } } : {}),
      ...attributes(variant),
      ...(offer ? { offers: offer } : {})
    };
  };
  const products = fiche.variants.map(product);
  if (single) return { "@context": "https://schema.org", ...products[0] };
  const variesBy = ["color", "size"].filter((key) => products.every((item) => item[key]) && new Set(products.map((item) => item[key])).size > 1);
  const brand = products[0].brand;
  return {
    "@context": "https://schema.org", "@type": "ProductGroup", name: fiche.name, productGroupID: fiche.slug, url: urlOf(fiche.slug),
    ...description,
    ...(brand && products.every((item) => item.brand?.name === brand.name) ? { brand } : {}),
    ...(variesBy.length ? { variesBy: variesBy.map((key) => `${SCHEMA}${key}`) } : {}),
    hasVariant: products
  };
}

module.exports = { productJsonLd };
