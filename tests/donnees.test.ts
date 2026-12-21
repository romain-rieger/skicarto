// Cohérence des fichiers produits par « npm run data » et « npm run direct ».
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const lire = (f: string) => JSON.parse(fs.readFileSync(f, "utf8"));
const corrections = lire("scripts/corrections.json").stations;
const stations = lire("public/data/stations.geojson").features.map((f: any) => f.properties);
const familles = new Set(["telepherique", "telecabine", "telemix", "telesiege", "funiculaire", "teleski", "fil_neige", "tapis", "autre"]);
const couleurs = new Set(["verte", "bleue", "rouge", "noire", "itineraire", "autre"]);

describe("stations.geojson", () => {
  it("couvre toute la France : plus de 200 stations, chacune une seule fois", () => {
    expect(stations.length).toBeGreaterThan(200);
    const slugs = stations.map((p: any) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
  it("applique les corrections manuelles (identifiants gardés, domaines étrangers exclus)", () => {
    for (const [id, c] of Object.entries<any>(corrections)) {
      const s = stations.find((p: any) => p.id === id);
      if (c.exclure) expect(s, id).toBeUndefined();
      else if (c.slug) expect(s?.slug, id).toBe(c.slug);
    }
  });
  it("donne pour chaque station un nom, un cadre, un point de vue et des altitudes cohérentes", () => {
    for (const p of stations) {
      expect(p.nom, p.slug).toBeTruthy();
      expect(p.bbox, p.slug).toHaveLength(4);
      expect(p.vue?.centre, p.slug).toHaveLength(2);
      expect(typeof p.kmTotal, p.slug).toBe("number");
      if (p.altMin != null && p.altMax != null) expect(p.altMin, p.slug).toBeLessThanOrEqual(p.altMax);
    }
  });
  it("reste léger pour l'ouverture de l'appli (< 500 Ko)", () => {
    expect(fs.statSync("public/data/stations.geojson").size).toBeLessThan(5e5);
  });
  it("rattache les stations d'un grand domaine à ce domaine (Courchevel → Les Trois Vallées)", () => {
    expect(stations.find((p: any) => p.nom === "Courchevel")?.relie?.nom).toBe("Les Trois Vallées");
  });
});

describe("domaines/<slug>.json : pistes et remontées de chaque station", () => {
  it("existe pour chaque station, léger (< 1 Mo), avec des couleurs et familles connues", () => {
    for (const p of stations) {
      const fichier = `public/data/domaines/${p.slug}.json`;
      expect(fs.existsSync(fichier), fichier).toBe(true);
      expect(fs.statSync(fichier).size, fichier).toBeLessThan(1e6);
      const d = lire(fichier);
      for (const f of d.pistes.features) {
        expect(couleurs.has(f.properties.couleur), fichier).toBe(true);
        expect(f.properties.domaine).toBe(p.id);
      }
      for (const f of d.remontees.features) expect(familles.has(f.properties.famille), fichier).toBe(true);
    }
  });
});

describe("direct.json", () => {
  it("a une entrée pour chaque station associée à une fiche SkiRadar", () => {
    const direct = lire("public/data/direct.json");
    for (const p of stations.filter((s: any) => s.skiradar)) expect(direct.stations, p.slug).toHaveProperty(p.slug);
  });
});

describe("prix des forfaits relevés à la main (donnees/prix-forfaits-*.csv)", () => {
  const grandes = stations.slice(0, 40); // stations.geojson est trié par km de pistes décroissants
  it("couvrent au moins 30 des 40 plus grandes stations", () => {
    expect(grandes.filter((p: any) => p.prix).length).toBeGreaterThanOrEqual(30);
  });
  it("donnent chacun la journée adulte et l'adresse de la page des tarifs", () => {
    for (const p of stations.filter((s: any) => s.prix)) {
      expect(p.prix.adulte_journee, p.slug).toBeGreaterThan(0);
      expect(p.prix.source, p.slug).toMatch(/^https:\/\/\S+$/);
    }
  });
});
