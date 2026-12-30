const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const engine = require("../assets/engraving-engine.js");
const { redDingoData } = require("../api/_catalog");
const { MIN_IMAGE_SIDE, imageSize, redDingoMerchantFeed } = require("../api/_merchant-feed");
const selection = require("../data/red-dingo/merchant-selection.json");
const handler = require("../api/vitrine");

const root = path.join(__dirname, "..");
const items = (feed) => [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1].replace(/<g:shipping>[\s\S]*?<\/g:shipping>/, ""));
const field = (item, tag) => [...item.matchAll(new RegExp(`<g:${tag}>([^<]*)</g:${tag}>`, "g"))].map((m) => m[1].replace(/&amp;/g, "&"));
const eanValid = (code) => /^\d{13}$/.test(code)
  && (10 - ([...code.slice(0, 12)].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10 === Number(code[12]);

// Les dix références historiques (témoins) restent en tête, inchangées ; les dix du lot 5 puis les trente du lot 8 et les cinquante du lot 11 les suivent.
const HISTORIC = "01-FM-WT-ME 0X-PP-PU-ME 01-KT-OR-SM 01-JD-RE-ME 02-FH-ZZ-ME 08-HT-ZZ-ME 0T-CL-ZZ-ME 03-DF-ZZ-ME 09-HT-RG-ME 04-CH-PK-SM".split(" ");
const ADDED = "01-BN-RE-ME 01-PP-BB-SM 01-DG-LB-ME 01-ST-DB-ME 01-CR-PU-SM 0X-BN-DB-ME 02-HT-ZZ-SM 02-DF-ZZ-ME 09-CL-RG-SM 01-RA-WT-ME".split(" ");

const LOT8 = "01-BU-PU-ME 01-HK-PK-SM 01-DR-RE-LG 01-FR-WT-LG 01-LB-WT-SM 01-MN-DB-ME 01-PA-GR-ME 01-BB-DB-LG 01-FW-YE-SM 01-HT-RE-ME 0X-FY-HP-ME 0X-HT-RE-LG 0X-UC-AQ-SM 01-FI-LB-SM 01-FB-BB-SM 01-MS-PU-SM 02-BN-ZZ-LG 02-CF-ZZ-SM 02-CH-ZZ-SM 02-CL-ZZ-ME 02-DH-ZZ-ME 02-FI-ZZ-SM 02-RT-ZZ-LG 08-BN-ZZ-ME 08-CL-ZZ-LG 0T-BN-ZZ-LG 0T-HT-ZZ-ME 09-BN-RG-ME 09-RT-DB-LG 03-HT-ZZ-ME".split(" ");
const LOT11 = "08-FI-ZZ-SM 03-CF-ZZ-SM 03-CH-ZZ-SM 03-FI-ZZ-SM 04-FI-BB-SM 01-RU-LB-SM 01-CK-PK-SM 01-PE-WT-SM 01-MK-YE-SM 01-QC-HP-SM 01-DA-YE-SM 01-TH-HP-SM 0X-CC-AQ-SM 01-JB-RE-SM 01-DL-DB-SM 01-CG-GR-LG 01-AN-DB-LG 01-KC-DB-LG 01-LI-WT-LG 01-UK-DB-LG 01-MT-LB-LG 01-XB-BB-LG 01-BO-RE-LG 01-HS-GR-LG 01-ZF-OR-LG 03-BN-ZZ-LG 03-CL-ZZ-LG 04-BN-RE-LG 08-RT-ZZ-LG 0T-RT-ZZ-LG 01-EY-YE-ME 01-CV-GR-ME 01-WA-LB-ME 01-MD-WT-ME 01-SM-YE-ME 01-MO-GR-ME 01-AW-BB-ME 01-MU-PU-ME 01-PC-OR-ME 0X-RY-BB-ME 0X-RS-BB-ME 01-JA-RE-ME 01-JC-RE-ME 08-BI-ZZ-ME 03-DH-ZZ-ME 03-FH-ZZ-ME 03-RT-ZZ-ME 04-CL-DB-ME 04-HT-PK-ME 04-RT-DB-ME".split(" ");

test("flux Merchant Red Dingo : 100 références attendues, une fois chacune, données issues du catalogue", () => {
  const feed = redDingoMerchantFeed();
  const list = items(feed);
  assert.deepEqual(list.map((item) => field(item, "id")[0]), [...HISTORIC, ...ADDED, ...LOT8, ...LOT11]);
  assert.equal(new Set(selection.items.map((entry) => entry.gtin)).size, 100);
  // Le lot 11 n'ajoute que des modèles absents du flux : aucune variante de taille ou de coloris d'un modèle déjà présent.
  assert.equal(new Set(selection.items.map((entry) => engine.resolveVariant(redDingoData, entry.sku).model.reference)).size, 100);
  const collections = new Set();
  for (const [index, item] of list.entries()) {
    const entry = selection.items[index];
    const variant = engine.resolveVariant(redDingoData, entry.sku);
    assert.ok(variant, entry.sku);
    if (index < HISTORIC.length) collections.add(variant.model.collection);
    assert.deepEqual(field(item, "id"), [entry.sku]);
    assert.deepEqual(field(item, "item_group_id"), [variant.model.reference]);
    assert.deepEqual(field(item, "price"), [`${(variant.model.priceCents / 100).toFixed(2)} EUR`]);
    assert.deepEqual(field(item, "size"), [variant.size.size]);
    assert.deepEqual(field(item, "color"), [variant.colour.label]);
    assert.deepEqual(field(item, "availability"), ["in_stock"]);
    // Les vingt premières gardent leur title ; celles des lots 8 et 11 ont un titre IA en structured_title, sans title.
    if (index < 20) {
      assert.match(field(item, "title")[0], /^Médaille personnalisée gravée Red Dingo /);
      assert.ok(field(item, "title")[0].length <= 150);
      assert.doesNotMatch(item, /structured_title/);
    } else {
      assert.match(entry.aiTitle, /^Médaille gravée Red Dingo /);
      assert.ok(entry.aiTitle.length <= 150 && entry.aiTitle.endsWith(`taille ${variant.size.size}`), entry.sku);
      assert.equal(field(item, "title").length, 0);
      assert.ok(item.includes(`<g:structured_title><g:digital_source_type>trained_algorithmic_media</g:digital_source_type><g:content>${entry.aiTitle}</g:content></g:structured_title>`), entry.sku);
    }
    assert.deepEqual(field(item, "brand"), ["Red Dingo"]);
    assert.deepEqual(field(item, "condition"), ["new"]);
    assert.deepEqual(field(item, "is_bundle"), ["yes"]);
    assert.equal(field(item, "material").length, 1);
    assert.match(field(item, "description")[0], /porte-clés/);
    // Identifiants fabricant : uniquement ceux vérifiés, jamais d'identifier_exists automatique.
    assert.ok(eanValid(entry.gtin), entry.gtin);
    assert.deepEqual(field(item, "gtin"), [entry.gtin]);
    assert.deepEqual(field(item, "mpn"), [entry.sku]);
    assert.doesNotMatch(item, /identifier_exists/);
    assert.deepEqual(field(item, "return_policy_label"), ["red-dingo-personnalise"]);
    // Lien direct : modèle, couleur et taille présélectionnés.
    const link = new URL(field(item, "link")[0]);
    assert.equal(link.pathname, "/medailles-gravees/");
    assert.equal(engine.skuFor(engine.findModel(redDingoData, link.searchParams.get("modele")), link.searchParams.get("couleur"), link.searchParams.get("taille")), entry.sku);
    // Images : fichiers présents dans le dépôt, au moins 500 × 500 pour les visuels produit.
    const images = [...field(item, "image_link"), ...field(item, "additional_image_link")];
    for (const url of images) {
      const file = new URL(url).pathname.replace(/^\/medailles-gravees\//, "");
      assert.ok(fs.existsSync(path.join(root, "medailles-gravees", file)), file);
      const size = imageSize(file);
      assert.ok(size && size.width >= MIN_IMAGE_SIDE && size.height >= MIN_IMAGE_SIDE, `${file} ${JSON.stringify(size)}`);
    }
    for (const url of field(item, "lifestyle_image_link")) assert.ok(fs.existsSync(path.join(root, new URL(url).pathname)), url);
  }
  assert.equal(collections.size, 10);
});

test("flux Merchant : un seul bloc de livraison par article, France, gratuit, avec les quatre délais (XML brut)", () => {
  const feed = redDingoMerchantFeed();
  const blocks = feed.match(/<g:shipping>[\s\S]*?<\/g:shipping>/g);
  assert.equal(blocks.length, 100);
  assert.deepEqual([...new Set(blocks)], ["<g:shipping><g:country>FR</g:country><g:price>0.00 EUR</g:price>"
    + "<g:min_handling_time>1</g:min_handling_time><g:max_handling_time>3</g:max_handling_time>"
    + "<g:min_transit_time>5</g:min_transit_time><g:max_transit_time>10</g:max_transit_time></g:shipping>"]);
  for (const item of feed.match(/<item>[\s\S]*?<\/item>/g)) {
    assert.equal(item.split("<g:shipping>").length, 2);
    // Préparation et acheminement du lundi au vendredi : attributs de l'article, hors du bloc de livraison, une seule fois.
    for (const tag of ["shipping_handling_business_days", "shipping_transit_business_days"]) assert.equal(item.replace(/<g:shipping>[\s\S]*?<\/g:shipping>/, "").split(`<g:${tag}>M;T;W;R;F</g:${tag}>`).length, 2);
  }
  assert.doesNotMatch(feed, /handling_cutoff/);
});

test("flux Merchant : une variante devenue indisponible sort seule, les autres restent identiques", () => {
  const data = structuredClone(redDingoData);
  const model = data.catalogue.models.find((entry) => entry.reference === "01-BN");
  const size = model.sizes.find((entry) => entry.size === "M");
  size.missing = [...(size.missing || []), "RE"];
  const reduced = items(redDingoMerchantFeed(data));
  assert.deepEqual(reduced, items(redDingoMerchantFeed()).filter((item) => field(item, "id")[0] !== "01-BN-RE-ME"));
  assert.equal(reduced.length, 99);
});

test("flux Merchant : une référence absente ou indisponible sort du flux", () => {
  const feed = redDingoMerchantFeed(redDingoData, [{ sku: "01-FM-WT-ME", gtin: "9330725080881", mpn: "01-FM-WT-ME" }, { sku: "99-XX-ZZ-ME" }]);
  assert.equal(items(feed).length, 1);
});

test("vitrine sert le flux en XML sans interroger le Manager", async () => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, send(body) { this.body = body; return this; } };
  await handler({ method: "GET", query: { vue: "merchant-red-dingo" } }, res, { listCatalogue: async () => { throw new Error("Manager interrogé"); } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Content-Type"], "application/xml; charset=utf-8");
  assert.equal(items(res.body).length, 100);
  const rewrite = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")).rewrites.find((r) => r.source === "/merchant/red-dingo-fr.xml");
  assert.equal(rewrite.destination, "/api/vitrine?vue=merchant-red-dingo");
});

test("flux Merchant : la description annonce la capacité de gravure réelle de chaque face", () => {
  const list = items(redDingoMerchantFeed());
  const phrase = (sku) => field(list.find((item) => field(item, "id")[0] === sku), "description")[0].match(/Gravure personnalisée [^.]*?(?=, avec aperçu)/)[0];
  // Les trois situations : une face, deux faces identiques, deux faces différentes.
  assert.equal(phrase("01-FM-WT-ME"), "Gravure personnalisée au dos, jusqu'à 5 lignes");
  assert.equal(phrase("02-HT-ZZ-SM"), "Gravure personnalisée sur les deux faces, jusqu'à 2 lignes par face");
  assert.equal(phrase("08-BN-ZZ-ME"), "Gravure personnalisée sur les deux faces, jusqu'à 3 lignes au dos et 1 ligne sur la face aux zircons");
  assert.equal(phrase("08-CL-ZZ-LG"), "Gravure personnalisée sur les deux faces, jusqu'à 6 lignes au dos et 3 lignes sur la face aux zircons");
  // Les 100 références : les nombres annoncés sont ceux des faces gravables du catalogue.
  for (const { sku } of selection.items) {
    const { main, second } = engine.resolveVariant(redDingoData, sku).faces;
    const expected = !second ? [main.maxLines] : second.maxLines === main.maxLines ? [main.maxLines] : [main.maxLines, second.maxLines];
    assert.deepEqual([...phrase(sku).matchAll(/(\d+) lignes?/g)].map((m) => Number(m[1])), expected, sku);
    assert.equal(/les deux faces/.test(phrase(sku)), Boolean(second), sku);
  }
});
