import * as maplibregl from "maplibre-gl";
import type { MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import type * as GeoJSON from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
// Fichier du « worker » MapLibre (calculs en arrière-plan) : déclaré explicitement
// pour que Vite le copie dans la version publiée.
import urlWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "./style.css";
import { ATTRIBUTION_SWISSTOPO, installerFondMixte } from "./fond";
import { TEXTES, ages, langueInitiale, memoriserLangue, type Langue } from "./i18n";
import {
  COULEURS,
  celluleNeige,
  comptagePistes,
  comptageRemontees,
  degres,
  echapper,
  formaterPrix,
  lienSur,
  expressionRayon,
  partOuverte,
  pistesOuvertes,
  prixAffiches,
  rechercherStations,
  categorieTemps,
  filtrerStations,
  ICONES_TEMPS,
  stationsVisibles,
  type Bulletin,
  type Comptage,
  type Couleur,
  type Direct,
  type Officiel,
} from "./logique";
import { RELIEF } from "./relief";
import { lienSms, majRecord, mesuresBandeau, texteAlerte, vitesseKmh, type Point, type RecordJour } from "./position";

// Données d'une station, telles que produites par scripts/build-data.mjs.
interface Station {
  id: string;
  slug: string;
  nom: string;
  site: string | null;
  altMin: number | null;
  altMax: number | null;
  km: Record<"verte" | "bleue" | "rouge" | "noire", number>;
  kmTotal: number;
  remontees: Record<string, number>;
  nbRemontees: number;
  prix: Prix | null;
  pistesOsm: Record<Couleur, number>;
  pistesOsmFiables: boolean; // assez de pistes nommées pour les compter
  officiel: Officiel | null;
  vue: { centre: [number, number]; cap: number } | null;
  bbox: [number, number, number, number]; // cadre du domaine : ouest, sud, est, nord
  relie: { nom: string; km: number } | null; // grand domaine auquel la station est reliée
  skiradar: string | null;
  pays: "FR" | "CH";
}

// Tableaux annuels (donnees/*.csv) : prix des forfaits et chiffres annoncés par la station.
interface Prix {
  adulte_demi_journee: number | null;
  adulte_journee: number | null;
  adulte_6_jours: number | null;
  adulte_saison: number | null;
  enfant_journee: number | null;
  enfant_ages: string | null;
  senior_journee: number | null;
  senior_ages: string | null;
  gratuit: string | null;
  remarque: string | null;
  date_releve: string;
  source: string;
}


const COULEURS_PISTES = {
  verte: "#1E9E4A",
  bleue: "#1F6FD1",
  rouge: "#D7263D",
  noire: "#000000",
  itineraire: "#E8890C",
  autre: "#7A8794",
};
const ORDRE_FAMILLES = [
  "telepherique",
  "telecabine",
  "telemix",
  "telesiege",
  "funiculaire",
  "teleski",
  "fil_neige",
  "tapis",
  "autre",
] as const;
const ZOOM_DETAIL = 11.5;
const BASE = import.meta.env.BASE_URL;

maplibregl.setWorkerUrl(urlWorker);

let langue: Langue = langueInitiale();
let stations: Station[] = [];
let stationOuverte: Station | null = null;

let direct: Record<string, Direct> | null = null;


async function chargerDirect() {
  try {
    const r = await fetch(`${BASE}data/direct.json`, { cache: "no-cache" });
    if (r.ok) direct = (await r.json()).stations;
  } catch {
    direct = null; // la fiche signale simplement l'absence de bulletin
  }
  if (stationOuverte) rendreFiche(stationOuverte);
}

// Fond de carte : Plan IGN (Géoplateforme) en France, carte nationale swisstopo en Suisse,
// données publiques sans clé, assemblées tuile par tuile à la frontière (src/fond.ts).
installerFondMixte(`${BASE}data/suisse.json`);
const IGN = '<a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN-F / Géoplateforme</a>';

const carte = new maplibregl.Map({
  container: "carte",
  // Vue de départ sur les massifs français ; recadrée sur les stations dès leur chargement.
  center: [3.9, 45.3],
  zoom: 4.8,
  minZoom: 4, // toute la France tient sur un écran de téléphone vers le zoom 4,3
  maxZoom: 17,
  maxPitch: 75,
  attributionControl: { compact: true },
  style: {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      plan: {
        type: "raster",
        tiles: ["mixte://plan/{z}/{x}/{y}"],
        tileSize: 256,
        maxzoom: 18,
        attribution: `${IGN} | ${ATTRIBUTION_SWISSTOPO}`,
      },
      // Photographies aériennes : BD ORTHO (IGN) en France, SWISSIMAGE (swisstopo) en Suisse.
      photo: {
        type: "raster",
        tiles: ["mixte://photo/{z}/{x}/{y}"],
        tileSize: 256,
        maxzoom: 19,
        attribution: `${IGN} | ${ATTRIBUTION_SWISSTOPO}`,
      },
      // Pentes de plus de 30° : IGN en France, swisstopo en Suisse ; tuiles transparentes ailleurs.
      pentesFrance: {
        type: "raster",
        tiles: [
          "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN&STYLE=normal&TILEMATRIXSET=PM_0_16&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png",
        ],
        tileSize: 256,
        maxzoom: 16,
        bounds: [-5.2, 41.3, 9.6, 51.1],
      },
      pentesSuisse: {
        type: "raster",
        tiles: ["https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.hangneigung-ueber_30/default/current/3857/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 17,
        bounds: [5.9, 45.8, 10.5, 47.8],
      },
      // Relief 3D : source et niveau de détail maximal dans src/relief.ts.
      relief: {
        type: "raster-dem",
        tiles: [RELIEF.url],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: RELIEF.maxzoom,
        attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>',
      },
    },
    layers: [
      { id: "plan", type: "raster", source: "plan", paint: { "raster-saturation": -0.35 } },
      { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } },
      { id: "pentes-france", type: "raster", source: "pentesFrance", layout: { visibility: "none" }, paint: { "raster-opacity": 0.55 } },
      { id: "pentes-suisse", type: "raster", source: "pentesSuisse", layout: { visibility: "none" }, paint: { "raster-opacity": 0.55 } },
    ],
  },
});
carte.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
// Boussole séparée, toujours visible : tourne à plat avec la carte ; un appui remet le nord en haut.
carte.addControl(new maplibregl.NavigationControl({ showZoom: false }), "top-right");
carte.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

// Ma position : bouton de centrage sur le point GPS (suivi continu) et panneau des mesures.
const geoloc = new maplibregl.GeolocateControl({
  positionOptions: { enableHighAccuracy: true, maximumAge: 0 },
  trackUserLocation: true,
  showAccuracyCircle: true,
});
carte.addControl(geoloc, "bottom-right");

