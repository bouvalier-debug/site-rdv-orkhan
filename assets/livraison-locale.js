// Chantier 5 : vérification de commune et calendrier des tournées (rubrique Croquettes). Données lues en direct dans
// Orkhan Manager via /api/cart-quote (sans cache) : communes, tournées, dates, seuils et frais ne sont jamais écrits
// dans la page. Rien n'est enregistré : la commune saisie sert seulement à la recherche.
(function livraisonLocale() {
  "use strict";
  const section = document.querySelector("[data-local-delivery]");
  if (!section) return;
  const form = section.querySelector("[data-local-delivery-form]");
  const result = section.querySelector("[data-local-delivery-result]");
  const calendar = section.querySelector("[data-local-delivery-calendar]");
  const STATUS = { OPEN: "Commandes ouvertes", PAST: "Commandes closes", CLOSED: "Pas de tournée", SUSPENDED: "Tournée suspendue", FULL: "Complet" };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const money = (cents) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
  const day = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const cutoff = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(iso));

  async function ask(body) {
    const response = await fetch("/api/cart-quote", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({ error: "invalid" }));
    if (!response.ok || data.error) throw new Error(data.error || "unavailable");
    return data;
  }

  function conditions(item) {
    if (!Number.isInteger(item.freeThresholdCents) || !Number.isInteger(item.feeCents)) return "";
    return item.feeCents === 0 ? "Livraison gratuite." : `Livraison gratuite dès ${money(item.freeThresholdCents)} d’achat, ${money(item.feeCents)} en dessous.`;
  }

  async function loadCalendar() {
    try {
      const data = await ask({ action: "delivery-overview" });
      calendar.replaceChildren();
      if (!data.enabled) { calendar.append(el("p", "", "La livraison locale n’est pas proposée pour le moment. Le retrait à l’élevage reste gratuit.")); return; }
      if (!data.calendar.length) { calendar.append(el("p", "", "Aucune tournée prévue dans les quatre prochaines semaines. Le retrait à l’élevage reste possible.")); return; }
      const list = el("ul", "local-delivery-dates");
      for (const item of data.calendar) {
        const row = el("li", `local-delivery-date local-delivery-date--${item.status.toLowerCase()}`);
        row.append(el("strong", "", day(item.date)), el("span", "", item.tourName));
        const state = el("span", "local-delivery-state", STATUS[item.status] || "");
        if (item.status === "OPEN" && item.cutoffAt) state.textContent = `Commandez avant le ${cutoff(item.cutoffAt)}`;
        row.append(state);
        list.append(row);
      }
      calendar.append(list);
    } catch {
      calendar.replaceChildren(el("p", "", "Le calendrier est momentanément indisponible. Réessayez dans quelques instants."));
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = form.elements.commune.value.trim();
    if (query.length < 2) return;
    result.replaceChildren(el("p", "", "Recherche…"));
    try {
      const data = await ask({ action: "delivery-communes", query });
      result.replaceChildren();
      if (!data.enabled) { result.append(el("p", "", "La livraison locale n’est pas proposée pour le moment. Le retrait à l’élevage reste gratuit.")); return; }
      const api = carte || await Promise.race([carteLoading || loadCarte(), new Promise((resolve) => setTimeout(resolve, 4000, null))]);
      const fold = (value) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const key = fold(query);
      // Une saisie qui correspond exactement à une commune desservie prime sur les correspondances partielles.
      const postal = /^\d{5}$/.test(query.replace(/\s/g, ""));
      const exact = postal ? [] : data.communes.filter((commune) => fold(commune.name) === key);
      const shown = exact.length ? exact : data.communes;
      const unserved = api ? api.identify(query).filter((item) => !item.served) : [];
      if (!exact.length && unserved.length && (!postal || !shown.length)) {
        result.append(el("p", "local-delivery-miss", "Notre service de livraison locale ne couvre pas votre commune. Le retrait à l’élevage reste possible."));
        if (api.hasMap) api.select(unserved[0].code);
        return;
      }
      if (!shown.length) {
        // Jamais présentée comme « non desservie » : sans contours, la Boutique ne peut pas distinguer les deux cas.
        result.append(el("p", "local-delivery-miss", api && api.hasContours
          ? "Je ne reconnais pas cette commune. Vérifiez la saisie : indiquez le nom complet de la commune ou son code postal à cinq chiffres."
          : "Je ne trouve pas cette commune parmi les communes desservies. Vérifiez la saisie ; le retrait à l’élevage reste gratuit, sur rendez-vous."));
        return;
      }
      const list = el("ul", "local-delivery-communes");
      for (const commune of shown) {
        const row = el("li");
        row.append(el("strong", "", `${commune.name} (${commune.postalCode})`), el("span", "", `Desservie : ${commune.tours.join(", ")}. ${conditions(commune)}`));
        list.append(row);
      }
      result.append(list);
      if (shown.length > 1) result.append(el("p", "local-delivery-note", "Plusieurs communes correspondent ou partagent ce code postal : choisissez la vôtre au panier."));
      if (api && api.hasMap && shown.length === 1) api.select(shown[0].inseeCode);
    } catch {
      result.replaceChildren(el("p", "", "La vérification est momentanément indisponible. Réessayez dans quelques instants."));
    }
  });

  // Carte des secteurs : chargée seulement quand la section approche de l'écran (ou si l'ancre est visée), pour ne pas
  // ralentir le catalogue. Si elle est indisponible, le vérificateur et le calendrier restent seuls.
  let carte = null, carteLoading = null;
  function loadCarte() {
    if (carteLoading) return carteLoading;
    carteLoading = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "/assets/livraison-carte.js";
      script.onload = () => window.livraisonCarte.start({ section, ask, el, money }).then((api) => { carte = api; resolve(api); }, () => resolve(null));
      script.onerror = () => resolve(null);
      document.head.append(script);
    });
    return carteLoading;
  }
  if (location.hash === "#livraison-locale" || !("IntersectionObserver" in window)) loadCarte();
  else {
    const watcher = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { watcher.disconnect(); loadCarte(); } }, { rootMargin: "600px 0px" });
    watcher.observe(section);
  }
  addEventListener("hashchange", () => { if (location.hash === "#livraison-locale") loadCarte(); });

  loadCalendar();
}());
