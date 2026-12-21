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
  stationsVisibles,
  type Couleur,
  type Direct,
  type Officiel,
} from "./logique";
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
      // Relief : modèle numérique de terrain libre (Terrain Tiles, AWS Open Data), encodage « terrarium ».
      relief: {
        type: "raster-dem",
        tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 15,
        attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>',
      },
    },
    layers: [
      { id: "plan", type: "raster", source: "plan", paint: { "raster-saturation": -0.35 } },
      { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } },
    ],
  },
});
carte.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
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
      daily: "snowfall_sum,temperature_2m_min,temperature_2m_max",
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
    };
  } catch (err) {
    console.warn("Prévisions indisponibles", err);
  }
  previsions.set(s.slug, { donnees, lu: Date.now() });
  enCours.delete(s.slug);
  if (stationOuverte === s) rendreFiche(s);
}

function rendrePrevisions(s: Station): string {
  if (!s.vue) return "";
  const t = TEXTES[langue];
  const cache = previsions.get(s.slug);
  // Les prévisions sont relues au-delà d'une heure.
  if (!cache || Date.now() - cache.lu > 3600_000) void chargerPrevisions(s);
  const entete = `<section class="previsions" aria-labelledby="t-prev"><h3 id="t-prev">${t.previsions}</h3>`;
  if (!cache) return `${entete}<p class="sans-bulletin">${t.chargementPrevisions}</p></section>`;
  const p = cache.donnees;
  if (!p) return `${entete}<p class="sans-bulletin">${t.previsionsIndisponibles}</p></section>`;

  const locale = langue === "fr" ? "fr-FR" : "en-GB";
  const jour = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: "UTC" });
  const cm = (v: number) => {
    const c = celluleNeige(v);
    return c.fort ? `<span class="fort">${c.texte}</span>` : c.texte;
  };
  const deg = degres;
  const colonnes = (f: (i: number) => string) => p.jours.map((_, i) => `<td>${f(i)}</td>`).join("");
  return `${entete}
    <table>
      <thead><tr><td></td>${p.jours
        .map((d, i) => `<th scope="col">${i === 0 ? t.aujourdhuiCourt : jour.format(new Date(d + "T00:00:00Z"))}</th>`)
        .join("")}</tr></thead>
      <tbody>
        <tr><th scope="row">${t.neigeHaut}</th>${colonnes((i) => cm(p.neigeHaut[i]))}</tr>
        <tr><th scope="row">${t.neigeBas}</th>${colonnes((i) => cm(p.neigeBas[i]))}</tr>
        <tr class="temp"><th scope="row">${t.tempHaut}</th>${colonnes((i) => `${deg(p.tMin[i])}/${deg(p.tMax[i])}°`)}</tr>
      </tbody>
    </table>
    <p class="note">${t.notePrevisions(nf().format(s.altMax ?? 2500), nf().format(s.altMin ?? 1500))}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0).</p>
  </section>`;
}

