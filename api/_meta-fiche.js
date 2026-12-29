// Lot 4 : <title> et méta-description d'une fiche, composés à partir de ce que la fiche affiche déjà. Règles générales,
// sans texte par référence. Les deux textes ne dépendent ni du format présélectionné, ni du prix, ni du stock.
const SIGNATURE = " | Dynastie d'Orkhan";
const SIGNATURE_MAX = 60; // La signature n'est ajoutée que si le titre reste court ; un nom n'est jamais coupé.
const SENTENCE_MAX = 300; // Repères de lecture, pas des seuils : une phrase n'est jamais raccourcie.
const PAIR_MAX = 200;
const SUMMARY_MAX = 240;

const MEASURE = /^\d+(?:[.,]\d+)?\s*(?:kg|g|ml|cl|l|cm|mm|m)$/i;
const PACK = /^(?:lot de \d+|S|M|L|XS|XL|S\/M|M\/L|taille [a-z]+|\d+(?:[.,]\d+)?\s*(?:kg|g|ml|cl|l|cm|mm|m)(?:\s*×\s*\d+(?:[.,]\d+)?\s*(?:kg|g|ml|cl|l|cm|mm|m)?)*)$/i;
// Nature du produit ajoutée quand le nom ne la dit pas, d'après la sous-catégorie du catalogue.
const KINDS = {
  croquettes: ["Croquettes", /croquette/i],
  patees: ["Pâtée", /pâtée|humide/i],
  friandises: ["Friandises", /friandise|bâtonnet|bouchée/i],
  peluches: ["Peluche", /peluche|doudou/i]
};

