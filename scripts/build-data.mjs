// Prépare les données de la carte à partir des fichiers OpenSkiMap (data-raw/) et du flux SkiRadar.
// Zone couverte : la France, le Valais et les Alpes vaudoises (voir partZone dans lib.mjs).
// Entrée : data-raw/ski_areas.geojson, runs.geojson, lifts.geojson
//   (téléchargés depuis https://tiles.openskimap.org/geojson/, licence ODbL),
//   data-raw/suisse-frontiere.json (contour de la Suisse, API geo.admin.ch, swisstopo, données libres),
//   scripts/corrections.json (corrections manuelles), donnees/*.csv (tableaux annuels).
// Sortie :
//   public/data/stations.geojson : un point par station, avec ses chiffres (chargé au démarrage) ;
//   public/data/domaines/<slug>.json : pistes et remontées d'une station (chargées au zoom) ;
//   public/data/suisse.json : contour simplifié de la Suisse (fond de carte swisstopo) ;
//   donnees/correspondances-skiradar.csv : rapprochement automatique avec SkiRadar, à relire.
// Usage : npm run data

import fs from "node:fs";
import readline from "node:readline";
import path from "node:path";
import { affecterLiftradar, choisirSite, dansContour, COULEUR, FAMILLE, distanceBboxKm, hierarchie, lireCsvTexte, nettoyerNom, partZone, rapprocher, simplifierLigne, similarite, slugifier } from "./lib.mjs";

const RAW = "data-raw";
const OUT = "public/data";
const FLUX = "https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&limit=500";
const LIFTRADAR = "https://liftradar.eu/json/index.json"; // stations suisses (CC BY 4.0)
const config = JSON.parse(fs.readFileSync("scripts/corrections.json", "utf8"));
const corrections = config.stations;

const arrondi = (c) =>
  Array.isArray(c[0]) ? c.map(arrondi) : [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];
const idsDomaines = (p) => (p.skiAreas || []).map((s) => (typeof s === "string" ? s : s.properties?.id));
const premierPoint = (c) => (Array.isArray(c[0]) ? premierPoint(c[0]) : c);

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

function lireCsv(fichier) {
  return fs.existsSync(fichier) ? lireCsvTexte(fs.readFileSync(fichier, "utf8")) : {};
}
const prix = lireCsv(`donnees/prix-forfaits-${config.saison}.csv`);
const officiel = lireCsv(`donnees/chiffres-officiels-${config.saison}.csv`);

// Contour de la Suisse : pays des stations frontalières et découpe du fond swisstopo.
const frontiere = JSON.parse(fs.readFileSync(path.join(RAW, "suisse-frontiere.json"), "utf8")).feature.geometry;

// 1. Domaines de ski alpin en service, majoritairement dans la zone couverte
const tous = JSON.parse(fs.readFileSync(path.join(RAW, "ski_areas.geojson"), "utf8")).features.filter(
  (f) => f.properties.type === "skiArea" && (f.properties.activities || []).includes("downhill")
);
const parId = new Map(tous.map((f) => [f.properties.id, f]));
const lonDe = (f) => (f.properties.viewportHint?.center || premierPoint(f.geometry.coordinates))[0];
const part = (f) => partZone(f.properties.places, lonDe(f));
const voisins = new Set(tous.filter((f) => part(f) > 0).map((f) => f.properties.id));
const candidats = new Set(
  tous
    .filter((f) => f.properties.status === "operating" && part(f) >= 0.5 && !corrections[f.properties.id]?.exclure)
    .map((f) => f.properties.id)
);
console.log(`${candidats.size} domaines de ski alpin en service (France, Valais, Alpes vaudoises)`);