// Étiquettes des pistes et remontées : gras, plus grandes en zoomant, tournées vers l'écran en 3D.
const STYLE_ETIQUETTE = {
  "text-font": ["Noto Sans Bold"],
  "text-size": ["interpolate", ["linear"], ["zoom"], 13.5, 12, 17, 15] as maplibregl.ExpressionSpecification,
  "text-pitch-alignment": "viewport" as const,
  "text-letter-spacing": 0.03,
  "text-max-angle": 30,
  "symbol-spacing": 280,
};

const couleurPiste: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "couleur"],
  "verte",
  COULEURS_PISTES.verte,
  "bleue",
  COULEURS_PISTES.bleue,
  "rouge",
  COULEURS_PISTES.rouge,
  "noire",
  COULEURS_PISTES.noire,
  "itineraire",
  COULEURS_PISTES.itineraire,
  COULEURS_PISTES.autre,
];

let toutesStations: GeoJSON.Feature[] = [];

async function chargerDonnees() {
  const attribution =
    '<a href="https://openskimap.org" target="_blank" rel="noopener">OpenSkiMap</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const vide: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  carte.addSource("pistes", { type: "geojson", data: vide, attribution });
  carte.addSource("remontees", { type: "geojson", data: vide });

  const reponse = await fetch(`${BASE}data/stations.geojson`);
  if (!reponse.ok) throw new Error(`stations.geojson : ${reponse.status}`);
  const geo = await reponse.json();
  stations = geo.features.map((f: { properties: Station }) => f.properties);
  toutesStations = geo.features;
  // Au zoom éloigné, les stations proches se regroupent en une pastille qui donne leur nombre.
  carte.addSource("stations", { type: "geojson", data: geo, cluster: true, clusterMaxZoom: 7, clusterRadius: 38 });

  // Le point de la station disparaît quand les pistes deviennent visibles.
  const masquerEnDetail: maplibregl.ExpressionSpecification = ["step", ["zoom"], 1, ZOOM_DETAIL - 1, 0];

  carte.addLayer({
    id: "pistes-surface",
    type: "fill",
    source: "pistes",
    filter: ["==", ["geometry-type"], "Polygon"],
    minzoom: ZOOM_DETAIL - 1,
    paint: { "fill-color": couleurPiste, "fill-opacity": 0.18 },
  });
  carte.addLayer({
    id: "pistes-liseré",
    type: "line",
    source: "pistes",
    filter: ["==", ["geometry-type"], "LineString"],
    minzoom: ZOOM_DETAIL - 1,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#FFFFFF", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2.5, 16, 7] },
  });
  carte.addLayer({
    id: "pistes",
    type: "line",
    source: "pistes",
    filter: ["==", ["geometry-type"], "LineString"],
    minzoom: ZOOM_DETAIL - 1,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": couleurPiste,
      "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 4],
      "line-dasharray": ["case", ["==", ["get", "couleur"], "itineraire"], ["literal", [2, 2]], ["literal", [1, 0]]],
    },
  });
  carte.addLayer({
    id: "remontees-liseré",
    type: "line",
    source: "remontees",
    minzoom: ZOOM_DETAIL - 1,
    paint: { "line-color": "#FFFFFF", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3, 16, 6] },
  });
  carte.addLayer({
    id: "remontees",
    type: "line",
    source: "remontees",
    minzoom: ZOOM_DETAIL - 1,
    paint: { "line-color": "#7A3E9D", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 2.5] },
  });
  carte.addLayer({
    id: "noms-remontees",
    type: "symbol",
    source: "remontees",
    minzoom: 13.5,
    layout: {
      "symbol-placement": "line",
      "text-field": ["coalesce", ["get", "nom"], ""],
      ...STYLE_ETIQUETTE,
    },
    paint: { "text-color": "#FFFFFF", "text-halo-color": "#7A3E9D", "text-halo-width": 2.2 },
  });
  carte.addLayer({
    id: "noms-pistes",
    type: "symbol",
    source: "pistes",
    minzoom: 14,
    filter: ["==", ["geometry-type"], "LineString"],
    layout: {
      "symbol-placement": "line",
      "text-field": ["coalesce", ["get", "nom"], ""],
      ...STYLE_ETIQUETTE,
    },
    paint: { "text-color": "#FFFFFF", "text-halo-color": couleurPiste, "text-halo-width": 2.2 },
  });
  carte.addLayer({
    id: "stations-groupe",
    type: "circle",
    source: "stations",
    filter: ["has", "point_count"],
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 13, 10, 17, 40, 24],
      "circle-color": "#FFFFFF",
      "circle-stroke-color": "#1F2A36",
      "circle-stroke-width": 2.5,
    },
  });
  carte.addLayer({
    id: "stations-groupe-nombre",
    type: "symbol",
    source: "stations",
    filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true },
    paint: { "text-color": "#1F2A36" },
  });
  // Point de la station : sa taille suit les km de pistes, du petit téléski au grand domaine.
  carte.addLayer({
    id: "stations-point",
    type: "circle",
    source: "stations",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": expressionRayon() as maplibregl.ExpressionSpecification,
      "circle-color": "#1F2A36",
      "circle-stroke-color": "#FFFFFF",
      "circle-stroke-width": 2.5,
      "circle-opacity": masquerEnDetail,
      "circle-stroke-opacity": masquerEnDetail,
    },
  });
  // Noms : les grands domaines d'abord ; les petites stations apparaissent en zoomant.
  const nomSiAuMoins = (km: number): maplibregl.ExpressionSpecification => ["case", [">=", ["get", "kmTotal"], km], ["get", "nom"], ""];
  carte.addLayer({
    id: "stations-nom",
    type: "symbol",
    source: "stations",
    filter: ["!", ["has", "point_count"]],
    layout: {
      "text-field": ["step", ["zoom"], nomSiAuMoins(60), 8, nomSiAuMoins(20), 9, nomSiAuMoins(5), 10, ["get", "nom"]],
      "symbol-sort-key": ["-", 0, ["get", "kmTotal"]],
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 8, 13, 13, 17],
      "text-radial-offset": 1.1,
      "text-anchor": "top",
      "text-max-width": 9,
    },
    paint: {
      // Inverse des noms de lieux IGN (texte sombre sur halo clair) : les stations ressortent du fond.
      "text-color": "#FFFFFF",
      "text-halo-color": "#1F2A36",
      "text-halo-width": 2.5,
    },
  });
}

// Pistes et remontées : un fichier par station, chargé quand la carte montre son domaine.
const ZOOM_CHARGEMENT = ZOOM_DETAIL - 1.5;
const domainesCharges = new Map<string, Promise<void>>();
const objetsPistes: GeoJSON.Feature[] = [];
const objetsRemontees: GeoJSON.Feature[] = [];

