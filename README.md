# SkiCarto

Carte web des domaines skiables de France, du Valais et des Alpes vaudoises.
Application web installable (PWA), sans serveur : site statique + données préparées à l'avance.

**Carte en ligne : https://romain-rieger.github.io/skicarto/**

## Aperçu

![Carte des stations de France et de Suisse romande](docs/captures/carte.jpg)

![Fiche de la station de Tignes - Val d'Isère : ouvertures, neige et forfaits](docs/captures/station.jpg)

![Relief en 3D sur photographies aériennes](docs/captures/relief-3d.jpg)

## Commandes

- `npm run dev` : lance la carte en local sur http://127.0.0.1:5173
- `npm run data` : recalcule les données de la carte (`public/data/`) à partir des fichiers OpenSkiMap de `data-raw/`
- `npm run direct` : récupère le bulletin du jour (ouvertures, neige, nombre de pistes déclaré) depuis skiradar.fr (France) et liftradar.eu (Suisse) dans `public/data/direct.json`
- `npm run liens` : vérifie les liens vers les sites des stations (OpenStreetMap, SkiRadar, corrections), écrit `donnees/liens-sites.csv` et régénère les données ; un lien cassé est remplacé par le suivant disponible
- `npm run relief` : vérifie que le relief 3D n’a pas de tuile vide autour des stations (télécharge les tuiles)
- `npm test` : lance les tests (Vitest, dossier `tests/`)
- `npm run build` : vérifie les types, lance les tests puis produit la version à publier dans `dist/`

## Publication

Le site est publié sur GitHub Pages par `.github/workflows/publier.yml` :
à chaque envoi sur `main`, et toutes les heures pour rafraîchir le bulletin du jour.
L'appli est installable (PWA) : `public/manifest.webmanifest`, `public/sw.js`, icônes dans `public/icones/`.

Téléchargement des fichiers OpenSkiMap (environ 1 Go, à refaire au plus une fois par jour) :

```bash
for f in ski_areas runs lifts; do curl -s --compressed -o data-raw/$f.geojson https://tiles.openskimap.org/geojson/$f.geojson; done
```

Fréquentation : GoatCounter (sans cookies), tableau de bord sur https://skicarto.goatcounter.com.

## Organisation

- `scripts/build-data.mjs` : sélection des stations de ski alpin en service en France, en Valais et dans les Alpes vaudoises (contour de la Suisse : swisstopo), rapprochement des stations suisses avec LiftRadar, domaines reliés, pistes et remontées, rapprochement avec SkiRadar
- `scripts/corrections.json` : corrections manuelles de la sélection (nom, identifiant, fiche SkiRadar, exclusion) et saison en cours
- `donnees/correspondances-skiradar.csv` : rapprochement automatique stations ↔ fiches SkiRadar, à relire après chaque `npm run data`
- `donnees/liens-sites.csv` : état de chaque lien (ok, casse, a-verifier) au dernier `npm run liens` ; « a-verifier » regroupe les sites qui filtrent les robots, à ouvrir dans un navigateur
- `public/data/stations.geojson` : un point par station, chargé à l'ouverture ; `public/data/domaines/<slug>.json` : pistes et remontées d'une station, chargées au zoom
- `donnees/prix-forfaits-<saison>.csv` : prix des forfaits, relevés une fois par an sur les sites des stations
- `donnees/chiffres-officiels-<saison>.csv` : nombre de pistes et km annoncés par les stations
- `src/` : code de la carte (MapLibre GL JS, TypeScript)

Politique de confidentialité : `public/confidentialite.html`, à mettre à jour si un service tiers est ajouté.

## Licence du code

Copyright 2026 Romain Rieger. Code publié sous licence [PolyForm Noncommercial 1.0.0](LICENSE.md) :
usage non commercial autorisé, avec la mention de l'auteur ; usage commercial sur accord écrit.
Les données et fonds de carte restent soumis à leurs propres licences, ci-dessous.

## Sources et licences

- Pistes et remontées : © contributeurs OpenStreetMap, via OpenSkiMap (licence ODbL)
- Fond de carte : Plan IGN, Géoplateforme (IGN-F) en France ; carte nationale swisstopo en Suisse, découpée au contour du pays (`src/fond.ts`)
- Photographies aériennes : BD ORTHO IGN, Géoplateforme (IGN-F) en France ; SWISSIMAGE swisstopo en Suisse
- Pentes de plus de 30° : IGN, Géoplateforme en France ; swisstopo en Suisse
- Contour de la Suisse : swissBOUNDARIES3D, swisstopo (API geo.admin.ch), allégé dans `public/data/suisse.json`
- Relief 3D : Terrain Tiles (AWS Open Data, encodage terrarium), sans clé
- Prévisions de neige, de temps et de vent : Open-Meteo (CC BY 4.0), interrogé depuis le navigateur à l’ouverture d’une fiche
- Prix et chiffres officiels : sites des stations (lien source dans chaque ligne des tableaux)
- Ouvertures, neige et nombre de pistes déclarés : skiradar.fr (déclarations des stations à l'ANMSM). La licence du flux couvre les altitudes, les pistes et les prix, avec attribution ; les ouvertures et la neige n'y figurent pas (accord demandé le 26/12/2026)
- Ouvertures et neige des stations suisses : liftradar.eu (CC BY 4.0), d'après infosnow.ch et les stations de mesure du SLF

## Nombre de pistes affiché

1. Chiffres déclarés par la station, via skiradar.fr. Les chiffres que SkiRadar compte lui-même sur OpenStreetMap (`sourcesChiffres` = `osm`) sont écartés : ils englobent les domaines voisins
2. À défaut, tableau annuel `donnees/chiffres-officiels-<saison>.csv`
3. À défaut, total du bulletin du jour, sauf s'il est inférieur à 60 % de l'estimation OpenStreetMap (bulletin partiel)
4. À défaut, estimation OpenStreetMap (une piste = un nom distinct), ou « nombre inconnu » si plus de la moitié de la longueur des pistes est sans nom
