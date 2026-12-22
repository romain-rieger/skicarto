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

describe("liens vers les sites des stations (donnees/liens-sites.csv)", () => {
  const lignes = fs.readFileSync("donnees/liens-sites.csv", "utf8").replace(/^\uFEFF/, "").trim().split("\n").slice(1).map((l) => l.split(";"));
  const etat = new Map(lignes.map(([url, e]) => [url, e]));
  it("a vérifié le lien de chaque station", () => {
    for (const p of stations.filter((s: any) => s.site)) expect(etat.has(p.site), `${p.slug} ${p.site}`).toBe(true);
  });
  it("n'affiche aucun lien cassé", () => {
    for (const p of stations.filter((s: any) => s.site)) expect(etat.get(p.site), `${p.slug} ${p.site}`).not.toBe("casse");
  });
  it("pointe vers le site actuel de l'Alpe du Grand Serre", () => {
    expect(stations.find((s: any) => s.slug === "l-alpe-du-grand-serre").site).toBe("https://www.matheysine-tourisme.com/fr/alpedugrandserre/");
  });
  it("n'envoie pas vers des domaines repris par d'autres sites", () => {
    const sites = stations.map((s: any) => s.site ?? "");
    for (const d of ["labresse-brabant.com", "ermitage-resort.com", "alpedugrandserre.info", "poli.fr"]) expect(sites.some((u: string) => u.includes(d)), d).toBe(false);
  });
});

describe("direct.json", () => {
  it("n'attribue pas à Xonrupt-Longemer les pistes de Gérardmer", () => {
    expect(lire("public/data/direct.json").stations["xonrupt-longemer"].chiffres).toBeNull();
  });
  it("associe les petits domaines du Vercors et du Jura à leur fiche SkiRadar", () => {
    const attendu: Record<string, string> = { "les-coulmes": "col-de-romeyere", "les-hautes-combes": "le-manon" };
    for (const [slug, fiche] of Object.entries(attendu))
      expect(stations.find((s: any) => s.slug === slug)?.skiradar, slug).toBe(fiche);
  });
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

describe("Suisse : Valais et Alpes vaudoises", () => {
  const suisses = stations.filter((p: any) => p.pays === "CH");
  it("ajoute les grands domaines valaisans et vaudois, avec leur pays", () => {
    expect(suisses.length).toBeGreaterThan(40);
    for (const nom of ["Zermatt", "Aletsch Arena", "Crans-Montana", "Saas-Fee"]) expect(suisses.some((p: any) => p.nom.startsWith(nom)), nom).toBe(true);
    for (const p of stations) expect(["FR", "CH"], p.slug).toContain(p.pays);
  });
  it("laisse de côté le Jura vaudois (Sainte-Croix)", () => {
    expect(stations.some((p: any) => /Sainte-Croix/.test(p.nom))).toBe(false);
  });
  it("n'associe aucune fiche SkiRadar (source française) à une station suisse", () => {
    for (const p of suisses) expect(p.skiradar, p.slug).toBeNull();
  });
  it("fournit un contour de la Suisse léger pour le fond swisstopo", () => {
    expect(fs.statSync("public/data/suisse.json").size).toBeLessThan(2e5);
    expect(lire("public/data/suisse.json").type).toBe("MultiPolygon");
  });
});

describe("Suisse : bulletins LiftRadar", () => {
  const direct = lire("public/data/direct.json");
  it("rattache les grandes stations suisses à leurs fiches LiftRadar", () => {
    const par = (slug: string) => stations.find((p: any) => p.slug === slug)?.liftradar;
    expect(par("zermatt")).toContain("zermatt");
    expect(par("4-vallees")).toEqual(expect.arrayContaining(["verbier", "nendaz", "veysonnaz", "thyon"]));
    expect(par("villars-gryon-les-diablerets")).toEqual(expect.arrayContaining(["villars", "gryon", "les-diablerets"]));
    for (const p of stations.filter((s: any) => s.pays === "FR")) expect(p.liftradar ?? null, p.slug).toBeNull();
  });
  it("a une entrée dans direct.json pour chaque station rattachée à LiftRadar", () => {
    for (const p of stations.filter((s: any) => s.liftradar)) expect(direct.stations, p.slug).toHaveProperty(p.slug);
  });
});

describe("Suisse : prix des forfaits en francs suisses", () => {
  const suisses = stations.filter((p: any) => p.pays === "CH").slice(0, 20);
  it("couvrent au moins 14 des 20 plus grandes stations suisses", () => {
    expect(suisses.filter((p: any) => p.prix).length).toBeGreaterThanOrEqual(14);
  });
  it("restent dans une fourchette plausible pour une journée adulte (40 à 150 CHF)", () => {
    for (const p of suisses.filter((s: any) => s.prix)) {
      expect(p.prix.adulte_journee, p.slug).toBeGreaterThanOrEqual(40);
      expect(p.prix.adulte_journee, p.slug).toBeLessThanOrEqual(150);
    }
  });
});
