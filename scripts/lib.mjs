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
  return {
    fiche: s?.url ?? null,
    // Chiffres du domaine déclarés par la station (hors saison aussi).
    chiffres: s?.pistes
      ? {
          vertes: s.pistes.vertes ?? null,
          bleues: s.pistes.bleues ?? null,
          rouges: s.pistes.rouges ?? null,
          noires: s.pistes.noires ?? null,
          km: s.pistes.kmDomaineRelie ?? s.pistes.km ?? null,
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
