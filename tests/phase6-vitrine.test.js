const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { publicProduct } = require("../api/_orkhan-catalog");
const vitrine = require("../api/_vitrine");
const handler = require("../api/vitrine");
const { RAYONS, SHOP_HEADER } = require("../scripts/shop-layout");

// Phase 6 : accueil, rayons, Sur demande, cartes compactes (C1–C4) et fiches à variantes (C5 / CAT-02).
const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const BASE = { reference: "croquettes-test-2kg", name: "Croquettes test", family: "CROQUETTES", description: "Recette test.\nSans céréales.", publicPriceCents: 1490, familyPriceCents: 1290,
  weightGrams: 2000, photos: [], purchasable: true, maxOrderQuantity: 5, shelf: "ALIMENTATION", subcategory: "croquettes", variantGroup: "croquettes-test", variantLabel: "2 kg",
  onRequest: false, isNew: false, availability: "in_stock", listed: true };
const product = (changes = {}) => publicProduct({ ...BASE, ...changes });
const CATALOGUE = { available: true, products: [
  product(),
  product({ reference: "croquettes-test-10kg", variantLabel: "10 kg", publicPriceCents: 4990, familyPriceCents: 4490, maxOrderQuantity: 0, availability: "out_of_stock" }),
  product({ reference: "laisse-test", name: "Laisse <cuir>", family: "COLIS", shelf: "SELLERIE", subcategory: "laisses", variantGroup: null, familyPriceCents: null, isNew: true, availability: "low_stock" }),
  product({ reference: "panier-osier", name: "Panier en osier", family: "COLIS", shelf: "ACCESSOIRES", subcategory: "couchages", variantGroup: null, onRequest: true, purchasable: false }),
  product({ reference: "masque", name: "Produit masqué", variantGroup: null, listed: false })
] };

function recorder() {
  return { statusCode: 200, headers: {}, body: "", setHeader(key, value) { this.headers[key] = value; }, status(code) { this.statusCode = code; return this; }, send(body) { this.body = body; return this; } };
}

test("une fiche par groupe de variantes, avec « À partir de », prix public unique et meilleure disponibilité", () => {
  const fiches = vitrine.buildFiches(CATALOGUE.products);
  assert.deepEqual(fiches.map((fiche) => fiche.slug), ["croquettes-test", "laisse-test", "panier-osier"], "le produit masqué n'est jamais présenté");
  const croquettes = fiches[0];
  assert.deepEqual(croquettes.variants.map((variant) => [variant.reference, variant.state]), [["croquettes-test-2kg", "in_stock"], ["croquettes-test-10kg", "out_of_stock"]]);
  assert.equal(croquettes.price, 1490); assert.equal(croquettes.priceFrom, true);
  assert.equal("familyPrice" in croquettes, false, "étape 2 : plus de prix Famille individuel");
  assert.equal(croquettes.state, "in_stock");
  assert.equal(fiches[2].state, "on_request");
  assert.equal(vitrine.findFiche(fiches, "croquettes-test-10kg"), croquettes, "l'URL d'une variante ouvre la fiche du groupe");
});

test("carte compacte : photo, nom, prix public unique, disponibilité, « Voir le produit » et ajout rapide sans choix préalable", () => {
  const [croquettes, laisse, panier] = vitrine.buildFiches(CATALOGUE.products);
  const card = vitrine.ficheCard(croquettes);
  assert.match(card, /<p class="product-price" data-tile-price>14,90/, "prix exact du format affiché");
  assert.doesNotMatch(card, /Prix Famille|Tarif Famille|12,90/);
  assert.match(card, /En stock/);
  assert.equal((card.match(/class="btn-voir"/g) || []).length, 1);
  assert.match(card, /href="\/produits\/croquettes-test-2kg\/">Voir le produit<\/a>/);
  // Format en stock affiché (l'autre est en rupture) : ajout rapide de ce format, sans formulaire ni description.
  assert.match(card, /<button type="button" class="btn-add" data-quick-add="croquettes-test-2kg" data-quick-max="[0-9]+"/);
  assert.equal((card.match(/class="btn-add"/g) || []).length, 1);
  assert.doesNotMatch(card, /<form|Sans céréales|Retrait gratuit/, "ni formulaire, ni description, ni badge de retrait (C1–C3)");
  assert.doesNotMatch(vitrine.ficheCard(panier), /data-quick-add/, "vitrine sur demande non achetable : pas d'ajout rapide");
  assert.match(vitrine.ficheCard(laisse), /Laisse &lt;cuir&gt;/);
  assert.match(vitrine.ficheCard(laisse), /Stock faible/);
  assert.doesNotMatch(vitrine.ficheCard(panier), /product-price/, "pas de prix affiché pour un article sur demande");
});

