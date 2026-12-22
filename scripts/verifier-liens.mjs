// Vérification des liens vers les sites des stations.
// Entrée : data-raw/liens-candidats.json (écrit par build-data.mjs : liens OpenStreetMap, SkiRadar et corrections).
// Sortie : donnees/liens-sites.csv (url;etat;code;page_finale;verifie_le), lu par build-data.mjs pour écarter les liens cassés.
// Usage : npm run liens (vérifie puis régénère les données).
import fs from "node:fs";
import { etatLien } from "./lib.mjs";

const urls = JSON.parse(fs.readFileSync("data-raw/liens-candidats.json", "utf8"));
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

async function tester(url) {
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    await r.body?.cancel();
    return { code: r.status, erreur: null, finale: r.url };
  } catch (e) {
    return { code: null, erreur: String(e.cause?.code ?? e.name), finale: "" };
  }
}

const jour = new Date().toISOString().slice(0, 10);
const lignes = ["url;etat;code;page_finale;verifie_le"];
const bilan = {};
for (let i = 0; i < urls.length; i += 12) {
  const lot = await Promise.all(urls.slice(i, i + 12).map(async (u) => [u, await tester(u)]));
  for (const [u, r] of lot) {
    const etat = etatLien(r);
    bilan[etat] = (bilan[etat] ?? 0) + 1;
    lignes.push([u, etat, r.code ?? r.erreur, r.finale, jour].join(";"));
    if (etat !== "ok") console.log(etat.padEnd(11), r.code ?? r.erreur, u);
  }
}
fs.writeFileSync("donnees/liens-sites.csv", "\uFEFF" + lignes.join("\n") + "\n");
console.log(`Liens : ${urls.length} vérifiés`, bilan);
