// Règles d'affichage de la fiche station (fonctions pures, sans carte ni navigateur).
import { describe, expect, it } from "vitest";
import { celluleNeige, comptagePistes, comptageRemontees, degres, echapper, formaterEuros, lienSur, partOuverte, pistesOuvertes } from "../src/logique";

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
