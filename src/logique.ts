// Règles d'affichage de la fiche station, sans dépendance à la carte : testées dans tests/logique.test.ts.
import { TEXTES, type Langue } from "./i18n";

export type Couleur = "verte" | "bleue" | "rouge" | "noire";
export const COULEURS: Couleur[] = ["verte", "bleue", "rouge", "noire"];
const CLES_SKIRADAR = { verte: "vertes", bleue: "bleues", rouge: "rouges", noire: "noires" } as const;

// Tableau annuel des chiffres annoncés par la station (donnees/chiffres-officiels-*.csv).
export interface Officiel {
  pistes_vertes: number | null;
  pistes_bleues: number | null;
  pistes_rouges: number | null;
  pistes_noires: number | null;
  pistes_total: number | null;
  km_pistes: number | null;
}

// Bulletin du jour (public/data/direct.json, produit par scripts/build-direct.mjs).
export interface Bulletin {
  releveLe: string;
  pistesOuvertes: number | null;
  pistesTotal: number | null;
  remonteesOuvertes: number | null;
  remonteesTotal: number | null;
  neigeBasCm: number | null;
  neigeHautCm: number | null;
  derniereChute: string | null;
  parNiveau: Record<string, { ouvertes: number | null; total: number | null }> | null;
  source: string | null; // « liftradar » pour les stations suisses, sinon origine SkiRadar (anmsm, station…)
}
// Forfait adulte publié par SkiRadar (direct.json).
export interface Forfait {
  journee: number | null;
  sixJours: number | null;
  saison: number | null;
  enfantJournee: number | null;
  nom: string | null;
  origine: string | null;
  source: string | null;
  releveLe: string | null;
  saisonForfait: string | null;
}
export interface Direct {
  forfait?: Forfait | null;
  fiche: string | null;
  chiffres: { vertes: number | null; bleues: number | null; rouges: number | null; noires: number | null; km: number | null } | null;
  bulletin: Bulletin | null;
}

export interface Comptage {
  source: "station" | "tableau" | "bulletin" | "osm" | "aucun";
  parCouleur: Record<Couleur, number | null>;
  ouvertes: Record<Couleur, number | null> | null;
  total: number | null;
  km: number | null;
  kmOsm: boolean; // km mesurés sur OpenStreetMap, faute de chiffre annoncé
}

// Nombre de pistes par couleur, selon la méthode validée :
// 1. chiffres déclarés par la station (SkiRadar), avec les pistes ouvertes du jour ;
// 2. tableau annuel ; une ligne sans chiffres signale un domaine non balisé ;
// 3. total du bulletin du jour, sauf s'il ne liste visiblement qu'une partie des pistes ;
// 4. estimation OpenStreetMap (une piste = un nom distinct), sans total si trop de pistes y sont sans nom.
export function comptagePistes(
  s: { officiel: Officiel | null; pistesOsm: Record<Couleur, number>; pistesOsmFiables?: boolean; kmTotal: number },
  d: Direct | null | undefined
): Comptage {
  const c = d?.chiffres;
  const o = s.officiel;
  const somme = (r: Record<Couleur, number | null>) => COULEURS.reduce((a, k) => a + (r[k] ?? 0), 0);
  const niv = d?.bulletin?.parNiveau;
  const niveau = (cle: "ouvertes" | "total") =>
    niv ? (Object.fromEntries(COULEURS.map((k) => [k, niv[CLES_SKIRADAR[k]]?.[cle] ?? null])) as Record<Couleur, number | null>) : null;
  const kmOsm = s.kmTotal || null;
  if (c && COULEURS.some((k) => c[CLES_SKIRADAR[k]] != null)) {
    const parCouleur = Object.fromEntries(COULEURS.map((k) => [k, c[CLES_SKIRADAR[k]]])) as Record<Couleur, number | null>;
    const km = c.km ?? o?.km_pistes ?? null;
    return { source: "station", parCouleur, ouvertes: niveau("ouvertes"), total: somme(parCouleur), km: km ?? kmOsm, kmOsm: km == null };
  }
  if (o?.pistes_total) {
    const parCouleur = { verte: o.pistes_vertes, bleue: o.pistes_bleues, rouge: o.pistes_rouges, noire: o.pistes_noires };
    return { source: "tableau", parCouleur, ouvertes: null, total: o.pistes_total, km: o.km_pistes ?? kmOsm, kmOsm: o.km_pistes == null };
  }
  const vide = { verte: null, bleue: null, rouge: null, noire: null };
  if (o) return { source: "aucun", parCouleur: vide, ouvertes: null, total: null, km: null, kmOsm: false };
  const fiable = s.pistesOsmFiables !== false;
  const estimation = fiable ? somme(s.pistesOsm) : 0;
  const totalBulletin = d?.bulletin?.pistesTotal;
  const km = c?.km ?? kmOsm;
  if (totalBulletin && totalBulletin >= 0.6 * estimation)
    return { source: "bulletin", parCouleur: niveau("total") ?? vide, ouvertes: niveau("ouvertes"), total: totalBulletin, km, kmOsm: c?.km == null };
  return { source: "osm", parCouleur: estimation ? s.pistesOsm : vide, ouvertes: null, total: estimation || null, km, kmOsm: c?.km == null };
}

