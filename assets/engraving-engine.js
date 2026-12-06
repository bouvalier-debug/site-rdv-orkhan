/*
 * Moteur de gravure des médailles Red Dingo (Dynastie d'Orkhan).
 * Sans dépendance ni accès au DOM : chargé par la page Médailles (window.OrkhanEngraving) et par le serveur
 * (require), pour que l'aperçu et la validation de commande appliquent exactement les mêmes règles.
 *
 * Règles :
 * - le nombre de lignes retenu est l'indice de la dernière ligne remplie (une ligne vide intermédiaire compte) ;
 * - chaque ligne prend la plus grande taille, entre la taille minimale et la taille maximale de son gabarit,
 *   pour laquelle elle tient dans sa zone ; à partir de 3 lignes, les tailles sont harmonisées ;
 * - une ligne qui dépasse encore sa zone à la taille minimale est en erreur (texte rouge, ajout au panier bloqué) ;
 * - des lignes au-delà du maximum de la taille choisie sont conservées et signalées, jamais supprimées ;
 * - un caractère absent de la police de gravure (minuscule accentuée…) fait passer toute la gravure, sur les deux
 *   faces, dans la police de secours : le client en est informé.
 */
(function engravingEngineModule(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.OrkhanEngraving = api;
}(typeof globalThis !== "undefined" ? globalThis : this, function createEngravingEngine() {
  "use strict";

  const GROW_MARGIN = 0.94;
  const FIRST_LINE_RATIO = 1.25;
  const SIZE_CODES = { S: "SM", M: "ME", L: "LG" };
  const EMOJI = /\p{Extended_Pictographic}/u;

  function normaliseText(value) {
    return typeof value === "string" ? value.replace(/[\r\n\t]/g, " ").replace(/\s+/g, " ").trim() : "";
  }

  function usedLines(lines) {
    const texts = (Array.isArray(lines) ? lines : []).map(normaliseText);
    let last = -1;
    texts.forEach((text, index) => { if (text) last = index; });
    return texts.slice(0, last + 1);
  }

  function fontMode(allTexts, font) {
    for (const text of allTexts) for (const char of text) if (!font.widths[char]) return "unicode";
    return "engrave";
  }

  function unsupportedChars(text) {
    return [...new Set([...text].filter((char) => EMOJI.test(char) || char.charCodeAt(0) < 32))];
  }

  // Largeur (mm) du texte à la taille de corps « size ».
  function textWidth(text, size, mode, font) {
    const chars = [...text];
    if (!chars.length) return 0;
    if (mode === "engrave") {
      let units = 0;
      chars.forEach((char) => { units += font.widths[char][0]; });
      units -= font.widths[chars[chars.length - 1]][1];
      return units * size * font.digitPerSize;
    }
    let units = 0;
    chars.forEach((char) => { units += font.unicode.widths[char] ?? font.unicode.fallbackWidth; });
    return units * (size / font.minSize.unicode) * font.minSize.engrave * font.digitPerSize;
  }

  function isShort(text, font) {
    return [...text].every((char) => font.shortChars.includes(char));
  }

  /*
   * Évalue une face. face = { maxLines, layouts: { "n": [{ y, maxSize, capTall, capShort }] } }.
   */
  function evaluateFace(face, lines, font, mode) {
    const texts = usedLines(lines);
    const minSize = font.minSize[mode];
    const result = { lineCount: texts.length, maxLines: face.maxLines, lines: [], valid: true, errors: [] };
    const kept = texts.slice(0, face.maxLines);
    const layout = kept.length ? face.layouts[String(kept.length)] : [];
    kept.forEach((text, index) => {
      const slot = layout[index];
      const capacity = mode === "engrave" && isShort(text, font) ? slot.capShort : slot.capTall;
      const maxSize = Math.max(minSize, slot.maxSize);
      let size = minSize;
      if (text) {
        for (let candidate = maxSize; candidate >= minSize; candidate -= 1) {
          if (textWidth(text, candidate, mode, font) <= capacity * GROW_MARGIN) { size = candidate; break; }
        }
      } else size = maxSize;
      result.lines.push({ index, text, x: slot.x, y: slot.y, size, capacity, width: 0, status: "ok", unsupported: unsupportedChars(text) });
    });
    // Harmonisation à partir de 3 lignes.
    if (result.lines.length >= 3) {
      const others = result.lines.slice(1).filter((line) => line.text);
      const common = others.length ? Math.min(...others.map((line) => line.size)) : result.lines[0].size;
      result.lines.forEach((line, index) => {
        if (index === 0) line.size = Math.max(minSize, Math.min(line.size, Math.round(common * FIRST_LINE_RATIO)));
        else line.size = common;
      });
    }
    for (const line of result.lines) {
      line.width = textWidth(line.text, line.size, mode, font);
      line.minimumWidth = textWidth(line.text, minSize, mode, font);
      line.height = line.size * font.heightPerSize;
      line.atMinimum = line.size === minSize && Boolean(line.text);
      if (line.unsupported.length) {
        line.status = "unsupported";
        result.errors.push({ code: "unsupported_characters", line: line.index + 1, characters: line.unsupported });
      } else if (line.minimumWidth > line.capacity) {
        line.status = "overflow";
        result.errors.push({ code: "line_too_long", line: line.index + 1, excessMm: +(line.minimumWidth - line.capacity).toFixed(2) });
      } else if (line.atMinimum && line.minimumWidth > line.capacity * GROW_MARGIN) {
        line.status = "limit";
      }
    }
    // Lignes en trop pour cette taille : conservées, signalées.
    texts.slice(face.maxLines).forEach((text, offset) => {
      const index = face.maxLines + offset;
      result.lines.push({ index, text, status: "beyond_max_lines", unsupported: [] });
      if (text) result.errors.push({ code: "too_many_lines", line: index + 1, maxLines: face.maxLines });
    });
    if (result.errors.length) result.valid = false;
    return result;
  }

  // ---------- Catalogue ----------
  function findModel(data, reference) {
    const ref = String(reference || "").trim().toUpperCase();
    return data.catalogue.models.find((model) => model.reference === ref) || null;
  }

  function skuFor(model, colourCode, size) {
    return `${model.reference}-${colourCode}-${SIZE_CODES[size]}`;
  }

  // Disponibilité réelle d'une déclinaison (couleur × taille).
  function isAvailable(model, colourCode, size) {
    const entry = model.sizes.find((item) => item.size === size);
    return Boolean(entry && model.colours.some((colour) => colour.code === colourCode) && !(entry.missing || []).includes(colourCode));
  }

  function resolveVariant(data, sku) {
    const match = /^(.+)-([A-Z0-9]{2})-(SM|ME|LG)$/.exec(String(sku || "").toUpperCase());
    if (!match) return null;
    const model = findModel(data, match[1]);
    if (!model) return null;
    const size = Object.keys(SIZE_CODES).find((key) => SIZE_CODES[key] === match[3]);
    const colour = model.colours.find((entry) => entry.code === match[2]);
    if (!colour || !isAvailable(model, colour.code, size)) return null;
    const sizeEntry = model.sizes.find((entry) => entry.size === size);
    const faces = {};
    for (const key of ["main", "second"]) {
      const spec = model.faces[key];
      const maxLines = spec ? sizeEntry.lines[key] : 0;
      if (!spec || !maxLines) { faces[key] = null; continue; }
      const geometry = data.templates[spec.template].sizes[size];
      faces[key] = { key, label: spec.label, template: spec.template, maxLines, layouts: geometry.layouts, geometry };
    }
    return { model, colour, size: sizeEntry, sku: skuFor(model, colour.code, size), faces };
  }

  /*
   * Évaluation complète, identique côté navigateur et côté serveur. input = { main: [lignes], second: [lignes] }.
   */
  function evaluateEngraving(data, sku, input) {
    const resolved = resolveVariant(data, sku);
    if (!resolved) return { valid: false, errors: [{ code: "unknown_reference" }] };
    const font = data.font;
    const texts = ["main", "second"].flatMap((key) => (resolved.faces[key] ? usedLines(input && input[key]) : []));
    const mode = fontMode(texts, font);
    const faces = {};
    const errors = [];
    for (const key of ["main", "second"]) {
      const face = resolved.faces[key];
      const lines = input && input[key];
      if (!face) {
        if (usedLines(lines).length) errors.push({ face: key, code: "face_not_engravable" });
        continue;
      }
      faces[key] = evaluateFace(face, lines, font, mode);
      faces[key].errors.forEach((error) => errors.push({ face: key, ...error }));
    }
    if (!texts.some(Boolean)) errors.push({ face: "main", code: "engraving_required" });
    return { valid: errors.length === 0, sku: resolved.sku, mode, faces, errors, resolved };
  }

  return { SIZE_CODES, evaluateEngraving, evaluateFace, findModel, fontMode, isAvailable, normaliseText, resolveVariant, skuFor, textWidth, usedLines };
}));
