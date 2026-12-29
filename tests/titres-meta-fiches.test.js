const test = require("node:test");
const assert = require("node:assert/strict");

const { ficheSummary, ficheTitle } = require("../api/_meta-fiche");
const { publicProduct } = require("../api/_orkhan-catalog");
const { renderFiche } = require("../api/_vitrine");

// Lot 4 : titres et méta-descriptions lus dans le HTML réellement rendu, sur des données simulées du Manager.
const decode = (value) => value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function product(reference, fields = {}) {
  return { reference, name: "Produit test", family: "COLIS", publicPriceCents: 1000, purchasable: true, maxOrderQuantity: 5, availability: "in_stock", shelf: "ACCESSOIRES", ...fields };
}

function head(raws, slug) {
  const html = renderFiche({ available: true, products: raws.map(publicProduct), commercial: null, brandCards: null, localDeliveryEnabled: false }, slug);
  assert.ok(html, `fiche ${slug} introuvable`);
  const titles = [...html.matchAll(/<title>([\s\S]*?)<\/title>/g)];
  const metas = [...html.matchAll(/<meta name="description" content="([\s\S]*?)">/g)];
  assert.equal(titles.length, 1);
  assert.equal(metas.length, 1);
  assert.ok(titles[0][1] && metas[0][1]);
  return { html, title: decode(titles[0][1]), meta: decode(metas[0][1]), rawTitle: titles[0][1], rawMeta: metas[0][1] };
}

const kibble = (reference, label, fields) => product(reference, {
  name: "Opti Life Mini Puppy", family: "CROQUETTES", shelf: "ALIMENTATION", subcategory: "croquettes", brand: "Opti Life",
  variantGroup: "opti-life-mini-puppy", variantLabel: label, variantOptions: [{ axis: "Poids", value: label }],
  description: "PRÉSENTATION\r\n\r\nUne recette au poulet et au riz pour accompagner la croissance du chiot de petite race.\r\n\r\nPOINTS FORTS\r\n- 88 % de protéines d’origine animale.\r\n", ...fields
});

test("croquettes à deux formats : nature du produit, public visé, formats triés, texte sans intertitre", () => {
  const { title, meta } = head([kibble("mini-7-5kg", "7,5 kg", { publicPriceCents: 3999, displayOrder: 1 }), kibble("mini-2-5kg", "2,5 kg", { publicPriceCents: 1699, displayOrder: 2 })], "opti-life-mini-puppy");
  assert.equal(title, "Opti Life Mini Puppy – Croquettes pour chiot de petite race");
  assert.equal(meta, "Une recette au poulet et au riz pour accompagner la croissance du chiot de petite race. Formats : 2,5 kg et 7,5 kg.");
});

test("titre et résumé identiques quel que soit le format présélectionné, le prix ou le stock", () => {
  const raws = [kibble("mini-7-5kg", "7,5 kg", { publicPriceCents: 3999 }), kibble("mini-2-5kg", "2,5 kg", { publicPriceCents: 1699 })];
  const changed = [kibble("mini-7-5kg", "7,5 kg", { publicPriceCents: 999, availability: "out_of_stock", maxOrderQuantity: 0 }), kibble("mini-2-5kg", "2,5 kg", { publicPriceCents: 4999 })];
  const seen = new Set();
  for (const list of [raws, changed]) {
    for (const slug of ["opti-life-mini-puppy", "mini-2-5kg", "mini-7-5kg"]) {
      const { title, meta } = head(list, slug);
      seen.add(`${title}\n${meta}`);
    }
  }
  assert.equal(seen.size, 1);
});

test("coloris : pas d'énumération ; cadeaux et masqués ignorés ; rupture affichée comptée", () => {
  const collar = (reference, value, fields) => product(reference, {
    name: "Collier Classique XS", shelf: "SELLERIE", subcategory: "colliers", variantGroup: "collier", variantLabel: value,
    variantOptions: [{ axis: "Couleur", value }], description: "Un collier réglable pour les premières promenades de votre chiot.", ...fields
  });
  const { title, meta } = head([collar("c-rose", "Rose"), collar("c-bleu", "Bleu", { availability: "out_of_stock", maxOrderQuantity: 0 }), collar("c-cadeau", "Or", { giftOnly: true })], "collier");
  assert.equal(title, "Collier Classique XS | Dynastie d'Orkhan");
  assert.equal(meta, "Un collier réglable pour les premières promenades de votre chiot. Plusieurs coloris sont proposés.");
});

