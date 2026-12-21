// Préparation des données (scripts/) : lecture des tableaux annuels et du flux SkiRadar.
import { describe, expect, it } from "vitest";
import { COULEUR, FAMILLE, entreeDirect, lireCsvTexte } from "../scripts/lib.mjs";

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
    expect(entreeDirect(undefined)).toEqual({ fiche: null, chiffres: null, bulletin: null });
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