function chargerDomaine(s: Station): Promise<void> {
  const deja = domainesCharges.get(s.slug);
  if (deja) return deja;
  const promesse = fetch(`${BASE}data/domaines/${s.slug}.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`${s.slug} : ${r.status}`);
      return r.json();
    })
    .then((d: { pistes: GeoJSON.FeatureCollection; remontees: GeoJSON.FeatureCollection }) => {
      objetsPistes.push(...d.pistes.features);
      objetsRemontees.push(...d.remontees.features);
      (carte.getSource("pistes") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: objetsPistes });
      (carte.getSource("remontees") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: objetsRemontees });
    })
    .catch((err) => {
      console.error(err);
      domainesCharges.delete(s.slug); // nouvel essai au prochain déplacement
    });
  domainesCharges.set(s.slug, promesse);
  return promesse;
}

function chargerDomainesVisibles() {
  if (carte.getZoom() < ZOOM_CHARGEMENT) return;
  const b = carte.getBounds();
  for (const s of stationsVisibles(stations, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])) void chargerDomaine(s);
}

// Fiche station
const fiche = document.getElementById("fiche") as HTMLElement;
const ficheContenu = document.getElementById("fiche-contenu") as HTMLElement;

const nf = () => new Intl.NumberFormat(langue === "fr" ? "fr-FR" : "en-GB");

// Prévisions de neige : Open-Meteo (gratuit, sans clé), aux altitudes haute et basse du domaine.
interface Previsions {
  jours: string[];
  neigeHaut: number[];
  neigeBas: number[];
  tMin: number[];
  tMax: number[];
  temps: number[];
  vent: number[];
}
const previsions = new Map<string, { donnees: Previsions | null; lu: number }>();
const enCours = new Set<string>();

async function chargerPrevisions(s: Station) {
  if (!s.vue || enCours.has(s.slug)) return;
  enCours.add(s.slug);
  const [lon, lat] = s.vue.centre;
  const haut = s.altMax ?? 2500;
  const bas = s.altMin ?? 1500;
  const url =
    "https://api.open-meteo.com/v1/forecast?" +
    new URLSearchParams({
      latitude: `${lat},${lat}`,
      longitude: `${lon},${lon}`,
      elevation: `${haut},${bas}`,
      daily: "snowfall_sum,temperature_2m_min,temperature_2m_max,weather_code,wind_speed_10m_max",
      timezone: "Europe/Paris",
      forecast_days: "5",
    });
  let donnees: Previsions | null = null;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const [h, b] = await r.json();
    donnees = {
      jours: h.daily.time,
      neigeHaut: h.daily.snowfall_sum,
      neigeBas: b.daily.snowfall_sum,
      tMin: h.daily.temperature_2m_min,
      tMax: h.daily.temperature_2m_max,
      temps: h.daily.weather_code,
      vent: h.daily.wind_speed_10m_max,
    };
  } catch (err) {
    console.warn("Prévisions indisponibles", err);
  }
  previsions.set(s.slug, { donnees, lu: Date.now() });
  enCours.delete(s.slug);
  if (stationOuverte === s) rendreFiche(s);
}

// Tableau des prévisions, et la note qui l'explique (rangée dans « Sources et méthode »).
function rendrePrevisions(s: Station): { tableau: string; note: string } {
  if (!s.vue) return { tableau: "", note: "" };
  const t = TEXTES[langue];
  const cache = previsions.get(s.slug);
  // Les prévisions sont relues au-delà d'une heure.
  if (!cache || Date.now() - cache.lu > 3600_000) void chargerPrevisions(s);
  if (!cache) return { tableau: `<p class="sans-bulletin">${t.chargementPrevisions}</p>`, note: "" };
  const p = cache.donnees;
  if (!p) return { tableau: `<p class="sans-bulletin">${t.previsionsIndisponibles}</p>`, note: "" };

  const locale = langue === "fr" ? "fr-FR" : "en-GB";
  const jour = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
  const cm = (v: number) => {
    const c = celluleNeige(v);
    return c.fort ? `<span class="fort">${c.texte}</span>` : c.texte;
  };
  const colonnes = (f: (i: number) => string) => p.jours.map((_, i) => `<td>${f(i)}</td>`).join("");
  const icone = (i: number) => {
    const c = categorieTemps(p.temps[i]);
    return c ? `<span role="img" aria-label="${t.temps[c]}" title="${t.temps[c]}">${ICONES_TEMPS[c]}</span>` : "–";
  };
  return {
    tableau: `<table>
      <thead><tr><th scope="col">${t.previsions}</th>${p.jours
        .map((d, i) => `<th scope="col">${i === 0 ? t.aujourdhuiCourt : jour.format(new Date(d + "T00:00:00Z"))}</th>`)
        .join("")}</tr></thead>
      <tbody>
        <tr class="ciel"><th scope="row">${t.tempsLigne}</th>${colonnes(icone)}</tr>
        <tr><th scope="row">${t.neigeHaut}</th>${colonnes((i) => cm(p.neigeHaut[i]))}</tr>
        <tr><th scope="row">${t.neigeBas}</th>${colonnes((i) => cm(p.neigeBas[i]))}</tr>
        <tr class="temp"><th scope="row">${t.tempHaut}</th>${colonnes((i) => `${degres(p.tMin[i])}/${degres(p.tMax[i])}°`)}</tr>
        <tr class="temp"><th scope="row">${t.ventHaut}</th>${colonnes((i) => (p.vent[i] == null ? "–" : String(Math.round(p.vent[i]))))}</tr>
      </tbody>
    </table>`,
    note: `${t.notePrevisions(nf().format(s.altMax ?? 2500), nf().format(s.altMin ?? 1500))}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0).`,
  };
}

// Date du bulletin, et si elle est du jour (heure de Paris).
function dateReleve(b: Bulletin): { texte: string; duJour: boolean } {
  const t = TEXTES[langue];
  const releve = new Date(b.releveLe);
  const fr = langue === "fr" ? "fr-FR" : "en-GB";
  const jour = (x: Date) => x.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  const duJour = jour(releve) === jour(new Date());
  return {
    duJour,
    texte: duJour
      ? `${t.releveAujourdhui} ${releve.toLocaleTimeString(fr, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}`
      : `${t.releveLe} ${releve.toLocaleDateString(fr, { day: "numeric", month: "long", timeZone: "Europe/Paris" })}`,
  };
}

// Fiche station, dans l'ordre des questions d'un skieur : ouvertures, neige, prix, puis détails repliés.
let ficheRendue: string | null = null;

function rendreFiche(s: Station) {
  const t = TEXTES[langue];
  // Un nouveau rendu de la même station garde ouvertes les rubriques dépliées.
  const deplies = new Set(
    ficheRendue === s.slug ? [...ficheContenu.querySelectorAll<HTMLDetailsElement>("details[open]")].map((d) => d.id) : []
  );
  ficheRendue = s.slug;
  const rubrique = (id: string, titre: string, contenu: string) =>
    contenu ? `<details id="${id}"${deplies.has(id) ? " open" : ""}><summary>${titre}</summary>${contenu}</details>` : "";

  const d = direct?.[s.slug];
  const b = d?.bulletin ?? null;
  const cp = comptagePistes(s, d);
  const cr = comptageRemontees(s, d);
  const prev = rendrePrevisions(s);
  const prix = rendrePrix(s);

  const denivele = s.altMin != null && s.altMax != null ? `<span>${nf().format(s.altMin)} – ${nf().format(s.altMax)} m</span>` : "";
  const km = cp.km ? `<span>${nf().format(cp.km)} ${t.kmDePistes}</span>` : "";

  const types = ORDRE_FAMILLES.filter((f) => s.remontees[f])
    .map((f) => {
      const n = s.remontees[f];
      const [sing, plur] = t.familles[f];
      return `<li><span class="valeur">${n}</span> ${n > 1 ? plur : sing}</li>`;
    })
    .join("");

  const sourceBulletin = s.pays === "CH" ? "liftradar.eu" : "skiradar.fr";
  const notePistes = {
    station: t.noteStation,
    tableau: t.noteOfficiel,
    bulletin: t.noteBulletin(sourceBulletin),
    osm: cp.total ? t.noteEstimation : t.noteSansNombre,
    aucun: "",
  }[cp.source];
  const notes = [
    b ? `${t.source} ${lienBulletin(s, b)}, ${dateReleve(b).texte}.` : "",
    notePistes,
    cp.km && cp.kmOsm ? t.noteDonnees : "",
    cr.source === "station" ? t.noteRemonteesStation(s.nbRemontees, s.pays === "CH" ? "liftradar.eu" : "skiradar.fr") : t.noteRemonteesOsm,
    prev.note,
    prix.note,
  ].filter(Boolean);

  ficheContenu.innerHTML = `
    <h2 class="nom">${echapper(s.nom)}</h2>
    <p class="altitude">${[denivele, km].filter(Boolean).join(" · ")}</p>
    ${s.relie ? `<p class="relie">${echapper(t.relieA(s.relie.nom, d?.chiffres?.km ? 0 : s.relie.km))}</p>` : ""}
    <div class="actions">
      ${s.vue ? `<button type="button" class="bouton-survol" data-survol="${s.slug}">${survol !== null ? t.arreterSurvol : t.survolCourt}</button>` : ""}
      ${lienSur(s.site) ? `<a class="lien-site" href="${encodeURI(lienSur(s.site)!)}" target="_blank" rel="noopener">${t.site}</a>` : ""}
    </div>
    ${rendreOuvertures(cp, cr, b)}
    ${rendreNeige(b, prev.tableau)}
    ${prix.section}
    ${rubrique("d-remontees", t.typesRemontees, types ? `<ul class="remontees">${types}</ul>` : "")}
    ${rubrique("d-sources", t.sourcesMethode, notes.map((n) => `<p class="note">${n}</p>`).join(""))}`;
}

function lienBulletin(s: Station, b: Bulletin): string {
  // Suisse : LiftRadar (CC BY 4.0), qui reprend infosnow.ch et les stations de mesure du SLF.
  return b.source === "liftradar"
    ? `<a href="https://liftradar.eu/" target="_blank" rel="noopener">liftradar.eu</a> (<a href="https://infosnow.ch/" target="_blank" rel="noopener">infosnow.ch</a>, SLF), CC BY 4.0`
    : `<a href="${encodeURI(lienSur(direct?.[s.slug]?.fiche) ?? "https://skiradar.fr")}" target="_blank" rel="noopener">skiradar.fr</a>`;
}

// Pistes (total, puis par couleur) et remontées : ouvertes sur total avec un bulletin, total seul sinon.
function rendreOuvertures(cp: Comptage, cr: ReturnType<typeof comptageRemontees>, b: Bulletin | null): string {
  const t = TEXTES[langue];
  const pistes = pistesOuvertes(cp.ouvertes, b?.pistesOuvertes ?? null);
  const avecOuvertures = pistes != null || cr.ouvertes != null;
  const releve = b && avecOuvertures ? dateReleve(b) : null;
  const titre = !releve ? t.pistesEtRemontees : releve.duJour ? t.ouverturesJour : t.ouverturesDernieres;

  const ligne = (libelle: string, ouvertes: number | null, total: number, estime = false) =>
    `<p class="compte-ligne"><span>${libelle}${estime ? ` <span class="estime">(${t.estimation})</span>` : ""}</span><span>${
      ouvertes == null
        ? `<span class="valeur">${estime ? "≈ " : ""}${nf().format(total)}</span>`
        : `<span class="valeur">${ouvertes}</span><span class="sur"> / ${estime ? "≈ " : ""}${nf().format(total)}</span>`
    }</span></p>`;
  const jauge = (ouvertes: number | null, total: number, classe = "") => {
    const part = partOuverte(ouvertes, total);
    return part == null ? "" : `<span class="jauge ${classe}"><span style="width:${part}%"></span></span>`;
  };

  // Bande par couleur, proportionnelle au nombre de pistes ; part ouverte foncée, reste clair.
  const couleurs = COULEURS.filter((c) => (cp.parCouleur[c] ?? 0) > 0);
  const bande = couleurs
    .map((c) => {
      const part = partOuverte(cp.ouvertes?.[c] ?? null, cp.parCouleur[c]);
      return part == null
        ? `<span class="segment" style="flex:${cp.parCouleur[c]};--c:${COULEURS_PISTES[c]}"></span>`
        : `<span class="segment jauge-couleur" style="flex:${cp.parCouleur[c]};--c:${COULEURS_PISTES[c]}"><span class="rempli" style="width:${part}%"></span></span>`;
    })
    .join("");
  // Colonnes de largeur égale : les valeurs restent lisibles même pour une seule piste noire.
  const valeurs = couleurs
    .map(
      (c) => `<li><span class="chiffre"><span class="pastille" style="background:${COULEURS_PISTES[c]}"></span><span class="valeur">${
        cp.ouvertes?.[c] != null ? `${cp.ouvertes[c]}/` : ""
      }${nf().format(cp.parCouleur[c]!)}</span></span><span class="libelle">${t.couleurs[c]}</span></li>`
    )
    .join("");

  const blocPistes =
    cp.source === "aucun"
      ? `<p class="sans-bulletin">${t.nonBalise}</p>`
      : cp.total == null
        ? `<p class="compte-ligne"><span>${t.pistes}</span><span class="estime">${t.pistesInconnues}</span></p>`
        : `${ligne(t.pistes, pistes, cp.total, cp.source === "osm")}
      ${couleurs.length ? `<div class="bande" aria-hidden="true">${bande}</div><ul class="repartition">${valeurs}</ul>` : jauge(pistes, cp.total)}`;

  return `<section aria-labelledby="t-ouvertures">
    <div class="entete-section"><h3 id="t-ouvertures">${titre}</h3>${releve ? `<span class="releve">${releve.texte}</span>` : ""}</div>
    ${blocPistes}
    ${cr.total ? ligne(t.remonteesCourt, cr.ouvertes, cr.total) + jauge(cr.ouvertes, cr.total, "jauge-remontees") : ""}
    ${avecOuvertures ? "" : `<p class="sans-ouvertures">${direct ? t.pasDeBulletin : t.bulletinIndisponible}</p>`}
  </section>`;
}

// Neige au sol (bulletin) et prévisions.
function rendreNeige(b: Bulletin | null, tableau: string): string {
  const t = TEXTES[langue];
  const auSol = b && (b.neigeBasCm != null || b.neigeHautCm != null);
  if (!auSol && !tableau) return "";
  const hauteur = (v: number | null, libelle: string) =>
    v == null ? "" : `<div><p class="valeur">${v} cm</p><p class="libelle">${libelle}</p></div>`;
  const chute = b?.derniereChute
    ? `<p class="chute">${t.derniereChute} ${new Date(b.derniereChute).toLocaleDateString(langue === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long" })}</p>`
    : "";
  // Hauteurs relevées sans ouvertures (nivomètre Météo-France) : la date n'est pas affichée plus haut.
  const sansOuvertures = b && b.pistesOuvertes == null && b.remonteesOuvertes == null;
  return `<section class="neige previsions" aria-labelledby="t-neige">
    <div class="entete-section"><h3 id="t-neige">${t.neige}</h3>${auSol && sansOuvertures ? `<span class="releve">${dateReleve(b).texte}</span>` : ""}</div>
    ${auSol ? `<div class="hauteurs">${hauteur(b.neigeHautCm, t.enHaut)}${hauteur(b.neigeBasCm, t.enBas)}</div>${chute}` : ""}
    ${tableau}
  </section>`;
}

function rendrePrix(s: Station): { section: string; note: string } {
  const t = TEXTES[langue];
  const euros = (v: number | null) => formaterPrix(v, langue, s.pays === "CH" ? "CHF" : "EUR");
  const p = s.prix;
  const forfait = direct?.[s.slug]?.forfait ?? null;
  const pa = prixAffiches(p, forfait);
  if (!pa) return { section: "", note: "" };
  const casePrix = (libelle: string, v: number | null, principal = false) =>
    v == null ? "" : `<div${principal ? ' class="principal"' : ""}><dt>${libelle}</dt><dd>${euros(v)}</dd></div>`;
  const lien = lienSur(p ? p.source : forfait?.source);
  // Une saison passée ou inconnue reste signalée à côté du titre ; celle du tableau annuel est la saison en cours.
  const saison = p ? "" : forfait?.saisonForfait ?? t.saisonInconnue;
  const autres = p
    ? [
        p.enfant_journee != null ? `${t.enfant} (${echapper(ages(p.enfant_ages ?? "", langue))}) : ${euros(p.enfant_journee)}` : "",
        p.senior_journee != null ? `${t.senior} (${echapper(ages(p.senior_ages ?? "", langue))}) : ${euros(p.senior_journee)}` : "",
        p.gratuit ? `${t.gratuitPour} ${echapper(ages(p.gratuit, langue))}` : "",
      ]
        .filter(Boolean)
        .join("<br>")
    : pa.enfant != null
      ? `${t.enfant} : ${euros(pa.enfant)}`
      : "";
  return {
    section: `<section aria-labelledby="t-prix">
      <div class="entete-section"><h3 id="t-prix">${t.forfaitAdulte}${saison ? ` <span class="estime">${echapper(saison)}</span>` : ""}</h3>${
        lien ? `<a class="releve" href="${encodeURI(lien)}" target="_blank" rel="noopener">${t.voirTarifs}</a>` : ""
      }</div>
      <dl class="prix">
        ${casePrix(t.demiJournee, pa.demiJournee)}
        ${casePrix(t.journee, pa.journee, true)}
        ${casePrix(t.sixJours, pa.sixJours)}
        ${casePrix(t.saison, pa.saison)}
      </dl>
      ${autres ? `<p class="prix-autres">${autres}</p>` : ""}
      ${
        // Remarque du tableau annuel (tarif dynamique, conditions), saisie en français.
        p?.remarque && langue === "fr" ? `<p class="note">${echapper(p.remarque)}</p>` : ""
      }
    </section>`,
    note: p ? t.notePrix : echapper(t.notePrixSkiradar(forfait?.nom ?? null, forfait?.origine ?? null, forfait?.saisonForfait ?? null)),
  };
}

// Marge de la carte occupée par la fiche (à gauche sur ordinateur, en bas sur téléphone).
function margeFiche(): maplibregl.PaddingOptions {
  return window.matchMedia("(min-width: 760px)").matches
    ? { left: 380, top: 0, right: 0, bottom: 0 }
    : { bottom: window.innerHeight * (fiche.classList.contains("en-survol") ? 0.3 : 0.45), top: 0, left: 0, right: 0 };
}

function ouvrirFiche(s: Station, voler = true) {
  arreterSurvol();
  stationOuverte = s;
  void chargerDomaine(s);
  rendreFiche(s);
  fiche.hidden = false;
  if (voler && s.vue) {
    carte.flyTo({
      center: s.vue.centre,
      zoom: mode3D ? 12.6 : 12.4,
      pitch: mode3D ? INCLINAISON_3D : 0,
      bearing: mode3D ? s.vue.cap : 0,
      padding: margeFiche(),
      duration: 1600,
      essential: true,
    });
  }
}

function fermerFiche() {
  arreterSurvol();
  fiche.hidden = true;
  stationOuverte = null;
}

// Vue 3D : relief, ciel et carte inclinée, comme la visualisation d'un parcours sur Strava.
const INCLINAISON_3D = 62;
const mouvementReduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let mode3D = false;
let fondPhoto = false;

function definirFond(photo: boolean) {
  fondPhoto = photo;
  carte.setLayoutProperty("photo", "visibility", photo ? "visible" : "none");
  carte.setLayoutProperty("plan", "visibility", photo ? "none" : "visible");
  document.getElementById("bouton-photo")!.setAttribute("aria-pressed", String(photo));
}

function definir3D(actif: boolean) {
  mode3D = actif;
  document.getElementById("bouton-3d")!.setAttribute("aria-pressed", String(actif));
  afficherGestes(actif);
  if (actif) {
    carte.setTerrain({ source: "relief", exaggeration: 1.2 });
    carte.setSky({
      "sky-color": "#9cc3e4",
      "horizon-color": "#e8f0f6",
      "fog-color": "#f6f9fb",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.7,
      "fog-ground-blend": 0.5,
    });
    if (!fondPhoto) definirFond(true); // la photo aérienne rend le relief lisible
    carte.easeTo({
      pitch: INCLINAISON_3D,
      bearing: stationOuverte?.vue?.cap ?? carte.getBearing(),
      zoom: Math.max(carte.getZoom(), 11.5),
      padding: stationOuverte ? margeFiche() : undefined,
      duration: mouvementReduit ? 0 : 1200,
    });
  } else {
    arreterSurvol();
    carte.setTerrain(null);
    carte.easeTo({ pitch: 0, bearing: 0, duration: mouvementReduit ? 0 : 800 });
  }
  if (stationOuverte) rendreFiche(stationOuverte);
}

// Légende des gestes : à la souris ou au doigt selon l'appareil. Ouverte par le bouton « ? » ou au passage en 3D.
const auDoigt = window.matchMedia("(pointer: coarse)").matches;
const gestes = document.getElementById("gestes")!;

function rendreGestes() {
  const t = TEXTES[langue];
  document.getElementById("t-gestes")!.textContent = t.gestesTitre;
  document.getElementById("lien-confidentialite")!.textContent = t.confidentialite;
  boutonGestes.setAttribute("aria-label", t.gestesTitre);
  boutonGestes.setAttribute("title", t.gestesTitre);
  document.getElementById("fermer-gestes")!.setAttribute("aria-label", t.fermer);
  document.getElementById("gestes-liste")!.innerHTML = (auDoigt ? t.gestesDoigts : t.gestesSouris)
    .map(([action, geste]) => `<div><dt>${action}</dt><dd>${geste}</dd></div>`)
    .join("");
}

function afficherGestes(visible: boolean) {
  if (visible) afficherCouches(false);
  gestes.hidden = !visible;
  boutonGestes.setAttribute("aria-expanded", String(visible));
}
const boutonGestes = document.getElementById("bouton-gestes")!;

// Survol : la caméra fait le tour du domaine en 40 s. Tout geste sur la carte l'arrête.
let survol: number | null = null;
let jetonSurvol = 0; // invalide un survol demandé puis interrompu pendant le vol d'approche

function survoler(s: Station) {
  if (!s.vue) return;
  if (!mode3D) definir3D(true);
  arreterSurvol();
  // Sur téléphone, la fiche se réduit pour laisser voir le domaine.
  fiche.classList.add("en-survol");
  fiche.scrollTop = 0;
  const jeton = ++jetonSurvol;
  carte.flyTo({
    center: s.vue.centre,
    zoom: 12.8,
    pitch: INCLINAISON_3D,
    bearing: s.vue.cap,
    padding: margeFiche(),
    duration: mouvementReduit ? 0 : 1500,
    essential: true,
  });
  if (mouvementReduit) return;
  carte.once("moveend", () => {
    if (jeton !== jetonSurvol) return;
    const debut = performance.now();
    const cap0 = carte.getBearing();
    const tourner = (t: number) => {
      const fraction = (t - debut) / 40000;
      if (fraction >= 1) return arreterSurvol();
      carte.setBearing(cap0 + 360 * fraction);
      survol = requestAnimationFrame(tourner);
    };
    survol = requestAnimationFrame(tourner);
    rendreFiche(s);
  });
  rendreFiche(s);
}

function arreterSurvol() {
  jetonSurvol++;
  fiche.classList.remove("en-survol");
  if (survol === null) return;
  cancelAnimationFrame(survol);
  survol = null;
  if (stationOuverte) rendreFiche(stationOuverte);
}

for (const evt of ["mousedown", "touchstart", "wheel"] as const) {
  carte.getCanvasContainer().addEventListener(evt, arreterSurvol, { passive: true });
}

// Recherche de station par nom
const boutonRecherche = document.getElementById("bouton-recherche")!;
const panneauRecherche = document.getElementById("recherche")!;
const champRecherche = document.getElementById("champ-recherche") as HTMLInputElement;
const resultatsRecherche = document.getElementById("resultats-recherche")!;
let trouvees: Station[] = [];

function rendreRecherche() {
  trouvees = rechercherStations(stations, champRecherche.value);
  const t = TEXTES[langue];
  resultatsRecherche.innerHTML =
    champRecherche.value.trim().length < 2
      ? ""
      : trouvees.length
        ? trouvees
            .map((s, i) => `<li><button type="button" data-indice="${i}">${echapper(s.nom)}<span>${s.kmTotal ? `${nf().format(s.kmTotal)} km` : ""}</span></button></li>`)
            .join("")
        : `<li class="vide">${t.aucuneStation}</li>`;
}

function afficherRecherche(visible: boolean) {
  if (visible) afficherCouches(false);
  panneauRecherche.hidden = !visible;
  boutonRecherche.setAttribute("aria-expanded", String(visible));
  if (visible) {
    rendreRecherche();
    champRecherche.focus();
  }
}

function choisirStation(s: Station | undefined) {
  if (!s) return;
  afficherRecherche(false);
  champRecherche.value = "";
  champRecherche.blur();
  ouvrirFiche(s);
}

boutonRecherche.addEventListener("click", () => afficherRecherche(panneauRecherche.hidden === true));
champRecherche.addEventListener("input", rendreRecherche);
champRecherche.addEventListener("keydown", (e) => {
  if (e.key === "Enter") choisirStation(trouvees[0]);
  if (e.key === "Escape") afficherRecherche(false);
});
resultatsRecherche.addEventListener("click", (e) => {
  const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-indice]");
  if (bouton) choisirStation(trouvees[Number(bouton.dataset.indice)]);
});

