// Préparation des données (scripts/) : lecture des tableaux annuels et du flux SkiRadar.
import { describe, expect, it } from "vitest";
import { COULEUR, FAMILLE, entreeDirect, hierarchie, lireCsvTexte, nettoyerNom, partFrance, rapprocher, slugifier } from "../scripts/lib.mjs";

describe("lireCsvTexte", () => {
  const csv = "\uFEFFslug;station;adulte_journee;enfant_ages;remarque\r\nalpe-d-huez;Alpe d'Huez;68;5-12 ans;\r\nla-grave;La Grave;67.5;;non balisé\r\n";
  it("indexe les lignes par slug, enlève le BOM et accepte les fins de ligne Windows", () => {
    const t = lireCsvTexte(csv);
    expect(Object.keys(t)).toEqual(["alpe-d-huez", "la-grave"]);
    expect(t["alpe-d-huez"].station).toBe("Alpe d'Huez");
  });
  it("convertit les nombres et laisse le texte", () => {
    const t = lireCsvTexte(csv);
    expect(t["alpe-d-huez"].adulte_journee).toBe(68);
    expect(t["la-grave"].adulte_journee).toBe(67.5);
    expect(t["alpe-d-huez"].enfant_ages).toBe("5-12 ans");
  });
  it("remplace les cases vides par null", () => {
    const t = lireCsvTexte(csv);
    expect(t["alpe-d-huez"].remarque).toBeNull();
    expect(t["la-grave"].enfant_ages).toBeNull();
  });
});

describe("correspondances OpenStreetMap", () => {
  it("convertit la difficulté en couleur de piste française", () => {
    expect(COULEUR.novice).toBe("verte");
    expect(COULEUR.easy).toBe("bleue");
    expect(COULEUR.intermediate).toBe("rouge");
    expect(COULEUR.advanced).toBe("noire");
    expect(COULEUR.expert).toBe("noire");
    expect(COULEUR.freeride).toBe("itineraire");
  });
  it("regroupe les types de remontées par famille", () => {
    expect(FAMILLE.chair_lift).toBe("telesiege");
    expect(FAMILLE.gondola).toBe("telecabine");
    expect(FAMILLE.platter).toBe("teleski");
    expect(FAMILLE["t-bar"]).toBe("teleski");
    expect(FAMILLE.magic_carpet).toBe("tapis");
  });
});

describe("entreeDirect : flux SkiRadar → direct.json", () => {
  it("renvoie des champs vides pour une station absente du flux", () => {
    expect(entreeDirect(undefined)).toEqual({ fiche: null, chiffres: null, bulletin: null, forfait: null });
  });
  it("préfère le kilométrage du domaine relié", () => {
    const e = entreeDirect({ url: "u", pistes: { vertes: 1, bleues: 2, rouges: 3, noires: 4, km: 100, kmDomaineRelie: 220 } });
    expect(e.chiffres).toEqual({ vertes: 1, bleues: 2, rouges: 3, noires: 4, km: 220 });
    expect(e.bulletin).toBeNull();
  });
  it("reprend le bulletin du jour", () => {
    const e = entreeDirect({
      url: "u",
      neige: { releveLe: "2026-12-21T10:03:00Z", pistesOuvertes: 68, pistesTotal: 112, remonteesOuvertes: 57, remonteesTotal: 68, basCm: 87, hautCm: 190 },
    });
    expect(e.bulletin).toMatchObject({ pistesOuvertes: 68, remonteesTotal: 68, neigeBasCm: 87, neigeHautCm: 190, derniereChute: null });
  });
});

describe("slugifier : identifiant d'URL à partir du nom", () => {
  it("enlève accents, apostrophes et majuscules", () => {
    expect(slugifier("Alpe d'Huez Grand Domaine")).toBe("alpe-d-huez-grand-domaine");
    expect(slugifier("Méribel")).toBe("meribel");
    expect(slugifier("  Les 2 Alpes ")).toBe("les-2-alpes");
    expect(slugifier("Val Thorens - Orelle")).toBe("val-thorens-orelle");
  });
});

describe("partFrance : part des communes françaises d'un domaine", () => {
  const lieu = (pays: string) => ({ iso3166_1Alpha2: pays });
  it("vaut 1 pour un domaine entièrement français et 0 sans commune", () => {
    expect(partFrance([lieu("FR"), lieu("FR")])).toBe(1);
    expect(partFrance([])).toBe(0);
    expect(partFrance(undefined)).toBe(0);
  });
  it("donne la proportion pour un domaine frontalier", () => {
    expect(partFrance([lieu("FR"), lieu("CH"), lieu("CH"), lieu("FR")])).toBe(0.5);
  });
});

describe("hierarchie : stations et domaines reliés", () => {
  // Chaque piste liste les domaines OpenSkiMap auxquels elle appartient.
  const pistes = [
    ...Array(10).fill(["courchevel", "3v"]),
    ...Array(8).fill(["meribel", "3v"]),
    ["3v"],
    ...Array(6).fill(["seul"]),
    ...Array(5).fill(["flaine", "grand-massif"]),
    ...Array(15).fill(["grand-massif"]),
  ];
  const h = hierarchie(pistes);
  it("repère un domaine relié qui regroupe surtout d'autres stations et le masque", () => {
    expect(h.masques.has("3v")).toBe(true);
    expect(h.masques.has("courchevel")).toBe(false);
  });
  it("garde comme station un domaine dont la station incluse n'est qu'une petite partie", () => {
    expect(h.masques.has("grand-massif")).toBe(false);
  });
  it("donne le plus grand domaine relié de chaque station", () => {
    expect(h.relie("courchevel")).toBe("3v");
    expect(h.relie("flaine")).toBe("grand-massif");
    expect(h.relie("seul")).toBeNull();
    expect(h.relie("3v")).toBeNull();
  });
  it("affecte une piste à la station affichée la plus précise", () => {
    expect(h.stationDe(["courchevel", "3v"])).toBe("courchevel");
    expect(h.stationDe(["flaine", "grand-massif"])).toBe("flaine");
    expect(h.stationDe(["grand-massif"])).toBe("grand-massif");
    expect(h.stationDe(["3v"])).toBeNull(); // piste du seul domaine relié : rattachée ensuite à la station la plus proche
  });
});

