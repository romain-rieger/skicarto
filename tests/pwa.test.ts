// Version installable (PWA) : manifeste, icônes et service worker.
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const manifeste = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8"));
const html = fs.readFileSync("index.html", "utf8");
const sw = fs.readFileSync("public/sw.js", "utf8");

// Dimensions d'une image PNG, lues dans son en-tête.
const taillePng = (f: string) => {
  const b = fs.readFileSync(f);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe("manifeste", () => {
  it("décrit une appli autonome nommée SkiCarto", () => {
    expect(manifeste.name).toBe("SkiCarto");
    expect(manifeste.short_name.length).toBeLessThanOrEqual(12);
    expect(manifeste.display).toBe("standalone");
  });
  it("utilise des chemins relatifs, pour fonctionner sous /skicarto/ sur GitHub Pages", () => {
    expect(manifeste.start_url.startsWith("/")).toBe(false);
    expect(manifeste.scope.startsWith("/")).toBe(false);
    for (const i of manifeste.icons) expect(i.src.startsWith("/")).toBe(false);
  });
  it("fournit des icônes PNG 192 et 512 px qui existent, dont une « maskable » (Android)", () => {
    for (const i of manifeste.icons) {
      const [l, h] = i.sizes.split("x").map(Number);
      expect(taillePng(`public/${i.src}`)).toEqual([l, h]);
    }
    const tailles = manifeste.icons.map((i: any) => i.sizes);
    expect(tailles).toContain("192x192");
    expect(tailles).toContain("512x512");
    expect(manifeste.icons.some((i: any) => i.purpose === "maskable")).toBe(true);
  });
});

describe("index.html", () => {
  it("relie le manifeste et l'icône iPhone (180 px)", () => {
    expect(html).toContain('rel="manifest" href="manifest.webmanifest"');
    const icone = html.match(/rel="apple-touch-icon"[^>]*href="([^"]+)"/)?.[1];
    expect(icone).toBeTruthy();
    expect(taillePng(`public/${icone}`)).toEqual([180, 180]);
  });
});

