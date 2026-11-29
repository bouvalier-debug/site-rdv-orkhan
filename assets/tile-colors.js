// Pastilles de coloris des cartes produits : un clic affiche la photo, le prix, la remise et la disponibilité du
// coloris choisi, et fait pointer la carte vers la fiche de ce coloris (présélectionné à l'ouverture). Tout est préparé
// par le serveur dans les attributs des pastilles ; l'ajout rapide garde sa règle (bouton seulement pour son coloris).
(function tileColors() {
  "use strict";

  function select(tile, swatch) {
    tile.querySelectorAll(".tile-swatch").forEach((button) => button.setAttribute("aria-pressed", String(button === swatch)));
    const data = swatch.dataset;
    const name = tile.querySelector("[data-tile-color-name]");
    if (name) name.textContent = ` · ${data.swatch}`;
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
    const until = tile.querySelector("[data-tile-until]");
    if (until) { until.textContent = data.until; until.hidden = !data.until; }
    const availability = tile.querySelector("[data-tile-availability]");
    if (availability) {
      availability.className = `availability availability-${data.state}`;
      availability.textContent = data.stateLabel;
    }
    const quick = tile.querySelector("[data-quick-add]");
    if (quick) quick.hidden = !data.quick;
  }

  document.addEventListener("click", (event) => {
    const swatch = event.target.closest?.(".tile-swatch");
    const tile = swatch?.closest(".product-tile");
    if (tile) select(tile, swatch);
  });
})();