// 2. Pistes et remontées des domaines français ou frontaliers
const pistes = await lireEntites("runs.geojson", (f) => {
  const p = f.properties;
  const ids = idsDomaines(p).filter((id) => voisins.has(id));
  if (!ids.length || !(p.uses || []).includes("downhill")) return null;
  if (!["LineString", "MultiLineString", "Polygon", "MultiPolygon"].includes(f.geometry.type)) return null;
  return { ids, geometrie: { type: f.geometry.type, coordinates: arrondi(f.geometry.coordinates) }, nom: p.name || null, couleur: COULEUR[p.difficulty] || "autre" };
});
const remontees = await lireEntites("lifts.geojson", (f) => {
  const p = f.properties;
  const ids = idsDomaines(p).filter((id) => voisins.has(id));
  if (!ids.length || !["LineString", "MultiLineString"].includes(f.geometry.type)) return null;
  return { ids, geometrie: { type: f.geometry.type, coordinates: arrondi(f.geometry.coordinates) }, nom: p.name || null, famille: FAMILLE[p.liftType] || "autre" };
});
console.log(`${pistes.length} pistes et ${remontees.length} remontées lues`);

// 3. Stations affichées et domaines reliés (Les 3 Vallées regroupe Courchevel, Méribel…)
const h = hierarchie(pistes.map((p) => p.ids));
const affectees = new Map(); // station → { pistes, remontees }
const orphelins = [];
for (const [liste, cle] of [
  [pistes, "pistes"],
  [remontees, "remontees"],
]) {
  for (const objet of liste) {
    const id = h.stationDe(objet.ids.filter((x) => candidats.has(x)));
    if (!id) {
      orphelins.push({ objet, cle });
      continue;
    }
    if (!affectees.has(id)) affectees.set(id, { pistes: [], remontees: [] });
    affectees.get(id)[cle].push(objet);
  }
}

function bbox(objets) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const etendre = (c) => {
    if (Array.isArray(c[0])) return c.forEach(etendre);
    b[0] = Math.min(b[0], c[0]);
    b[1] = Math.min(b[1], c[1]);
    b[2] = Math.max(b[2], c[0]);
    b[3] = Math.max(b[3], c[1]);
  };
  objets.forEach((o) => etendre(o.geometrie.coordinates));
  return b.map((v) => Math.round(v * 1e4) / 1e4);
}
let bboxes = new Map([...affectees].map(([id, a]) => [id, bbox([...a.pistes, ...a.remontees])]));

// Pistes du seul domaine relié (ex. liaison entre deux stations) : rattachées à la station la plus proche.
let rattaches = 0;
for (const { objet, cle } of orphelins) {
  const [lng, lat] = premierPoint(objet.geometrie.coordinates);
  let meilleure = null;
  for (const [id, b] of bboxes) {
    const d = distanceBboxKm(lng, lat, b);
    if (d <= 3 && (!meilleure || d < meilleure.d)) meilleure = { id, d };
  }
  if (meilleure) {
    affectees.get(meilleure.id)[cle].push(objet);
    rattaches++;
  }
}
console.log(`${rattaches} pistes ou remontées de domaines reliés rattachées à la station la plus proche`);
bboxes = new Map([...affectees].map(([id, a]) => [id, bbox([...a.pistes, ...a.remontees])]));

const kmDescente = (p) => {
  const parDifficulte = p.statistics?.runs?.byActivity?.downhill?.byDifficulty || {};
  const km = { verte: 0, bleue: 0, rouge: 0, noire: 0 };
  for (const [diff, v] of Object.entries(parDifficulte)) {
    const c = COULEUR[diff];
    if (c in km) km[c] += v.lengthInKm;
  }
  return km;
};

