// Carte des secteurs de livraison locale (rubrique Croquettes), chargée à la demande par livraison-locale.js.
// Les communes desservies, leurs jours de tournée, les tarifs et l'heure limite viennent d'Orkhan Manager (action
// « delivery-map », lue à chaque chargement) : rien n'est écrit ici. Seuls les contours géographiques sont statiques
// (/assets/livraison-contours.json). Une commune desservie absente des contours reste comptée et consultable via la
// recherche ; elle n'est simplement pas dessinée. Si le Manager ou les contours sont indisponibles, la carte ne
// s'affiche pas et le vérificateur de commune reste seul.
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const DAYS = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  const ELEVAGE = { nom: "L’élevage", ville: "Monchecourt", sous: "Retrait gratuit", lon: 3.2105, lat: 50.3064 };
  const VILLES = [
    { nom: "Lille", lon: 3.0571, lat: 50.6265, majeure: true }, { nom: "Douai", lon: 3.0907, lat: 50.3817, majeure: true },
    { nom: "Lens", lon: 2.8211, lat: 50.4376, majeure: true }, { nom: "Cambrai", lon: 3.2423, lat: 50.1703, majeure: true },
    { nom: "Hénin-Beaumont", lon: 2.9592, lat: 50.4093 }, { nom: "Seclin", lon: 3.035, lat: 50.5466 },
    { nom: "Carvin", lon: 2.9486, lat: 50.4894 }, { nom: "Pont-à-Marcq", lon: 3.1153, lat: 50.5215 },
    { nom: "Orchies", lon: 3.239, lat: 50.4687 }, { nom: "Somain", lon: 3.2755, lat: 50.36 },
    { nom: "Denain", lon: 3.3898, lat: 50.3303 }, { nom: "Arleux", lon: 3.113, lat: 50.2819 },
    { nom: "Bouchain", lon: 3.3119, lat: 50.2815 }
  ];
  const DEPTS = [{ nom: "NORD", lon: 3.36, lat: 50.43 }, { nom: "PAS-DE-CALAIS", lon: 2.86, lat: 50.30 }, { nom: "BELGIQUE", lon: 3.43, lat: 50.585 }];

  const fold = (value) => String(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();
  const hour = (time) => { const [h, m] = String(time).split(":"); return m && m !== "00" ? `${Number(h)} h ${m}` : `${Number(h)} h`; };
  const svgEl = (tag, attrs) => { const node = document.createElementNS(NS, tag); for (const key in attrs) node.setAttribute(key, attrs[key]); return node; };

  async function start({ section, ask, el, money }) {
    const [data, geo] = await Promise.all([
      ask({ action: "delivery-map" }),
      fetch("/assets/livraison-contours.json").then((response) => { if (!response.ok) throw new Error("contours"); return response.json(); }).catch(() => null)
    ]);
    if (!data.enabled || !data.communes.length) throw new Error("service_off");

    const $ = (selector) => section.querySelector(selector);
    const input = $("[data-local-delivery-form]").elements.commune;
    const served = new Map(data.communes.map((commune) => [commune.inseeCode, commune]));
    const tourByDay = new Map(); for (const tour of data.tours) if (!tourByDay.has(tour.weekday)) tourByDay.set(tour.weekday, tour);
    const days = [...new Set(data.communes.flatMap((commune) => commune.weekdays))].sort((a, b) => a - b);
    const lead = (commune) => commune.weekdays[0];

    // Conditions : affichées en tête seulement si elles sont identiques partout, sinon dans la fiche de la commune.
    const same = (key) => new Set(data.communes.map((commune) => commune[key])).size === 1;
    const uniform = same("freeThresholdCents") && same("feeCents");
    const conditionText = (commune) => {
      if (!Number.isInteger(commune.freeThresholdCents) || !Number.isInteger(commune.feeCents)) return "";
      return commune.feeCents === 0 ? "Livraison gratuite." : `Livraison gratuite dès ${money(commune.freeThresholdCents)} d’achat, ${money(commune.feeCents)} en dessous.`;
    };
    const cutoffText = (weekdays) => {
      const cuts = [...new Set(weekdays.map((day) => tourByDay.get(day)).filter((tour) => tour && tour.cutoffWeekday && tour.cutoffTime).map((tour) => `${DAYS[tour.cutoffWeekday]} à ${hour(tour.cutoffTime)}`))];
      return cuts.length === 1 ? cuts[0] : "";
    };
    const dayLabel = (weekdays) => weekdays.map((day) => DAYS[day]).join(" et ");

    // ---------- Panneau : chiffres, filtres, conditions ----------
    const figures = $("[data-ld-figures]"), filters = $("[data-ld-filters]"), terms = $("[data-ld-terms]");
    const figure = (value, label, day) => { const node = el("div", `ld-figure${day ? ` ld-figure--d${day}` : ""}`); node.append(el("b", "", String(value)), el("span", "", label)); return node; };
    figures.append(figure(data.communes.length, `commune${data.communes.length > 1 ? "s" : ""} desservie${data.communes.length > 1 ? "s" : ""} dans le Nord et le Pas-de-Calais`));
    for (const day of days) { const count = data.communes.filter((commune) => commune.weekdays.includes(day)).length; figures.append(figure(count, `commune${count > 1 ? "s" : ""} le ${DAYS[day]}`, day)); }
    figures.hidden = false;

    const filterButton = (filter, label, day) => {
      const button = el("button", "ld-filter"); button.type = "button"; button.dataset.filter = filter; button.setAttribute("aria-pressed", String(filter === "all"));
      if (day) { const dot = el("i", `ld-dot ld-d${day}`); dot.setAttribute("aria-hidden", "true"); button.append(dot); }
      button.append(label); return button;
    };
    if (days.length > 1) {
      filters.append(filterButton("all", "Toutes les communes"), ...days.map((day) => filterButton(String(day), DAYS[day][0].toUpperCase() + DAYS[day].slice(1), day)));
      filters.hidden = false;
    }

    const line = (icon, strong, text) => { const li = el("li"); const pic = el("span", "ld-icon"); pic.innerHTML = icon; pic.setAttribute("aria-hidden", "true"); const body = el("div"); body.append(el("strong", "", strong), document.createTextNode(` ${text}`)); li.append(pic, body); return li; };
    const ICON = {
      truck: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
      box: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12V7l-8-4-8 4v10l8 4 3-1.5"/><path d="M4 7l8 4 8-4M12 11v10"/></svg>',
      house: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>',
      clock: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
    };
    const list = el("ul", "ld-conditions");
    const sample = data.communes[0];
    if (uniform && Number.isInteger(sample.freeThresholdCents) && Number.isInteger(sample.feeCents)) {
      if (sample.feeCents === 0) list.append(line(ICON.truck, "Livraison gratuite", "dans toutes les communes desservies"));
      else list.append(line(ICON.truck, "Livraison gratuite", `dès ${money(sample.freeThresholdCents)} d’achat`), line(ICON.box, money(sample.feeCents), `en dessous de ${money(sample.freeThresholdCents)}`));
    } else list.append(line(ICON.truck, "Livraison gratuite", "selon un montant d’achat qui dépend de votre commune (indiqué dans sa fiche)"));
    list.append(line(ICON.house, "Retrait gratuit", "à l’élevage"));
    const label = el("p", "ld-label", "Conditions de livraison");
    terms.append(label, list);
    const cut = cutoffText(days);
    if (cut) {
      const box = el("div", "ld-deadline"); const pic = el("span", "ld-icon"); pic.innerHTML = ICON.clock; pic.setAttribute("aria-hidden", "true");
      const body = el("p"); body.append(el("b", "", `Commandez avant le ${cut}`), document.createTextNode("pour être livré lors de la tournée de la semaine."));
      box.append(pic, body); terms.append(box);
    }
    terms.hidden = false;

    // ---------- Communes : données puis dessin ----------
    const mapBox = $("[data-ld-map]");
    const infoFor = (code) => served.get(code) || null;
    const items = new Map(); // code INSEE -> { code, name, cps, served, geo? }
    if (geo) for (const c of geo.communes) items.set(c.c, { code: c.c, name: c.n, cps: c.cp || [], geo: c });
    for (const commune of data.communes) {
      const known = items.get(commune.inseeCode);
      if (known) known.name = commune.name || known.name; // la commune desservie garde le nom d'Orkhan Manager
      else items.set(commune.inseeCode, { code: commune.inseeCode, name: commune.name, cps: [commune.postalCode], geo: null });
    }
    for (const item of items.values()) { item.served = infoFor(item.code); item.key = fold(item.name); }

    // Commune desservie ajoutée dans Orkhan Manager mais absente du fichier de contours : son contour officiel est
    // demandé à l'API géographique gouvernementale (gratuite, sans clé), simplifié, puis dessiné comme les autres.
    // En cas d'échec la commune reste comptée et consultable par la recherche, sans être dessinée.
    const simplify = (ring) => { const out = []; for (const point of ring) { const last = out[out.length - 1]; if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.0004) out.push(point); } if (out.length < 4) return ring; out.push(ring[ring.length - 1]); return out; };
    async function fetchContour(item) {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(`https://geo.api.gouv.fr/communes/${encodeURIComponent(item.code)}?fields=nom,code,codesPostaux,contour&format=json&geometry=contour`, { signal: controller.signal });
        if (!response.ok) return;
        const body = await response.json(), shape = body.contour;
        if (!shape || body.code !== item.code) return;
        const polygons = shape.type === "Polygon" ? [shape.coordinates] : shape.type === "MultiPolygon" ? shape.coordinates : null;
        if (!polygons) return;
        item.geo = { c: item.code, n: item.name, cp: item.cps, g: polygons.map((polygon) => polygon.map(simplify)) };
        if (!item.cps.length && Array.isArray(body.codesPostaux)) item.cps = body.codesPostaux;
      } catch { /* commune non dessinée */ } finally { clearTimeout(timer); }
    }
    if (geo) await Promise.all([...items.values()].filter((item) => item.served && !item.geo).slice(0, 60).map(fetchContour));

    // Recherche : commune identifiée (nom exact ou code postal à 5 chiffres), qu'elle soit desservie ou non.
    function identify(query) {
      const value = String(query).trim(), digits = value.replace(/\s/g, "");
      if (/^\d{5}$/.test(digits)) return [...items.values()].filter((item) => item.cps.includes(digits));
      const key = fold(value);
      return key ? [...items.values()].filter((item) => item.key === key) : [];
    }

    const api = { hasMap: false, hasContours: Boolean(geo), identify, select() {} };
    if (!geo) return api; // contours indisponibles : tableau d'informations sans carte

    const svg = $("[data-ld-plan]"), world = svg.querySelector("[data-ld-world]"), gCommunes = svg.querySelector("[data-ld-communes]"), gMarks = svg.querySelector("[data-ld-marks]");
    const borderPath = svg.querySelector("[data-ld-border]"), hoverPath = svg.querySelector("[data-ld-hover]"), selectPath = svg.querySelector("[data-ld-selection]");
    const tooltip = $("[data-ld-tooltip]"), card = $("[data-ld-card]");
    const legend = $("[data-ld-legend]");
    for (const day of days) { const row = el("div"); row.append(el("i", `ld-swatch ld-d${day}`), document.createTextNode(`Livrée le ${DAYS[day]}`)); legend.append(row); }
    { const row = el("div"); row.append(el("i", "ld-swatch ld-none"), document.createTextNode("Non desservie")); legend.append(row); }
    mapBox.hidden = false;
    section.classList.add("has-map");

    const LAT0 = 50.4, COS = Math.cos(LAT0 * Math.PI / 180), K = 1000;
    const proj = (lon, lat) => [(lon - 3) * COS * K, (LAT0 - lat) * K];
    const kmPerUnit = 111.2 / K;
    const elev = proj(ELEVAGE.lon, ELEVAGE.lat);
    const bounds0 = () => [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
    let ext = bounds0(), extServed = bounds0();
    const fragment = document.createDocumentFragment();
    for (const item of items.values()) {
      if (!item.geo) continue;
      let d = "", b = bounds0();
      for (const poly of item.geo.g) { for (const ring of poly) { ring.forEach(([lon, lat], i) => { const [x, y] = proj(lon, lat); d += `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; b = grow(b, [x, y, x, y]); }); d += "Z"; } }
      const path = svgEl("path", { d, class: "ld-commune" });
      path.dataset.c = item.code;
      path.style.transitionDelay = `${Math.min(700, Math.hypot((b[0] + b[2]) / 2 - elev[0], (b[1] + b[3]) / 2 - elev[1]) / 260 * 520).toFixed(0)}ms`;
      fragment.append(path);
      Object.assign(item, { d, b, el: path });
      ext = grow(ext, b);
      if (item.served) extServed = grow(extServed, b);
    }
    gCommunes.append(fragment);
    if (!Number.isFinite(extServed[0])) extServed = ext;
    borderPath.setAttribute("d", (geo.limiteDepartements || []).map((ring) => ring.map(([lon, lat], i) => { const [x, y] = proj(lon, lat); return `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; }).join("")).join(""));

    // Coloration : après le premier affichage, pour que les secteurs apparaissent en fondu depuis l'élevage.
    setTimeout(() => { for (const item of items.values()) if (item.el && item.served) item.el.classList.add("is-served", `ld-d${lead(item.served)}`); }, 60);

    // ---------- Vue : zoom et déplacement ----------
    let W = 0, H = 0, view = { s: 1, x: 0, y: 0 }, initial = null, anim = 0, compact = false;
    const fit = (b, margin) => { const bw = b[2] - b[0] || 1, bh = b[3] - b[1] || 1, s = Math.min((W - margin * 2) / bw, (H - margin * 2) / bh); return { s, x: W / 2 - (b[0] + bw / 2) * s, y: H / 2 - (b[1] + bh / 2) * s }; };
    const clamp = (v) => {
      v.s = Math.min(initial.s * 9, Math.max(initial.s * 0.75, v.s));
      v.x = Math.min(W - 80 - ext[0] * v.s, Math.max(80 - ext[2] * v.s, v.x));
      v.y = Math.min(H - 80 - ext[1] * v.s, Math.max(80 - ext[3] * v.s, v.y));
      return v;
    };
    const apply = () => { world.setAttribute("transform", `matrix(${view.s} 0 0 ${view.s} ${view.x} ${view.y})`); drawMarks(); drawScale(); };
    function animateTo(target, duration = 650) {
      cancelAnimationFrame(anim);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { view = target; apply(); return; }
      const from = { ...view }, t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / duration), e = 1 - Math.pow(1 - t, 3);
        view = { s: from.s + (target.s - from.s) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
        apply(); if (t < 1) anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    }
    function zoomBy(factor, px = W / 2, py = H / 2, animated = false) {
      const s = view.s * factor, next = clamp({ s, x: px - (px - view.x) * (s / view.s), y: py - (py - view.y) * (s / view.s) });
      if (animated) animateTo(next, 300); else { view = next; apply(); }
    }
    function resize() {
      const r = svg.getBoundingClientRect(); if (!r.width || !r.height) return;
      const first = !W; W = r.width; H = r.height; compact = W < 600;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      initial = fit(extServed, compact ? 22 : 56);
      if (first) view = { ...initial };
      view = clamp(view); apply();
    }

    // ---------- Repères (taille constante à l'écran) ----------
    const screen = (lon, lat) => { const [x, y] = proj(lon, lat); return [x * view.s + view.x, y * view.s + view.y]; };
    const text = (x, y, content, cls, anchor = "middle") => { const t = svgEl("text", { x: x.toFixed(1), y: y.toFixed(1), class: cls, "text-anchor": anchor }); t.textContent = content; return t; };
    function drawMarks() {
      gMarks.textContent = "";
      const zoom = view.s / initial.s;
      for (const d of DEPTS) { const [x, y] = screen(d.lon, d.lat); gMarks.append(text(x, y, d.nom, "ld-dept")); }
      for (const v of VILLES) {
        if (!v.majeure && zoom < 0.95 && compact) continue;
        const [x, y] = screen(v.lon, v.lat);
        if (x < -60 || x > W + 60 || y < -20 || y > H + 20) continue;
        gMarks.append(svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: v.majeure ? 3.2 : 2.4, class: "ld-point" }), text(x, y - 8, v.nom, `ld-city${v.majeure ? " is-major" : ""}`));
      }
      const [ex, ey] = screen(ELEVAGE.lon, ELEVAGE.lat), g = svgEl("g", { class: "ld-farm" });
      g.append(svgEl("circle", { cx: ex, cy: ey, r: 11, fill: "#FFFDF9", stroke: "var(--wine,#731D32)", "stroke-width": 1.5 }), svgEl("circle", { cx: ex, cy: ey, r: 4.5, fill: "var(--wine,#731D32)" }));
      g.append(text(ex + 17, ey - 3, ELEVAGE.nom, "ld-farm-name", "start"), text(ex + 17, ey + 12, ELEVAGE.sous, "ld-farm-sub", "start"), text(ex, ey + 30, ELEVAGE.ville, "ld-farm-town"));
      gMarks.append(g);
    }
    function drawScale() {
      const perKm = view.s / kmPerUnit, km = [1, 2, 5, 10, 20].find((k) => k * perKm >= 60) || 20;
      $("[data-ld-scale-bar]").style.width = `${(km * perKm).toFixed(0)}px`; $("[data-ld-scale-text]").textContent = `${km} km`;
    }

    // ---------- Infobulle et fiche ----------
    const cpText = (item) => (item.cps.length ? item.cps.join(", ") : "—");
    const statusText = (item) => (item.served ? `Livrée le ${dayLabel(item.served.weekdays)}` : "Non desservie");
    function showTooltip(item, px, py) {
      tooltip.replaceChildren(el("b", "", item.name), el("span", "", `${cpText(item)} · ${statusText(item)}`));
      tooltip.classList.add("is-on");
      const r = tooltip.getBoundingClientRect(); let x = px + 16, y = py - r.height - 12;
      if (x + r.width > W - 8) x = px - r.width - 16; if (y < 8) y = py + 18;
      tooltip.style.left = `${x}px`; tooltip.style.top = `${y}px`;
    }
    const hideTooltip = () => { tooltip.classList.remove("is-on"); hoverPath.setAttribute("d", ""); };
    function select(code, center) {
      const item = items.get(code); if (!item) return;
      card.querySelector("[data-ld-card-name]").textContent = item.name;
      card.querySelector("[data-ld-card-cp]").textContent = `${item.cps.length > 1 ? "Codes postaux" : "Code postal"} ${cpText(item)}`;
      const badge = card.querySelector("[data-ld-card-badge]");
      badge.className = `ld-badge ${item.served ? `ld-d${lead(item.served)}` : "is-none"}`;
      badge.replaceChildren(el("i"), document.createTextNode(item.served ? statusText(item) : "Non desservie"));
      const detail = card.querySelector("[data-ld-card-detail]");
      if (item.served) {
        const cutoff = cutoffText(item.served.weekdays);
        detail.textContent = `Livraison à domicile chaque ${dayLabel(item.served.weekdays)}. ${cutoff ? `Commandez avant le ${cutoff}. ` : ""}${conditionText(item.served)}`.trim();
      } else detail.textContent = "Notre service de livraison locale ne couvre pas votre commune. Le retrait à l’élevage reste possible.";
      card.classList.add("is-on");
      if (!item.d) { selectPath.setAttribute("d", ""); return; }
      selectPath.setAttribute("d", item.d); selectPath.classList.remove("is-pulse"); void selectPath.getBBox(); selectPath.classList.add("is-pulse");
      if (center) {
        const b = item.b, pad = Math.max(b[2] - b[0], b[3] - b[1]) * 2.2, target = fit([b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], 40);
        target.s = Math.min(target.s, initial.s * 2.6);
        const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
        target.x = (compact ? W / 2 : W * 0.6) - cx * target.s; target.y = (compact ? H * 0.34 : H * 0.42) - cy * target.s;
        animateTo(clamp(target), 800);
      }
    }
    const closeCard = () => { selectPath.setAttribute("d", ""); card.classList.remove("is-on"); };
    $("[data-ld-card-close]").addEventListener("click", closeCard);
    api.hasMap = true;
    api.select = (code) => { select(code, true); if (innerWidth <= 860) mapBox.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); };

    // ---------- Pointeur : survol, déplacement, pincement ----------
    const pointers = new Map(); let gesture = null;
    const where = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    svg.addEventListener("pointermove", (e) => {
      const [px, py] = where(e);
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, [px, py]);
        if (pointers.size === 2 && gesture && gesture.pinch) {
          const [a, b] = [...pointers.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, s = gesture.v.s * dist / gesture.dist;
          view = clamp({ s, x: mx - (gesture.mx - gesture.v.x) * (s / gesture.v.s), y: my - (gesture.my - gesture.v.y) * (s / gesture.v.s) });
          gesture.moved = true; apply(); return;
        }
        if (gesture && pointers.size === 1) {
          const dx = px - gesture.px, dy = py - gesture.py;
          if (Math.hypot(dx, dy) > 6) { gesture.moved = true; svg.classList.add("is-dragging"); hideTooltip(); }
          if (gesture.moved) { view = clamp({ s: view.s, x: gesture.v.x + dx, y: gesture.v.y + dy }); apply(); }
          return;
        }
      }
      if (e.pointerType === "mouse") {
        const item = e.target.dataset && items.get(e.target.dataset.c);
        if (item) { hoverPath.setAttribute("d", item.d); showTooltip(item, px, py); } else hideTooltip();
      }
    });
    svg.addEventListener("pointerdown", (e) => {
      cancelAnimationFrame(anim);
      const [px, py] = where(e); pointers.set(e.pointerId, [px, py]); svg.setPointerCapture(e.pointerId);
      if (pointers.size === 1) gesture = { px, py, v: { ...view }, moved: false, target: e.target.dataset && e.target.dataset.c };
      else if (pointers.size === 2) { const [a, b] = [...pointers.values()]; gesture = { pinch: true, dist: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, v: { ...view }, moved: true }; }
    });
    const release = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId); svg.classList.remove("is-dragging");
      if (gesture && !gesture.moved && !gesture.pinch && e.type === "pointerup") { if (gesture.target) select(gesture.target, false); else closeCard(); }
      if (pointers.size === 1) { const [p] = [...pointers.values()]; gesture = { px: p[0], py: p[1], v: { ...view }, moved: true }; } else if (!pointers.size) gesture = null;
    };
    svg.addEventListener("pointerup", release); svg.addEventListener("pointercancel", release);
    svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hideTooltip(); });
    // La molette fait défiler la page ; Ctrl (ou ⌘) + molette zoome. Une indication discrète le rappelle.
    const hint = $("[data-ld-hint]"); let hintTimer = 0;
    svg.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); cancelAnimationFrame(anim); const [px, py] = where(e); zoomBy(Math.exp(-e.deltaY * 0.01), px, py); return; }
      hint.classList.add("is-on"); clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.remove("is-on"), 1400);
    }, { passive: false });
    svg.addEventListener("dblclick", (e) => { const [px, py] = where(e); zoomBy(1.8, px, py, true); });
    $("[data-ld-zoom-in]").addEventListener("click", () => zoomBy(1.5, W / 2, H / 2, true));
    $("[data-ld-zoom-out]").addEventListener("click", () => zoomBy(1 / 1.5, W / 2, H / 2, true));
    $("[data-ld-zoom-reset]").addEventListener("click", () => animateTo(initial, 700));

    // ---------- Filtres ----------
    filters.addEventListener("click", (e) => {
      const button = e.target.closest(".ld-filter"); if (!button) return;
      for (const other of filters.querySelectorAll(".ld-filter")) other.setAttribute("aria-pressed", String(other === button));
      const day = button.dataset.filter === "all" ? 0 : Number(button.dataset.filter);
      let b = bounds0();
      for (const item of items.values()) {
        if (!item.el) continue;
        const match = !day || (item.served && item.served.weekdays.includes(day));
        item.el.classList.toggle("is-dim", Boolean(item.served) && !match);
        if (item.served && match) b = grow(b, item.b);
      }
      if (Number.isFinite(b[0])) animateTo(clamp(fit(b, compact ? 22 : 56)), 900);
    });

    // ---------- Suggestions de recherche ----------
    const box = $("[data-ld-suggest]"); let results = [], active = -1;
    input.setAttribute("role", "combobox"); input.setAttribute("aria-expanded", "false"); input.setAttribute("aria-controls", box.id); input.setAttribute("aria-autocomplete", "list");
    const closeSuggest = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); };
    function renderSuggest() {
      box.replaceChildren();
      if (!results.length) box.append(el("li", "ld-suggest-empty", "Aucune commune trouvée dans ce secteur"));
      results.forEach((item, i) => {
        const li = el("li"); li.setAttribute("role", "option"); li.id = `ld-opt-${i}`; li.dataset.i = String(i); li.setAttribute("aria-selected", String(i === active));
        const dot = el("span", `ld-dot${item.served ? ` ld-d${lead(item.served)}` : ""}`); dot.setAttribute("aria-hidden", "true");
        li.append(dot, document.createTextNode(item.name), el("small", "", cpText(item))); box.append(li);
      });
      box.hidden = false; input.setAttribute("aria-expanded", "true");
      if (active >= 0) input.setAttribute("aria-activedescendant", `ld-opt-${active}`);
    }
    function search() {
      const value = input.value.trim(); if (value.length < 2) { closeSuggest(); return; }
      const digits = value.replace(/\s/g, ""), numeric = /^\d+$/.test(digits), key = fold(value);
      results = [...items.values()].filter((item) => (numeric ? item.cps.some((cp) => cp.startsWith(digits)) : item.key.includes(key)))
        .sort((a, b) => (!!b.served - !!a.served) || (b.key.startsWith(key) - a.key.startsWith(key)) || a.name.localeCompare(b.name, "fr")).slice(0, 8);
      active = -1; renderSuggest();
    }
    const choose = (i) => { const item = results[i]; if (!item) return; input.value = item.name; closeSuggest(); input.form.requestSubmit(); };
    input.addEventListener("input", search);
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && results.length && !box.hidden) { active = (active + 1) % results.length; renderSuggest(); e.preventDefault(); }
      else if (e.key === "ArrowUp" && results.length && !box.hidden) { active = (active - 1 + results.length) % results.length; renderSuggest(); e.preventDefault(); }
      else if (e.key === "Enter" && active >= 0 && !box.hidden) { choose(active); e.preventDefault(); }
      else if (e.key === "Escape") closeSuggest();
    });
    input.addEventListener("focus", () => { if (input.value.trim().length >= 2) search(); });
    box.addEventListener("pointerdown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); choose(Number(li.dataset.i)); } });
    input.form.addEventListener("submit", closeSuggest);
    document.addEventListener("pointerdown", (e) => { if (!e.target.closest("[data-local-delivery-form]")) closeSuggest(); });

    new ResizeObserver(resize).observe(svg);
    resize();
    return api;
  }

  window.livraisonCarte = { start };
}());
