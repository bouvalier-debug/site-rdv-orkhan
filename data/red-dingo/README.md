# Catalogue des médailles gravées Red Dingo

`catalogue.json` est **généré** : ne pas le modifier à la main. Il est lu par le serveur (`api/_catalog.js`, `api/_cart.js`) et par la page (`assets/medailles-configurateur.js`) ; le moteur de gravure commun est `assets/engraving-engine.js`.

## Régénérer le catalogue
```
node scripts/build-red-dingo-catalogue.mjs
```
Entrées : `data/red-dingo/sources/` (largeurs de caractères mesurées, nombre de lignes par modèle et par taille, manifeste des visuels officiels avec leurs profils de largeur) et `medailles-gravees/models.json` (modèles historiques : références et noms conservés). Sortie : `catalogue.json` et `sources/build-report.json` (couleurs écartées faute de visuel officiel, références historiques absentes du site Red Dingo).

Le catalogue compte 169 modèles, 10 collections et 1 314 références (modèle × couleur × taille). Les prix sont définis par modèle : 16,95 € (159 modèles), 27,95 € (Diamante et Titane massif, 10 modèles).

## Visuels
`medailles-gravees/rd/` contient les visuels officiels optimisés (WebP) du Media Hub Red Dingo. Ils ne se régénèrent pas depuis ce dépôt : les archives sources restent hors dépôt.

## Images haute résolution
`medailles-gravees/hd/` sert le flux Merchant et le grand aperçu du configurateur ; les vignettes gardent `rd/`. La liste `hd-images.json` est **générée** depuis les archives ZIP de la photothèque professionnelle (hors dépôt), pour les références du flux, ou pour tout le catalogue avec `--tout` :
```
TOOLS_DIR=<dossier avec sharp> MEDIAHUB_ZIPS=<dossiers d'archives, séparés par ;> node scripts/build-red-dingo-hd.mjs
```
Une face dont la médaille occupe moins de 75 % de l'image est recadrée autour d'elle, sans rééchantillonnage.
Les exemples gravés et les mises en situation sont choisis à la main dans `hd-extras.json`, après contrôle visuel. Une médaille sans dos distinct reçoit son exemple par référence (`gravuresParReference`). Dans la sélection, `face` désigne la vue du catalogue propre à une taille.
Une image remplacée doit changer de nom : Google relit une adresse inchangée beaucoup plus lentement.

## Régénérer les GIF animés
Onze GIF illustrent les collections (`medailles-gravees/assets/exemple-*-red-dingo.gif`, avec une image fixe `-fixe.webp` pour la pause). Les cinq d'origine ne sont jamais régénérés. Les six des nouvelles collections sont produits par :
```
TOOLS_DIR=<dossier avec sharp et gifenc> MEDIAHUB_DIR=<archives Media Hub décompressées> node scripts/build-red-dingo-gifs.mjs
```
`sharp` et `gifenc` sont des outils hors boutique, à installer dans un dossier séparé : aucune dépendance n'est ajoutée au site.
