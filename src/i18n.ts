// Textes de l'interface en français et en anglais.

export type Langue = "fr" | "en";

export const TEXTES = {
  fr: {
    autreLangue: "EN",
    autreLangueNom: "English",
    fermer: "Fermer",
    carte: "Carte des domaines skiables",
    altitude: "Altitude",
    pistes: "Pistes",
    kmPistes: "km de pistes balisées",
    remontees: "Remontées mécaniques",
    site: "Site de la station",
    couleurs: { verte: "Vertes", bleue: "Bleues", rouge: "Rouges", noire: "Noires" },
    familles: {
      telepherique: ["téléphérique", "téléphériques"],
      telecabine: ["télécabine", "télécabines"],
      telemix: ["télémix", "télémix"],
      telesiege: ["télésiège", "télésièges"],
      funiculaire: ["funiculaire", "funiculaires"],
      teleski: ["téléski", "téléskis"],
      fil_neige: ["fil neige", "fils neige"],
      tapis: ["tapis roulant", "tapis roulants"],
      autre: ["autre", "autres"],
    },
    noteDonnees:
      "Longueurs mesurées sur OpenStreetMap. Elles peuvent différer des chiffres annoncés par la station.",
    noteOfficiel: "Nombre de pistes annoncé par la station pour la saison 2026-2027.",
    pistesBalisees: "pistes balisées",
    pistesEstimees: "pistes environ",
    ouverteSg: "ouverte",
    ouvertesPl: "ouvertes",
    noteStation: "Nombre de pistes déclaré par la station (source : skiradar.fr).",
    noteBulletin: (source: string) => `Nombre de pistes du bulletin du jour (source : ${source}).`,
    noteSansNombre: "Nombre de pistes inconnu : la station ne le déclare pas et trop de pistes sont sans nom sur OpenStreetMap.",
    pistesInconnues: "nombre inconnu",
    estimation: "estimation",
    kmDePistes: "km de pistes",
    ouverturesJour: "Ouvertures du jour",
    ouverturesDernieres: "Dernières ouvertures connues",
    pistesEtRemontees: "Pistes et remontées",
    typesRemontees: "Types de remontées",
    sourcesMethode: "Sources et méthode",
    saisonInconnue: "saison non précisée",
    survolCourt: "Survoler en 3D",
    remonteesCourt: "Remontées",
    noteEstimation: "Estimation à partir d'OpenStreetMap : chaque nom de piste compte pour une piste.",
    nonBalise: "Domaine de haute montagne non balisé : pas de décompte de pistes.",
    forfaitAdulte: "Forfait adulte",
    demiJournee: "½ journée",
    journee: "Journée",
    sixJours: "6 jours",
    saison: "Saison",
    enfant: "Enfant",
    senior: "Senior",
    gratuitMot: "gratuit",
    gratuitPour: "Gratuit :",
    notePrix: "Prix indicatifs de la saison 2026-2027, relevés sur le site de la station.",
    voirTarifs: "Voir les tarifs",
    notePrixSkiradar: (nom: string | null, origine: string | null, saison: string | null) =>
      `Prix publiés par skiradar.fr${nom ? ` pour le forfait « ${nom} »` : ""}, d'après ${
        origine === "anmsm" ? "l'Association nationale des maires des stations de montagne (ANMSM)" : "le site de la station"
      } ; ${saison ? `saison ${saison}` : "saison non précisée"}.`,
    relieA: (nom: string, km: number) => `Relié à ${nom}${km ? ` · ${km} km de pistes` : ""}`,
    rechercher: "Rechercher une station",
    aucuneStation: "Aucune station trouvée",
    groupeStations: (n: number) => `${n} stations : zoomer`,
    photo: "Aérien",
    titre3D: "Afficher le relief en 3D",
    titrePhoto: "Afficher les photos aériennes",
    gestesTitre: "Navigation sur la carte",
    maPosition: "Ma position",
    bandeauAltitude: "Altitude",
    bandeauVitesse: "Vitesse",
    bandeauMax: "Max du jour",
    masquerBandeau: "Masquer altitude et vitesse",
    afficherBandeau: "Afficher altitude et vitesse en bas de la carte",
    positionRecherche: "Recherche de la position GPS…",
    positionRefusee: "Position indisponible. Autorisez la localisation pour ce site dans les réglages du téléphone.",
    coordonnees: "Coordonnées GPS",
    altitudeGps: "Altitude (GPS)",
    vitesse: "Vitesse",
    vitesseMaxJour: "Vitesse max du jour",
    copierPosition: "Copier ma position",
    positionCopiee: "Position copiée",
    copieImpossible: "Copie impossible : notez les coordonnées",
    appeler112: "Appeler le 112",
    sms114: "SMS au 114",
    noteSecours:
      "Le 112 ne reçoit pas les SMS : appelez-le. En France, la position du téléphone est alors transmise automatiquement et le 114 reçoit les SMS d'urgence. En Suisse, la Rega (secours aérien) répond au 1414. Altitude GPS à ±10 à 30 m ; vitesse mesurée seulement quand l'appli est ouverte.",
    remonteesMot: ["remontée", "remontées"],
    noteRemonteesStation: (n: number, source: string) =>
      `Total et ouvertures déclarés par la station (source : ${source}). Répartition par type d'après OpenStreetMap, qui recense ${n} remontées, dont certaines hors service ou de liaison. Tracé violet sur la carte.`,
    noteRemonteesOsm: "Remontées recensées sur OpenStreetMap. Tracé violet sur la carte.",
    gestesSouris: [
      ["Se déplacer", "clic gauche et glisser"],
      ["Incliner, pivoter", "clic droit et glisser, ou Ctrl et glisser"],
      ["Zoomer", "molette"],
      ["Revenir au nord", "clic sur la boussole, en bas à droite"],
    ],
    gestesDoigts: [
      ["Se déplacer", "glisser un doigt"],
      ["Zoomer", "écarter ou pincer deux doigts"],
      ["Pivoter", "tourner deux doigts"],
      ["Incliner", "glisser deux doigts vers le haut ou le bas"],
    ],
    previsions: "Prévisions",
    neigeHaut: "Haut (cm)",
    neigeBas: "Bas (cm)",
    tempHaut: "Temp. en haut",
    aujourdhuiCourt: "Auj.",
    chargementPrevisions: "Chargement des prévisions…",
    previsionsIndisponibles: "Prévisions indisponibles pour le moment.",
    notePrevisions: (haut: string, bas: string) =>
      `Neige fraîche prévue par jour, en cm, à ${haut} m et ${bas} m (en gras : 5 cm ou plus) ; températures minimale et maximale à ${haut} m. Source :`,
    arreterSurvol: "Arrêter le survol",
    neige: "Neige",
    enBas: "en bas",
    enHaut: "en haut",
    derniereChute: "Dernière chute le",
    releveAujourdhui: "relevé à",
    releveLe: "relevé le",
    source: "Bulletin (ouvertures, neige au sol) :",
    pasDeBulletin: "Aucun bulletin d'ouverture publié aujourd'hui. Consultez le site de la station.",
    bulletinIndisponible: "Bulletin du jour indisponible pour le moment.",
    erreurDonnees: "Les données des stations n'ont pas pu être chargées. Rechargez la page.",
  },
  en: {
    autreLangue: "FR",
    autreLangueNom: "Français",
    fermer: "Close",
    carte: "Ski area map",
    altitude: "Elevation",
    pistes: "Runs",
    kmPistes: "km of marked runs",
    remontees: "Lifts",
    site: "Resort website",
    couleurs: { verte: "Green", bleue: "Blue", rouge: "Red", noire: "Black" },
    familles: {
      telepherique: ["cable car", "cable cars"],
      telecabine: ["gondola", "gondolas"],
      telemix: ["chair-gondola", "chair-gondolas"],
      telesiege: ["chairlift", "chairlifts"],
      funiculaire: ["funicular", "funiculars"],
      teleski: ["drag lift", "drag lifts"],
      fil_neige: ["rope tow", "rope tows"],
      tapis: ["magic carpet", "magic carpets"],
      autre: ["other", "other"],
    },
    noteDonnees: "Lengths measured on OpenStreetMap. They may differ from the figures published by the resort.",
    noteOfficiel: "Number of runs published by the resort for the 2026-2027 season.",
    pistesBalisees: "marked runs",
    pistesEstimees: "runs (approx.)",
    ouverteSg: "open",
    ouvertesPl: "open",
    noteStation: "Number of runs declared by the resort (source: skiradar.fr).",
    noteBulletin: (source: string) => `Number of runs from today's report (source: ${source}).`,
    noteSansNombre: "Number of runs unknown: the resort does not declare it and too many runs are unnamed on OpenStreetMap.",
    pistesInconnues: "number unknown",
    estimation: "estimate",
    kmDePistes: "km of runs",
    ouverturesJour: "Open today",
    ouverturesDernieres: "Last known openings",
    pistesEtRemontees: "Runs and lifts",
    typesRemontees: "Lift types",
    sourcesMethode: "Sources and method",
    saisonInconnue: "season not stated",
    survolCourt: "Fly over in 3D",
    remonteesCourt: "Lifts",
    noteEstimation: "Estimate from OpenStreetMap: each run name counts as one run.",
    nonBalise: "Unmarked high-mountain area: no run count.",
    forfaitAdulte: "Adult lift pass",
    demiJournee: "½ day",
    journee: "1 day",
    sixJours: "6 days",
    saison: "Season",
    enfant: "Child",
    senior: "Senior",
    gratuitMot: "free",
    gratuitPour: "Free:",
    notePrix: "Indicative 2026-2027 prices, taken from the resort website.",
    voirTarifs: "See prices",
    notePrixSkiradar: (nom: string | null, origine: string | null, saison: string | null) =>
      `Prices published by skiradar.fr${nom ? ` for the “${nom}” pass` : ""}, from ${
        origine === "anmsm" ? "the French mountain resort mayors' association (ANMSM)" : "the resort website"
      }; ${saison ? `${saison} season` : "season not stated"}.`,
    relieA: (nom: string, km: number) => `Linked to ${nom}${km ? ` · ${km} km of runs` : ""}`,
    rechercher: "Search for a resort",
    aucuneStation: "No resort found",
    groupeStations: (n: number) => `${n} resorts: zoom in`,
    photo: "Aerial",
    titre3D: "Show the terrain in 3D",
    titrePhoto: "Show aerial photos",
    gestesTitre: "Moving around the map",
    maPosition: "My position",
    bandeauAltitude: "Altitude",
    bandeauVitesse: "Speed",
    bandeauMax: "Today's max",
    masquerBandeau: "Hide altitude and speed",
    afficherBandeau: "Show altitude and speed at the bottom of the map",
    positionRecherche: "Looking for the GPS position…",
    positionRefusee: "Position unavailable. Allow location for this site in the phone settings.",
    coordonnees: "GPS coordinates",
    altitudeGps: "Altitude (GPS)",
    vitesse: "Speed",
    vitesseMaxJour: "Today's top speed",
    copierPosition: "Copy my position",
    positionCopiee: "Position copied",
    copieImpossible: "Copy failed: write the coordinates down",
    appeler112: "Call 112",
    sms114: "Text 114",
    noteSecours:
      "112 does not take text messages: call it. In France, the phone then sends its position automatically and 114 takes emergency text messages. In Switzerland, Rega (air rescue) answers on 1414. GPS altitude ±10 to 30 m; speed is measured only while the app is open.",
    remonteesMot: ["lift", "lifts"],
    noteRemonteesStation: (n: number, source: string) =>
      `Total and openings declared by the resort (source: ${source}). Breakdown by type from OpenStreetMap, which lists ${n} lifts, some of them disused or link lifts. Purple line on the map.`,
    noteRemonteesOsm: "Lifts listed on OpenStreetMap. Purple line on the map.",
    gestesSouris: [
      ["Pan", "left-click and drag"],
      ["Tilt, rotate", "right-click and drag, or Ctrl and drag"],
      ["Zoom", "scroll wheel"],
      ["Back to north", "click the compass, bottom right"],
    ],
    gestesDoigts: [
      ["Pan", "drag one finger"],
      ["Zoom", "spread or pinch two fingers"],
      ["Rotate", "twist two fingers"],
      ["Tilt", "drag two fingers up or down"],
    ],
    previsions: "Forecast",
    neigeHaut: "Top (cm)",
    neigeBas: "Bottom (cm)",
    tempHaut: "Temp. at the top",
    aujourdhuiCourt: "Today",
    chargementPrevisions: "Loading the forecast…",
    previsionsIndisponibles: "Forecast unavailable at the moment.",
    notePrevisions: (haut: string, bas: string) =>
      `Fresh snow forecast per day, in cm, at ${haut} m and ${bas} m (in bold: 5 cm or more); minimum and maximum temperatures at ${haut} m. Source:`,
    arreterSurvol: "Stop the flyover",
    neige: "Snow",
    enBas: "at the bottom",
    enHaut: "at the top",
    derniereChute: "Last snowfall on",
    releveAujourdhui: "reported at",
    releveLe: "reported on",
    source: "Report (openings, snow on the ground):",
    pasDeBulletin: "No opening report published today. Check the resort website.",
    bulletinIndisponible: "Today's report is not available at the moment.",
    erreurDonnees: "Resort data could not be loaded. Reload the page.",
  },
} as const;

// Le stockage local peut être bloqué par le navigateur (cookies refusés) : on s'en passe alors.
export function langueInitiale(): Langue {
  let memo: string | null = null;
  try {
    memo = localStorage.getItem("langue");
  } catch {
    memo = null;
  }
  if (memo === "fr" || memo === "en") return memo;
  return (navigator.language ?? "").toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function memoriserLangue(langue: Langue) {
  try {
    localStorage.setItem("langue", langue);
  } catch {
    // choix non mémorisé : la langue du navigateur reprendra à la prochaine visite
  }
}

// Les tranches d'âge du tableau des prix sont saisies en français ; traduction pour l'anglais.
export function ages(texte: string, langue: Langue): string {
  if (langue === "fr") return texte;
  return texte
    .replace(/moins de (\d+) ans/g, "under $1")
    .replace(/(\d+) ans et plus/g, "$1 and over")
    .replace(/nés en (\d+) ou avant/g, "born $1 or earlier")
    .replace(/nés en (\d+) et après/g, "born $1 or later")
    .replace(/nés en (\d+)-(\d+)/g, "born $1-$2")
    .replace(/(\d+)-(\d+) ans/g, "$1-$2 years")
    .replace(/ et /g, " and ");
}