const slugs = new Set();
const stations = [...affectees.keys()].map((id) => {
  const f = parId.get(id);
  const p = f.properties;
  const conf = corrections[id] || {};
  const s = p.statistics || {};
  const km = kmDescente(p);
  const remonteesParFamille = {};
  for (const [type, v] of Object.entries(s.lifts?.byType || {})) {
    const fam = FAMILLE[type] || "autre";
    remonteesParFamille[fam] = (remonteesParFamille[fam] || 0) + v.count;
  }
  const b = bboxes.get(id);
  const centre = p.viewportHint?.center || [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const b0 = bboxes.get(id);
  const c0 = p.viewportHint?.center || [(b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2];
  // Pays : celui du centre du domaine (Torgon est suisse même si des communes françaises le bordent).
  const pays = dansContour(c0[0], c0[1], frontiere.coordinates) ? "CH" : "FR";
  const commune = p.places?.find((l) => l.iso3166_1Alpha2 === pays)?.localized?.en?.locality;
  const nom = conf.nom || (p.name ? nettoyerNom(p.name) : commune) || "Station sans nom";
  let slug = conf.slug || slugifier(nom) || id.slice(0, 8);
  while (slugs.has(slug)) slug += "-2";
  slugs.add(slug);
  const idRelie = h.relie(id);
  const relie = idRelie && parId.get(idRelie)?.properties.name && nettoyerNom(parId.get(idRelie).properties.name);
  const kmRelie = idRelie ? Object.values(kmDescente(parId.get(idRelie).properties)).reduce((a, v) => a + v, 0) : 0;
  // Estimation du nombre de pistes par couleur : une piste = un nom distinct (OSM découpe une piste en tronçons).
  const noms = { verte: new Set(), bleue: new Set(), rouge: new Set(), noire: new Set() };
  for (const piste of affectees.get(id).pistes) if (piste.nom && piste.couleur in noms) noms[piste.couleur].add(piste.nom.toLowerCase().trim());
  // Sans nom sur au moins la moitié de leur longueur, les pistes ne peuvent pas être comptées ainsi.
  const longueur = (o) => {
    const lignes = { LineString: [o.geometrie.coordinates], MultiLineString: o.geometrie.coordinates }[o.geometrie.type] ?? [];
    return lignes.reduce((a, l) => a + l.slice(1).reduce((x, [lon, lat], i) => x + Math.hypot((lon - l[i][0]) * Math.cos((lat * Math.PI) / 180), lat - l[i][1]), 0), 0);
  };
  const balisees = affectees.get(id).pistes.filter((o) => o.couleur in noms);
  const somme = (objets) => objets.reduce((a, o) => a + longueur(o), 0);
  const pistesOsmFiables = somme(balisees) > 0 && somme(balisees.filter((o) => o.nom)) >= somme(balisees) / 2;
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: arrondi(centre) },
    properties: {
      id,
      slug,
      nom,
      pays,
      site: null, // choisi après le rapprochement SkiRadar (section 4)
      altMin: s.minElevation != null ? Math.round(s.minElevation) : null,
      altMax: s.maxElevation != null ? Math.round(s.maxElevation) : null,
      km: Object.fromEntries(Object.entries(km).map(([k, v]) => [k, Math.round(v)])),
      kmTotal: Math.round(Object.values(km).reduce((a, v) => a + v, 0)),
      remontees: remonteesParFamille,
      nbRemontees: Object.values(remonteesParFamille).reduce((a, v) => a + v, 0),
      pistesOsm: Object.fromEntries(Object.entries(noms).map(([c, e]) => [c, e.size])),
      pistesOsmFiables,
      prix: prix[slug] || null,
      officiel: officiel[slug] ?? null,
      relie: relie && similarite(relie, nom) < 0.8 ? { nom: relie, km: Math.round(kmRelie) } : null,
      bbox: b,
      vue: { centre: arrondi(p.viewportHint?.center || centre), cap: Math.round(p.viewportHint?.bearing || 0) },
      skiradar: null,
    },
  };
});

// Noms en double (secteurs d'un même massif) : la commune les distingue, ex. « Les Rousses – Lamoura ».
const communeDe = (id) => {
  const lieux = parId.get(id).properties.places;
  const pays = stations.find((s) => s.properties.id === id)?.properties.pays;
  return lieux?.find((l) => l.iso3166_1Alpha2 === pays)?.localized?.en?.locality;
};
for (const s of stations) {
  const memes = stations.filter((x) => x.properties.nom === s.properties.nom);
  if (memes.length < 2 || corrections[s.properties.id]?.nom) continue;
  const communes = memes.map((x) => communeDe(x.properties.id));
  const c = communeDe(s.properties.id);
  if (c && new Set(communes).size === memes.length && c !== s.properties.nom) s.properties.nomAffiche = `${s.properties.nom} – ${c}`;
}
for (const s of stations) if (s.properties.nomAffiche) (s.properties.nom = s.properties.nomAffiche), delete s.properties.nomAffiche;

