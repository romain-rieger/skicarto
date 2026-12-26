// La politique de confidentialité doit nommer chaque service que l'appli contacte, et rester accessible depuis l'appli.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { RELIEF } from "../src/relief";

const lire = (f: string) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const page = lire("public/confidentialite.html");

describe("politique de confidentialité", () => {
  it("nomme les serveurs contactés par la carte", () => {
    const code = ["src/main.ts", "src/fond.ts", "index.html"].map(lire).join("\n") + RELIEF.url;
    // Adresses chargées par l'appli (et non les simples liens « href »).
    const hotes = [...code.matchAll(/(?<!href=")https:\/\/((?:api|data|wmts|tiles|s3|gc)\.[a-z0-9.-]+)/g)].map((m) => m[1]);
    expect(new Set(hotes).size).toBeGreaterThanOrEqual(6);
    for (const hote of hotes) expect(page).toContain(hote);
  });
  it("donne un contact et est liée depuis l'appli", () => {
    expect(page).toContain("mailto:");
    expect(lire("index.html")).toContain('href="confidentialite.html"');
  });
});