describe("service worker", () => {
  it("met en cache des fichiers qui existent", () => {
    const liste = JSON.parse(sw.match(/const COQUILLE = (\[[^\]]*\])/)![1].replace(/'/g, '"'));
    for (const f of liste) if (f !== "./") expect(fs.existsSync(`public/${f.replace("./", "")}`) || f === "./index.html", f).toBe(true);
  });
  it("relit toujours le bulletin du jour sur le réseau avant le cache", () => {
    expect(sw).toMatch(/direct\.json[\s\S]*reseauDabord/);
  });
});

describe("affichage plein écran sur iPhone (appli installée)", () => {
  const css = fs.readFileSync("src/style.css", "utf8");
  const regle = (selecteur: string) => css.match(new RegExp(`\\n${selecteur.replace(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";
  it("le contenu ne passe pas sous la barre d'état (sinon iOS l'affiche flouté)", () => {
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="default"');
    expect(html).not.toContain("black-translucent");
  });
  it("en appli installée, la carte occupe toute la hauteur de l'écran, jusqu'en bas", () => {
    expect(css).toMatch(/@media \(display-mode: standalone\) \{\s*#carte \{[^}]*height: 100lvh/);
  });
});

describe("fiche station", () => {
  const css = fs.readFileSync("src/style.css", "utf8");
  const main = fs.readFileSync("src/main.ts", "utf8");
  it("garde la croix de fermeture visible pendant le défilement", () => {
    const regle = css.match(/\n\.fermer \{([^}]*)\}/)?.[1] ?? "";
    expect(regle).toMatch(/position:\s*sticky/);
  });
  it("n'a plus de trait violet devant « Remontées mécaniques »", () => {
    expect(main).not.toContain("trait-remontee");
  });
});

describe("bandeau des mesures GPS", () => {
  it("existe dans la page, masqué au départ, avec une croix pour le masquer", () => {
    expect(html).toMatch(/<div id="bandeau-gps" class="bandeau-gps" hidden/);
    expect(html).toContain('id="masquer-bandeau"');
  });
});

describe("prévisions de neige", () => {
  it("met les fortes chutes en gras ardoise, pas en bleu (confusion avec les pistes bleues)", () => {
    const css = fs.readFileSync("src/style.css", "utf8");
    const regle = css.match(/\.previsions \.fort \{([^}]*)\}/)?.[1] ?? "";
    expect(regle).toMatch(/font-weight:\s*700/);
    expect(regle).toMatch(/color:\s*var\(--ardoise\)/);
  });
});

describe("icônes pour les navigateurs autres que Safari (Firefox, Chrome sur iPhone)", () => {
  it("propose des icônes PNG avec leur taille, pas seulement le SVG", () => {
    expect(html).toMatch(/<link rel="icon" type="image\/png" sizes="32x32" href="icones\/icone-32\.png"/);
    expect(html).toMatch(/<link rel="icon" type="image\/png" sizes="192x192" href="icones\/icone-192\.png"/);
    expect(html).toMatch(/<link rel="apple-touch-icon" sizes="180x180" href="icones\/apple-touch-icon\.png"/);
  });
  it("fournit un favicon.ico et une icône 32 px", () => {
    expect(fs.existsSync("public/favicon.ico")).toBe(true);
    expect(fs.existsSync("public/icones/icone-32.png")).toBe(true);
  });
});

describe("barre d'état de l'appli installée (iOS 26 et suivants)", () => {
  // iOS floute le haut de la page sauf si un élément fixe, opaque, sur toute la largeur,
  // touche le bord haut : il en reprend alors la couleur sous l'heure et la batterie.
  const css = fs.readFileSync("src/style.css", "utf8");
  const regle = css.match(/\n\.bord-statut \{([^}]*)\}/)?.[1] ?? "";
  it("place une bande fixe pleine largeur au bord haut de la page", () => {
    expect(html).toContain('<div class="bord-statut" aria-hidden="true"></div>');
    expect(regle).toMatch(/position:\s*fixed/);
    expect(regle).toMatch(/top:\s*0/);
    expect(regle).toMatch(/left:\s*0/);
    expect(regle).toMatch(/right:\s*0/);
  });
  it("assez haute (plus de 10 px) et colorée pour qu'iOS lise sa couleur, sans flou CSS", () => {
    expect(Number(regle.match(/height:\s*(\d+)px/)?.[1])).toBeGreaterThan(10);
    expect(regle).toMatch(/background-color:\s*var\(--neige\)/);
    expect(regle).not.toContain("backdrop-filter");
  });
  it("reste invisible dans la page et ne bloque pas les gestes sur la carte", () => {
    expect(regle).toMatch(/background-clip:\s*text/);
    expect(regle).toMatch(/pointer-events:\s*none/);
  });
});

describe("noms des stations sur la carte", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  const couche = main.slice(main.indexOf('id: "stations-nom"'), main.indexOf('id: "stations-nom"') + 900);
  it("se distinguent des noms de villes IGN : texte blanc sur halo ardoise", () => {
    expect(couche).toMatch(/"text-color": "#FFFFFF"/);
    expect(couche).toMatch(/"text-halo-color": "#1F2A36"/);
  });
});

describe("fond de carte en Suisse", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  it("passe par le fond mixte IGN / swisstopo, avec la mention de swisstopo", () => {
    expect(main).toMatch(/installerFondMixte\(/);
    expect(main).toMatch(/"mixte:\/\/plan\/\{z\}\/\{x\}\/\{y\}"/);
    expect(main).toMatch(/"mixte:\/\/photo\/\{z\}\/\{x\}\/\{y\}"/);
    expect(main).toMatch(/ATTRIBUTION_SWISSTOPO/);
  });
  it("affiche les prix dans la devise de la station", () => {
    expect(main).toMatch(/formaterPrix\(v, langue, s\.pays === "CH" \? "CHF" : "EUR"\)/);
  });
});

describe("service worker : contour de la Suisse", () => {
  it("garde suisse.json en cache comme les autres données", () => {
    expect(sw).toMatch(/suisse\.json/);
  });
});

describe("Suisse : sources et secours", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  const i18n = fs.readFileSync("src/i18n.ts", "utf8");
  it("cite LiftRadar (CC BY 4.0) et ses sources pour un bulletin suisse", () => {
    expect(main).toMatch(/b\.source === "liftradar"/);
    expect(main).toMatch(/liftradar\.eu/);
    expect(main).toMatch(/infosnow\.ch/);
  });
  it("donne le numéro de la Rega pour la Suisse, en français et en anglais", () => {
    expect(i18n.match(/1414/g)?.length).toBe(2);
  });
});

describe("Suisse : textes de la fiche", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  const i18n = fs.readFileSync("src/i18n.ts", "utf8");
  it("nomme la source des remontées ouvertes selon le pays", () => {
    expect(main).toMatch(/t\.noteRemonteesStation\(s\.nbRemontees, s\.pays === "CH" \? "liftradar\.eu" : "skiradar\.fr"\)/);
  });
  it("ne réserve plus les photos aériennes à l'IGN", () => {
    expect(i18n).not.toMatch(/titrePhoto: ".*IGN/);
  });
});

describe("prix : remarque du tableau annuel", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  it("affiche la remarque (tarif dynamique, conditions) dans la fiche, en français seulement car saisie en français", () => {
    expect(main).toMatch(/p\?\.remarque && langue === "fr"/);
  });
});
