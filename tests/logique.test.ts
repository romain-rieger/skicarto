// Règles d'affichage de la fiche station (fonctions pures, sans carte ni navigateur).
import { describe, expect, it } from "vitest";
import { celluleNeige, comptagePistes, comptageRemontees, degres, echapper, formaterEuros, formaterPrix, classerTuile, lienSur, partOuverte, pistesOuvertes, PALIERS_PASTILLE, expressionRayon, prixAffiches, rayonPastille, rechercherStations, stationsVisibles, categorieTemps, filtrerStations } from "../src/logique";

const osm = { verte: 14, bleue: 45, rouge: 18, noire: 11 };
const station = (officiel: any = null) => ({ officiel, pistesOsm: osm, kmTotal: 180.4 });

describe("comptagePistes : choix de la source du nombre de pistes", () => {
  it("prend d'abord les chiffres déclarés par la station (SkiRadar), avec les pistes ouvertes par couleur", () => {
    const direct = {
      chiffres: { vertes: 18, bleues: 47, rouges: 17, noires: 14, km: 220 },
      bulletin: { parNiveau: { vertes: { ouvertes: 9 }, bleues: { ouvertes: 31 }, rouges: { ouvertes: 13 }, noires: { ouvertes: 3 } } },
    };
    const c = comptagePistes(station(), direct as any);
    expect(c.source).toBe("station");
    expect(c.total).toBe(96);
    expect(c.km).toBe(220);
    expect(c.parCouleur).toEqual({ verte: 18, bleue: 47, rouge: 17, noire: 14 });
    expect(c.ouvertes).toEqual({ verte: 9, bleue: 31, rouge: 13, noire: 3 });
  });

  it("se rabat sur le tableau annuel quand la station ne déclare rien", () => {
    const officiel = { pistes_vertes: 3, pistes_bleues: 1, pistes_rouges: 2, pistes_noires: 2, pistes_total: 8, km_pistes: 15 };
    const c = comptagePistes(station(officiel), { chiffres: null, bulletin: null } as any);
    expect(c).toMatchObject({ source: "tableau", total: 8, km: 15, ouvertes: null });
  });

  it("n'invente pas de chiffre pour un domaine non balisé présent dans le tableau", () => {
    const officiel = { pistes_vertes: null, pistes_bleues: null, pistes_rouges: null, pistes_noires: null, pistes_total: null, km_pistes: null };
    const c = comptagePistes(station(officiel), null);
    expect(c).toMatchObject({ source: "aucun", total: null, km: null });
  });

  it("estime à partir d'OpenStreetMap en dernier recours", () => {
    const c = comptagePistes(station(), undefined);
    expect(c).toMatchObject({ source: "osm", total: 88, km: 180.4 });
  });

  it("n'annonce pas de total quand trop de pistes sont sans nom sur OpenStreetMap", () => {
    expect(comptagePistes({ ...station(), pistesOsmFiables: false, kmTotal: 1 }, null)).toMatchObject({ source: "osm", total: null, km: 1, kmOsm: true });
  });

  it("préfère le total du bulletin à l'estimation, sauf s'il ne liste qu'une partie des pistes", () => {
    const bulletin = (n: number) => ({ chiffres: null, bulletin: { pistesTotal: n, parNiveau: { vertes: { ouvertes: 5, total: n } } } }) as any;
    expect(comptagePistes(station(), bulletin(80))).toMatchObject({ source: "bulletin", total: 80, parCouleur: { verte: 80, bleue: null } });
    expect(comptagePistes(station(), bulletin(8))).toMatchObject({ source: "osm", total: 88 });
  });

  it("garde le kilométrage du tableau si la station ne le déclare pas", () => {
    const officiel = { pistes_vertes: 1, pistes_bleues: 1, pistes_rouges: 1, pistes_noires: 1, pistes_total: 4, km_pistes: 42 };
    const direct = { chiffres: { vertes: 1, bleues: 2, rouges: 3, noires: 4, km: null }, bulletin: null };
    expect(comptagePistes(station(officiel), direct as any).km).toBe(42);
  });
});

