// Fonctions communes aux scripts de données, testées dans tests/scripts.test.ts.

// Couleur française selon la difficulté OpenStreetMap (convention européenne).
export const COULEUR = {
  novice: "verte",
  easy: "bleue",
  intermediate: "rouge",
  advanced: "noire",
  expert: "noire",
  freeride: "itineraire",
};

// Famille de remontée selon le type OpenStreetMap.
export const FAMILLE = {
  cable_car: "telepherique",
  gondola: "telecabine",
  mixed_lift: "telemix",
  chair_lift: "telesiege",
  funicular: "funiculaire",
  drag_lift: "teleski",
  platter: "teleski",
  "t-bar": "teleski",
  "j-bar": "teleski",
  rope_tow: "fil_neige",
  magic_carpet: "tapis",
};

// Tableau annuel (séparateur « ; », une ligne par station) → objet indexé par slug.
// Les nombres sont convertis, les cases vides deviennent null.
export function lireCsvTexte(texte) {
  const lignes = texte.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const entetes = lignes.shift().split(";");
  const parSlug = {};
  for (const ligne of lignes) {
    const valeurs = ligne.split(";");
    const objet = {};
    entetes.forEach((e, i) => {
      const v = (valeurs[i] ?? "").trim();
      objet[e] = v === "" ? null : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    });
    parSlug[objet.slug] = objet;
  }
  return parSlug;
}

// Station du flux SkiRadar → entrée de public/data/direct.json.
export function entreeDirect(s) {
  const n = s?.neige;
  // SkiRadar complète les fiches sans déclaration par un comptage OpenStreetMap autour du point de la station,
  // qui englobe les domaines voisins (Xonrupt-Longemer : 39 pistes, dont celles de Gérardmer).
  // Ces chiffres ne sont pas déclarés par la station : on les écarte.
  const declare = (cle) => s?.sourcesChiffres?.[cle]?.source !== "osm";
  const pistes = declare("pistes") ? s?.pistes : null;
  const km = s?.pistes?.kmDomaineRelie ?? (declare("kmPistes") ? s?.pistes?.km : null) ?? null;
  return {
    fiche: s?.url ?? null,
    // Chiffres du domaine déclarés par la station (hors saison aussi).
    chiffres: pistes || km != null
      ? {
          vertes: pistes?.vertes ?? null,
          bleues: pistes?.bleues ?? null,
          rouges: pistes?.rouges ?? null,
          noires: pistes?.noires ?? null,
          km,
        }
      : null,
    bulletin: n
      ? {
          releveLe: n.releveLe,
          pistesOuvertes: n.pistesOuvertes ?? null,
          pistesTotal: n.pistesTotal ?? null,
          remonteesOuvertes: n.remonteesOuvertes ?? null,
          remonteesTotal: n.remonteesTotal ?? null,
          parNiveau: n.pistesParNiveau ?? null,
          neigeBasCm: n.basCm ?? null,
          neigeHautCm: n.hautCm ?? null,
          derniereChute: n.derniereChute ?? null,
          source: n.source ?? null,
        }
      : null,
    // Forfait adulte publié par SkiRadar (souvent relevé sur le site de la station).
    forfait: forfaitSkiradar(s?.forfaits),
  };
}

function forfaitSkiradar(f) {
  if (!f || [f.jourAdulte, f.sixJoursAdulte, f.saisonAdulte].every((v) => v == null)) return null;
  return {
    journee: f.jourAdulte ?? null,
    sixJours: f.sixJoursAdulte ?? null,
    saison: f.saisonAdulte ?? null,
    enfantJournee: f.jourEnfant ?? null,
    nom: f.nomForfait ?? null,
    origine: f.source ?? null, // « site-officiel » ou « anmsm »
    source: f.sourceUrl ?? null,
    releveLe: f.releveLe ?? null,
    saisonForfait: f.saison ?? null,
  };
}