// Nombre de remontées : total et ouvertes du bulletin de la station s'il les donne,
// sinon nombre de remontées recensées sur OpenStreetMap (sans ouvertures).
export function comptageRemontees(
  s: { nbRemontees: number },
  d: Direct | null | undefined
): { source: "station" | "osm"; total: number; ouvertes: number | null } {
  const b = d?.bulletin;
  if (b?.remonteesTotal) return { source: "station", total: b.remonteesTotal, ouvertes: b.remonteesOuvertes ?? null };
  return { source: "osm", total: s.nbRemontees, ouvertes: null };
}

// Prix dans la devise de la station (euros en France, francs suisses en Suisse) :
// décimales seulement si le prix n'est pas rond.
export type Devise = "EUR" | "CHF";
export function formaterPrix(v: number | null, langue: Langue, devise: Devise = "EUR"): string {
  if (v == null) return "–";
  if (v === 0) return TEXTES[langue].gratuitMot;
  const nombre = new Intl.NumberFormat(langue === "fr" ? "fr-FR" : "en-GB", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
  }).format(v);
  return devise === "CHF" ? `${nombre} CHF` : `${nombre} €`;
}
export const formaterEuros = (v: number | null, langue: Langue) => formaterPrix(v, langue, "EUR");

// Neige fraîche prévue sur une journée, en cm ; « fort » à partir de 5 cm.
export function celluleNeige(v: number): { texte: string; fort: boolean } {
  if (v >= 0.5) return { texte: String(Math.round(v)), fort: Math.round(v) >= 5 };
  return { texte: v > 0 ? "<1" : "–", fort: false };
}

// Température arrondie, avec le signe moins typographique.
export function degres(v: number): string {
  const n = Math.round(v);
  return n < 0 ? `−${-n}` : String(n === 0 ? 0 : n);
}

export const echapper = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Adresse affichable en lien : seulement http ou https. Les sites des stations viennent
// d'OpenStreetMap, modifiable par tous : un lien « javascript: » ne doit jamais devenir cliquable.
export function lienSur(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? url.trim() : null;
  } catch {
    return null;
  }
}

// Remplissage d'une jauge d'ouverture, en % (borné à 100 si le bulletin dépasse le total déclaré).
export function partOuverte(ouvertes: number | null, total: number | null): number | null {
  if (ouvertes == null || !total) return null;
  return Math.min(100, Math.max(0, (100 * ouvertes) / total));
}

// Pistes ouvertes du jour : somme par couleur si le bulletin la détaille, sinon son total.
export function pistesOuvertes(parCouleur: Record<Couleur, number | null> | null, totalBulletin: number | null): number | null {
  const valeurs = parCouleur ? COULEURS.map((c) => parCouleur[c]).filter((v): v is number => v != null) : [];
  return valeurs.length ? valeurs.reduce((a, b) => a + b, 0) : totalBulletin;
}

// Taille du point d'une station selon ses km de pistes : [km, rayon en px], interpolés.
export const PALIERS_PASTILLE: [number, number][] = [
  [0, 4],
  [10, 6],
  [50, 9],
  [150, 12],
  [400, 15],
];
export function rayonPastille(km: number): number {
  const p = PALIERS_PASTILLE;
  if (km <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    const [k1, r1] = p[i];
    const [k0, r0] = p[i - 1];
    if (km <= k1) return r0 + ((km - k0) / (k1 - k0)) * (r1 - r0);
  }
  return p[p.length - 1][1];
}
export function expressionRayon(): unknown[] {
  return ["interpolate", ["linear"], ["get", "kmTotal"], ...PALIERS_PASTILLE.flat()];
}

// Stations dont le domaine [ouest, sud, est, nord] recoupe la vue de la carte.
export function stationsVisibles<T extends { bbox: number[] }>(stations: T[], vue: number[]): T[] {
  const [o, s, e, n] = vue;
  return stations.filter((x) => x.bbox[0] <= e && x.bbox[2] >= o && x.bbox[1] <= n && x.bbox[3] >= s);
}

