"use strict";

// Vercel Web Analytics : un seul fragment par page, dans le <head>, sur toutes les pages Boutique et RDV ; seuls
// l'hôte et le chemin sont transmis (aucun paramètre d'URL, aucune ancre) ; compatible avec la CSP 'self'.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { VERCEL_ANALYTICS } = require("../scripts/shop-layout");

const ROOT = path.join(__dirname, "..");
const PAGES = [
  "404.html", "checklist-suivi-veterinaire/index.html", "conditions-generales-de-vente/index.html",
  "confidentialite/index.html", "cosmetiques/index.html", "demande-de-rdv/index.html", "documents-elevage/index.html",
  "medailles-connectees/index.html", "medailles-gravees/index.html", "mentions-legales/index.html",
  "panier/confirmation/index.html", "panier/index.html", "renoncer-au-contrat/index.html", "suivi-sante-ckc/index.html"
];
const ARCHIVES = ["cgv-2026-10-05", "cgv-2026-10-07", "cgv-2026-10-21", "cgv-2026-10-21-2", "cgv-2026-10-21-3"];

function countIn(html) {
  return html.split("/_vercel/insights/script.js").length - 1;
}

test("chaque page statique Boutique et RDV charge Analytics une seule fois, dans le <head>", () => {
  for (const rel of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(countIn(html), 1, rel);
    assert.ok(html.indexOf(VERCEL_ANALYTICS) > -1 && html.indexOf(VERCEL_ANALYTICS) < html.indexOf("</head>"), rel);
  }
});

test("les CGV archivées restent telles que publiées", () => {
  for (const version of ARCHIVES) {
    const html = fs.readFileSync(path.join(ROOT, "conditions-generales-de-vente", version, "index.html"), "utf8");
    assert.equal(countIn(html), 0, version);
  }
});

test("les pages générées (vitrine, fiches, rayons) incluent le fragment une seule fois", () => {
  const source = fs.readFileSync(path.join(ROOT, "api/_vitrine.js"), "utf8");
  const head = source.slice(source.indexOf("function page("), source.indexOf("</head>", source.indexOf("function page(")));
  assert.match(head, /\$\{VERCEL_ANALYTICS\}/);
  assert.equal(source.split("${VERCEL_ANALYTICS}").length - 1, 1);
});

test("seuls l'hôte et le chemin sont transmis : session_id, codes et ancres sont retirés", () => {
  const inline = /<script>([\s\S]*?)<\/script>/.exec(VERCEL_ANALYTICS)[1];
  const window = {};
  vm.runInNewContext(inline, { window, URL });
  const [name, beforeSend] = window.vaq[0];
  assert.equal(name, "beforeSend");
  const sent = beforeSend({ type: "pageview", url: "https://boutique.dynastiedorkhan.com/panier/confirmation/?session_id=cs_test_123&code=FAM#x" });
  assert.equal(sent.url, "https://boutique.dynastiedorkhan.com/panier/confirmation/");
  assert.equal(beforeSend({ url: "https://rdv.dynastiedorkhan.com/demande-de-rdv/?email=a%40b.fr" }).url, "https://rdv.dynastiedorkhan.com/demande-de-rdv/");
  assert.equal(beforeSend({ url: "pas une url" }), null);
});

test("le script est servi par le même domaine (CSP script-src et connect-src 'self' inchangées)", () => {
  assert.match(VERCEL_ANALYTICS, /src="\/_vercel\/insights\/script\.js"/);
  assert.doesNotMatch(VERCEL_ANALYTICS, /https?:\/\//);
});