// Couches et filtres : pentes de plus de 30°, stations selon leur altitude et leurs km de pistes.
const panneauCouches = document.getElementById("couches")!;
const boutonCouches = document.getElementById("bouton-couches")!;
const casePentes = document.getElementById("case-pentes") as HTMLInputElement;
const filtreAltitude = document.getElementById("filtre-altitude") as HTMLInputElement;
const filtreKm = document.getElementById("filtre-km") as HTMLInputElement;

const filtresChoisis = () => ({ altMin: Number(filtreAltitude.value), kmMin: Number(filtreKm.value) });

function rendreCouches() {
  const t = TEXTES[langue];
  const texte = (id: string, v: string) => (document.getElementById(id)!.textContent = v);
  texte("t-couches", t.couches);
  texte("t-pentes", t.pentes);
  texte("t-filtres", t.filtresTitre);
  texte("t-filtre-altitude", t.filtreAltitude);
  texte("t-filtre-km", t.filtreKm);
  texte("reinitialiser-filtres", t.reinitialiser);
  boutonCouches.setAttribute("aria-label", t.couches);
  boutonCouches.setAttribute("title", t.couches);
  document.getElementById("fermer-couches")!.setAttribute("aria-label", t.fermer);

  const { altMin, kmMin } = filtresChoisis();
  texte("valeur-altitude", `${nf().format(altMin)} m`);
  texte("valeur-km", `${nf().format(kmMin)} km`);
  texte("filtre-nombre", stations.length ? t.filtreNombre(filtrerStations(stations, filtresChoisis()).length, stations.length) : "");

  const detail = document.getElementById("pentes-detail")!;
  detail.hidden = !casePentes.checked;
  const lien = (url: string, nom: string) => `<a href="${url}" target="_blank" rel="noopener">${nom}</a>`;
  detail.innerHTML = `<ul class="legende">
      <li style="--c:#f0e64b">30–35°</li><li style="--c:#e8792f">35–40°</li><li style="--c:#d6285e">40–45°</li>
      <li style="--c:#c58bb7">45° +</li><li style="--c:#4d4d4d">50° + (${t.pentesSuisse})</li>
    </ul>
    <p class="note">${t.pentesAvertissement}
      ${lien("https://meteofrance.com/meteo-montagne", t.bulletinFrance)} ·
      ${lien("https://www.slf.ch/fr/bulletin-davalanches-et-situation-nivologique/", t.bulletinSuisse)}</p>`;

  // Le bouton reste enfoncé tant qu'une couche ou un filtre modifie la carte.
  boutonCouches.setAttribute("aria-pressed", String(casePentes.checked || altMin > 0 || kmMin > 0));
}

