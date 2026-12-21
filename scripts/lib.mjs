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
  };
}
