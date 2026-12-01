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
      if (!data.communes.length) {
        result.append(el("p", "local-delivery-miss", "Cette commune n’est pas desservie pour le moment. Le retrait à l’élevage reste gratuit, sur rendez-vous ; contactez-moi si vous souhaitez en parler."));
        return;
      }
      const list = el("ul", "local-delivery-communes");
      for (const commune of data.communes) {
        const row = el("li");
        row.append(el("strong", "", `${commune.name} (${commune.postalCode})`), el("span", "", `Desservie : ${commune.tours.join(", ")}. ${conditions(commune)}`));
        list.append(row);
      }
      result.append(list);
      if (data.communes.length > 1) result.append(el("p", "local-delivery-note", "Plusieurs communes partagent ce code postal : choisissez la vôtre au panier."));
    } catch {
      result.replaceChildren(el("p", "", "La vérification est momentanément indisponible. Réessayez dans quelques instants."));
    }
  });

  loadCalendar();
}());