function appliquerFiltres() {
  const source = carte.getSource("stations") as maplibregl.GeoJSONSource | undefined;
  // La source est refaite, et non filtrée à l'affichage, pour que les pastilles comptent juste.
  const gardees = new Set(filtrerStations(stations, filtresChoisis()).map((s) => s.id));
  source?.setData({
    type: "FeatureCollection",
    features: toutesStations.filter((f) => gardees.has((f.properties as Station).id)),
  });
  rendreCouches();
}

function appliquerPentes() {
  // Carte pas encore prête : le choix est appliqué à la fin du chargement.
  if (carte.getLayer("pentes-france"))
    for (const id of ["pentes-france", "pentes-suisse"]) carte.setLayoutProperty(id, "visibility", casePentes.checked ? "visible" : "none");
  rendreCouches();
}

function afficherCouches(visible: boolean) {
  panneauCouches.hidden = !visible;
  boutonCouches.setAttribute("aria-expanded", String(visible));
  if (visible) {
    afficherGestes(false);
    afficherRecherche(false);
    rendreCouches();
  }
}

boutonCouches.addEventListener("click", () => afficherCouches(panneauCouches.hidden === true));
document.getElementById("fermer-couches")!.addEventListener("click", () => afficherCouches(false));
casePentes.addEventListener("change", appliquerPentes);
filtreAltitude.addEventListener("input", appliquerFiltres);
filtreKm.addEventListener("input", appliquerFiltres);
document.getElementById("reinitialiser-filtres")!.addEventListener("click", () => {
  filtreAltitude.value = filtreKm.value = "0";
  appliquerFiltres();
});