test("rayons : six URL stables, rayon vide sobre, parcours Animoco / Red Dingo et cosmétiques conservés", () => {
  assert.deepEqual(RAYONS.map((rayon) => rayon.slug), ["alimentation", "sellerie", "identification", "jouets", "accessoires", "hygiene-et-soins"]);
  const jouets = vitrine.renderRayon(CATALOGUE, "jouets");
  assert.match(jouets, /Produits prochainement disponibles\./);
  assert.match(jouets, /<link rel="canonical" href="https:\/\/boutique\.dynastiedorkhan\.com\/rayons\/jouets\/">/);
  const identification = vitrine.renderRayon(CATALOGUE, "identification");
  assert.match(identification, /href="\/medailles-connectees\/"/);
  assert.match(identification, /href="\/medailles-gravees\/"/);
  assert.match(identification, /19,99/); assert.match(identification, /16,95/);
  assert.doesNotMatch(vitrine.renderRayon(CATALOGUE, "hygiene-et-soins"), /href="\/cosmetiques\/"|Cosmétiques Artero/, "Artero retiré de la vente");
  assert.doesNotMatch(vitrine.renderRayon(CATALOGUE, "accessoires"), /Panier en osier/, "un article sur demande reste hors des rayons achetables");
  assert.equal(vitrine.renderRayon(CATALOGUE, "inconnu"), null);
  for (const rayon of RAYONS) assert.ok(vitrine.renderRayon({ available: true, products: [] }, rayon.slug).includes(SHOP_HEADER), rayon.slug);
});

