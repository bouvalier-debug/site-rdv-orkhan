(function addressModule(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.OrkhanAddress = api;
}(typeof globalThis !== "undefined" ? globalThis : this, function createAddressModule() {
  "use strict";

  // Autocomplétion d'adresse (Géoplateforme IGN, Base Adresse Nationale) et de commune (API Géo). Services publics,
  // gratuits, sans clé ; l'ancienne API Adresse est dépréciée. Seul le texte tapé dans le champ concerné est envoyé :
  // jamais de nom, téléphone, e-mail ni contenu du panier. La saisie manuelle reste toujours possible : aucune
  // suggestion n'est obligatoire et une indisponibilité du service ne bloque jamais la commande.
  const ADDRESS_URL = "https://data.geopf.fr/geocodage/search";
  const GEO_URL = "https://geo.api.gouv.fr/communes";
  const MIN_ADDRESS_CHARS = 4;
  const DEBOUNCE_MS = 350;

  const clean = (value, max = 120) => String(value == null ? "" : value).replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

  async function getJson(url, options = {}) {
    const response = await (options.fetch || fetch)(url, { signal: options.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`geo_${response.status}`);
    return response.json();
  }

  // Adresses : numéro et rue (ou lieu-dit), code postal, commune et code INSEE (géré en arrière-plan).
  async function fetchAddressSuggestions(query, options = {}) {
    const q = clean(query);
    if (q.length < MIN_ADDRESS_CHARS) return [];
    const data = await getJson(`${ADDRESS_URL}?q=${encodeURIComponent(q)}&limit=6&autocomplete=1`, options);
    return (data.features || []).flatMap((feature) => {
      const p = feature && feature.properties ? feature.properties : {};
      if (!["housenumber", "street", "locality"].includes(p.type) || !p.name || !p.city) return [];
      return [{ label: p.label || `${p.name} ${p.postcode || ""} ${p.city}`.replace(/\s+/g, " "), address: p.name, postalCode: p.postcode || "", city: p.city, inseeCode: p.citycode || "" }];
    });
  }

  // Communes : une proposition par commune et code postal (plusieurs communes peuvent partager un code postal).
  async function fetchCommuneSuggestions(query, options = {}) {
    const q = clean(query, 60);
    const digits = q.replace(/\s/g, "");
    if (q.length < 2 || (/^\d+$/.test(digits) && digits.length !== 5)) return [];
    const url = /^\d{5}$/.test(digits)
      ? `${GEO_URL}?codePostal=${digits}&fields=nom,code,codesPostaux&limit=30`
      : `${GEO_URL}?nom=${encodeURIComponent(q)}&fields=nom,code,codesPostaux&boost=population&limit=10`;
    const rows = await getJson(url, options);
    return (Array.isArray(rows) ? rows : []).flatMap((row) => {
      if (!row || !row.nom || !row.code) return [];
      const wanted = /^\d{5}$/.test(digits) && (row.codesPostaux || []).includes(digits) ? [digits] : row.codesPostaux || [];
      return wanted.map((postalCode) => ({ label: `${row.nom} (${postalCode})`, name: row.nom, postalCode, inseeCode: row.code }));
    }).slice(0, 12);
  }

  // Liste de suggestions accessible attachée à un champ texte. onPick reçoit la suggestion choisie ; si le service est
  // indisponible ou ne trouve rien, un message discret rappelle que la saisie manuelle reste possible.
  function attachSuggestions(input, { fetchItems, onPick, minChars = MIN_ADDRESS_CHARS, delay = DEBOUNCE_MS, enabled = () => true, messages = {} }) {
    const document = input.ownerDocument;
    const list = document.createElement("ul");
    list.className = "address-suggestions";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    const note = document.createElement("p");
    note.className = "address-note";
    note.setAttribute("aria-live", "polite");
    note.hidden = true;
    input.setAttribute("autocomplete", "off");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.after(note);
    note.after(list);

    let timer = null;
    let controller = null;
    let items = [];
    let active = -1;
    let skip = false;
    const cache = new Map();

    function hideList() { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; }
    function say(text) { note.textContent = text || ""; note.hidden = !text; }
    function render() {
      list.replaceChildren();
      items.forEach((item, index) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(index === active));
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.label;
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("click", () => choose(item));
        li.append(button);
        list.append(li);
      });
      list.hidden = !items.length;
      input.setAttribute("aria-expanded", String(Boolean(items.length)));
    }
    function choose(item) { skip = true; items = []; hideList(); say(""); onPick(item); }

    async function run(value) {
      if (controller) controller.abort();
      controller = typeof AbortController === "function" ? new AbortController() : null;
      try {
        const found = cache.get(value) || await fetchItems(value, { signal: controller ? controller.signal : undefined });
        cache.set(value, found);
        items = found;
        active = -1;
        render();
        say(found.length ? "" : (messages.empty || "Aucune adresse référencée : vous pouvez la saisir à la main."));
      } catch (error) {
        if (error && error.name === "AbortError") return;
        items = [];
        render();
        say(messages.unavailable || "Recherche d’adresse indisponible : saisissez-la à la main, votre commande n’est pas bloquée.");
      }
    }

    input.addEventListener("input", () => {
      if (skip) { skip = false; return; }
      clearTimeout(timer);
      const value = clean(input.value);
      if (!enabled() || value.length < minChars) { items = []; render(); say(""); return; }
      timer = setTimeout(() => run(value), delay);
    });
    input.addEventListener("keydown", (event) => {
      if (list.hidden || !items.length) return;
      if (event.key === "ArrowDown") { event.preventDefault(); active = Math.min(items.length - 1, active + 1); render(); }
      else if (event.key === "ArrowUp") { event.preventDefault(); active = Math.max(0, active - 1); render(); }
      else if (event.key === "Enter" && active >= 0) { event.preventDefault(); choose(items[active]); }
      else if (event.key === "Escape") hideList();
    });
    input.addEventListener("blur", () => setTimeout(hideList, 150));
    return { choose, hide: hideList };
  }

  function setField(form, name, value) {
    const field = form.querySelector(`[name="${name}"]`);
    if (!field) return;
    field.value = value;
    // Le panier enregistre chaque champ modifié : l'événement le prévient comme une saisie manuelle.
    field.dispatchEvent(new (field.ownerDocument.defaultView.Event)("input", { bubbles: true }));
  }

  // Champ « Adresse » du formulaire de coordonnées : la suggestion remplit adresse, code postal et commune (et le pays
  // France). Désactivée pour un pays étranger ; tous les champs restent modifiables, le complément reste indépendant.
  function mountAddressField(form, { onPick, fetch: fetcher, names = {} } = {}) {
    const field = { address: "address", postalCode: "postalCode", city: "city", country: "country", ...names };
    const input = form.querySelector(`[name="${field.address}"]`);
    if (!input) return null;
    // Adresse de livraison (France seulement) : aucun champ pays ; facturation : liée au pays choisi.
    const country = field.country ? form.querySelector(`[name="${field.country}"]`) : null;
    return attachSuggestions(input, {
      enabled: () => !country || country.value === "" || country.value === "FR",
      fetchItems: (value, options) => fetchAddressSuggestions(value, { ...options, fetch: fetcher }),
      onPick: (item) => {
        setField(form, field.address, item.address);
        setField(form, field.postalCode, item.postalCode);
        setField(form, field.city, item.city);
        if (country && country.value !== "FR") setField(form, field.country, "FR");
        if (onPick) onPick({ inseeCode: item.inseeCode, name: item.city, postalCode: item.postalCode });
      }
    });
  }

  return { ADDRESS_URL, GEO_URL, MIN_ADDRESS_CHARS, DEBOUNCE_MS, attachSuggestions, clean, fetchAddressSuggestions, fetchCommuneSuggestions, mountAddressField };
}));
