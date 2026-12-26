// Récupère le bulletin du jour (ouvertures et hauteur de neige) et le prix du forfait de chaque station.
// Sources : France : flux public SkiRadar (https://skiradar.fr), qui reprend les déclarations
// des stations à l'ANMSM ou leur propre bulletin. Licence du flux : altitudes, pistes et prix, avec
// attribution ; les ouvertures et la neige n'y figurent pas (accord demandé à SkiRadar le 26/12/2026) ;
// Suisse : LiftRadar (https://liftradar.eu, CC BY 4.0), d'après infosnow.ch et les stations de mesure du SLF.
// Les stations et leur fiche SkiRadar viennent de public/data/stations.geojson (npm run data).
// Sortie : public/data/direct.json, lu par la carte.
// Usage : npm run direct (lancé toutes les heures par la tâche programmée de publication).

import fs from "node:fs";
import { entreeDirect, entreeLiftradar } from "./lib.mjs";

const FLUX = "https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=500";
const LIFTRADAR = "https://liftradar.eu/json/index.json";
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

// Stations suisses : une panne de LiftRadar n'empêche pas la mise à jour française ;
// on garde alors les bulletins suisses du fichier précédent.
const precedent = fs.existsSync(SORTIE) ? JSON.parse(fs.readFileSync(SORTIE, "utf8")).stations : {};
let suisses = 0;
try {
  // LiftRadar demande une adresse de contact dans les requêtes automatiques.
  const r = await fetch(LIFTRADAR, { headers: { Accept: "application/json", "User-Agent": "SkiCarto (carte des stations ; googleplay.proofread954@passmail.net)" } });
  if (!r.ok) throw new Error(String(r.status));
  const parIdLR = new Map((await r.json()).resorts.map((f) => [f.id, f]));
  for (const s of stations) {
    if (!s.liftradar) continue;
    sortie[s.slug] = entreeLiftradar(s.liftradar.map((id) => parIdLR.get(id)).filter(Boolean));
    if (sortie[s.slug].bulletin) suisses++;
  }
} catch (err) {
  console.warn(`LiftRadar indisponible (${err.message}) : bulletins suisses précédents conservés.`);
  for (const s of stations) if (s.liftradar && precedent[s.slug]) sortie[s.slug] = precedent[s.slug];
}

fs.mkdirSync("public/data", { recursive: true });
fs.writeFileSync(SORTIE, JSON.stringify({ genereLe: new Date().toISOString(), source: "skiradar.fr, liftradar.eu", stations: sortie }));
console.log(`Suisse : ${suisses} bulletins LiftRadar`);
console.log(`${SORTIE} : ${Object.keys(sortie).length} stations, ${bulletins} bulletins du jour, ${(fs.statSync(SORTIE).size / 1e3).toFixed(0)} Ko`);