test("accueil : présentation de la boutique, accès aux rayons et à l’alimentation, nouveautés et scène interactive", () => {
  const html = vitrine.renderAccueil(CATALOGUE);
  for (const rayon of RAYONS) assert.ok(html.includes(`class="rayon-tile`) && html.includes(`href="/rayons/${rayon.slug}/"`), rayon.slug);
  assert.match(html, /id="nouveautes"[\s\S]*Laisse &lt;cuir&gt;/);
  assert.match(html, /href="\/sur-demande\/"/);
  const stage = html.match(/<section class="stage">[\s\S]*?<\/section>/)[0];
  assert.ok(stage.includes('<p class="eyebrow">La boutique de la Dynastie d’Orkhan</p>'));
  assert.ok(stage.includes('<h1>Alimentation, soins et accessoires <em>pour chiens</em></h1>'));
  assert.ok(stage.includes("Croquettes, friandises, médailles, colliers, jouets et produits de soin."));
  assert.match(stage, /href="#rayons-title">Découvrir les rayons<\/a>.*href="\/rayons\/alimentation\/">Toute l’alimentation<\/a>/);
  assert.ok(stage.includes('src="/assets/banniere-dynastie-orkhan.webp"'));
  assert.doesNotMatch(stage.replace(/<[^>]*>/g, ""), /Cavalier|Bullmastiff/i);
  assert.ok(html.includes("<title>Boutique Dynastie d’Orkhan | Alimentation et accessoires pour chiens</title>"));
  assert.ok(html.includes('<meta name="description" content="Découvrez notre boutique pour chiens : croquettes, friandises, médailles, colliers, jouets, accessoires et produits de soin.">'));
  assert.match(html, /href="https:\/\/www\.dynastiedorkhan\.com\/outils\/calculateur-ration\/"[\s\S]*href="\/budget-croquettes\/"/, "accès aux deux outils");
  assert.ok(html.indexOf('class="stage"') < html.indexOf('id="rayons-title"'), "les rayons suivent immédiatement la scène d'ouverture");
  assert.ok(html.indexOf('id="rayons-title"') < html.indexOf("home-scene"), "la scène interactive vient ensuite");
  assert.equal((html.match(/class="scene-zone /g) || []).length, 6);
  assert.doesNotMatch(vitrine.renderAccueil({ available: true, products: [product({ isNew: false })] }), /id="nouveautes"/);
  assert.match(vitrine.renderAccueil({ available: false, products: [] }), /Nos rayons/, "les rayons restent accessibles si le catalogue est indisponible");
});

test("accueil : engagements, sept rayons et au plus douze nouveautés triées, puis liste paginée", async () => {
  const products = Array.from({ length: 50 }, (_, index) => product({
    reference: `nouveau-${index + 1}`, name: `Nouveau ${index + 1}`, variantGroup: null,
    isNew: true, publishedAt: new Date(Date.UTC(2026, 9, 1 + index)).toISOString()
  }));
  products.push(product({ reference: "brouillon", name: "Brouillon", variantGroup: null, listed: false, isNew: true }));
  products.push(product({ reference: "sur-commande", name: "Sur commande", variantGroup: null, onRequest: true, isNew: true }));
  const catalogue = { available: true, products };
  const home = vitrine.renderAccueil(catalogue);
  assert.ok(home.indexOf("home-scene") < home.indexOf("home-promises"));
  // Étape 2 : avantage Famille global, taux lu dans le catalogue (sans taux publié : texte exact sans pourcentage).
  assert.match(home, /Une remise toute l’année pour nos familles adoptantes/);
  assert.match(home, /Activez votre avantage dans le panier avec le numéro de puce de votre chien ou votre Code Famille, avant le paiement./);
  assert.doesNotMatch(home, /Tarif Famille|tarif réduit/);
  const withRate = vitrine.renderAccueil({ ...catalogue, commercial: { familyDiscountBasisPoints: 500, offers: [] } });
  assert.match(withRate, /5 % de remise toute l’année pour nos familles adoptantes/);
  assert.match(withRate, /Lors des opérations promotionnelles non cumulables, le tarif le plus avantageux est automatiquement appliqué./);
  assert.match(home, /class="home-promise-badge" aria-hidden="true"/);
  assert.match(home, /Retrait gratuit à l’élevage<\/strong> pour les articles de la boutique/);
  assert.match(home, /Paiement sécurisé<\/strong> en ligne/);
  assert.ok(home.indexOf('id="rayons-title"') < home.indexOf("home-promises"));
  assert.ok(home.indexOf('id="rayons-title"') < home.indexOf('id="nouveautes-title"'));
  assert.equal((home.match(/class="rayon-tile"/g) || []).length, 7);
  const rayonGrid = home.match(/<div class="rayon-grid">([\s\S]*?)<\/div>/)[1].replace(/<i class="rayon-shots[\s\S]*?<\/i>/g, "");
  assert.match(home, /class="home-section home-rayons"[\s\S]*?<\/section>\s*<section class="famille"/, "l’Avantage Famille vient juste après les rayons");
  assert.equal((home.match(/class="famille"/g) || []).length, 1, "un seul bloc Avantage Famille");
  assert.doesNotMatch(home.match(/<section class="famille"[\s\S]*?<\/section>/)[0], /<a |<button/, "cartouche sans bouton : l'activation reste celle du panier");
  assert.doesNotMatch(rayonGrid, /\d+ articles?|Prochainement|Découvrir/i);
  assert.equal((rayonGrid.match(/<em aria-hidden="true"><b>→<\/b><\/em>/g) || []).length, 7);
  assert.equal((home.match(/class="product-tile"/g) || []).length, 12);
  assert.match(home, /href="\/sur-demande\/"[^>]*><strong>Produits sur commande<\/strong>/);
  assert.doesNotMatch(home, /home-on-request|Brouillon|Sur commande<\/h3>/);
  assert.ok(home.indexOf("Nouveau 50") < home.indexOf("Nouveau 39"));
  assert.doesNotMatch(home, /Nouveau 38/);
  assert.match(home, /href="\/nouveautes\/">Voir toutes les nouveautés/);
  const first = vitrine.renderNouveautes(catalogue);
  const second = vitrine.renderNouveautes(catalogue, 2);
  const third = vitrine.renderNouveautes(catalogue, 3);
  assert.equal((first.match(/class="product-tile"/g) || []).length, 24);
  assert.equal((second.match(/class="product-tile"/g) || []).length, 24);
  assert.equal((third.match(/class="product-tile"/g) || []).length, 2);
  assert.match(second, /Nouveau 26/);
  assert.match(third, /Nouveau 1/);
  assert.equal(vitrine.renderNouveautes(catalogue, 4), null);
  const response = recorder();
  await handler({ method: "GET", query: { vue: "nouveautes", page: "3" } }, response, { listCatalogue: async () => catalogue });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /Nouveau 1/);
});

test("scène interactive : zones cliquables en HTML, indépendantes de l'image, une par rayon", () => {
  const zones = Object.fromEntries(RAYONS.map((rayon, index) => [rayon.key, { left: index * 15, top: 50, width: 12, height: 30 }]));
  const html = vitrine.sceneHtml({ image: "/assets/scene.webp", width: 1600, height: 900, alt: "Deux chiots et six produits", zones });
  assert.equal((html.match(/class="scene-zone /g) || []).length, 6);
  for (const rayon of RAYONS) assert.match(html, new RegExp(`href="/rayons/${rayon.slug}/"[^>]*><span aria-hidden="true">${rayon.label}</span>`));
  assert.equal(vitrine.sceneHtml(null), "");
});

test("fiche : formats avec référence, prix et stock propres ; ajout au panier seulement sur la fiche ; retrait gratuit", () => {
  const html = vitrine.renderFiche(CATALOGUE, "croquettes-test");
  assert.match(html, /<h1>Croquettes test<\/h1>/);
  assert.match(html, /<input type="radio" name="variant" value="croquettes-test-2kg" checked>/);
  assert.match(html, /<input type="radio" name="variant" value="croquettes-test-10kg">/);
  assert.match(html, /data-fiche-add>Ajouter au panier<\/button>/);
  assert.match(html, /Retrait gratuit à l’élevage/);
  assert.match(html, /<link rel="canonical" href="https:\/\/boutique\.dynastiedorkhan\.com\/produits\/croquettes-test\/">/);
  const variants = JSON.parse(html.match(/<script type="application\/json" id="fiche-variants">(.*?)<\/script>/)[1]);
  assert.deepEqual(variants.map((variant) => [variant.reference, variant.price.replace(/\s/g, " "), variant.maxQuantity]), [["croquettes-test-2kg", "14,90 €", 5], ["croquettes-test-10kg", "49,90 €", 0]]);
  assert.match(vitrine.renderFiche(CATALOGUE, "croquettes-test-10kg"), /value="croquettes-test-10kg" checked/, "l'URL d'un format le présélectionne");
  const onRequest = vitrine.renderFiche(CATALOGUE, "panier-osier");
  assert.doesNotMatch(onRequest, /data-fiche-add|Ajouter au panier/);
  assert.match(onRequest, /non achetable directement en ligne/);
  assert.equal(vitrine.renderFiche(CATALOGUE, "masque"), null);
  assert.equal(vitrine.renderFiche(CATALOGUE, "../secret"), null);
  const injected = vitrine.renderFiche({ available: true, products: [product({ variantGroup: null, name: "</script><script>alert(1)</script>" })] }, "croquettes-test-2kg");
  assert.doesNotMatch(injected, /<\/script><script>alert/);
});

test("routes : réponses en cache court, 404 Boutique pour une page inconnue, 503 si le catalogue est indisponible", async () => {
  const ok = recorder();
  await handler({ method: "GET", query: { vue: "rayon", rayon: "sellerie" } }, ok, { listCatalogue: async () => CATALOGUE });
  assert.equal(ok.statusCode, 200);
  assert.match(ok.headers["Cache-Control"], /s-maxage=60/);
  const missing = recorder();
  await handler({ method: "GET", query: { vue: "produit", fiche: "inconnu" } }, missing, { listCatalogue: async () => CATALOGUE });
  assert.equal(missing.statusCode, 404);
  assert.match(missing.body, /Retour à la Boutique/);
  const down = recorder();
  await handler({ method: "GET", query: { vue: "produit", fiche: "croquettes-test" } }, down, { listCatalogue: async () => ({ available: false, products: [] }) });
  assert.equal(down.statusCode, 503);
  assert.equal(down.headers["Cache-Control"], "no-store");
});

test("gabarit commun : même en-tête sur toutes les pages Boutique, 404 statique à jour, titres H1 des pages juridiques", () => {
  for (const file of ["medailles-gravees/index.html", "medailles-connectees/index.html", "panier/index.html", "panier/confirmation/index.html",
    "conditions-generales-de-vente/index.html", "confidentialite/index.html", "mentions-legales/index.html", "renoncer-au-contrat/index.html", "404.html"]) {
    const html = read(file);
    assert.equal(html.split(SHOP_HEADER).length, 2, file);
    assert.doesNotMatch(html, /class="site-nav shop-nav"/, file);
    assert.match(html, /<a class="shop-return-link" href="https:\/\/www\.dynastiedorkhan\.com\/">Découvrir notre élevage<\/a>/, file);
    assert.match(html, /<h1[\s>]/, file);
  }
  assert.equal(read("404.html").replace(/\r\n/g, "\n"), vitrine.renderNotFound(), "404.html est régénérée depuis renderNotFound()");
  for (const archive of ["cgv-2026-10-05", "cgv-2026-10-07", "cgv-2026-10-21"]) {
    assert.equal(read(`conditions-generales-de-vente/${archive}/index.html`).includes(SHOP_HEADER), false, `${archive} reste telle que publiée`);
  }
});

test("scène validée : image recompressée en deux tailles, six zones sans chevauchement, libellés hors de l'image", () => {
  const scene = vitrine.SCENE;
  for (const [url, width] of scene.sources) {
    const file = path.join(root, url.slice(1));
    assert.ok(fs.existsSync(file), url);
    assert.ok(fs.statSync(file).size < (width > 1000 ? 220 : 80) * 1024, `${url} optimisée`);
  }
  assert.deepEqual(Object.keys(scene.zones).sort(), RAYONS.map((rayon) => rayon.key).sort());
  const boxes = Object.entries(scene.zones);
  for (const [key, zone] of boxes) {
    assert.ok(zone.left >= 0 && zone.top >= 0 && zone.left + zone.width <= 100 && zone.top + zone.height <= 100, key);
    for (const [other, box] of boxes) {
      if (other === key) continue;
      const overlap = Math.min(zone.left + zone.width, box.left + box.width) - Math.max(zone.left, box.left) > 0.5
        && Math.min(zone.top + zone.height, box.top + box.height) - Math.max(zone.top, box.top) > 0.5;
      assert.equal(overlap, false, `${key} / ${other}`);
    }
  }
  const html = vitrine.sceneHtml(scene);
  assert.ok(html.includes('srcset="/assets/accueil/scene-boutique-800.webp 800w, /assets/accueil/scene-boutique-1586.webp 1586w"'));
  assert.match(html, /width="1586" height="992"/);
  assert.match(html, /aria-label="Rayon Médailles : la médaille"/);
});

test("sitemap Boutique : pages fixes puis fiches produit du catalogue, pages fixes seules si le catalogue est indisponible", async () => {
  const run = async (catalogue) => { const res = recorder(); await handler({ method: "GET", query: { vue: "sitemap" } }, res, { listCatalogue: async () => catalogue }); return res; };
  const ok = await run(CATALOGUE);
  assert.equal(ok.headers["Content-Type"], "application/xml; charset=utf-8");
  assert.match(ok.body, /<loc>https:\/\/boutique\.dynastiedorkhan\.com\/rayons\/alimentation\/<\/loc>/);
  for (const slug of ["croquettes-test", "laisse-test", "panier-osier"]) assert.match(ok.body, new RegExp(`<loc>https://boutique\.dynastiedorkhan\.com/produits/${slug}/</loc>`));
  assert.doesNotMatch(ok.body, /produits\/masque|croquettes-test-10kg/, "ni produit masqué, ni doublon de format");
  assert.equal((ok.body.match(/<\/urlset>/g) || []).length, 1);
  const down = await run({ available: false, products: [] });
  assert.doesNotMatch(down.body, /\/produits\//);
  assert.match(down.body, /<loc>https:\/\/boutique\.dynastiedorkhan\.com\/<\/loc>/);
});