describe("formaterEuros", () => {
  it("affiche un tiret si le prix est inconnu", () => {
    expect(formaterEuros(null, "fr")).toBe("–");
  });
  it("affiche « gratuit » pour un prix nul", () => {
    expect(formaterEuros(0, "fr")).toBe("gratuit");
    expect(formaterEuros(0, "en")).toBe("free");
  });
  it("n'affiche pas de décimales pour un prix entier", () => {
    expect(formaterEuros(68, "fr")).toBe("68 €");
  });
  it("affiche deux décimales sinon, au format de la langue", () => {
    expect(formaterEuros(336.5, "fr")).toBe("336,50 €");
    expect(formaterEuros(336.5, "en")).toBe("336.50 €");
  });
  it("sépare les milliers", () => {
    expect(formaterEuros(1127.5, "fr").replace(/\s/g, " ")).toBe("1 127,50 €");
    expect(formaterEuros(1127.5, "en")).toBe("1,127.50 €");
  });
});

describe("celluleNeige : neige fraîche prévue, en cm", () => {
  it("affiche un tiret sans neige", () => {
    expect(celluleNeige(0)).toEqual({ texte: "–", fort: false });
  });
  it("affiche « <1 » pour une trace de neige", () => {
    expect(celluleNeige(0.3)).toEqual({ texte: "<1", fort: false });
  });
  it("arrondit au centimètre", () => {
    expect(celluleNeige(3.87)).toEqual({ texte: "4", fort: false });
  });
  it("met en avant les chutes d'au moins 5 cm", () => {
    expect(celluleNeige(4.62)).toEqual({ texte: "5", fort: true });
    expect(celluleNeige(12)).toEqual({ texte: "12", fort: true });
  });
});

describe("degres", () => {
  it("utilise le vrai signe moins", () => {
    expect(degres(-11.4)).toBe("−11");
  });
  it("n'affiche jamais « −0 »", () => {
    expect(degres(-0.2)).toBe("0");
  });
  it("arrondit les valeurs positives", () => {
    expect(degres(2.6)).toBe("3");
  });
});

describe("echapper", () => {
  it("neutralise le HTML des noms venant d'OpenStreetMap", () => {
    expect(echapper(`<b>Piste "A" & l'autre</b>`)).toBe("&lt;b&gt;Piste &quot;A&quot; &amp; l&#39;autre&lt;/b&gt;");
  });
});

describe("comptageRemontees : nombre de remontées et remontées ouvertes", () => {
  const s = { nbRemontees: 82 };
  it("prend le total et les ouvertes du bulletin de la station", () => {
    const d = { chiffres: null, bulletin: { remonteesOuvertes: 57, remonteesTotal: 68 } };
    expect(comptageRemontees(s, d as any)).toEqual({ source: "station", total: 68, ouvertes: 57 });
  });
  it("compte les remontées d'OpenStreetMap sans bulletin, sans inventer d'ouvertures", () => {
    expect(comptageRemontees(s, null)).toEqual({ source: "osm", total: 82, ouvertes: null });
  });
  it("garde le total OpenStreetMap si le bulletin ne donne pas de total", () => {
    const d = { chiffres: null, bulletin: { remonteesOuvertes: 12, remonteesTotal: null } };
    expect(comptageRemontees(s, d as any)).toEqual({ source: "osm", total: 82, ouvertes: null });
  });
});

describe("lienSur : seuls les liens web sont affichés", () => {
  it("garde les adresses http et https", () => {
    expect(lienSur("https://www.alpedhuez.com/")).toBe("https://www.alpedhuez.com/");
    expect(lienSur("http://la-grave.com")).toBe("http://la-grave.com");
  });
  it("refuse les autres protocoles, dont javascript:", () => {
    expect(lienSur("javascript:alert(1)")).toBeNull();
    expect(lienSur(" JavaScript:alert(1)")).toBeNull();
    expect(lienSur("data:text/html,<script>alert(1)</script>")).toBeNull();
  });
  it("refuse les valeurs vides ou mal formées", () => {
    expect(lienSur(null)).toBeNull();
    expect(lienSur(undefined)).toBeNull();
    expect(lienSur("")).toBeNull();
    expect(lienSur("www.exemple.fr")).toBeNull();
  });
});