function appliquerLangue() {
  const t = TEXTES[langue];
  document.documentElement.lang = langue;
  const bouton = document.getElementById("langue") as HTMLButtonElement;
  bouton.textContent = t.autreLangue;
  bouton.setAttribute("aria-label", t.autreLangueNom);
  document.getElementById("bouton-3d")!.setAttribute("title", t.titre3D);
  const photo = document.getElementById("bouton-photo")!;
  photo.textContent = t.photo;
  photo.setAttribute("title", t.titrePhoto);
  document.getElementById("fermer")!.setAttribute("aria-label", t.fermer);
  document.getElementById("carte")!.setAttribute("aria-label", t.carte);
  document.getElementById("bouton-recherche")!.setAttribute("aria-label", t.rechercher);
  champRecherche.placeholder = t.rechercher;
  champRecherche.setAttribute("aria-label", t.rechercher);
  if (!panneauRecherche.hidden) rendreRecherche();
  rendreGestes();
  rendreCouches();
  if (!panneauPosition.hidden) rendrePosition();
  rendreBandeau();
  document.getElementById("masquer-bandeau")!.setAttribute("aria-label", t.masquerBandeau);
  if (stationOuverte) rendreFiche(stationOuverte);
}

document.getElementById("langue")!.addEventListener("click", () => {
  langue = langue === "fr" ? "en" : "fr";
  memoriserLangue(langue);
  appliquerLangue();
});
document.getElementById("fermer")!.addEventListener("click", fermerFiche);
document.getElementById("fermer-gestes")!.addEventListener("click", () => {
  afficherGestes(false);
});
boutonGestes.addEventListener("click", () => {
  afficherGestes(!!gestes.hidden);
});
document.getElementById("bouton-3d")!.addEventListener("click", () => definir3D(!mode3D));
document.getElementById("bouton-photo")!.addEventListener("click", () => definirFond(!fondPhoto));
ficheContenu.addEventListener("click", (e) => {
  const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-survol]");
  if (!bouton || !stationOuverte) return;
  if (survol !== null) arreterSurvol();
  else survoler(stationOuverte);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") fermerFiche();
});

