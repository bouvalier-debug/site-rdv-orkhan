const { listCatalogue } = require("./_orkhan-catalog");
const { renderAccueil, renderAlimentation, renderFiche, renderNotFound, renderNouveautes, renderPromotions, renderRayon, renderSurDemande } = require("./_vitrine");
const { boutiqueSitemap } = require("./_sitemap");
const { renderBudget } = require("./_budget-croquettes");
const { redDingoMerchantFeed } = require("./_merchant-feed");

// Phase 6 : accueil, rayons, Sur demande et fiches produit, rendus côté serveur (référencement) et mis en cache
// brièvement au CDN. Les routes publiques sont déclarées dans vercel.json (rewrites).
const SITEMAP_RETRY_AFTER_SECONDS = 600;

function send(res, status, html, cacheable) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", cacheable ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store");
  return res.status(status).send(html);
}

async function handler(req, res, options = {}) {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, renderNotFound(), false);
  const vue = req.query?.vue;
  if (vue === "merchant-red-dingo") {
    // Flux Google Merchant Center : catalogue Red Dingo du dépôt, sans appel au Manager.
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(redDingoMerchantFeed());
  }
  if (!["accueil", "rayon", "alimentation", "sur-demande", "produit", "nouveautes", "promotions", "budget", "sitemap"].includes(vue)) return send(res, 404, renderNotFound(), false);
  const catalogue = await (options.listCatalogue || listCatalogue)();
  if (vue === "sitemap") {
    // Catalogue non récupéré, ou récupéré en partie : mieux vaut aucun sitemap qu'un sitemap sans les fiches produit, que les moteurs et le
    // CDN garderaient. Un catalogue réellement vide reste « disponible » et donne les seules pages fixes.
    if (!catalogue.available || catalogue.completeForSitemap === false) {
      if (catalogue.available) console.error("Sitemap non servi : lecture partielle du catalogue Manager");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Retry-After", String(SITEMAP_RETRY_AFTER_SECONDS));
      return res.status(503).send("Sitemap momentanément indisponible. Merci de réessayer plus tard.\n");
    }
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(boutiqueSitemap(catalogue));
  }
  const html = vue === "accueil" ? renderAccueil(catalogue)
    : vue === "nouveautes" ? renderNouveautes(catalogue, req.query.page || 1)
    : vue === "promotions" ? renderPromotions(catalogue)
    : vue === "budget" ? renderBudget(catalogue)
    : vue === "rayon" ? renderRayon(catalogue, req.query.rayon)
      : vue === "alimentation" ? renderAlimentation(catalogue, req.query.rubrique, req.query.marque)
      : vue === "sur-demande" ? renderSurDemande(catalogue)
        : renderFiche(catalogue, req.query.fiche);
  if (!html) return send(res, catalogue.available ? 404 : 503, renderNotFound(), false);
  return send(res, 200, html, catalogue.available);
}

module.exports = handler;
