const { isNouveaute, listCatalogue } = require("./_orkhan-catalog");

// Nouveautés du catalogue Manager. Phase 3 : seuls les produits visibles (un produit volontairement fermé à l'achat
// n'est jamais envoyé au navigateur), publiés depuis moins de 14 jours et hors « Sur demande ».
module.exports = async (req, res) => {
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const catalogue = await listCatalogue();
  // Chantier 5 : idées d'achats complémentaires au panier (friandises, accessoires…) : articles en vente, en stock et
  // autorisés à la livraison locale dans OM. Ni seuil ni frais ici : le panier les reçoit du Manager, sans cache.
  if (req.query && req.query.vue === "complements") {
    res.setHeader("Cache-Control", "no-store");
    const products = catalogue.localDeliveryEnabled ? catalogue.products
      .filter((product) => product.listed && product.purchasable && product.localDelivery && !product.onRequest && product.maxOrderQuantity > 0
        && ["in_stock", "low_stock"].includes(product.availability) && !(product.shelf === "ALIMENTATION" && product.subcategory === "croquettes"))
      .sort((a, b) => a.publicPriceCents - b.publicPriceCents)
      .slice(0, 24)
      .map((product) => ({ id: product.reference, name: product.variantLabel && !product.name.includes(product.variantLabel) ? `${product.name} – ${product.variantLabel}` : product.name, publicPriceCents: product.publicPriceCents })) : [];
    return res.status(200).json({ products });
  }
  res.setHeader("Cache-Control", catalogue.available ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store");
  // Indicateur interne au sitemap : la réponse publique ne change pas.
  const { completeForSitemap, ...published } = catalogue;
  return res.status(200).json({ ...published, products: catalogue.products.filter(isNouveaute) });
};
