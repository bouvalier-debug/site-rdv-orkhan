const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const files = [
  "assets/vitrine.css", "assets/medailles-gravees.css", "assets/medailles-connectees.css", "panier/index.html",
  "medailles-gravees/index.html", "medailles-connectees/index.html", "api/_vitrine.js", "scripts/shop-layout.js",
];

test("aucune fusion de couleurs sur les photographies produits (AGENTS.md)", () => {
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(source, /mix-blend-mode/, `${file} : mix-blend-mode interdit`);
  }
});