carte.on("load", async () => {
  try {
    await chargerDonnees();
    appliquerPentes();
    appliquerFiltres();
    void chargerDirect();
  } catch (err) {
    console.error(err);
    ficheContenu.innerHTML = `<p class="erreur">${TEXTES[langue].erreurDonnees}</p>`;
    fiche.hidden = false;
    return;
  }

  // Vue initiale : les massifs, quel que soit l'écran (sans les pistes isolées de plaine, comme les halles de neige).
  const bornes = new maplibregl.LngLatBounds();
  stations.forEach((s) => s.vue && s.kmTotal >= 5 && bornes.extend(s.vue.centre));
  carte.fitBounds(bornes, { padding: { top: 90, bottom: 80, left: 50, right: 50 }, maxZoom: 11, duration: 0 });

  // Zone de clic plus large au doigt qu'à la souris.
  const tolerance = window.matchMedia("(pointer: coarse)").matches ? 14 : 6;
  const cliquables = ["stations-groupe", "stations-point", "stations-nom", "pistes", "remontees", "pistes-surface"];
  carte.on("moveend", chargerDomainesVisibles);
  chargerDomainesVisibles();
  carte.on("click", (e: MapMouseEvent) => {
    const touches: MapGeoJSONFeature[] = carte.queryRenderedFeatures(
      [
        [e.point.x - tolerance, e.point.y - tolerance],
        [e.point.x + tolerance, e.point.y + tolerance],
      ],
      { layers: cliquables }
    );
    const f = touches[0];
    if (!f) return;
    if (f.layer.id === "stations-groupe") {
      // Pastille de plusieurs stations : zoom jusqu'à les séparer.
      const source = carte.getSource("stations") as maplibregl.GeoJSONSource;
      void source.getClusterExpansionZoom(f.properties.cluster_id).then((zoom) =>
        carte.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.3 })
      );
      return;
    }
    const id = f.layer.id.startsWith("stations") ? f.properties.id : f.properties.domaine;
    const s = stations.find((x) => x.id === id);
    if (s) ouvrirFiche(s, f.layer.id.startsWith("stations"));
  });
  for (const couche of cliquables) {
    carte.on("mouseenter", couche, () => (carte.getCanvas().style.cursor = "pointer"));
    carte.on("mouseleave", couche, () => (carte.getCanvas().style.cursor = ""));
  }
});