function rendreFiche(s: Station) {
  const t = TEXTES[langue];
  const couleurs = ["verte", "bleue", "rouge", "noire"] as const;
  const cp = comptagePistes(s, direct?.[s.slug]);
  const cr = comptageRemontees(s, direct?.[s.slug]);
  const parCouleur = cp.parCouleur;

  // Segment de la bande : jauge de la couleur (part ouverte foncée, reste clair) quand le bulletin donne les ouvertures.
  const segment = (c: Couleur) => {
    const part = partOuverte(cp.ouvertes?.[c] ?? null, parCouleur[c]);
    return part == null
      ? `<span class="segment" style="--c:${COULEURS_PISTES[c]}"></span>`
      : `<span class="segment jauge-couleur" style="--c:${COULEURS_PISTES[c]}"><span class="rempli" style="width:${part}%"></span></span>`;
  };

  // Une colonne par couleur : le segment de la bande et, juste dessous, sa valeur.
  // Largeur proportionnelle au nombre de pistes, avec un minimum lisible.
  const repartition = couleurs
    .filter((c) => (parCouleur[c] ?? 0) > 0)
    .map(
      (c) => `<li style="flex:${parCouleur[c]}">
        ${segment(c)}
        <span class="chiffre"><span class="pastille" style="background:${COULEURS_PISTES[c]}"></span><span class="valeur">${nf().format(parCouleur[c]!)}</span></span>
        <span class="libelle">${t.couleurs[c]}</span>
        ${cp.ouvertes?.[c] != null ? `<span class="libelle ouvertes">${cp.ouvertes[c]} ${cp.ouvertes[c]! > 1 ? t.ouvertesPl : t.ouverteSg}</span>` : ""}</li>`
    )
    .join("");

  const ouvertesJour = pistesOuvertes(cp.ouvertes, direct?.[s.slug]?.bulletin?.pistesOuvertes ?? null);
  const km =
    (cp.km != null ? ` · ${nf().format(cp.km)} km` : "") +
    (ouvertesJour != null && cp.source !== "aucun" ? ` · ${ouvertesJour} ${ouvertesJour > 1 ? t.ouvertesPl : t.ouverteSg}` : "");
  const totalPistes =
    cp.source === "aucun"
      ? `<p class="sans-bulletin">${t.nonBalise}</p>`
      : `<p class="total">${cp.source === "osm" ? "≈ " : ""}<span class="valeur">${cp.total}</span> ${
          cp.source === "osm" ? t.pistesEstimees : t.pistesBalisees
        }${km}</p>`;
  const notePistes = { station: t.noteStation, tableau: t.noteOfficiel, osm: t.noteEstimation, aucun: "" }[cp.source];

  const euros = (v: number | null) => formaterPrix(v, langue, s.pays === "CH" ? "CHF" : "EUR");
  const p = s.prix;
  const forfait = direct?.[s.slug]?.forfait ?? null;
  const pa = prixAffiches(p, forfait);
  const casePrix = (libelle: string, v: number | null, principal = false) =>
    v == null ? "" : `<div${principal ? ' class="principal"' : ""}><dt>${libelle}</dt><dd>${euros(v)}</dd></div>`;
  const prix = pa
    ? `<section aria-labelledby="t-prix">
      <h3 id="t-prix">${t.forfaitAdulte}</h3>
      <dl class="prix">
        ${casePrix(t.demiJournee, pa.demiJournee)}
        ${casePrix(t.journee, pa.journee, true)}
        ${casePrix(t.sixJours, pa.sixJours)}
        ${casePrix(t.saison, pa.saison)}
      </dl>
      ${p ? `<p class="prix-autres">${[
        p.enfant_journee != null ? `${t.enfant} (${echapper(ages(p.enfant_ages ?? "", langue))}) : ${euros(p.enfant_journee)}` : "",
        p.senior_journee != null ? `${t.senior} (${echapper(ages(p.senior_ages ?? "", langue))}) : ${euros(p.senior_journee)}` : "",
        p.gratuit ? `${t.gratuitPour} ${echapper(ages(p.gratuit, langue))}` : "",
      ]
        .filter(Boolean)
        .join("<br>")}</p>` : pa.enfant != null ? `<p class="prix-autres">${t.enfant} : ${euros(pa.enfant)}</p>` : ""}
      ${
        // Remarque du tableau annuel (tarif dynamique, conditions), saisie en français.
        p?.remarque && langue === "fr" ? `<p class="note">${echapper(p.remarque)}</p>` : ""
      }
      <p class="note">${p ? t.notePrix : echapper(t.notePrixSkiradar(forfait?.nom ?? null, forfait?.origine ?? null, forfait?.saisonForfait ?? null))}${
        lienSur(p ? p.source : forfait?.source) ? ` <a href="${encodeURI(lienSur(p ? p.source : forfait?.source)!)}" target="_blank" rel="noopener">${t.voirTarifs}</a>` : ""
      }</p>
    </section>`
    : "";

  const remontees = ORDRE_FAMILLES.filter((f) => s.remontees[f])
    .map((f) => {
      const n = s.remontees[f];
      const [sing, plur] = t.familles[f];
      return `<li><span class="valeur">${n}</span> ${n > 1 ? plur : sing}</li>`;
    })
    .join("");

  const altitude =
    s.altMin != null && s.altMax != null
      ? `<p class="altitude"><span>${nf().format(s.altMin)}</span> – <span>${nf().format(s.altMax)}</span> m</p>`
      : "";

  ficheContenu.innerHTML = `
    <h2 class="nom">${echapper(s.nom)}</h2>
    ${altitude}
    ${s.relie ? `<p class="relie">${echapper(t.relieA(s.relie.nom, direct?.[s.slug]?.chiffres?.km ? 0 : s.relie.km))}</p>` : ""}
    ${rendreDirect(s)}
    ${rendrePrevisions(s)}
    <section aria-labelledby="t-pistes">
      <h3 id="t-pistes">${t.pistes}</h3>
      ${totalPistes}
      ${repartition ? `<ul class="repartition">${repartition}</ul>` : ""}
      ${notePistes ? `<p class="note">${notePistes}</p>` : ""}
    </section>
    ${prix}
    <section aria-labelledby="t-remontees">
      <h3 id="t-remontees">${t.remontees}</h3>
      <p class="total"><span class="valeur">${cr.total}</span> ${cr.total > 1 ? t.remonteesMot[1] : t.remonteesMot[0]}${
        cr.ouvertes != null ? ` · ${cr.ouvertes} ${cr.ouvertes > 1 ? t.ouvertesPl : t.ouverteSg}` : ""
      }</p>
      ${
        cr.ouvertes != null
          ? `<div class="jauge-remontees" role="img" aria-label="${cr.ouvertes}/${cr.total}"><span style="width:${Math.min(100, (100 * cr.ouvertes) / cr.total)}%"></span></div>`
          : ""
      }
      <ul class="remontees">${remontees}</ul>
      <p class="note">${cr.source === "station" ? t.noteRemonteesStation(s.nbRemontees, s.pays === "CH" ? "liftradar.eu" : "skiradar.fr") : t.noteRemonteesOsm}</p>
    </section>
    ${
      s.vue
        ? `<button type="button" class="bouton-survol" data-survol="${s.slug}">${survol !== null ? t.arreterSurvol : t.survoler}</button>`
        : ""
    }
    ${lienSur(s.site) ? `<a class="lien-site" href="${encodeURI(lienSur(s.site)!)}" target="_blank" rel="noopener">${t.site}</a>` : ""}`;
}

