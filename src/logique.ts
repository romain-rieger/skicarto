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
}
export interface Direct {
  fiche: string | null;
  chiffres: { vertes: number | null; bleues: number | null; rouges: number | null; noires: number | null; km: number | null } | null;
  bulletin: Bulletin | null;
}

export interface Comptage {
  source: "station" | "tableau" | "osm" | "aucun";
  parCouleur: Record<Couleur, number | null>;
  ouvertes: Record<Couleur, number | null> | null;
  total: number | null;
  km: number | null;
}

// Nombre de pistes par couleur, selon la méthode validée :
// 1. chiffres déclarés par la station (SkiRadar), avec les pistes ouvertes du jour ;
// 2. tableau annuel ; une ligne sans chiffres signale un domaine non balisé ;
// 3. estimation OpenStreetMap (une piste = un nom distinct).
export function comptagePistes(
  s: { officiel: Officiel | null; pistesOsm: Record<Couleur, number>; kmTotal: number },
  d: Direct | null | undefined
): Comptage {
  const c = d?.chiffres;
  const o = s.officiel;
  const somme = (r: Record<Couleur, number | null>) => COULEURS.reduce((a, k) => a + (r[k] ?? 0), 0);
  if (c && COULEURS.some((k) => c[CLES_SKIRADAR[k]] != null)) {
    const parCouleur = Object.fromEntries(COULEURS.map((k) => [k, c[CLES_SKIRADAR[k]]])) as Record<Couleur, number | null>;
    const niv = d?.bulletin?.parNiveau;
    const ouvertes = niv
      ? (Object.fromEntries(COULEURS.map((k) => [k, niv[CLES_SKIRADAR[k]]?.ouvertes ?? null])) as Record<Couleur, number | null>)
      : null;
    return { source: "station", parCouleur, ouvertes, total: somme(parCouleur), km: c.km ?? o?.km_pistes ?? null };
  }
  if (o?.pistes_total) {
    const parCouleur = { verte: o.pistes_vertes, bleue: o.pistes_bleues, rouge: o.pistes_rouges, noire: o.pistes_noires };
    return { source: "tableau", parCouleur, ouvertes: null, total: o.pistes_total, km: o.km_pistes };
  }
  const vide = { verte: null, bleue: null, rouge: null, noire: null };
  if (o) return { source: "aucun", parCouleur: vide, ouvertes: null, total: null, km: null };
  return { source: "osm", parCouleur: s.pistesOsm, ouvertes: null, total: somme(s.pistesOsm), km: s.kmTotal };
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

// Prix en euros : décimales seulement si le prix n'est pas rond.
export function formaterEuros(v: number | null, langue: Langue): string {
  if (v == null) return "–";
  if (v === 0) return TEXTES[langue].gratuitMot;
  const nombre = new Intl.NumberFormat(langue === "fr" ? "fr-FR" : "en-GB", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
  }).format(v);
  return `${nombre} €`;
}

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
