// Récupère le bulletin du jour (ouvertures et hauteur de neige) des stations de la zone.
// Source : flux public SkiRadar (https://skiradar.fr), qui reprend les déclarations
// des stations à l'ANMSM ou leur propre bulletin. Données réutilisables avec attribution.
// Sortie : public/data/direct.json (quelques Ko), lu par la carte.
// Usage : npm run direct (à lancer toutes les 30 min par une tâche programmée une fois en ligne).

import fs from "node:fs";
import { entreeDirect } from "./lib.mjs";

const FLUX = "https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=500";
const SORTIE = "public/data/direct.json";
const config = JSON.parse(fs.readFileSync("scripts/zone.json", "utf8"));

const reponse = await fetch(FLUX, { headers: { Accept: "application/json", "User-Agent": "SkiCarto (carte des stations)" } });
if (!reponse.ok) {
  // On garde le fichier précédent plutôt que d'écrire un fichier vide.
  console.error(`SkiRadar indisponible (${reponse.status}) : ${SORTIE} n'est pas modifié.`);
  process.exit(1);
}
const flux = await reponse.json();
const parId = new Map(flux.stations.map((s) => [s.id, s]));

const stations = {};
for (const d of config.domaines) {
  const s = d.skiradar ? parId.get(d.skiradar) : null;
  stations[d.slug] = entreeDirect(s);
}

fs.mkdirSync("public/data", { recursive: true });
fs.writeFileSync(SORTIE, JSON.stringify({ genereLe: new Date().toISOString(), source: "skiradar.fr", stations }, null, 1));
for (const [slug, v] of Object.entries(stations)) {
  const b = v.bulletin;
  console.log(slug.padEnd(12), b ? `pistes ${b.pistesOuvertes}/${b.pistesTotal}, remontées ${b.remonteesOuvertes}/${b.remonteesTotal}, neige ${b.neigeBasCm}-${b.neigeHautCm} cm, relevé ${b.releveLe}` : "pas de bulletin");
}
