// Fiche produit de la Boutique : variantes du Manager, galerie et ajout au panier partagé.
// Seules la référence et la quantité sont stockées ; prix, stock, offres et avantage Famille sont recontrôlés côté serveur.
(function vitrine() {
  "use strict";
  const fiche = document.querySelector("[data-fiche]");
  const dataNode = document.getElementById("fiche-variants");
  if (!fiche || !dataNode) return;
  const variants = JSON.parse(dataNode.textContent);
  const byReference = new Map(variants.map((variant) => [variant.reference, variant]));
  const axisFields = [...fiche.querySelectorAll("[data-variant-axis]")];
  const priceNode = fiche.querySelector("[data-fiche-price]");
  const promoNote = fiche.querySelector("[data-fiche-promo-note]");
  const promoBadge = fiche.querySelector("[data-fiche-promo-badge]");
  const unitNode = fiche.querySelector("[data-fiche-unit]");
  const bonusNode = fiche.querySelector("[data-fiche-bonus]");
  const bonusText = fiche.querySelector("[data-fiche-bonus-text]");
  const bonusBadge = fiche.querySelector("[data-fiche-bonus-badge]");
  const offerNodes = [...fiche.querySelectorAll("[data-fiche-offer]")];
  const availabilityNode = fiche.querySelector("[data-fiche-availability]");
  const referenceNode = fiche.querySelector("[data-fiche-ref]");
  const quantityInput = fiche.querySelector("[data-fiche-quantity]");
  const addButton = fiche.querySelector("[data-fiche-add]");
  const mainPhoto = fiche.querySelector("[data-fiche-photo]");
  const thumbs = fiche.querySelector("[data-fiche-thumbs]");
  const rationLink = fiche.querySelector("[data-fiche-ration]");
  const rationManual = fiche.querySelector("[data-fiche-ration-manual]");
  const budgetLink = fiche.querySelector("[data-fiche-budget]");
  const onRequestNotice = fiche.querySelector("[data-fiche-on-request]");
  const localNode = fiche.querySelector("[data-fiche-local]");
  const leadNode = fiche.querySelector("[data-fiche-lead]");
  let current = byReference.get(referenceNode?.textContent) || variants[0];

  function showPhoto(photo) {
    if (!mainPhoto || !photo) return;
    mainPhoto.src = photo.url;
    mainPhoto.alt = photo.altText;
    for (const dimension of ["width", "height"]) {
      if (Number.isSafeInteger(photo[dimension]) && photo[dimension] > 0) mainPhoto.setAttribute(dimension, String(photo[dimension]));
      else mainPhoto.removeAttribute(dimension);
    }
  }

  function showGallery(variant) {
    const photos = variant.photos || [];
    if (!photos.length || !mainPhoto) return;
    showPhoto(photos[0]);
    if (!thumbs) return;
    thumbs.replaceChildren();
    photos.forEach((photo, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.photoIndex = String(index);
      if (index === 0) button.setAttribute("aria-current", "true");
      const image = document.createElement("img");
      image.src = photo.url;
      image.alt = photo.altText;
      image.loading = "lazy";
      button.append(image);
      thumbs.append(button);
    });
    thumbs.hidden = photos.length < 2;
  }

  function syncAxes() {
    axisFields.forEach((field, index) => {
      field.querySelectorAll('input[type="radio"]').forEach((input) => {
        input.checked = input.value === current.variantOptions[index].value;
        input.disabled = !variants.some((variant) => variant.variantOptions[index].value === input.value
          && variant.variantOptions.slice(0, index).every((option, previous) => option.value === current.variantOptions[previous].value));
      });
    });
  }

  function select(variant) {
    current = variant;
    if (priceNode) {
      const promo = variant.promo;
      priceNode.replaceChildren();
      if (promo) {
        const old = document.createElement("s");
        old.className = "price-ref";
        old.textContent = promo.referencePrice;
        const now = document.createElement("span");
        now.className = "price-now";
        now.textContent = variant.price;
        priceNode.append(old, " ", now);
      } else priceNode.textContent = variant.price;
    }
    if (promoNote) {
      promoNote.hidden = !variant.promo;
      promoNote.textContent = variant.promo ? `Prix de référence : prix le plus bas des 30 derniers jours.${variant.promo.until ? ` ${variant.promo.until}.` : ""}` : "";
    }
    if (promoBadge) {
      promoBadge.hidden = !variant.promo;
      promoBadge.textContent = variant.promo ? `−${variant.promo.percent} %` : "";
    }
    // Bonus de conditionnement du format choisi : la pastille disparaît pour un format standard ou épuisé.
    if (unitNode) { unitNode.hidden = !variant.unitPrice; unitNode.textContent = variant.unitPrice || ""; }
    if (bonusNode) { bonusNode.hidden = !variant.bonus; if (bonusText) bonusText.textContent = variant.bonus || ""; }
    if (bonusBadge) { bonusBadge.hidden = !variant.bonus; bonusBadge.textContent = variant.bonus || ""; }
    // Encart de l'offre du format choisi (aucun si ce format n'en relève pas).
    offerNodes.forEach((node) => { node.hidden = node.dataset.ficheOffer !== variant.offerId; });
    if (availabilityNode) { availabilityNode.textContent = variant.availability; availabilityNode.className = `availability availability-${variant.state}`; }
    if (referenceNode) referenceNode.textContent = variant.reference;
    if (quantityInput) {
      quantityInput.max = String(Math.max(variant.maxQuantity, 1));
      quantityInput.value = String(Math.min(Number(quantityInput.value) || 1, Math.max(variant.maxQuantity, 1)));
      quantityInput.disabled = !variant.maxQuantity;
    }
    if (addButton) addButton.disabled = !variant.maxQuantity;
    if (onRequestNotice) onRequestNotice.hidden = variant.state !== "on_request";
    // Chantier 5 : modes de remise du format choisi (livraison locale selon la fiche OM, délai propre éventuel).
    if (localNode) localNode.hidden = !variant.localDelivery;
    if (leadNode) { leadNode.hidden = !variant.leadText; leadNode.textContent = variant.leadText || ""; }
    if (rationLink && variant.rationHref) rationLink.href = variant.rationHref;
    if (rationManual) rationManual.hidden = Boolean(variant.rationEnergy);
    if (budgetLink && variant.budgetHref) budgetLink.href = variant.budgetHref;
    if (axisFields.length) syncAxes();
    showGallery(variant);
  }

  function selectAxis(index, value) {
    const candidates = variants.filter((variant) => variant.variantOptions[index].value === value
      && variant.variantOptions.slice(0, index).every((option, previous) => option.value === current.variantOptions[previous].value));
    let best = null;
    let bestScore = -1;
    for (const candidate of candidates) {
      const score = candidate.variantOptions.slice(index + 1).filter((option, offset) => option.value === current.variantOptions[index + offset + 1].value).length;
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    if (best) select(best);
  }

  fiche.addEventListener("change", (event) => {
    const input = event.target;
    if (input.name === "variant" && byReference.has(input.value)) select(byReference.get(input.value));
    else if (input.name?.startsWith("variant-axis-") && !input.disabled) {
      const index = Number(input.name.slice("variant-axis-".length));
      if (Number.isInteger(index) && index >= 0 && index < axisFields.length) selectAxis(index, input.value);
    }
  });

  thumbs?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-photo-index]");
    if (!button || !thumbs.contains(button)) return;
    const photo = current.photos[Number(button.dataset.photoIndex)];
    if (!photo) return;
    showPhoto(photo);
    thumbs.querySelectorAll("button").forEach((other) => other.toggleAttribute("aria-current", other === button));
  });

  if (addButton) addButton.addEventListener("click", () => {
    const cart = window.OrkhanCart; const productCart = window.OrkhanProductCart;
    if (!cart || !productCart || !current.maxQuantity) return;
    try {
      const quantity = Math.min(Math.max(Number(quantityInput?.value) || 1, 1), current.maxQuantity);
      const store = cart.createCartStore();
      productCart.addLineGuarded(store, productCart.catalogueLine(current.reference, quantity), { button: addButton, onAdded() {
        cart.updateCounters(document, store.count());
        productCart.showAddConfirmation(addButton, `${fiche.querySelector("h1").textContent} ajouté au panier.`, fiche.querySelector(".product-cart-confirmation"));
      } });
    } catch {
      productCart.showAddConfirmation(addButton, "Ce produit n’a pas pu être ajouté au panier.", fiche.querySelector(".product-cart-confirmation"));
    }
  });
}());
