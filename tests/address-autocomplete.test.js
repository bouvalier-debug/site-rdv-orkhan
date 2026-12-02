const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchAddressSuggestions, fetchCommuneSuggestions, clean, ADDRESS_URL, GEO_URL } = require("../assets/address-autocomplete");

const json = (data, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => data });
const feature = (properties) => ({ properties });

test("adresses : service Géoplateforme IGN, uniquement le texte tapé, adresse et INSEE extraits", async () => {
  const calls = [];
  const fetcher = async (url) => { calls.push(url); return { ok: true, json: async () => ({ features: [
    feature({ type: "housenumber", name: "12 Rue de Douai", postcode: "59234", city: "Monchecourt", citycode: "59409", label: "12 Rue de Douai 59234 Monchecourt" }),
    feature({ type: "municipality", name: "Monchecourt", postcode: "59234", city: "Monchecourt", citycode: "59409" }),
    feature({ type: "locality", name: "Lieu-dit Les Bruyères", postcode: "59234", city: "Monchecourt", citycode: "59409" })
  ] }) }; };
  const items = await fetchAddressSuggestions("12 rue de douai  monchecourt", { fetch: fetcher });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith(`${ADDRESS_URL}?q=12%20rue%20de%20douai%20monchecourt`));
  assert.ok(!/api-adresse\.data\.gouv\.fr/.test(calls[0]));
  assert.deepEqual(items.map((item) => [item.address, item.postalCode, item.city, item.inseeCode]), [["12 Rue de Douai", "59234", "Monchecourt", "59409"], ["Lieu-dit Les Bruyères", "59234", "Monchecourt", "59409"]]);
});

test("adresses : trop court = aucune requête ; service en panne = erreur gérée par le formulaire (saisie manuelle)", async () => {
  let called = false;
  assert.deepEqual(await fetchAddressSuggestions("12", { fetch: async () => { called = true; } }), []);
  assert.equal(called, false);
  await assert.rejects(fetchAddressSuggestions("12 rue de Douai", { fetch: json({}, false) }));
});

test("communes : par nom ou code postal, un choix par commune et code postal, INSEE récupéré", async () => {
  const urls = [];
  const fetcher = async (url) => { urls.push(url); return { ok: true, json: async () => ([
    { nom: "Fressain", code: "59254", codesPostaux: ["59234"] }, { nom: "Monchecourt", code: "59409", codesPostaux: ["59234"] }, { nom: "Villers-au-Tertre", code: "59620", codesPostaux: ["59234"] }
  ]) }; };
  const byPostal = await fetchCommuneSuggestions("59234", { fetch: fetcher });
  assert.ok(urls[0].startsWith(`${GEO_URL}?codePostal=59234`));
  assert.deepEqual(byPostal.map((item) => item.inseeCode), ["59254", "59409", "59620"]);
  await fetchCommuneSuggestions("Monchec", { fetch: fetcher });
  assert.ok(urls[1].includes("nom=Monchec"));
  assert.deepEqual(await fetchCommuneSuggestions("592", { fetch: fetcher }), []);
});

test("le texte envoyé est nettoyé et plafonné", () => {
  assert.equal(clean("  a\u0000b\n  c  "), "a b c");
  assert.equal(clean("x".repeat(500)).length, 120);
});