test("marque en fin de nom placée devant, formats empilés réunis, nom jamais coupé", () => {
  const base = { name: "Junior Mini — Poisson blanc — Natura — 1,5 kg", brand: "Natura", subcategory: "croquettes", variants: [{ label: null }] };
  assert.equal(ficheTitle(base), "Croquettes Natura Junior Mini – Poisson blanc, 1,5 kg");
  assert.equal(ficheTitle({ name: "Bâtonnets pour oreilles — BambooStick — S/M — Lot de 50", subcategory: "soins", variants: [{}] }), "Bâtonnets pour oreilles – BambooStick, S/M, lot de 50");
  const long = "Gamme Très Longue Au Nom Parfaitement Distinctif Et Complet Pour Le Chien — Recette Agneau Et Riz — 12,5 kg";
  assert.equal(ficheTitle({ name: long, variants: [{}] }), "Gamme Très Longue Au Nom Parfaitement Distinctif Et Complet Pour Le Chien – Recette Agneau Et Riz, 12,5 kg");
});

test("nature ajoutée d'après la sous-catégorie, sans répétition, sans « pour chien » systématique", () => {
  const title = (name, subcategory) => ficheTitle({ name, subcategory, variants: [{}] });
  assert.equal(title("KONG Girafe", "peluches"), "Peluche KONG Girafe | Dynastie d'Orkhan");
  assert.equal(title("Terra Canis Chiot — Agneau", "patees"), "Pâtée Terra Canis Chiot – Agneau | Dynastie d'Orkhan");
  assert.equal(title("Recette Poulet (pâtée)", "patees"), "Recette Poulet (pâtée) | Dynastie d'Orkhan");
  assert.equal(title("Soopa – Bouchées pomme", "friandises"), "Soopa – Bouchées pomme | Dynastie d'Orkhan");
  assert.equal(title("Gamme Light", "croquettes"), "Croquettes Gamme Light | Dynastie d'Orkhan");
  assert.equal(title("Corde de jeu", "jouets-a-macher"), "Corde de jeu | Dynastie d'Orkhan");
});

test("un nom de variante qui porte un format n'est pas présenté comme le seul vendu", () => {
  const title = ficheTitle({ name: "Wellness CORE Puppy — 1,5 kg", subcategory: "croquettes", variants: [{ label: "1,5 kg" }, { label: "10 kg" }] });
  assert.doesNotMatch(title, /1,5 kg/);
});

test("résumé : intertitres, listes, liens, précautions, prix, livraison et santé écartés ; LF et CRLF", () => {
  for (const newline of ["\n", "\r\n"]) {
    const summary = ficheSummary({ name: "Lotion", variants: [{}], description: [
      "PRÉSENTATION", "Utilisation :", "- Une puce de liste complète et assez longue pour compter.", "Vidéo de démonstration sur https://youtu.be/abc pour tout voir en détail.",
      "Ne laissez pas votre animal sans surveillance pendant le jeu.", "Contrôlez régulièrement l’état du produit avant chaque usage.", "Livraison offerte à partir de 30 € sur toute la boutique.",
      "Ce soin a une action curative contre la dermatite du chien.", "La présentation du flacon facilite une application d’env. 2,5 ml sans rinçage."
    ].join(newline) });
    assert.equal(summary, "La présentation du flacon facilite une application d’env. 2,5 ml sans rinçage.");
  }
});

test("phrase très longue conservée entière ; marque en capitales et négation préservées", () => {
  const sentence = `Ownat GF Prime est un aliment complet sans céréales, ${"élaboré avec des ingrédients choisis, ".repeat(4)}qui ne contient pas de maïs ni de blé.`;
  assert.equal(ficheSummary({ name: "Ownat", variants: [{}], description: `PRÉSENTATION\n\n${sentence}` }), sentence);
  assert.equal(ficheSummary({ name: "Sac", variants: [{}], description: "OWNAT propose ici une recette qui ne convient pas aux chiots." }), "OWNAT propose ici une recette qui ne convient pas aux chiots.");
});

test("description absente, marque absente : résumé factuel, sans disponibilité ni expédition", () => {
  const { title, meta } = head([product("nu", { name: "Gamelle inox", subcategory: "gamelles", variantLabel: null })], "nu");
  assert.equal(title, "Gamelle inox | Dynastie d'Orkhan");
  assert.equal(meta, "Gamelle inox, rayon Accessoires, à la boutique de l’Élevage de la Dynastie d’Orkhan.");
  assert.doesNotMatch(meta, /disponible|livraison|€/);
});

test("guillemets, apostrophes, esperluettes, chevrons et Unicode échappés une seule fois", () => {
  const name = 'Jouet "Éléphant" <XL> & l’ami 🐶';
  const { rawTitle, rawMeta, title, meta, html } = head([product("piege", { name, description: 'Un jouet "doux" & résistant <pour> l’éveil du chiot, façon Ébène.' })], "piege");
  assert.ok(title.startsWith(name));
  assert.equal(meta, 'Un jouet "doux" & résistant <pour> l’éveil du chiot, façon Ébène.');
  assert.doesNotMatch(rawTitle + rawMeta, /[<>"]|&amp;(amp|quot|lt|gt);/);
  assert.match(html, /<h1>Jouet &quot;Éléphant&quot; &lt;XL&gt; &amp; l’ami 🐶<\/h1>/);
});
