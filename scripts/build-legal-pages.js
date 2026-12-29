"use strict";

const fs = require("node:fs");
const path = require("node:path");
// Lot 6 : CGV en vigueur cgv-2026-12-29 (article 7.3 : médailles Red Dingo livrées en France sous 15 jours ouvrés maximum).
// Étape 2 : cgv-2026-12-16 (promotions cumulables ou non avec l'Avantage Famille ; reprend cgv-2026-11-26 : prix public unique, Avantage Famille global, offres « X achetés + Y offerts »,
// remboursements des commandes remisées). Les versions précédentes, dont cgv-2026-12-01, sont publiées comme archives,
// à l'identique de leur source.
const document = require("../legal/cgv-2026-12-29.json");
const ARCHIVES = ["cgv-2026-10-05", "cgv-2026-10-07", "cgv-2026-10-21", "cgv-2026-10-21-2", "cgv-2026-10-21-3", "cgv-2026-11-26", "cgv-2026-12-01", "cgv-2026-12-16"];

function inline(value) {
  const escaped = String(value).replace(/[&<>]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]);
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
}

function renderBlocks(blocks) {
  return blocks.map((block) => {
    if (block.type === "h2") return `<h2>${inline(block.text)}</h2>`;
    if (block.type === "h3") {
      const match = /^Article (\d+)/.exec(block.text);
      return `<h3${match ? ` id="article-${match[1]}"` : ""}>${inline(block.text)}</h3>`;
    }
    if (block.type === "p") {
      const lines = block.lines || [block.text];
      const italic = lines.length === 1 && /^\*[^*].*[^*]\*$/.test(lines[0]);
      return `<p>${italic ? `<em>${inline(lines[0].slice(1, -1))}</em>` : lines.map(inline).join("<br>")}</p>`;
    }
    if (block.type === "ul" || block.type === "ol") return `<${block.type}>${block.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${block.type}>`;
    if (block.type === "quote") return `<blockquote>${renderBlocks(block.blocks)}</blockquote>`;
    if (block.type === "table") return `<div class="legal-table"><table><thead><tr>${block.head.map((cell) => `<th>${inline(cell)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    throw new Error(`Type de bloc inconnu: ${block.type}`);
  }).join("\n");
}

// En-tête (phase 6), pied de page et boutons flottants communs (D1, K5), seulement sur les CGV en vigueur : les versions archivées restent telles que publiées.
const { SHOP_FOOTER, SHOP_HEADER, FACEBOOK_FAB, BACK_TO_TOP, VERCEL_ANALYTICS } = require("./shop-layout");
const ARCHIVE_FOOTER = '<footer class="site-footer"><a href="/conditions-generales-de-vente/">Conditions générales de vente</a> · <a href="/confidentialite/">Politique de confidentialité</a> · <a href="/mentions-legales/">Mentions légales</a> · <a href="/renoncer-au-contrat/">Renoncer au contrat ici</a></footer>';

// Lot A (K6) : la page courante affiche la date de version lisible au lieu de l'identifiant technique. Le JSON source,
// l'identifiant enregistré avec les commandes et la version archivée restent inchangés.
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function readableVersionTitle(text) {
  const match = /^\*\*Version cgv-[a-z0-9-]+ — validée le (\d{2})\/(\d{2})\/(\d{4}), (.+)\*\*$/.exec(text);
  return match ? `**Version du ${Number(match[1])} ${MONTHS[Number(match[2]) - 1]} ${match[3]}, ${match[4]}**` : text;
}

function displayBlocks(source) {
  if (source !== document) return source.blocks;
  return source.blocks.map((block) => block.type === "p" && block.text ? { ...block, text: readableVersionTitle(block.text) } : block);
}

function pageHtml(source = document) {
  const articles = source.blocks.filter((block) => block.type === "h3" && /^Article /.test(block.text));
  const summary = articles.map((block) => { const number = /^Article (\d+)/.exec(block.text)[1]; return `<li><a href="#article-${number}">${inline(block.text)}</a></li>`; }).join("");
  return `<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conditions générales de vente | Dynastie d'Orkhan</title><meta name="description" content="Conditions générales de vente de la Boutique de l'Élevage de la Dynastie d'Orkhan."><link rel="stylesheet" href="/assets/orkhan-design.css"><style>.legal{max-width:920px;margin:auto;padding:32px 20px}.legal h1,.legal h2,.legal h3{color:var(--bordeaux)}.legal-nav{padding:18px 24px;background:#fff;border:1px solid var(--line);border-radius:8px}.legal-nav ol{columns:2}.legal blockquote{margin:18px 0;padding:14px 18px;border-left:4px solid var(--or);background:#fff}.legal-table{overflow:auto}.legal table{width:100%;border-collapse:collapse}.legal th,.legal td{padding:10px;border:1px solid var(--line);vertical-align:top}.site-footer{text-align:center;padding:24px;border-top:1px solid var(--line)}</style>${source === document ? VERCEL_ANALYTICS : ""}</head><body><main class="legal">${source === document ? SHOP_HEADER : '<p><a href="/">← Retour à la boutique</a></p>'}<h1>${inline(source.title)}</h1><nav class="legal-nav" aria-label="Sommaire"><h2>Sommaire</h2><ol>${summary}</ol></nav>${renderBlocks(displayBlocks(source))}</main>${source === document ? SHOP_FOOTER + FACEBOOK_FAB + BACK_TO_TOP + '<script src="/assets/cart.js"></script>' : ARCHIVE_FOOTER}</body></html>\n`;
}

const output = path.join(process.cwd(), "conditions-generales-de-vente", "index.html");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, pageHtml(), "utf8");
for (const version of ARCHIVES) {
  const archiveOutput = path.join(process.cwd(), "conditions-generales-de-vente", version, "index.html");
  fs.mkdirSync(path.dirname(archiveOutput), { recursive: true });
  fs.writeFileSync(archiveOutput, pageHtml(require(`../legal/${version}.json`)), "utf8");
}

module.exports = { inline, renderBlocks, pageHtml };
