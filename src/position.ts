// Panneau « Ma position » : calculs sans dépendance au navigateur, testés dans tests/position.test.ts.
import { TEXTES, type Langue } from "./i18n";

export interface Point {
  lat: number;
  lon: number;
  t: number; // horodatage, en ms
  precision: number; // rayon d'incertitude, en m
  vitesse: number | null; // vitesse fournie par le GPS, en m/s (souvent absente sur iPhone)
}

const PRECISION_MAX = 25; // m : au-delà, la position est trop floue pour une vitesse
const VITESSE_MAX = 150; // km/h : au-delà, c'est un saut du GPS

// Distance entre deux points (formule de haversine), en mètres.
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

// Vitesse en km/h, ou null si elle n'est pas fiable.
export function vitesseKmh(avant: Point | null, maintenant: Point): number | null {
  if (maintenant.precision > PRECISION_MAX) return null;
  let v: number | null = null;
  if (maintenant.vitesse != null) v = maintenant.vitesse * 3.6;
  else if (avant && avant.precision <= PRECISION_MAX) {
    const dt = (maintenant.t - avant.t) / 1000;
    if (dt < 1) return null;
    v = (distanceM(avant.lat, avant.lon, maintenant.lat, maintenant.lon) / dt) * 3.6;
  }
  return v == null || v > VITESSE_MAX ? null : v;
}

// Record de vitesse de la journée ; repart de zéro chaque jour.
export interface RecordJour {
  jour: string;
  max: number;
}
export function majRecord(r: RecordJour | null, v: number | null, jour: string): RecordJour | null {
  const base = r && r.jour === jour ? r : v != null ? { jour, max: 0 } : r;
  if (v == null || !base) return base;
  return { jour, max: Math.max(base.max, v) };
}

// Texte à coller dans un SMS ou à dicter aux secours.
export function texteAlerte(
  pos: { lat: number; lon: number; altitude: number | null; precision: number; t: number },
  langue: Langue
): string {
  const lat = pos.lat.toFixed(5);
  const lon = pos.lon.toFixed(5);
  const heure = new Date(pos.t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  const prec = `±${Math.round(pos.precision)} m`;
  const alt = pos.altitude != null ? Math.round(pos.altitude) : null;
  const details =
    langue === "fr"
      ? [alt != null ? `altitude ${alt} m` : "", `précision ${prec}`, heure]
      : [alt != null ? `altitude ${alt} m` : "", `accuracy ${prec}`, heure];
  const debut = langue === "fr" ? "Ma position GPS :" : "My GPS position:";
  return `${debut} ${lat}, ${lon} (${details.filter(Boolean).join(", ")}). https://maps.google.com/?q=${lat},${lon}`;
}

// Lien qui ouvre l'appli Messages avec le texte prérempli (« ?& » est compris par iPhone et Android).
export const lienSms = (numero: string, texte: string) => `sms:${numero}?&body=${encodeURIComponent(texte)}`;

// Bandeau en bas de la carte : altitude GPS, vitesse et record du jour, arrondis.
export function mesuresBandeau(
  m: { altitude: number | null; vitesse: number | null; max: number | null },
  langue: Langue
): { libelle: string; valeur: string }[] {
  const t = TEXTES[langue];
  const nombre = (v: number) => new Intl.NumberFormat(langue === "fr" ? "fr-FR" : "en-GB").format(Math.round(v));
  const kmh = (v: number | null) => (v == null ? "–" : `${nombre(v)} km/h`);
  return [
    { libelle: t.bandeauAltitude, valeur: m.altitude == null ? "–" : `${nombre(m.altitude)} m` },
    { libelle: t.bandeauVitesse, valeur: kmh(m.vitesse) },
    { libelle: t.bandeauMax, valeur: kmh(m.max) },
  ];
}
