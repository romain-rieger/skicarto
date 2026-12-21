// Récupère le bulletin du jour (ouvertures et hauteur de neige) et le prix du forfait de chaque station.
// Source : flux public SkiRadar (https://skiradar.fr), qui reprend les déclarations
// des stations à l'ANMSM ou leur propre bulletin. Données réutilisables avec attribution.
// Les stations et leur fiche SkiRadar viennent de public/data/stations.geojson (npm run data).
// Sortie : public/data/direct.json, lu par la carte.
// Usage : npm run direct (lancé toutes les 30 min par la tâche programmée de publication).

import fs from "node:fs";
import { entreeDirect } from "./lib.mjs";

const FLUX = "https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=500";
const SORTIE = "public/data/direct.json";
const stations = JSON.parse(fs.readFileSync("public/data/stations.geojson", "utf8")).features.map((f) => f.properties);

const reponse = await fetch(FLUX, { headers: { Accept: "application/json", "User-Agent": "SkiCarto (carte des stations)" } });
if (!reponse.ok) {
  // On garde le fichier précédent plutôt que d'écrire un fichier vide.
  console.error(`SkiRadar indisponible (${reponse.status}) : ${SORTIE} n'est pas modifié.`);
  process.exit(1);
}
const flux = await reponse.json();
const parId = new Map(flux.stations.map((s) => [s.id, s]));

const sortie = {};
let bulletins = 0;
for (const s of stations) {
  if (!s.skiradar) continue;
  sortie[s.slug] = entreeDirect(parId.get(s.skiradar));
  if (sortie[s.slug].bulletin) bulletins++;
}

fs.mkdirSync("public/data", { recursive: true });
fs.writeFileSync(SORTIE, JSON.stringify({ genereLe: new Date().toISOString(), source: "skiradar.fr", stations: sortie }));
console.log(`${SORTIE} : ${Object.keys(sortie).length} stations, ${bulletins} bulletins du jour, ${(fs.statSync(SORTIE).size / 1e3).toFixed(0)} Ko`);