describe("rapprocher : stations OpenSkiMap ↔ fiches SkiRadar", () => {
  const st = (id: string, nom: string, bbox: number[]) => ({ id, nom, bbox });
  const sr = (id: string, name: string, lat: number, lng: number, domaine = "") => ({ id, name, domaine, geo: { lat, lng } });
  const stations = [
    st("a", "Alpe d'Huez Grand Domaine", [6.0, 45.05, 6.15, 45.15]),
    st("b", "Les Deux Alpes", [6.1, 44.95, 6.2, 45.02]),
    st("c", "Col d'Ornon", [5.95, 44.97, 5.98, 45.0]),
  ];
  it("associe par le nom et la proximité, une fiche par station", () => {
    const r = rapprocher(stations, [sr("alpe-d-huez", "Alpe d'Huez", 45.09, 6.07), sr("les-deux-alpes", "Les 2 Alpes", 45.01, 6.12)]);
    expect(r.get("a")?.skiradar).toBe("alpe-d-huez");
    expect(r.get("b")?.skiradar).toBe("les-deux-alpes");
    expect(r.has("c")).toBe(false);
  });
  it("refuse une fiche lointaine même au nom proche", () => {
    const r = rapprocher(stations, [sr("alpe-d-huez", "Alpe d'Huez", 46.5, 6.9)]);
    expect(r.size).toBe(0);
  });
  it("accepte une fiche au nom différent si elle est dans le domaine", () => {
    const r = rapprocher(stations, [sr("vaujany", "Vaujany", 45.1, 6.1, "Alpe d'Huez Grand Domaine")]);
    expect(r.get("a")?.skiradar).toBe("vaujany");
  });
});

describe("entreeDirect : prix du forfait publiés par SkiRadar", () => {
  it("reprend le forfait adulte et son nom", () => {
    const e = entreeDirect({
      forfaits: { jourAdulte: 58, sixJoursAdulte: 336.5, saisonAdulte: 1127.5, jourEnfant: null, nomForfait: "Espace Alpe d'Huez", source: "site-officiel", sourceUrl: "https://x.fr", releveLe: "2026-12-08T18:26:57Z", saison: "2026-2027" },
    });
    expect(e.forfait).toEqual({ journee: 58, sixJours: 336.5, saison: 1127.5, enfantJournee: null, nom: "Espace Alpe d'Huez", origine: "site-officiel", source: "https://x.fr", releveLe: "2026-12-08T18:26:57Z", saisonForfait: "2026-2027" });
  });
  it("renvoie null sans prix", () => {
    expect(entreeDirect({ forfaits: { jourAdulte: null, sixJoursAdulte: null, saisonAdulte: null } }).forfait).toBeNull();
    expect(entreeDirect(undefined).forfait).toBeNull();
  });
});

describe("nettoyerNom : nom de station affiché", () => {
  it("retire « Domaine skiable », « Station de ski » et leurs articles", () => {
    expect(nettoyerNom("Domaine skiable Valberg")).toBe("Valberg");
    expect(nettoyerNom("Domaine Skiable Chamrousse")).toBe("Chamrousse");
    expect(nettoyerNom("Station de ski du Schnepfenried")).toBe("Schnepfenried");
    expect(nettoyerNom("Station du Col de Rousset")).toBe("Col de Rousset");
    expect(nettoyerNom("Station d'Asco-Stagnu")).toBe("Asco-Stagnu");
    expect(nettoyerNom("Station de Ski de Brameloup")).toBe("Brameloup");
  });
  it("laisse les autres noms tels quels", () => {
    expect(nettoyerNom("Alpe d'Huez Grand Domaine")).toBe("Alpe d'Huez Grand Domaine");
    expect(nettoyerNom("Ax 3 Domaines")).toBe("Ax 3 Domaines");
  });
});

describe("rapprocher : choix entre plusieurs fiches d'un même domaine", () => {
  const plagne = [{ id: "p", nom: "La Plagne", bbox: [6.6, 45.45, 6.8, 45.6] }];
  it("préfère la fiche qui porte le nom de la station à celle d'un village du domaine", () => {
    const fiches = [
      { id: "aime-2000", name: "Aime 2000", domaine: "La Plagne", geo: { lat: 45.55, lng: 6.68 } },
      { id: "la-plagne", name: "La Plagne", domaine: "La Plagne", geo: { lat: 45.5, lng: 6.7 } },
    ];
    expect(rapprocher(plagne, fiches).get("p")?.skiradar).toBe("la-plagne");
  });
  it("prend à défaut une fiche de ski alpin située dans le domaine, même au nom différent", () => {
    const liberte = [{ id: "l", nom: "Espace Liberté", bbox: [6.7, 46.2, 6.9, 46.3] }];
    const chatel = { id: "chatel", name: "Châtel", domaine: "Portes du Soleil", geo: { lat: 46.26, lng: 6.84 }, alpin: true };
    expect(rapprocher(liberte, [chatel]).get("l")?.skiradar).toBe("chatel");
    expect(rapprocher(liberte, [{ ...chatel, alpin: false }]).size).toBe(0);
    expect(rapprocher(liberte, [{ ...chatel, geo: { lat: 46.35, lng: 6.84 } }]).size).toBe(0);
  });
});
