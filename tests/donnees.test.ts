// Cohérence des fichiers produits par « npm run data » et « npm run direct ».
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const lire = (f: string) => JSON.parse(fs.readFileSync(f, "utf8"));
const zone = lire("scripts/zone.json");
const stations = lire("public/data/stations.geojson").features;
const pistes = lire("public/data/pistes.geojson").features;
const remontees = lire("public/data/remontees.geojson").features;

describe("stations.geojson", () => {
  it("contient chaque domaine de la zone, une seule fois", () => {
    const slugs = stations.map((f: any) => f.properties.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const d of zone.domaines) expect(slugs).toContain(d.slug);
  });
  it("donne pour chaque station un nom, un point de vue et des altitudes cohérentes", () => {
    for (const { properties: p } of stations) {
      expect(p.nom, p.slug).toBeTruthy();
      expect(p.vue?.centre, p.slug).toHaveLength(2);
      if (p.altMin != null && p.altMax != null) expect(p.altMin, p.slug).toBeLessThan(p.altMax);
    }
  });
});

describe("pistes et remontées", () => {
  it("n'utilisent que des couleurs et familles connues", () => {
    const couleurs = new Set(["verte", "bleue", "rouge", "noire", "itineraire", "autre"]);
    const familles = new Set(["telepherique", "telecabine", "telemix", "telesiege", "funiculaire", "teleski", "fil_neige", "tapis", "autre"]);
    for (const f of pistes) expect(couleurs.has(f.properties.couleur), f.properties.couleur).toBe(true);
    for (const f of remontees) expect(familles.has(f.properties.famille), f.properties.famille).toBe(true);
  });
  it("restent légères pour un chargement rapide (< 2 Mo par fichier)", () => {
    for (const f of ["pistes", "remontees", "stations"]) expect(fs.statSync(`public/data/${f}.geojson`).size).toBeLessThan(2e6);
  });
});

describe("direct.json", () => {
  it("a une entrée pour chaque domaine de la zone", () => {
    const direct = lire("public/data/direct.json");
    for (const d of zone.domaines) expect(direct.stations).toHaveProperty(d.slug);
  });
});