// Identifiant d'URL : « Alpe d'Huez » → « alpe-d-huez ».
export function slugifier(texte) {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Part des communes françaises parmi celles d'un domaine (champ « places » d'OpenSkiMap).
export function partFrance(lieux) {
  if (!lieux?.length) return 0;
  return lieux.filter((l) => l.iso3166_1Alpha2 === "FR").length / lieux.length;
}

// Stations et domaines reliés, d'après les domaines listés par chaque piste.
// B est inclus dans A si au moins 80 % des pistes de B appartiennent aussi à A (et A est plus grand).
// Un domaine est « masqué » (domaine relié, pas une station) si la moitié au moins de ses pistes
// appartient à une station qu'il inclut : Les 3 Vallées, mais pas le Grand Massif si seule Flaine y est décrite.
export function hierarchie(listes) {
  const n = new Map();
  const co = new Map();
  const cle = (a, b) => `${a}|${b}`;
  const uniques = listes.map((l) => [...new Set(l)]);
  for (const l of uniques) {
    for (const a of l) {
      n.set(a, (n.get(a) ?? 0) + 1);
      for (const b of l) if (a !== b) co.set(cle(a, b), (co.get(cle(a, b)) ?? 0) + 1);
    }
  }
  const parents = new Map(); // station → domaines qui l'incluent
  for (const [k, v] of co) {
    const [a, b] = k.split("|");
    if (n.get(a) > n.get(b) && v / n.get(b) >= 0.8) parents.set(b, [...(parents.get(b) ?? []), a]);
  }
  const avecEnfant = new Map();
  for (const l of uniques) {
    for (const a of l) if (l.some((b) => parents.get(b)?.includes(a))) avecEnfant.set(a, (avecEnfant.get(a) ?? 0) + 1);
  }
  const masques = new Set([...avecEnfant].filter(([a, k]) => k / n.get(a) >= 0.5).map(([a]) => a));
  return {
    masques,
    taille: (id) => n.get(id) ?? 0,
    relie(id) {
      const p = parents.get(id) ?? [];
      return p.length ? p.reduce((x, y) => (n.get(y) > n.get(x) ? y : x)) : null;
    },
    stationDe(ids) {
      const visibles = ids.filter((id) => !masques.has(id));
      return visibles.length ? visibles.reduce((x, y) => ((n.get(y) ?? 0) < (n.get(x) ?? 0) ? y : x)) : null;
    },
  };
}

