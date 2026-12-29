const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const handler = require("../api/vitrine");
const { listCatalogue } = require("../api/_orkhan-catalog");
const { cartCatalog } = require("../api/_cart-catalogue");
const productsHandler = require("../api/catalogue-produits");

const MANAGER = { baseUrl: "https://manager.example", secret: "secret-de-test" };
const PRODUCT = { reference: "laisse-test", name: "Laisse test", family: "COLIS", publicPriceCents: 1200 };
const staticUrls = fs.readFileSync(path.join(__dirname, "..", "seo", "sitemap-boutique.xml"), "utf8").match(/<loc>[^<]+<\/loc>/g);

const locs = (body) => String(body).match(/<loc>[^<]+<\/loc>/g) || [];
const answer = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });
const catalogue = (products) => answer({ ok: true, products });
const failures = {
  "erreur 503 du Manager": answer({}, 503),
  "erreur 401 du Manager": answer({}, 401),
  "délai dépassé": async () => { throw Object.assign(new Error("timeout"), { name: "AbortError" }); },
  "réseau coupé": async () => { throw new TypeError("fetch failed"); },
  "JSON illisible": async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad json"); } }),
  "réponse sans liste de produits": answer({ ok: true }),
  "liste dont aucun produit n'est lisible": catalogue([{ inconnu: true }])
};

async function request(vue, fetchImpl, method = "GET") {
  const res = {
    headers: {}, statusCode: 0, body: "",
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; }
  };
  await handler({ method, query: { vue } }, res, { listCatalogue: () => listCatalogue({ ...MANAGER, fetch: fetchImpl }) });
  return res;
}

async function quietly(action) {
  const original = console.error;
  console.error = () => {};
  try { return await action(); } finally { console.error = original; }
}

test("catalogue disponible : sitemap complet, en 200 et mis en cache", async () => {
  const res = await request("sitemap", catalogue([PRODUCT]));
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["Content-Type"], "application/xml; charset=utf-8");
  assert.match(res.headers["Cache-Control"], /s-maxage=3600/);
  assert.equal(res.headers["Retry-After"], undefined);
  assert.equal(locs(res.body).length, staticUrls.length + 1);
  assert.match(res.body, /\/produits\/laisse-test\/<\/loc>/);
});

test("catalogue réellement vide : 200 avec les seules pages fixes", async () => {
  const res = await request("sitemap", catalogue([]));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(locs(res.body), staticUrls);
});

for (const [name, fetchImpl] of Object.entries(failures)) {
  test(`${name} : 503 sans cache, Retry-After et aucune URL`, () => quietly(async () => {
    for (const method of ["GET", "HEAD"]) {
      const res = await request("sitemap", fetchImpl, method);
      assert.equal(res.statusCode, 503);
      assert.equal(res.headers["Cache-Control"], "no-store");
      assert.equal(res.headers["Retry-After"], "600");
      assert.doesNotMatch(res.body, /<urlset|<loc>/);
    }
  }));
}

test("retour à la normale : le sitemap complet revient dès la requête suivante", () => quietly(async () => {
  let down = true;
  const fetchImpl = (...args) => (down ? failures["erreur 503 du Manager"] : catalogue([PRODUCT]))(...args);
  assert.equal((await request("sitemap", fetchImpl)).statusCode, 503);
  down = false;
  const res = await request("sitemap", fetchImpl);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["Cache-Control"], /s-maxage=3600/);
  assert.equal(res.headers["Retry-After"], undefined);
  assert.equal(locs(res.body).length, staticUrls.length + 1);
}));

test("panne du catalogue : le flux Merchant Red Dingo reste servi", () => quietly(async () => {
  const res = await request("merchant-red-dingo", failures["réseau coupé"]);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<g:id>/);
}));

const many = (count) => Array.from({ length: count }, (_, index) => ({ ...PRODUCT, reference: `produit-${index}` }));
const partial = {
  "un seul produit illisible parmi 141": catalogue([...many(140), {}]),
  "un seul produit lisible parmi 141": catalogue([PRODUCT, ...Array(140).fill({})]),
  "entrée nulle": catalogue([PRODUCT, null]),
  "prix illisible": catalogue([PRODUCT, { ...PRODUCT, reference: "autre", publicPriceCents: "12" }]),
  "indicateur de visibilité illisible": catalogue([PRODUCT, { ...PRODUCT, reference: "autre", listed: "true" }]),
  "échec signalé avec une liste vide": answer({ ok: false, products: [] }),
  "échec signalé avec des produits": answer({ ok: false, products: [PRODUCT] })
};

for (const [name, fetchImpl] of Object.entries(partial)) {
  test(`lecture partielle, ${name} : sitemap en 503 sans cache`, () => quietly(async () => {
    const res = await request("sitemap", fetchImpl);
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.headers["Retry-After"], "600");
    assert.doesNotMatch(res.body, /<urlset|<loc>/);
  }));
}

test("produits masqués, exclus ou réservés aux cadeaux : ils ne bloquent pas le sitemap, même incomplets", async () => {
  const res = await request("sitemap", catalogue([
    PRODUCT,
    { ...PRODUCT, reference: "masque", listed: false },
    { ...PRODUCT, reference: "cadeau", publicPriceCents: 0, giftOnly: true },
    { listed: false },
    { giftOnly: true }
  ]));
  assert.equal(res.statusCode, 200);
  assert.equal(locs(res.body).length, staticUrls.length + 1);
  assert.doesNotMatch(res.body, /masque|cadeau/);
});

test("aucun seuil de nombre : un catalogue qui passe de 141 à 1 produit lisible reste servi", async () => {
  for (const count of [141, 1]) {
    const res = await request("sitemap", catalogue(many(count)));
    assert.equal(res.statusCode, 200);
    assert.equal(locs(res.body).length, staticUrls.length + count);
  }
});

test("lecture partielle : boutique, panier et API des nouveautés continuent avec les produits lisibles", () => quietly(async () => {
  for (const fetchImpl of [partial["un seul produit illisible parmi 141"], partial["échec signalé avec des produits"]]) {
    for (const vue of ["accueil", "nouveautes"]) {
      const res = await request(vue, fetchImpl);
      assert.equal(res.statusCode, 200);
      assert.match(res.headers["Cache-Control"], /s-maxage=60/);
    }
    const cart = await cartCatalog([{ productId: "produit-0" }], { listCatalogue: () => listCatalogue({ ...MANAGER, fetch: catalogue([...many(2), {}]) }) });
    assert.equal(cart.error, undefined);
    assert.ok(cart.catalog);
  }
  const original = global.fetch;
  const saved = { url: process.env.ORKHAN_MANAGER_URL, secret: process.env.ORKHAN_SHOP_ORDERS_SECRET };
  process.env.ORKHAN_MANAGER_URL = MANAGER.baseUrl;
  process.env.ORKHAN_SHOP_ORDERS_SECRET = MANAGER.secret;
  global.fetch = partial["un seul produit illisible parmi 141"];
  try {
    const res = { setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await productsHandler({ method: "GET" }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.available, true);
    assert.equal("completeForSitemap" in res.body, false);
  } finally {
    global.fetch = original;
    for (const [key, value] of [["ORKHAN_MANAGER_URL", saved.url], ["ORKHAN_SHOP_ORDERS_SECRET", saved.secret]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}));