// Phrases écartées d'un résumé : prix, stock, livraison, disponibilité, allégations médicales, renvois à la page
// (photo, vidéo, conseils), adresses, avertissements et messages à la première personne.
const EXCLUDED = /https?:|www\.|€|\bprix\b|\bstock\b|livr|expéd|promo|\bofferte?s?\b|disponib|curati|préventi|guéri|traitement|maladie|arthr|allerg|infection|dermatite|otite|vétérinaire|\bje\b|j’|j'|contactez|à noter|^attention|choix du coloris|vendue? à|plusieurs tailles|surveillance|^ne |^[^\s]+ez\s|photo|distributeur|vidéo|conseil|ci-dessous|ci-contre/i;
// Phrase qui renvoie à une précédente : elle ne se lit pas seule.
const DEPENDENT = /^(?:Il|Elle|Ils|Elles|Ses|Sa|Son|Leur|Leurs|Cela|Ainsi|En effet|De plus)\b|\baussi\b|\bégalement\b|, (?:il|elle) |\b[Cc]ette recette\b/;
// Argument de santé : jamais ajouté en complément d'une phrase qui suffit à présenter le produit.
const HEALTH = /mobilité|articul|gluco|chondro|restaur|répar|santé|immun/i;
const ABBREVIATION = /(?:^|[\s’'(])(?:env|ex|max|min|etc|approx|réf|M|Dr|St)\.$/i;

const fold = (value) => String(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const tidy = (value) => String(value || "").replace(/\s+/g, " ").trim();

function isHeading(line) {
  return line.endsWith(":") || (line.length <= 60 && /\p{Lu}{3}/u.test(line) && !/\p{Ll}/u.test(line) && !/[.!?]$/.test(line));
}

// Phrases de texte courant : les intertitres, listes et lignes sans ponctuation finale sont laissés de côté.
function sentences(description) {
  const found = [];
  for (const raw of String(description || "").split(/\r?\n/)) {
    const line = tidy(raw);
    if (!line || /^[-•*·]/.test(line) || isHeading(line)) continue;
    let current = "";
    for (const part of line.split(/(?<=[.!?…])\s+(?=[\p{Lu}«0-9])/u)) {
      current = current ? `${current} ${part}` : part;
      if (ABBREVIATION.test(current)) continue;
      found.push(current);
      current = "";
    }
    if (current) found.push(current);
  }
  return found.filter((sentence) => /[.!?…»]$/.test(sentence) && sentence.length >= 30 && !EXCLUDED.test(sentence));
}

// Public visé, lu dans le nom seulement (croquettes) : rien n'est ajouté si le nom n'en dit rien.
function audience(name) {
  const age = /\b(?:puppy|junior|chiot)\b/i.test(name) ? "chiot" : /\bsenior\b/i.test(name) ? "chien senior" : /\badult(?:e)?\b/i.test(name) ? "chien adulte" : "";
  if (!age) return "";
  const sizes = [/\bmini\b/i.test(name) && "de petite race", /\b(?:maxi|large breed)\b/i.test(name) && "de grande race", /\bmedium\b/i.test(name) && "de race moyenne"].filter(Boolean);
  return ` pour ${age}${sizes.length === 1 ? ` ${sizes[0]}` : ""}`;
}

// Formats de vente d'une fiche à plusieurs formats, du plus petit au plus grand.
function formats(variants) {
  if (variants.length < 2 || variants.some((variant) => variant.color)) return [];
  const labels = [...new Set(variants.map((variant) => tidy(variant.label)))];
  if (labels.length < 2 || !labels.every((label) => MEASURE.test(label))) return [];
  const factor = { kg: 1000, g: 1, l: 1000, cl: 10, ml: 1, m: 1000, cm: 10, mm: 1 };
  const size = (label) => parseFloat(label.replace(",", ".")) * factor[label.match(/[a-z]+$/i)[0].toLowerCase()];
  return labels.sort((a, b) => size(a) - size(b)).map((label) => label.replace(/(\d)\s*([a-z]+)$/i, "$1 $2"));
}

const enumerate = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} et ${items.at(-1)}` : items[0]);

// fiche : { name, brand, shelf, subcategory, rayon, description, variants: [{ label, color }] }.
function ficheTitle(fiche) {
  let segments = tidy(fiche.name).split(/\s+[—–]\s+/).filter((part) => !/^coloris assortis$/i.test(part));
  // Fiche à plusieurs formats : le titre n'en retient aucun en particulier.
  if (formats(fiche.variants).length && segments.length > 1 && MEASURE.test(segments.at(-1))) segments.pop();
  // La marque placée en fin de nom passe devant la gamme.
  const brandAt = fiche.brand ? segments.findIndex((part, index) => index > 0 && fold(part) === fold(fiche.brand)) : -1;
  const kind = KINDS[fiche.subcategory];
  // Sauf si le nom commence déjà par la nature du produit (« Friandises au saumon … – Marque »).
  if (brandAt > 0 && !(kind && kind[1].test(segments[0]))) {
    const [brand] = segments.splice(brandAt, 1);
    if (!fold(segments[0]).includes(fold(brand))) segments[0] = `${brand} ${segments[0]}`;
  }
  // Tailles, contenances et lots en fin de nom : une seule suite après le nom, sans empiler les tirets.
  let tail = segments.length;
  while (tail > 1 && PACK.test(segments[tail - 1])) tail -= 1;
  let title = segments.slice(0, tail).join(" – ");
  if (tail < segments.length) title += `, ${segments.slice(tail).join(", ").replace(/\b(Lot de|Taille)\b/g, (word) => word.toLowerCase())}`;
  if (kind && !kind[1].test(title)) {
    // « Gamme – Croquettes pour chiot » quand le nom dit le public visé ; sinon la nature passe devant le nom.
    const target = fiche.subcategory === "croquettes" && !title.includes(" – ") ? audience(title) : "";
    title = target ? `${title} – ${kind[0]}${target}` : `${kind[0]} ${title}`;
  }
  return title.length + SIGNATURE.length <= SIGNATURE_MAX ? `${title}${SIGNATURE}` : title;
}

function ficheSummary(fiche) {
  const sizes = formats(fiche.variants);
  const offered = sizes.length ? `Formats : ${enumerate(sizes)}.`
    : fiche.variants.filter((variant) => variant.color).length > 1 ? "Plusieurs coloris sont proposés." : "";
  const usable = sentences(fiche.description).filter((sentence) => sentence.length <= SENTENCE_MAX && fold(sentence) !== fold(fiche.name));
  const start = usable.findIndex((sentence) => !DEPENDENT.test(sentence));
  let summary = start >= 0 ? usable[start] : "";
  // Sans phrase exploitable : résumé factuel tiré du nom et du rayon.
  if (!summary) summary = `${tidy(fiche.name)}${fiche.rayon ? `, rayon ${fiche.rayon}` : ""}, à la boutique de l’Élevage de la Dynastie d’Orkhan.`;
  const next = start >= 0 ? usable[start + 1] : "";
  const reserve = offered ? offered.length + 1 : 0;
  if (next && !DEPENDENT.test(next) && !HEALTH.test(next) && summary.length < 110 && summary.length + next.length + 1 + reserve <= PAIR_MAX) summary += ` ${next}`;
  if (offered && summary.length + reserve <= SUMMARY_MAX) summary += ` ${offered}`;
  return summary;
}

module.exports = { ficheSummary, ficheTitle };