describe("partOuverte : remplissage d'une jauge, en %", () => {
  it("donne la part ouverte", () => {
    expect(partOuverte(23, 37)).toBeCloseTo(62.16, 1);
  });
  it("reste entre 0 et 100 même si le bulletin dépasse le total déclaré", () => {
    expect(partOuverte(40, 37)).toBe(100);
    expect(partOuverte(0, 37)).toBe(0);
  });
  it("renvoie null sans ouvertures connues ou sans total", () => {
    expect(partOuverte(null, 37)).toBeNull();
    expect(partOuverte(5, null)).toBeNull();
    expect(partOuverte(5, 0)).toBeNull();
  });
});

describe("pistesOuvertes : total des pistes ouvertes du jour", () => {
  it("additionne les ouvertes par couleur", () => {
    expect(pistesOuvertes({ verte: 23, bleue: 24, rouge: 18, noire: 3 }, 70)).toBe(68);
  });
  it("prend le total du bulletin si le détail par couleur manque", () => {
    expect(pistesOuvertes(null, 70)).toBe(70);
  });
  it("renvoie null sans aucune information d'ouverture", () => {
    expect(pistesOuvertes(null, null)).toBeNull();
  });
});

describe("rayonPastille : taille du point selon les km de pistes", () => {
  it("grossit avec le domaine, du petit téléski au grand domaine", () => {
    expect(rayonPastille(0)).toBe(4);
    expect(rayonPastille(10)).toBeGreaterThan(rayonPastille(2));
    expect(rayonPastille(150)).toBeGreaterThan(rayonPastille(50));
    expect(rayonPastille(5000)).toBe(15);
  });
  it("correspond à l'expression MapLibre utilisée par la carte", () => {
    expect(expressionRayon()).toEqual(["interpolate", ["linear"], ["get", "kmTotal"], ...PALIERS_PASTILLE.flat()]);
  });
});

describe("stationsVisibles : stations dont le domaine touche la vue", () => {
  const st = (slug: string, bbox: number[]) => ({ slug, bbox });
  it("garde les domaines qui recoupent la vue, même en partie", () => {
    const liste = [st("dedans", [6.0, 45.0, 6.1, 45.1]), st("bord", [6.45, 45.0, 6.6, 45.1]), st("loin", [7.0, 46.0, 7.1, 46.1])];
    expect(stationsVisibles(liste, [5.9, 44.9, 6.5, 45.2]).map((s) => s.slug)).toEqual(["dedans", "bord"]);
  });
});

describe("rechercherStations : recherche par nom", () => {
  const liste = [
    { nom: "Méribel", kmTotal: 137 },
    { nom: "Les Ménuires", kmTotal: 111 },
    { nom: "Saint-Martin-de-Belleville", kmTotal: 20 },
    { nom: "Valmeinier", kmTotal: 30 },
  ];
  it("ignore accents et majuscules", () => {
    expect(rechercherStations(liste, "meri").map((s) => s.nom)).toEqual(["Méribel"]);
    expect(rechercherStations(liste, "MENUIRES").map((s) => s.nom)).toEqual(["Les Ménuires"]);
  });
  it("met d'abord les noms qui commencent par le texte, puis les plus grands domaines", () => {
    expect(rechercherStations(liste, "me").map((s) => s.nom)).toEqual(["Méribel", "Les Ménuires", "Valmeinier"]);
  });
  it("ne renvoie rien pour moins de deux lettres", () => {
    expect(rechercherStations(liste, "m")).toEqual([]);
  });
});

