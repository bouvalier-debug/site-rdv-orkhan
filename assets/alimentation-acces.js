// Carte « Livraison locale » du rayon Alimentation : le seuil de livraison gratuite est lu en direct dans le Manager
// (via /api/cart-quote), jamais écrit dans la page. En cas d'échec, le texte générique reste affiché.
(function accesAlimentation() {
  "use strict";
  const target = document.querySelector("[data-access-threshold]");
  if (!target) return;
  fetch("/api/cart-quote", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ action: "delivery-overview" }) })
    .then((response) => response.json())
    .then((data) => {
      const values = (data.zones || []).map((zone) => zone.freeThresholdCents).filter((value) => Number.isInteger(value) && value > 0);
      if (!data.enabled || !values.length) return;
      const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Math.min(...values) / 100);
      target.textContent = `Livraison gratuite dès ${money} d’achat dans les communes desservies.`;
    })
    .catch(() => {});
})();
