// Prépare les données de la carte à partir des fichiers OpenSkiMap (data-raw/).
// Entrée : data-raw/ski_areas.geojson, runs.geojson, lifts.geojson
//   (téléchargés depuis https://tiles.openskimap.org/geojson/, licence ODbL).
// Sortie : public/data/stations.geojson, pistes.geojson, remontees.geojson
// Usage : npm run data

import fs from "node:fs";
import readline from "node:readline";
import path from "node:path";
import { COULEUR, FAMILLE, lireCsvTexte } from "./lib.mjs";

const RAW = "data-raw";
const OUT = "public/data";
const config = JSON.parse(fs.readFileSync("scripts/zone.json", "utf8"));
const ids = new Set(config.domaines.map((d) => d.id));


const arrondi = (c) =>
  Array.isArray(c[0]) ? c.map(arrondi) : [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];

const idsDomaines = (p) => (p.skiAreas || []).map((s) => (typeof s === "string" ? s : s.properties?.id));

// Lecture ligne à ligne : les fichiers mondiaux dépassent la taille maximale d'une chaîne JavaScript.
async function lireEntites(fichier, garder) {
  const sortie = [];
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(RAW, fichier)) });
  for await (let ligne of rl) {
    ligne = ligne.trim().replace(/^,/, "").replace(/,$/, "");
    if (!ligne.startsWith("{") || ligne.startsWith('{"type": "FeatureCollection"')) continue;
    const f = JSON.parse(ligne);
    if (f.type === "Feature") {
      const g = garder(f);
      if (g) sortie.push(g);
    }
  }
  return sortie;
}

function ecrire(nom, features) {
  fs.mkdirSync(OUT, { recursive: true });
  const fichier = path.join(OUT, nom);
  fs.writeFileSync(fichier, JSON.stringify({ type: "FeatureCollection", features }));
  console.log(`${fichier} : ${features.length} objets, ${(fs.statSync(fichier).size / 1e6).toFixed(2)} Mo`);
}

// Tableaux annuels (donnees/*.csv, séparateur « ; », une ligne par station).
function lireCsv(fichier) {
  return fs.existsSync(fichier) ? lireCsvTexte(fs.readFileSync(fichier, "utf8")) : {};
}
const prix = lireCsv(`donnees/prix-forfaits-${config.saison}.csv`);
const officiel = lireCsv(`donnees/chiffres-officiels-${config.saison}.csv`);

// 1. Domaines skiables et statistiques
const domaines = JSON.parse(fs.readFileSync(path.join(RAW, "ski_areas.geojson"), "utf8")).features.filter((f) =>
  ids.has(f.properties.id)
);

const stations = domaines.map((f) => {
  const p = f.properties;
  const conf = config.domaines.find((d) => d.id === p.id);
  const s = p.statistics || {};
  const parDifficulte = s.runs?.byActivity?.downhill?.byDifficulty || {};
  const km = { verte: 0, bleue: 0, rouge: 0, noire: 0 };
  for (const [diff, v] of Object.entries(parDifficulte)) {
    const c = COULEUR[diff];
    if (c in km) km[c] += v.lengthInKm;
  }
  const remontees = {};
  for (const [type, v] of Object.entries(s.lifts?.byType || {})) {
    const fam = FAMILLE[type] || "autre";
    remontees[fam] = (remontees[fam] || 0) + v.count;
  }
  const centre = p.viewportHint?.center || f.geometry.coordinates;
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: arrondi(centre) },
    properties: {
      id: p.id,
      slug: conf.slug,
      nom: conf.nom || p.name,
      site: conf.site || p.websites?.[0] || null,
      altMin: s.minElevation != null ? Math.round(s.minElevation) : null,
      altMax: s.maxElevation != null ? Math.round(s.maxElevation) : null,
      km: Object.fromEntries(Object.entries(km).map(([k, v]) => [k, Math.round(v)])),
      kmTotal: Math.round(Object.values(km).reduce((a, b) => a + b, 0)),
      remontees,
      nbRemontees: Object.values(remontees).reduce((a, b) => a + b, 0),
      prix: prix[conf.slug] || null,
      officiel: officiel[conf.slug] ?? null,
      vue: p.viewportHint ? { centre: arrondi(p.viewportHint.center), cap: Math.round(p.viewportHint.bearing || 0) } : null,
    },
  };
});

// 2. Pistes de ski alpin des domaines retenus
const pistes = await lireEntites("runs.geojson", (f) => {
  const p = f.properties;
  if (!idsDomaines(p).some((id) => ids.has(id))) return null;
  if (!(p.uses || []).includes("downhill")) return null;
  if (!["LineString", "MultiLineString", "Polygon", "MultiPolygon"].includes(f.geometry.type)) return null;
  return {
    type: "Feature",
    geometry: { type: f.geometry.type, coordinates: arrondi(f.geometry.coordinates) },
    properties: { nom: p.name || null, couleur: COULEUR[p.difficulty] || "autre", domaine: idsDomaines(p)[0] },
  };
});
ecrire("pistes.geojson", pistes);

// Estimation du nombre de pistes par couleur : une piste = un nom distinct.
// OpenStreetMap découpe une piste en plusieurs tronçons ; les tronçons sans nom sont ignorés.
// Sert seulement quand ni la station ni SkiRadar ne publient de chiffres.
for (const st of stations) {
  const noms = { verte: new Set(), bleue: new Set(), rouge: new Set(), noire: new Set() };
  for (const f of pistes) {
    const { domaine, couleur, nom } = f.properties;
    if (domaine === st.properties.id && nom && couleur in noms) noms[couleur].add(nom.toLowerCase().trim());
  }
  st.properties.pistesOsm = Object.fromEntries(Object.entries(noms).map(([c, e]) => [c, e.size]));
}
ecrire("stations.geojson", stations);

// 3. Remontées mécaniques des domaines retenus
const remontees = await lireEntites("lifts.geojson", (f) => {
  const p = f.properties;
  if (!idsDomaines(p).some((id) => ids.has(id))) return null;
  if (!["LineString", "MultiLineString"].includes(f.geometry.type)) return null;
  return {
    type: "Feature",
    geometry: { type: f.geometry.type, coordinates: arrondi(f.geometry.coordinates) },
    properties: { nom: p.name || null, famille: FAMILLE[p.liftType] || "autre", domaine: idsDomaines(p)[0] },
  };
});
ecrire("remontees.geojson", remontees);