describe("prixAffiches : tableau annuel d'abord, sinon prix publiés par SkiRadar", () => {
  const forfait = { journee: 58, sixJours: 336.5, saison: 1127.5, enfantJournee: 47, nom: "Espace Alpe d'Huez", source: "https://x.fr", releveLe: "2026-12-08T18:00:00Z", saisonForfait: "2026-2027" };
  it("prend le tableau annuel s'il existe", () => {
    const tableau = { adulte_demi_journee: 59, adulte_journee: 68, adulte_6_jours: 336.5, adulte_saison: 1127.5 } as any;
    expect(prixAffiches(tableau, forfait)?.source).toBe("tableau");
  });
  it("reprend sinon le forfait SkiRadar, avec son nom", () => {
    const p = prixAffiches(null, forfait);
    expect(p).toMatchObject({ source: "skiradar", demiJournee: null, journee: 58, sixJours: 336.5, saison: 1127.5, enfant: 47, nomForfait: "Espace Alpe d'Huez" });
  });
  it("renvoie null sans aucun prix", () => {
    expect(prixAffiches(null, null)).toBeNull();
  });
});

describe("formaterPrix : prix dans la devise de la station", () => {
  it("écrit les euros comme formaterEuros et les francs suisses avec CHF", () => {
    expect(formaterPrix(68, "fr", "EUR")).toBe("68 €");
    expect(formaterPrix(79, "fr", "CHF")).toBe("79 CHF");
    expect(formaterPrix(92.5, "en", "CHF")).toBe("92.50 CHF");
    expect(formaterPrix(0, "fr", "CHF")).toBe("gratuit");
  });
});

describe("classerTuile : position d'une tuile de carte par rapport à la Suisse", () => {
  // Carré grossier autour du Valais, en degrés (anneau extérieur fermé).
  const carre = [[[[6.8, 45.8], [8.5, 45.8], [8.5, 46.6], [6.8, 46.6], [6.8, 45.8]]]];
  it("dit « dehors » pour une tuile loin du contour", () => {
    expect(classerTuile(12, 2113, 1470, carre)).toBe("dehors"); // Grenoble
  });
  it("dit « dedans » pour une tuile entièrement à l'intérieur", () => {
    expect(classerTuile(12, 2131, 1453, carre)).toBe("dedans"); // vers Sion
  });
  it("dit « bord » pour une tuile coupée par le contour", () => {
    expect(classerTuile(8, 132, 90, carre)).toBe("bord");
  });
});

describe("filtrerStations", () => {
  const liste = [
    { nom: "grande", altMax: 3400, kmTotal: 200 },
    { nom: "petite", altMax: 1400, kmTotal: 4 },
    { nom: "inconnue", altMax: null, kmTotal: 30 },
  ];
  const noms = (altMin: number, kmMin: number) => filtrerStations(liste, { altMin, kmMin }).map((s) => s.nom);
  it("garde toutes les stations sans filtre, même d'altitude inconnue", () => {
    expect(noms(0, 0)).toEqual(["grande", "petite", "inconnue"]);
  });
  it("écarte les altitudes trop basses ou inconnues", () => {
    expect(noms(2000, 0)).toEqual(["grande"]);
  });
  it("cumule les deux filtres, bornes comprises", () => {
    expect(noms(1400, 4)).toEqual(["grande", "petite"]);
    expect(noms(0, 30)).toEqual(["grande", "inconnue"]);
  });
});

describe("categorieTemps : codes météo d'Open-Meteo", () => {
  it("classe les codes courants", () => {
    expect([0, 2, 3, 48, 63, 81, 75, 86, 95].map(categorieTemps)).toEqual(
      ["soleil", "eclaircies", "couvert", "brouillard", "pluie", "pluie", "neige", "neige", "orage"]
    );
  });
  it("n'invente rien sans code connu", () => {
    expect(categorieTemps(undefined)).toBeNull();
    expect(categorieTemps(10)).toBeNull();
  });
});
