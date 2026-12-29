/* Page Médailles gravées Red Dingo : collections, modèles et configurateur de gravure.
 * Les règles de gravure viennent toutes du moteur partagé (assets/engraving-engine.js), que le serveur applique aussi.
 * Le panier reste celui de la boutique (OrkhanCart / OrkhanProductCart). */
(function medalsConfigurator() {
  "use strict";
  const engine = window.OrkhanEngraving;
  const SVG = "http://www.w3.org/2000/svg";
  const CAP_RATIO = 0.716;
  const ASSETS = "/medailles-gravees/assets/";
  const $ = (id) => document.getElementById(id);
  const store = window.OrkhanCart.createCartStore();
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const state = { data: null, hd: {}, collection: null, reference: null, colour: null, size: "M", lines: { main: [], second: [] }, focus: null, query: "",
    paused: localStorage.getItem("rd-animations") ? localStorage.getItem("rd-animations") === "pause" : reduceMotion };

  const euro = (cents) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;
  const mm = (value) => String(value).replace(".", ",");
  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "text") node.textContent = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
    }
    children.forEach((child) => child && node.append(child));
    return node;
  };
  const svg = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const img = (src) => `/medailles-gravees/${src}`;
  const models = () => state.data.catalogue.models;
  const model = () => engine.findModel(state.data, state.reference);
  const collectionOf = (id) => state.data.catalogue.collections.find((entry) => entry.id === id);
  const colour = () => model().colours.find((entry) => entry.code === state.colour) || model().colours[0];
  const sku = () => engine.skuFor(model(), colour().code, state.size);

  // ---------- Animations (GIF) avec pause ----------
  const animationSrc = (file) => ASSETS + (state.paused ? file.replace(/\.gif$/, "-fixe.webp") : file);
  function refreshAnimations() {
    document.querySelectorAll("img[data-animation]").forEach((node) => { node.src = animationSrc(node.dataset.animation); });
    const toggle = $("rd-anim-toggle");
    toggle.setAttribute("aria-pressed", String(state.paused));
    toggle.textContent = state.paused ? "Relancer les animations" : "Mettre les animations en pause";
  }
  const animation = (file, alt) => el("img", { src: animationSrc(file), "data-animation": file, alt, loading: "lazy", width: "400", height: "400" });

  // ---------- 1. Collections ----------
  function renderCollections() {
    $("rd-collections").replaceChildren(...state.data.catalogue.collections.map((entry) => {
      const items = models().filter((m) => m.collection === entry.id);
      const minPrice = Math.min(...items.map((m) => m.priceCents));
      return el("button", { type: "button", role: "listitem", class: "rd-collection", "aria-pressed": String(state.collection === entry.id),
        onclick: () => selectCollection(entry.id, true) }, [
        animation(entry.animations[0], `Modèles de la collection ${entry.label}`),
        el("span", { class: "rd-collection-name", text: entry.label }),
        el("span", { class: "rd-collection-meta", text: `${items.length} modèle${items.length > 1 ? "s" : ""} · ${euro(minPrice)}` })
      ]);
    }));
  }

  function selectCollection(id, scroll) {
    state.collection = id;
    state.query = "";
    $("rd-search").value = "";
    renderCollections();
    renderModels();
    $("rd-models-block").hidden = false;
    if (scroll) $("rd-models-block").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  // ---------- 2. Modèles ----------
  // Couleur mise en avant sur chaque vignette multicolore : répartie de façon déterministe (même résultat à chaque
  // chargement), sans répéter la couleur des voisins immédiats, parmi les couleurs réellement vendues pour le modèle.
  // C'est aussi la couleur sélectionnée à l'ouverture du modèle.
  const hash = (text) => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const featuredByCollection = new Map();
  function groupModels(list, collectionId) {
    return collectionId === "email"
      ? [list.filter((m) => m.colourChoice !== "choix"), list.filter((m) => m.colourChoice === "choix")]
      : [list];
  }
  function featuredColours(collectionId) {
    if (featuredByCollection.has(collectionId)) return featuredByCollection.get(collectionId);
    const map = new Map();
    for (const group of groupModels(models().filter((m) => m.collection === collectionId), collectionId)) {
      const counts = new Map();
      let recent = [];
      for (const m of group) {
        if (m.colours.length < 2) { map.set(m.reference, m.colours[0].code); continue; }
        let candidates = m.colours.filter((c) => !recent.includes(c.code));
        if (!candidates.length) candidates = m.colours;
        const best = candidates.map((c) => ({ c, n: counts.get(c.code) || 0, h: hash(m.reference + c.code) }))
          .sort((a, b) => a.n - b.n || a.h - b.h)[0].c;
        map.set(m.reference, best.code);
        counts.set(best.code, (counts.get(best.code) || 0) + 1);
        recent = [...recent, best.code].slice(-3);
      }
    }
    featuredByCollection.set(collectionId, map);
    return map;
  }
  const featuredColour = (m) => m.colours.find((c) => c.code === featuredColours(m.collection).get(m.reference)) || m.colours[0];

  function modelCard(m) {
    const swatches = m.colours.length > 1 ? el("span", { class: "rd-mini-swatches", "aria-hidden": "true" },
      m.colours.slice(0, 11).map((c) => el("i", { style: `background:${c.hex}` }))) : null;
    return el("button", { type: "button", role: "listitem", class: "rd-model", "aria-pressed": String(state.reference === m.reference),
      onclick: () => selectModel(m.reference, true) }, [
      el("img", { src: img(featuredColour(m).front), alt: "", loading: "lazy" }),
      el("span", { class: "rd-model-name", text: m.name }),
      el("span", { class: "rd-model-meta", text: `${m.colours.length > 1 ? `${m.colours.length} couleurs` : m.colours[0].label} · ${euro(m.priceCents)}` }),
      swatches
    ]);
  }

  function renderModels() {
    const entry = collectionOf(state.collection);
    const query = state.query.toLocaleLowerCase("fr");
    const items = models().filter((m) => m.collection === state.collection &&
      (!query || `${m.name} ${m.reference} ${m.colours.map((c) => c.label).join(" ")}`.toLocaleLowerCase("fr").includes(query)));
    $("rd-models-title").lastChild.textContent = ` ${entry.label} : choisissez votre modèle`;
    const info = $("rd-collection-info");
    info.replaceChildren(
      el("span", { text: `${entry.material} · épaisseur ${entry.thickness} · ${entry.warranty}.` })
    );
    const box = $("rd-models");
    const groups = state.collection === "email"
      ? [["Couleur propre à chaque modèle", items.filter((m) => m.colourChoice !== "choix"), entry.animations[0]], ["11 couleurs au choix", items.filter((m) => m.colourChoice === "choix"), entry.animations[1]]]
      : [[null, items, null]];
    box.replaceChildren(...groups.filter(([, list]) => list.length).map(([title, list, anim]) => el("div", { class: "rd-model-group" }, [
      title ? el("h3", { class: "rd-group-title" }, [anim ? animation(anim, title) : null, el("span", { text: `${title} (${list.length})` })]) : null,
      el("div", { class: "rd-model-grid" }, list.map(modelCard))
    ])));
    if (!items.length) box.replaceChildren(el("p", { text: "Aucun modèle ne correspond à cette recherche." }));
  }

  function selectModel(reference, scroll, colourCode, sizeCode) {
    const m = engine.findModel(state.data, reference);
    if (!m) return;
    if (state.collection !== m.collection) selectCollection(m.collection, false);
    state.reference = m.reference;
    // Une couleur demandée (retour depuis le panier) prime toujours sur la couleur de présentation du catalogue.
    state.colour = (m.colours.find((c) => c.code === colourCode) || featuredColour(m)).code;
    // Une taille demandée dans le lien direct (ex. ?taille=S) est présélectionnée si elle existe pour ce modèle.
    if (m.sizes.some((s) => s.size === sizeCode)) state.size = sizeCode;
    if (!m.sizes.some((s) => s.size === state.size)) state.size = (m.sizes.find((s) => s.size === "M") || m.sizes[0]).size;
    ensureAvailableSize();
    $("rd-config").hidden = false;
    renderModels();
    renderConfig(true);
    history.replaceState(null, "", `?modele=${encodeURIComponent(m.reference)}${colourCode && state.colour === colourCode ? `&couleur=${encodeURIComponent(colourCode)}` : ""}${sizeCode && state.size === sizeCode ? `&taille=${encodeURIComponent(sizeCode)}` : ""}`);
    if (scroll) $("rd-config").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function ensureAvailableSize() {
    const m = model();
    if (!engine.isAvailable(m, state.colour, state.size)) {
      const next = m.sizes.find((s) => engine.isAvailable(m, state.colour, s.size));
      if (next) state.size = next.size;
    }
  }

  // ---------- 3. Configurateur ----------
  // Échelle commune à toutes les tailles et faces du modèle : cadre de sa plus grande taille.
  function frame(m) {
    let width = 0, height = 0;
    for (const s of m.sizes) { width = Math.max(width, s.width); height = Math.max(height, s.height); }
    return { width, height, pad: width * 0.05 };
  }
  function framedSvg(m, size, className) {
    const f = frame(m);
    const entry = m.sizes.find((s) => s.size === size);
    const view = svg("svg", { viewBox: `${-f.pad} ${-f.pad} ${f.width + 2 * f.pad} ${f.height + 2 * f.pad}`, class: className, role: "img" });
    const group = svg("g", { transform: `translate(${(f.width - entry.width) / 2} ${(f.height - entry.height) / 2})` });
    view.append(group);
    return { view, group, entry };
  }
  // Visuels de chaque face selon le type de médaille.
  function faceImages(m, size) {
    const c = colour();
    const sized = m.sizeImages && m.sizeImages[size];
    const back = m.backImages && m.backImages[size];
    if (m.faces.second && m.collection === "diamante") return { decorated: null, main: back, second: c.front };
    if (back) return { decorated: c.front, main: back, second: null };
    return { decorated: null, main: sized || c.front, second: sized || c.front };
  }
  // Photo haute définition de la médaille choisie, pour le grand aperçu seulement : demandée à la sélection, affichée
  // dès qu'elle est arrivée, l'image courante en attendant. Vignettes, cartes et tailles gardent les petites images.
  const requested = new Set();
  const ready = new Set();
  function faceSource(file) {
    const large = state.hd[file] && state.hd[file].configurateur;
    if (!large) return img(file);
    if (ready.has(large)) return img(large);
    if (!requested.has(large)) {
      requested.add(large);
      const probe = new Image();
      probe.onload = () => { ready.add(large); refresh(); };
      probe.src = img(large);
    }
    return img(file);
  }
  const textTone = (m) => (m.collection === "plastique-leger" || m.collection === "acier-revetement-titane" ? "light" : m.collection === "laiton" ? "brass" : "dark");

  function facePanel(m, face, evaluation, mode, image, label) {
    const { view, group, entry } = framedSvg(m, state.size, "rd-face-svg");
    group.append(svg("image", { href: faceSource(image), x: 0, y: 0, width: entry.width, height: entry.height, preserveAspectRatio: "none" }));
    const parts = [];
    for (const line of evaluation ? evaluation.lines : []) {
      if (line.status === "beyond_max_lines") continue;
      const focused = state.focus && state.focus.key === face.key && state.focus.index === line.index;
      const zone = line.size * state.data.font.heightPerSize * 1.15;
      if (focused || line.status === "overflow") {
        group.append(svg("rect", { x: line.x - line.capacity / 2, y: line.y - zone / 2, width: line.capacity, height: zone, rx: 0.3, class: line.status === "overflow" ? "rd-zone rd-zone-error" : "rd-zone" }));
      }
      if (!line.text) continue;
      const cap = line.size * state.data.font.heightPerSize;
      const text = svg("text", { x: line.x, y: line.y + cap / 2, "text-anchor": "middle", "font-size": (cap / CAP_RATIO).toFixed(3),
        textLength: line.width.toFixed(3), lengthAdjust: "spacingAndGlyphs",
        class: `rd-engraving rd-tone-${textTone(m)}${line.status === "overflow" || line.status === "unsupported" ? " rd-engraving-error" : ""}${mode === "unicode" ? " rd-unicode" : ""}` });
      text.textContent = line.text;
      group.append(text);
      parts.push(line.text);
    }
    view.setAttribute("aria-label", `${label} : ${parts.length ? parts.join(", ") : "sans gravure"}`);
    return view;
  }

  function renderFaces(resolved, result) {
    const m = model();
    const images = faceImages(m, state.size);
    const panels = [];
    if (images.decorated) panels.push([facePanel(m, { key: "decor" }, null, result.mode, images.decorated, "Face décorée"), "Face décorée (non gravée)", false]);
    for (const key of ["main", "second"]) {
      const face = resolved.faces[key];
      if (face) panels.push([facePanel(m, face, result.faces[key], result.mode, images[key], face.label), face.label, true]);
    }
    $("rd-faces").replaceChildren(...panels.map(([node, title, engraved]) => el("figure", { class: `rd-face${engraved ? " rd-engraved" : ""}` }, [node, el("figcaption", { text: title })])));
    $("rd-faces").dataset.count = String(panels.length);
  }

  function renderSwatches() {
    const m = model();
    $("rd-colour-name").textContent = `: ${colour().label}`;
    $("rd-swatches").replaceChildren(...m.colours.map((c) => el("button", { type: "button", role: "radio", class: "rd-swatch", "aria-checked": String(c.code === colour().code),
      "aria-label": c.label, title: c.label, style: `--swatch:${c.hex}`, onclick: () => { state.colour = c.code; ensureAvailableSize(); renderConfig(false); } })));
    $("rd-colour-block").hidden = false;
  }

  function renderSizes() {
    const m = model();
    $("rd-sizes").replaceChildren(...m.sizes.map((s) => {
      const available = engine.isAvailable(m, colour().code, s.size);
      const { view, group, entry } = framedSvg(m, s.size, "rd-size-thumb");
      const images = faceImages(m, s.size);
      group.append(svg("image", { href: img(images.decorated || images.main), x: 0, y: 0, width: entry.width, height: entry.height, preserveAspectRatio: "none" }));
      view.setAttribute("aria-hidden", "true");
      return el("button", { type: "button", role: "radio", class: "rd-size", "aria-checked": String(s.size === state.size), disabled: !available,
        onclick: () => { state.size = s.size; renderConfig(true); } }, [
        view, el("strong", { text: s.size }), el("span", { text: `${mm(s.width)} × ${mm(s.height)} mm` }),
        s.weight ? el("span", { text: `${mm(s.weight)} g` }) : null,
        available ? null : el("span", { class: "rd-size-off", text: "indisponible dans cette couleur" })
      ]);
    }));
  }

  function renderInputs(resolved) {
    const box = $("rd-inputs");
    box.replaceChildren();
    for (const key of ["main", "second"]) {
      const face = resolved.faces[key];
      if (!face) continue;
      const count = Math.max(face.maxLines, engine.usedLines(state.lines[key]).length);
      const group = el("div", { class: "rd-face-inputs" }, [el("h4", {}, [el("span", { text: face.label }), el("small", { text: `${face.maxLines} ligne${face.maxLines > 1 ? "s" : ""} au maximum` })])]);
      for (let index = 0; index < count; index += 1) {
        const id = `rd-line-${key}-${index}`;
        group.append(el("div", { class: "rd-line" }, [
          el("label", { for: id, text: `Ligne ${index + 1}` }),
          el("input", { id, type: "text", autocomplete: "off", spellcheck: "false", maxlength: "60", value: state.lines[key][index] || "", "aria-describedby": `${id}-msg`,
            placeholder: key === "main" ? (index === 0 ? "Ex. REX" : index === 1 ? "Ex. 06 12 34 56 78" : "") : (index === 0 ? "Ex. Je suis perdu" : ""),
            oninput: (event) => { state.lines[key][index] = event.target.value; refresh(); },
            onfocus: () => { state.focus = { key, index }; refresh(); }, onblur: () => { state.focus = null; refresh(); } }),
          el("div", { class: "rd-gauge", "aria-hidden": "true" }, [el("span")]),
          el("p", { class: "rd-line-msg", id: `${id}-msg` })
        ]));
      }
      box.append(group);
    }
  }

  function lineMessage(line, face) {
    if (line.status === "beyond_max_lines") return [`Ligne en trop pour la taille ${state.size} (${face.maxLines} au maximum) : choisissez une taille plus grande ou supprimez-la.`, "error"];
    if (line.status === "overflow") {
      const per = line.minimumWidth / [...line.text].length;
      const remove = Math.max(1, Math.ceil((line.minimumWidth - line.capacity) / per));
      return [`Trop long pour cette ligne : retirez environ ${remove} caractère${remove > 1 ? "s" : ""}.`, "error"];
    }
    if (line.status === "unsupported") return [`Caractère non gravable : ${line.unsupported.join(" ")}`, "error"];
    if (line.status === "limit") return ["Limite presque atteinte : texte à la taille minimale.", "warn"];
    if (line.atMinimum) return ["Texte à la taille minimale.", "warn"];
    return ["", "ok"];
  }

  function renderFieldStates(resolved, result) {
    for (const key of ["main", "second"]) {
      const face = resolved.faces[key];
      if (!face) continue;
      document.querySelectorAll(`[id^="rd-line-${key}-"]`).forEach((input) => {
        if (input.tagName !== "INPUT") return;
        const index = Number(input.id.split("-").pop());
        const line = result.faces[key].lines.find((entry) => entry.index === index);
        const field = input.parentElement;
        const gauge = field.querySelector(".rd-gauge span");
        const msg = $(`${input.id}-msg`);
        if (!line || !line.text) { field.dataset.level = index >= face.maxLines ? "extra" : "empty"; input.removeAttribute("aria-invalid"); msg.textContent = ""; gauge.style.width = "0"; return; }
        const [text, level] = lineMessage(line, face);
        field.dataset.level = level;
        if (level === "error") input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
        msg.textContent = text;
        gauge.style.width = line.capacity ? `${Math.min(100, (line.minimumWidth / line.capacity) * 100).toFixed(1)}%` : "100%";
      });
    }
  }

  function renderVerdict(result) {
    const hasText = Object.values(result.faces || {}).some((face) => face.lineCount);
    const box = $("rd-verdict");
    if (!hasText) { box.className = "rd-verdict neutral"; box.textContent = "Saisissez au moins une ligne de gravure."; }
    else if (result.valid) { box.className = "rd-verdict valid"; box.textContent = "Gravure valide : elle tient sur la médaille."; }
    else { const n = result.errors.filter((e) => e.code !== "engraving_required").length; box.className = "rd-verdict invalid"; box.textContent = `Gravure à corriger : ${n} ligne${n > 1 ? "s" : ""} en rouge.`; }
    $("rd-add").disabled = !result.valid;
    const notice = $("rd-font-notice");
    notice.hidden = result.mode !== "unicode";
    notice.textContent = "Votre texte contient une minuscule accentuée ou un caractère spécial : toute la gravure sera réalisée dans une police de secours, plus fine et d’aspect différent. Pour la police habituelle, écrivez sans accent (é → e) ou en majuscules (É).";
  }

  let resolved = null;
  function refresh() {
    const result = engine.evaluateEngraving(state.data, sku(), state.lines);
    renderFaces(resolved, result);
    renderFieldStates(resolved, result);
    renderVerdict(result);
  }

  function renderConfig(rebuildInputs) {
    const m = model();
    resolved = engine.resolveVariant(state.data, sku());
    const size = m.sizes.find((s) => s.size === state.size);
    $("rd-preview-title").textContent = `${m.name} · ${collectionOf(m.collection).label} · réf. ${sku()} · ${mm(size.width)} × ${mm(size.height)} mm`;
    $("rd-price").textContent = euro(m.priceCents);
    renderSwatches();
    renderSizes();
    if (rebuildInputs || true) renderInputs(resolved);
    refresh();
  }

  $("rd-add").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const message = $("cart-message");
    const m = model();
    try {
      const line = window.OrkhanProductCart.redDingoLine({
        reference: m.reference, size: state.size, colour: colour().name,
        frontEngraving: engine.usedLines(state.lines.main).join("\n"),
        backEngraving: resolved.faces.second ? engine.usedLines(state.lines.second).join("\n") : "",
        doubleSided: Boolean(resolved.faces.second), quantity: $("rd-quantity").value
      });
      message.hidden = true;
      window.OrkhanProductCart.addLineGuarded(store, line, { button, onAdded() {
        window.OrkhanCart.updateCounters(document, store.count());
        window.OrkhanProductCart.showAddConfirmation(button, `Médaille ${m.name} (${state.size}, ${colour().label}) ajoutée au panier.`, message);
      } });
    } catch {
      message.textContent = "Vérifiez la gravure et la quantité (1 à 20).";
      message.hidden = false;
    }
  });
  $("rd-search").addEventListener("input", (event) => { state.query = event.target.value.trim(); renderModels(); });
  $("rd-anim-toggle").addEventListener("click", () => { state.paused = !state.paused; localStorage.setItem("rd-animations", state.paused ? "pause" : "lecture"); refreshAnimations(); });
  // Aperçu collé sous l'en-tête fixe de la boutique, quelle que soit sa hauteur.
  function stickyOffset() {
    const header = document.querySelector(".shop-header");
    const fixed = header && ["sticky", "fixed"].includes(getComputedStyle(header).position);
    document.documentElement.style.setProperty("--rd-sticky-top", `${fixed ? Math.ceil(header.getBoundingClientRect().height) + 8 : 12}px`);
  }
  stickyOffset();
  window.addEventListener("resize", stickyOffset, { passive: true });
  const top = $("to-top");
  if (top) {
    window.addEventListener("scroll", () => top.classList.toggle("visible", window.scrollY > 500), { passive: true });
    top.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));
  }

  // La liste des photos haute définition est facultative : sans elle, le configurateur fonctionne avec les images courantes.
  const hdList = fetch("/data/red-dingo/hd-images.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([fetch("/data/red-dingo/catalogue.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); }), hdList]).then(([data, hd]) => {
    state.data = data;
    state.hd = (hd && hd.images) || {};
    renderCollections();
    refreshAnimations();
    const wanted = new URLSearchParams(location.search).get("modele");
    if (wanted && engine.findModel(data, wanted)) { selectModel(wanted, false, new URLSearchParams(location.search).get("couleur"), String(new URLSearchParams(location.search).get("taille") || "").toUpperCase()); setTimeout(() => $("rd-config").scrollIntoView({ block: "start", behavior: "instant" }), 400); }
  }).catch(() => { $("rd-collections").replaceChildren(el("p", { text: "Le catalogue est momentanément indisponible. Merci de réessayer plus tard." })); });
}());