// Mots ignorés pour comparer des noms de stations.
const MOTS_VIDES = new Set(["le", "la", "les", "l", "de", "du", "des", "d", "et", "en", "ski", "station", "domaine", "grand", "espace", "village"]);
const NOMBRES = { un: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", six: "6", sept: "7" };
function mots(texte) {
  return new Set(
    slugifier(texte ?? "")
      .split("-")
      .filter((m) => m && !MOTS_VIDES.has(m))
      .map((m) => NOMBRES[m] ?? m)
  );
}
// Indice de Jaccard entre les mots de deux noms (1 = mêmes mots).
export function similarite(a, b) {
  const x = mots(a);
  const y = mots(b);
  if (!x.size || !y.size) return 0;
  const communs = [...x].filter((m) => y.has(m)).length;
  return communs / (x.size + y.size - communs);
}

// Distance en km d'un point à un rectangle [ouest, sud, est, nord] (0 à l'intérieur).
export function distanceBboxKm(lng, lat, [o, s, e, n]) {
  const dx = Math.max(o - lng, 0, lng - e) * 111.32 * Math.cos((lat * Math.PI) / 180);
  const dy = Math.max(s - lat, 0, lat - n) * 110.57;
  return Math.hypot(dx, dy);
}

// Associe chaque station OpenSkiMap à au plus une fiche SkiRadar, et inversement.
// Une fiche est candidate si elle est à moins de 10 km du domaine et que son nom (ou celui de
// son domaine) ressemble à celui de la station ; les paires les plus sûres sont retenues d'abord.
export function rapprocher(stations, fiches) {
  const paires = [];
  for (const f of fiches) {
    if (!f.geo) continue;
    for (const s of stations) {
      const d = distanceBboxKm(f.geo.lng, f.geo.lat, s.bbox);
      if (d > 10) continue;
      const simNom = Math.max(similarite(f.name, s.nom), similarite(f.id.replace(/-/g, " "), s.nom));
      const simDomaine = similarite(f.domaine, s.nom);
      const sim = Math.max(simNom, simDomaine);
      // Le nom propre de la fiche compte plus que celui de son domaine : « La Plagne » avant « Aime 2000 ».
      const score = simNom + 0.3 * simDomaine - d / 50;
      if (sim >= 0.5 || (sim >= 0.25 && d <= 2)) paires.push({ s: s.id, f: f.id, d, sim, score });
      // À défaut, une fiche de ski alpin dont le village est dans le domaine (Châtel dans l'Espace Liberté).
      else if (d === 0 && f.alpin) paires.push({ s: s.id, f: f.id, d, sim, score: -1 - aire(s.bbox) });
    }
  }
  paires.sort((a, b) => b.score - a.score);
  const resultat = new Map();
  const prises = new Set();
  for (const p of paires) {
    if (resultat.has(p.s) || prises.has(p.f)) continue;
    resultat.set(p.s, { skiradar: p.f, distanceKm: Math.round(p.d * 10) / 10, similarite: Math.round(p.sim * 100) / 100 });
    prises.add(p.f);
  }
  return resultat;
}
const aire = ([o, s, e, n]) => (e - o) * (n - s);

// Nom affiché : sans « Domaine skiable », « Station de ski » ni l'article qui suit.
export function nettoyerNom(nom) {
  const net = nom.replace(/^(domaine skiable|station de ski|station)\s+(de la |de l'|de l’|du |des |de |d'|d’)?/i, "").trim();
  return net ? net[0].toUpperCase() + net.slice(1) : nom;
}

// Zone couverte : la France, le Valais et les Alpes vaudoises (canton de Vaud à l'est de 6,8°,
// ce qui laisse de côté le Jura vaudois). `lon` est la longitude du centre du domaine.
export function partZone(lieux, lon) {
  if (!lieux?.length) return 0;
  const dedans = (l) => l.iso3166_1Alpha2 === "FR" || l.iso3166_2 === "CH-VS" || (l.iso3166_2 === "CH-VD" && lon > 6.8);
  return lieux.filter(dedans).length / lieux.length;
}

// Pays le plus représenté parmi les communes d'un domaine ; la France en cas d'égalité.
export function paysDe(lieux) {
  const n = {};
  for (const l of lieux || []) n[l.iso3166_1Alpha2] = (n[l.iso3166_1Alpha2] || 0) + 1;
  let meilleur = "FR";
  for (const [pays, k] of Object.entries(n)) if (k > (n[meilleur] || 0)) meilleur = pays;
  return meilleur;
}

// Allègement d'un tracé (algorithme de Douglas-Peucker) : enlève les points à moins de `tol` de la corde.
export function simplifierLigne(points, tol) {
  if (points.length < 3) return points;
  const garder = new Uint8Array(points.length);
  garder[0] = garder[points.length - 1] = 1;
  const pile = [[0, points.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax, dy = by - ay;
    const long = Math.hypot(dx, dy) || 1e-12;
    let max = 0, imax = -1;
    for (let i = a + 1; i < b; i++) {
      // Corde de longueur nulle (anneau fermé) : distance au point de départ.
      const d = Math.hypot(dx, dy) < 1e-12
        ? Math.hypot(points[i][0] - ax, points[i][1] - ay)
        : Math.abs(dy * (points[i][0] - ax) - dx * (points[i][1] - ay)) / long;
      if (d > max) (max = d), (imax = i);
    }
    if (max > tol) {
      garder[imax] = 1;
      pile.push([a, imax], [imax, b]);
    }
  }
  return points.filter((_, i) => garder[i]);
}

// Point (lon, lat) dans un MultiPolygon GeoJSON, trous compris (enclaves).
function dansAnneau(px, py, anneau) {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i];
    const [xj, yj] = anneau[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
export function dansContour(lon, lat, contour) {
  return contour.some(([ext, ...trous]) => dansAnneau(lon, lat, ext) && !trous.some((t) => dansAnneau(lon, lat, t)));
}

// LiftRadar (https://liftradar.eu, CC BY 4.0) : bulletins des stations suisses.
// Chaque fiche est rattachée à une station dont le cadre est à moins de 2 km de son village : celle
// de même nom s'il y en a une, sinon la plus proche, puis la plus petite. Un grand domaine reçoit ainsi
// toutes ses fiches (Verbier, Nendaz, Veysonnaz… → 4 Vallées).
export function affecterLiftradar(stations, fiches) {
  const resultat = new Map();
  for (const f of fiches) {
    const { lat, lon } = f.location || {};
    if (lat == null || lon == null) continue;
    // Village à moins de 2 km du domaine : la gare de départ est souvent juste hors du tracé des pistes.
    const d = (s) => distanceBboxKm(lon, lat, s.bbox);
    const proches = stations.filter((s) => d(s) <= 2);
    if (!proches.length) continue;
    const nom = (s) => Math.max(similarite(f.name, s.nom), similarite(f.id.replace(/-/g, " "), s.nom));
    const memeNom = proches.filter((s) => nom(s) >= 0.5).sort((a, b) => nom(b) - nom(a));
    const s = memeNom[0] ?? proches.sort((a, b) => d(a) - d(b) || aire(a.bbox) - aire(b.bbox))[0];
    if (!resultat.has(s.id)) resultat.set(s.id, []);
    resultat.get(s.id).push(f.id);
  }
  return resultat;
}

// Bulletin du jour d'une station suisse : somme des fiches LiftRadar de son domaine,
// neige la plus haute en haut et la plus basse en bas. Même forme que entreeDirect.
export function entreeLiftradar(fiches) {
  const somme = (cle, champ) => {
    const v = fiches.map((f) => f[cle]?.[champ]).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  const valeurs = (champ) => fiches.map((f) => f.snow?.[champ]).filter((x) => x != null);
  const haut = valeurs("mountain_cm");
  const bas = valeurs("valley_cm");
  const remonteesTotal = somme("lifts", "total");
  const releves = fiches.map((f) => f.checked_at || f.fetched_at).filter(Boolean).sort();
  return {
    fiche: "https://liftradar.eu/",
    chiffres: null,
    bulletin: remonteesTotal
      ? {
          releveLe: releves[0] ?? null,
          pistesOuvertes: somme("slopes", "open"),
          pistesTotal: somme("slopes", "total"),
          remonteesOuvertes: somme("lifts", "open"),
          remonteesTotal,
          parNiveau: null,
          neigeBasCm: bas.length ? Math.min(...bas) : null,
          neigeHautCm: haut.length ? Math.max(...haut) : null,
          derniereChute: null,
          source: "liftradar",
        }
      : null,
    forfait: null,
  };
}

// État d'un lien après une requête : « casse » (domaine disparu, page absente, certificat invalide),
// « ok », ou « a-verifier » (filtrage des robots, erreur serveur passagère, délai dépassé).
export function etatLien({ code, erreur }) {
  if (code === 404 || code === 410) return "casse";
  if (erreur && /ENOTFOUND|EAI_AGAIN|CERT|TLS|SSL/.test(erreur)) return "casse";
  if (code >= 200 && code < 400) return "ok";
  return "a-verifier";
}

// Lien affiché dans la fiche : correction manuelle, sinon premier lien OpenStreetMap non cassé,
// sinon site officiel de la fiche SkiRadar (hors sites de mairie), sinon aucun.
export function choisirSite({ correction, osm = [], skiradar = null }, etats) {
  if (correction !== undefined) return correction;
  const vivant = (u) => etats.get(u) !== "casse";
  const lienOsm = osm.find(vivant);
  if (lienOsm) return lienOsm;
  if (skiradar && vivant(skiradar) && !/mairie|\/\/(www\.)?ville-/i.test(skiradar)) return skiradar;
  return null;
}