// Bandeau en bas de la carte : altitude, vitesse et record du jour, tant que le GPS envoie des mesures.
// Masquable par sa croix ou par la case du panneau « Ma position » ; le choix est mémorisé.
const bandeau = document.getElementById("bandeau-gps")!;
let derniereReception = 0;
let bandeauMasque = (() => {
  try {
    return localStorage.getItem("bandeauGps") === "masque";
  } catch {
    return false;
  }
})();

function rendreBandeau() {
  const actif = derniereMesure != null && Date.now() - derniereReception < 30_000;
  bandeau.hidden = bandeauMasque || !actif;
  if (bandeau.hidden) return;
  const maxJour = record && record.jour === jourParis() ? record.max : null;
  document.getElementById("bandeau-mesures")!.innerHTML = mesuresBandeau(
    { altitude: derniereMesure!.altitude, vitesse: vitesseActuelle, max: maxJour },
    langue
  )
    .map((m) => `<div><dt>${m.libelle}</dt><dd>${m.valeur}</dd></div>`)
    .join("");
}

function definirBandeauMasque(masque: boolean) {
  bandeauMasque = masque;
  try {
    localStorage.setItem("bandeauGps", masque ? "masque" : "visible");
  } catch {
    // stockage bloqué : le choix vaut pour la session
  }
  rendreBandeau();
  if (!panneauPosition.hidden) rendrePosition();
}

document.getElementById("masquer-bandeau")!.addEventListener("click", () => definirBandeauMasque(true));
// Le GPS coupé n'envoie plus rien : le bandeau disparaît après 30 s sans mesure.
setInterval(rendreBandeau, 10_000);

// Panneau « Ma position » : coordonnées, altitude GPS, vitesse et record du jour, alerte des secours.
const panneauPosition = document.getElementById("position")!;
const contenuPosition = document.getElementById("position-contenu")!;
let dernierPoint: Point | null = null;
let derniereMesure: { lat: number; lon: number; altitude: number | null; precision: number; t: number } | null = null;
let vitesseActuelle: number | null = null;
let erreurPosition = false;
let panneauFerme = false;
const jourParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }); // AAAA-MM-JJ
let record: RecordJour | null = (() => {
  try {
    return JSON.parse(localStorage.getItem("recordVitesse") ?? "null");
  } catch {
    return null;
  }
})();

function rendrePosition() {
  const t = TEXTES[langue];
  document.getElementById("t-position")!.textContent = t.maPosition;
  document.getElementById("fermer-position")!.setAttribute("aria-label", t.fermer);
  const m = derniereMesure;
  const kmh = (v: number | null) => (v == null ? "–" : `${Math.round(v)} km/h`);
  const maxJour = record && record.jour === jourParis() ? record.max : null;
  const texte = m ? texteAlerte(m, langue) : "";
  contenuPosition.innerHTML = `
    ${erreurPosition ? `<p class="sans-bulletin">${t.positionRefusee}</p>` : ""}
    ${!m && !erreurPosition ? `<p class="sans-bulletin">${t.positionRecherche}</p>` : ""}
    ${
      m
        ? `<dl class="mesures">
        <div class="large"><dt>${t.coordonnees}</dt><dd>${m.lat.toFixed(5)}, ${m.lon.toFixed(5)} <span class="precision">±${Math.round(m.precision)} m</span></dd></div>
        <div><dt>${t.altitudeGps}</dt><dd>${m.altitude != null ? `${nf().format(Math.round(m.altitude))} m` : "–"}</dd></div>
        <div><dt>${t.vitesse}</dt><dd>${kmh(vitesseActuelle)}</dd></div>
        <div><dt>${t.vitesseMaxJour}</dt><dd>${kmh(maxJour)}</dd></div>
      </dl>
      <div class="actions-secours">
        <button type="button" class="bouton-copier" data-copier>${t.copierPosition}</button>
        <a class="bouton-appel" href="tel:112">${t.appeler112}</a>
        <a class="bouton-sms" href="${lienSms("114", texte)}">${t.sms114}</a>
      </div>
      <label class="choix-bandeau"><input type="checkbox" data-bandeau ${bandeauMasque ? "" : "checked"} /> ${t.afficherBandeau}</label>
      <p class="note">${t.noteSecours}</p>`
        : ""
    }`;
}

geoloc.on("trackuserlocationstart", () => {
  panneauFerme = false;
  erreurPosition = false;
  panneauPosition.hidden = false;
  afficherGestes(false);
  rendrePosition();
});
geoloc.on("geolocate", (e) => {
  const c = e.coords;
  const point: Point = { lat: c.latitude, lon: c.longitude, t: e.timestamp, precision: c.accuracy, vitesse: c.speed };
  vitesseActuelle = vitesseKmh(dernierPoint, point);
  if (point.precision <= 25) dernierPoint = point;
  derniereMesure = { lat: c.latitude, lon: c.longitude, altitude: c.altitude, precision: c.accuracy, t: e.timestamp };
  record = majRecord(record, vitesseActuelle, jourParis());
  if (record) {
    try {
      localStorage.setItem("recordVitesse", JSON.stringify(record));
    } catch {
      // stockage bloqué : le record vaut pour la session seulement
    }
  }
  derniereReception = Date.now();
  erreurPosition = false;
  if (!panneauFerme) panneauPosition.hidden = false;
  rendrePosition();
  rendreBandeau();
});
geoloc.on("error", () => {
  erreurPosition = true;
  panneauPosition.hidden = false;
  rendrePosition();
});
document.getElementById("fermer-position")!.addEventListener("click", () => {
  panneauFerme = true;
  panneauPosition.hidden = true;
});
contenuPosition.addEventListener("change", (e) => {
  const caseBandeau = (e.target as HTMLElement).closest<HTMLInputElement>("[data-bandeau]");
  if (caseBandeau) definirBandeauMasque(!caseBandeau.checked);
});
contenuPosition.addEventListener("click", async (e) => {
  const bouton = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-copier]");
  if (!bouton || !derniereMesure) return;
  const t = TEXTES[langue];
  try {
    await navigator.clipboard.writeText(texteAlerte(derniereMesure, langue));
    bouton.textContent = t.positionCopiee;
  } catch {
    bouton.textContent = t.copieImpossible;
  }
  setTimeout(rendrePosition, 2500);
});

appliquerLangue();

// Version installable : le service worker n'est actif que sur le site publié, pas pendant le développement.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("sw.js"));
}