// Filtres des stations : altitude du haut du domaine et km de pistes, au minimum (0 : pas de filtre).
export interface Filtres {
  altMin: number;
  kmMin: number;
}
export function filtrerStations<T extends { altMax: number | null; kmTotal: number }>(stations: T[], f: Filtres): T[] {
  return stations.filter((x) => (f.altMin <= 0 || (x.altMax ?? 0) >= f.altMin) && x.kmTotal >= f.kmMin);
}

// Temps du jour d'après le code météo de l'OMM, renvoyé par Open-Meteo.
export type Temps = "soleil" | "eclaircies" | "couvert" | "brouillard" | "pluie" | "neige" | "orage";
export const ICONES_TEMPS: Record<Temps, string> = {
  soleil: "☀️",
  eclaircies: "⛅",
  couvert: "☁️",
  brouillard: "🌫️",
  pluie: "🌧️",
  neige: "🌨️",
  orage: "⛈️",
};
export function categorieTemps(code: number | null | undefined): Temps | null {
  if (code == null) return null;
  if (code === 0) return "soleil";
  if (code <= 2) return "eclaircies";
  if (code === 3) return "couvert";
  if (code === 45 || code === 48) return "brouillard";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "neige";
  if (code >= 95) return "orage";
  return code >= 51 ? "pluie" : null;
}

// Recherche par nom, sans tenir compte des accents ni des majuscules :
// noms qui commencent par le texte d'abord, puis les plus grands domaines.
const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function rechercherStations<T extends { nom: string; kmTotal: number }>(stations: T[], texte: string, max = 8): T[] {
  const q = sansAccent(texte.trim());
  if (q.length < 2) return [];
  return stations
    .map((s) => ({ s, i: sansAccent(s.nom).indexOf(q) }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => Number(b.i === 0) - Number(a.i === 0) || b.s.kmTotal - a.s.kmTotal)
    .slice(0, max)
    .map((x) => x.s);
}

// Prix affichés : tableau annuel relevé sur le site de la station, sinon forfait publié par SkiRadar.
export interface PrixTableau {
  adulte_demi_journee: number | null;
  adulte_journee: number | null;
  adulte_6_jours: number | null;
  adulte_saison: number | null;
}
export function prixAffiches(tableau: PrixTableau | null, forfait: Forfait | null | undefined) {
  if (tableau) {
    return {
      source: "tableau" as const,
      demiJournee: tableau.adulte_demi_journee,
      journee: tableau.adulte_journee,
      sixJours: tableau.adulte_6_jours,
      saison: tableau.adulte_saison,
      enfant: null,
      nomForfait: null,
    };
  }
  if (!forfait) return null;
  return {
    source: "skiradar" as const,
    demiJournee: null,
    journee: forfait.journee,
    sixJours: forfait.sixJours,
    saison: forfait.saison,
    enfant: forfait.enfantJournee,
    nomForfait: forfait.nom,
  };
}

// Fond de carte swisstopo en Suisse : chaque tuile est classée par rapport au contour du pays.
// « dehors » : fond IGN seul ; « dedans » : fond swisstopo seul ; « bord » : les deux, découpés au contour.
export type Contour = number[][][][]; // MultiPolygon GeoJSON, en degrés
export function lonLatTuile(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const lat = (t: number) => (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - (2 * Math.PI * t) / n));
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
}
function dansAnneau(px: number, py: number, anneau: number[][]): boolean {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i];
    const [xj, yj] = anneau[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
export function dansContour(lon: number, lat: number, contour: Contour): boolean {
  return contour.some(([ext, ...trous]) => dansAnneau(lon, lat, ext) && !trous.some((t) => dansAnneau(lon, lat, t)));
}
export function classerTuile(z: number, x: number, y: number, contour: Contour): "dehors" | "dedans" | "bord" {
  const [o, s, e, n] = lonLatTuile(z, x, y);
  // Un sommet du contour dans la tuile : la frontière la traverse.
  for (const poly of contour)
    for (const anneau of poly) for (const [lon, lat] of anneau) if (lon >= o && lon <= e && lat >= s && lat <= n) return "bord";
  const coins = [[o, s], [o, n], [e, s], [e, n]].map(([lon, lat]) => dansContour(lon, lat, contour));
  if (coins.every(Boolean)) return "dedans";
  if (coins.some(Boolean)) return "bord";
  return "dehors";
}