// 4. Rapprochement avec les fiches SkiRadar (bulletin du jour, prix, chiffres déclarés)
let flux;
try {
  const r = await fetch(FLUX, { headers: { Accept: "application/json", "User-Agent": "SkiCarto (carte des stations)" } });
  if (!r.ok) throw new Error(String(r.status));
  flux = await r.json();
  fs.writeFileSync(path.join(RAW, "skiradar.json"), JSON.stringify(flux));
} catch (err) {
  console.warn(`SkiRadar indisponible (${err.message}) : dernière copie de data-raw/skiradar.json`);
  flux = JSON.parse(fs.readFileSync(path.join(RAW, "skiradar.json"), "utf8"));
}
const fiches = new Map(flux.stations.map((s) => [s.id, s]));
const auto = rapprocher(
  // SkiRadar ne couvre que la France : les stations suisses n'ont pas de fiche.
  stations.filter((s) => s.properties.pays === "FR").map((s) => ({ id: s.properties.id, nom: s.properties.nom, bbox: s.properties.bbox })),
  // Fiches de ski alpin (pistes ou remontées déclarées), seules candidates au rapprochement par position.
  flux.stations.map((f) => ({ ...f, alpin: Boolean(f.pistes && (f.pistes.km || f.pistes.kmDomaineRelie || f.pistes.remontees)) }))
);
const lignes = ["slug;station;skiradar;nom_skiradar;distance_km;similarite;methode"];
for (const s of stations) {
  const p = s.properties;
  const conf = corrections[p.id] || {};
  const a = auto.get(p.id);
  p.skiradar = "skiradar" in conf ? conf.skiradar : a?.skiradar ?? null;
  const methode = "skiradar" in conf ? "correction" : a ? "automatique" : "aucune";
  if (p.skiradar || methode === "correction")
    lignes.push([p.slug, p.nom, p.skiradar ?? "", fiches.get(p.skiradar)?.name ?? "", a?.distanceKm ?? "", a?.similarite ?? "", methode].join(";"));
}
// Lien vers le site de la station : premier lien OpenStreetMap encore valide, sinon site officiel SkiRadar.
// L'état des liens vient de donnees/liens-sites.csv (npm run liens) ; un lien absent du tableau est supposé valide.
const FICHIER_LIENS = "donnees/liens-sites.csv";
const etatsLiens = new Map(
  fs.existsSync(FICHIER_LIENS)
    ? fs.readFileSync(FICHIER_LIENS, "utf8").replace(/^\uFEFF/, "").trim().split("\n").slice(1).map((l) => l.split(";").slice(0, 2))
    : []
);
const liensCandidats = new Set();
for (const s of stations) {
  const p = s.properties;
  const conf = corrections[p.id] || {};
  const osm = (parId.get(p.id)?.properties.websites ?? []).filter(Boolean);
  const skiradar = fiches.get(p.skiradar)?.siteOfficiel || null;
  for (const u of [...osm, skiradar, conf.site]) if (u) liensCandidats.add(u);
  p.site = choisirSite({ correction: "site" in conf ? conf.site : undefined, osm, skiradar }, etatsLiens);
}
fs.writeFileSync(path.join(RAW, "liens-candidats.json"), JSON.stringify([...liensCandidats].sort()));
const inconnus = [...liensCandidats].filter((u) => !etatsLiens.has(u)).length;
console.log(`Sites : ${stations.filter((s) => s.properties.site).length} stations avec un lien${inconnus ? `, ${inconnus} liens jamais vérifiés (npm run liens)` : ""}`);

