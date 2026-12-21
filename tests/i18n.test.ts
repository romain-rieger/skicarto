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
});

describe("TEXTES : les deux langues ont les mêmes clés", () => {
  const cles = (o: object): string[] =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? cles(v).map((c) => `${k}.${c}`) : [k]));
  it("aucune clé ne manque en anglais ou en français", () => {
    expect(cles(TEXTES.en).sort()).toEqual(cles(TEXTES.fr).sort());
  });
});