function rendreDirect(s: Station): string {
  const t = TEXTES[langue];
  const d = direct?.[s.slug];
  const b = d?.bulletin;
  if (!b) {
    return `<section class="direct" aria-labelledby="t-direct"><h3 id="t-direct">${t.aujourdhui}</h3>
      <p class="sans-bulletin">${direct ? t.pasDeBulletin : t.bulletinIndisponible}</p></section>`;
  }
  const releve = new Date(b.releveLe);
  const fr = langue === "fr" ? "fr-FR" : "en-GB";
  const jour = (x: Date) => x.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  const quand =
    jour(releve) === jour(new Date())
      ? `${t.releveAujourdhui} ${releve.toLocaleTimeString(fr, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}`
      : `${t.releveLe} ${releve.toLocaleDateString(fr, { day: "numeric", month: "long", timeZone: "Europe/Paris" })}`;

  // Même total que la section « Pistes » : le bulletin du jour ne liste pas toujours toutes les pistes.
  const cp = comptagePistes(s, direct?.[s.slug]);
  const totalDomaine = cp.source === "station" ? cp.total : null;

  const compteur = (ouvert: number | null, total: number | null, libelle: string) =>
    ouvert == null || total == null
      ? ""
      : `<div class="compteur">
          <p><span class="valeur">${ouvert}</span><span class="sur">/${total}</span></p>
          <span class="jauge"><span style="width:${Math.round((100 * ouvert) / Math.max(total, 1))}%"></span></span>
          <p class="libelle">${libelle}</p>
        </div>`;

  const neige =
    b.neigeBasCm != null || b.neigeHautCm != null
      ? `<p class="neige">${t.neige} : <strong>${b.neigeBasCm ?? "–"} cm</strong> ${t.enBas}, <strong>${b.neigeHautCm ?? "–"} cm</strong> ${t.enHaut}${
          b.derniereChute
            ? `<br>${t.derniereChute} ${new Date(b.derniereChute).toLocaleDateString(fr, { day: "numeric", month: "long" })}`
            : ""
        }</p>`
      : "";

  return `<section class="direct" aria-labelledby="t-direct">
    <h3 id="t-direct">${t.aujourdhui}</h3>
    <div class="compteurs">
      ${compteur(b.remonteesOuvertes, b.remonteesTotal, t.remonteesOuvertes)}
      ${compteur(b.pistesOuvertes, totalDomaine ?? b.pistesTotal, t.pistesOuvertes)}
    </div>
    ${neige}
    <p class="note">${quand} · ${t.source} ${
      // Suisse : LiftRadar (CC BY 4.0), qui reprend infosnow.ch et les stations de mesure du SLF.
      b.source === "liftradar"
        ? `<a href="https://liftradar.eu/" target="_blank" rel="noopener">liftradar.eu</a> (<a href="https://infosnow.ch/" target="_blank" rel="noopener">infosnow.ch</a>, SLF), CC BY 4.0`
        : `<a href="${encodeURI(lienSur(d?.fiche) ?? "https://skiradar.fr")}" target="_blank" rel="noopener">skiradar.fr</a>`
    }</p>
  </section>`;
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

// Légende des gestes : à la souris ou au doigt selon l'appareil. Fermée une fois, elle ne revient pas.
const auDoigt = window.matchMedia("(pointer: coarse)").matches;
const gestes = document.getElementById("gestes")!;

function rendreGestes() {
  const t = TEXTES[langue];
  document.getElementById("t-gestes")!.textContent = t.gestesTitre;
  boutonGestes.setAttribute("aria-label", t.gestesTitre);
  boutonGestes.setAttribute("title", t.gestesTitre);
  document.getElementById("fermer-gestes")!.setAttribute("aria-label", t.fermer);
  document.getElementById("gestes-liste")!.innerHTML = (auDoigt ? t.gestesDoigts : t.gestesSouris)
    .map(([action, geste]) => `<div><dt>${action}</dt><dd>${geste}</dd></div>`)
    .join("");
}

function afficherGestes(visible: boolean) {
  gestes.hidden = !visible;
  boutonGestes.hidden = !visible;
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
  gestes.hidden = true;
  boutonGestes.setAttribute("aria-expanded", "false");
});
boutonGestes.addEventListener("click", () => {
  gestes.hidden = !gestes.hidden;
  boutonGestes.setAttribute("aria-expanded", String(!gestes.hidden));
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
  gestes.hidden = true;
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
