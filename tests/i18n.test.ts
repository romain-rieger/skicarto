import { describe, expect, it } from "vitest";
import { TEXTES, ages } from "../src/i18n";

describe("ages : traduction des tranches d'âge des tableaux de prix", () => {
  it("laisse le français tel quel", () => {
    expect(ages("moins de 5 ans", "fr")).toBe("moins de 5 ans");
  });
  it("traduit les formes courantes en anglais", () => {
    expect(ages("moins de 5 ans", "en")).toBe("under 5");
    expect(ages("75 ans et plus", "en")).toBe("75 and over");
    expect(ages("5-12 ans", "en")).toBe("5-12 years");
    expect(ages("moins de 3 ans et 75 ans et plus", "en")).toBe("under 3 and 75 and over");
  });
  it("traduit les années de naissance des grilles suisses", () => {
    expect(ages("6-15 ans (nés en 2011-2020)", "en")).toBe("6-15 years (born 2011-2020)");
    expect(ages("65 ans et plus (nés en 1961 ou avant)", "en")).toBe("65 and over (born 1961 or earlier)");
    expect(ages("moins de 6 ans (nés en 2021 et après)", "en")).toBe("under 6 (born 2021 or later)");
  });
});

describe("TEXTES : les deux langues ont les mêmes clés", () => {
  const cles = (o: object): string[] =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? cles(v).map((c) => `${k}.${c}`) : [k]));
  it("aucune clé ne manque en anglais ou en français", () => {
    expect(cles(TEXTES.en).sort()).toEqual(cles(TEXTES.fr).sort());
  });
});

describe("note des prévisions de neige", () => {
  it("explique la mise en gras des fortes chutes, en français et en anglais", () => {
    expect(TEXTES.fr.notePrevisions("3 306", "1 124")).toContain("en gras : 5 cm ou plus");
    expect(TEXTES.en.notePrevisions("3,306", "1,124")).toContain("in bold: 5 cm or more");
  });
});

describe("note des prix publiés par SkiRadar", () => {
  it("donne l'origine du prix et la saison, ou signale une saison absente", () => {
    expect(TEXTES.fr.notePrixSkiradar(null, "anmsm", null)).toContain("saison non précisée");
    expect(TEXTES.fr.notePrixSkiradar("La Plagne", "site-officiel", "2025-2026")).toContain("saison 2025-2026");
    expect(TEXTES.en.notePrixSkiradar(null, "anmsm", null)).toContain("season not stated");
  });
});
