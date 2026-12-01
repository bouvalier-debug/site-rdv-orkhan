// Choix de variante des cartes produits (pastilles de coloris, boutons de format, de taille ou de contenance) : un clic
// affiche la photo, le prix, la remise et la disponibilité du choix, fait pointer la carte vers la fiche de ce choix
// (présélectionné à l'ouverture) et règle l'ajout rapide sur sa référence exacte. Tout est préparé par le serveur dans
// les attributs des boutons ; un choix non ajoutable en un clic masque le bouton (parcours par la fiche).
(function tileColors() {
  "use strict";

  const CHOICES = ".tile-swatch, .tile-format";

  function select(tile, choice) {
    tile.querySelectorAll(CHOICES).forEach((button) => button.setAttribute("aria-pressed", String(button === choice)));
    const data = choice.dataset;
    const name = tile.querySelector("[data-tile-color-name]");
    if (name && data.swatch) name.textContent = ` · ${data.swatch}`;
    const image = tile.querySelector(".product-tile-photo img");
    if (image && data.photo && image.getAttribute("src") !== data.photo) {
      image.src = data.photo;
      image.alt = data.photoAlt || "";
      if (data.photoW && data.photoH) { image.width = Number(data.photoW); image.height = Number(data.photoH); }
    }
    tile.querySelectorAll(".product-tile-photo, h3 a, .btn-voir").forEach((link) => { link.href = data.href; });
    const price = tile.querySelector("[data-tile-price]");
    if (price) price.innerHTML = data.price;
    const badge = tile.querySelector("[data-tile-promo]");
    if (badge) { badge.textContent = data.badge; badge.hidden = !data.badge; }
    const bonus = tile.querySelector("[data-tile-bonus]");
    if (bonus) { bonus.textContent = data.bonus || ""; bonus.hidden = !data.bonus; }
    const unit = tile.querySelector("[data-tile-unit]");
    if (unit) { unit.textContent = data.unit || ""; unit.hidden = !data.unit; }
    const until = tile.querySelector("[data-tile-until]");
    if (until) { until.textContent = data.until; until.hidden = !data.until; }
    const availability = tile.querySelector("[data-tile-availability]");
    if (availability) {
      availability.className = `availability availability-${data.state}`;
      availability.textContent = data.stateLabel;
    }
    const quick = tile.querySelector("[data-quick-add]");
    if (!quick) return;
    if (data.quickRef && quick.dataset.quickAdd !== data.quickRef) {
      quick.dataset.quickAdd = data.quickRef;
      quick.dataset.quickMax = data.quickMax;
      quick.dataset.quickName = data.quickName;
      quick.setAttribute("aria-label", `Ajouter au panier : ${data.quickName}`);
      quick.classList.remove("is-added");
      tile.querySelectorAll(".cart-conflict").forEach((node) => node.remove());
    }
    const status = tile.querySelector("[data-quick-status]");
    if (status) { status.textContent = ""; delete status.dataset.kind; }
    quick.hidden = !data.quick;
  }

  document.addEventListener("click", (event) => {
    const choice = event.target.closest?.(CHOICES);
    const tile = choice?.closest(".product-tile");
    if (tile) select(tile, choice);
  });
})();