const sansStation = flux.stations.filter((f) => !stations.some((s) => s.properties.skiradar === f.id));
for (const f of sansStation) lignes.push(["", "", f.id, f.name, "", "", "fiche sans station"].join(";"));
fs.writeFileSync("donnees/correspondances-skiradar.csv", "\uFEFF" + lignes.join("\n") + "\n");
console.log(`SkiRadar : ${stations.filter((s) => s.properties.skiradar).length} stations associées, ${sansStation.length} fiches sans station`);

// 4 bis. Rapprochement des stations suisses avec les fiches LiftRadar (ouvertures et neige)
let indexLR;
try {
  const r = await fetch(LIFTRADAR, { headers: { Accept: "application/json", "User-Agent": "SkiCarto (carte des stations)" } });
  if (!r.ok) throw new Error(String(r.status));
  indexLR = await r.json();
  fs.writeFileSync(path.join(RAW, "liftradar.json"), JSON.stringify(indexLR));
} catch (err) {
  console.warn(`LiftRadar indisponible (${err.message}) : dernière copie de data-raw/liftradar.json`);
  indexLR = JSON.parse(fs.readFileSync(path.join(RAW, "liftradar.json"), "utf8"));
}
const suisses = stations.filter((s) => s.properties.pays === "CH");
const lr = affecterLiftradar(
  suisses.map((s) => ({ id: s.properties.id, nom: s.properties.nom, bbox: s.properties.bbox })),
  indexLR.resorts.filter((r) => r.country === "ch")
);
for (const s of stations) {
  const conf = corrections[s.properties.id] || {};
  s.properties.liftradar = "liftradar" in conf ? conf.liftradar : lr.get(s.properties.id) ?? null;
}
console.log(`LiftRadar : ${suisses.filter((s) => s.properties.liftradar).length} stations suisses sur ${suisses.length} associées`);

// 5. Écriture
stations.sort((a, b) => b.properties.kmTotal - a.properties.kmTotal);
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "stations.geojson"), JSON.stringify({ type: "FeatureCollection", features: stations }));
console.log(`stations.geojson : ${stations.length} stations, ${(fs.statSync(path.join(OUT, "stations.geojson")).size / 1e6).toFixed(2)} Mo`);

const dossier = path.join(OUT, "domaines");
fs.rmSync(dossier, { recursive: true, force: true });
fs.mkdirSync(dossier);
let total = 0;
let plusGros = { slug: "", taille: 0 };
for (const s of stations) {
  const { id, slug } = s.properties;
  const a = affectees.get(id);
  const fc = (objets, props) => ({ type: "FeatureCollection", features: objets.map((o) => ({ type: "Feature", geometry: o.geometrie, properties: { ...props(o), domaine: id } })) });
  const fichier = path.join(dossier, `${slug}.json`);
  fs.writeFileSync(
    fichier,
    JSON.stringify({ pistes: fc(a.pistes, (o) => ({ nom: o.nom, couleur: o.couleur })), remontees: fc(a.remontees, (o) => ({ nom: o.nom, famille: o.famille })) })
  );
  const taille = fs.statSync(fichier).size;
  total += taille;
  if (taille > plusGros.taille) plusGros = { slug, taille };
}
console.log(`domaines/ : ${stations.length} fichiers, ${(total / 1e6).toFixed(1)} Mo au total, le plus gros ${plusGros.slug} (${(plusGros.taille / 1e6).toFixed(2)} Mo)`);
// Contour de la Suisse, allégé (tolérance 0,0002° ≈ 20 m) : découpe du fond swisstopo à la frontière.
const contour = { type: "MultiPolygon", coordinates: frontiere.coordinates.map((poly) => poly.map((anneau) => arrondi(simplifierLigne(anneau, 0.0002)))) };
fs.writeFileSync(path.join(OUT, "suisse.json"), JSON.stringify(contour));
console.log(`suisse.json : ${contour.coordinates[0][0].length} points, ${(fs.statSync(path.join(OUT, "suisse.json")).size / 1e3).toFixed(0)} Ko`);
for (const ancien of ["pistes.geojson", "remontees.geojson"]) fs.rmSync(path.join(OUT, ancien), { force: true });
