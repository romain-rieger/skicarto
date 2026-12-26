// Vérifie que le relief 3D n'a pas de trou autour des stations, au niveau de détail maximal utilisé.
// Pour chaque station : toutes les tuiles du domaine, plus une tuile de marge. Code de sortie 1 en cas de trou.
// Usage : npm run relief            (niveau de src/relief.ts)
//         npm run relief -- 12      (autre niveau ; environ 300 Mo lus au niveau 13, bien plus au-delà)
import fs from "node:fs";
import zlib from "node:zlib";
import { RELIEF } from "../src/relief.ts";

const zoom = Number(process.argv[2] ?? RELIEF.maxzoom);
const stations = JSON.parse(fs.readFileSync(new URL("../public/data/stations.geojson", import.meta.url))).features.map((f) => f.properties);

const colonne = (lon) => Math.floor(((lon + 180) / 360) * 2 ** zoom);
const rang = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** zoom);

// Altitude la plus basse d'une image PNG « terrarium » (RVB ou RVBA, 8 bits, non entrelacée).
function altitudeMin(png) {
  let o = 8, largeur = 0, hauteur = 0, type = 0;
  const donnees = [];
  while (o < png.length) {
    const n = png.readUInt32BE(o);
    const nom = png.toString("ascii", o + 4, o + 8);
    const bloc = png.subarray(o + 8, o + 8 + n);
    if (nom === "IHDR") [largeur, hauteur, type] = [bloc.readUInt32BE(0), bloc.readUInt32BE(4), bloc[9]];
    if (nom === "IDAT") donnees.push(bloc);
    o += 12 + n;
  }
  const pas = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!pas) throw new Error(`PNG de type ${type} non pris en charge`);
  const brut = zlib.inflateSync(Buffer.concat(donnees));
  const long = largeur * pas;
  let avant = Buffer.alloc(long), min = Infinity, p = 0;
  for (let y = 0; y < hauteur; y++) {
    const filtre = brut[p++];
    const ligne = Buffer.from(brut.subarray(p, p + long));
    p += long;
    for (let x = 0; x < long; x++) {
      const a = x >= pas ? ligne[x - pas] : 0, b = avant[x], c = x >= pas ? avant[x - pas] : 0;
      let v = 0;
      if (filtre === 1) v = a;
      else if (filtre === 2) v = b;
      else if (filtre === 3) v = (a + b) >> 1;
      else if (filtre === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      ligne[x] = (ligne[x] + v) & 255;
    }
    for (let x = 0; x < long; x += pas) min = Math.min(min, ligne[x] * 256 + ligne[x + 1] + ligne[x + 2] / 256 - 32768);
    avant = ligne;
  }
  return min;
}

const tuiles = new Map(); // « x/y » → noms des stations concernées
for (const s of stations) {
  const [o, sud, e, nord] = s.bbox;
  for (let x = colonne(o) - 1; x <= colonne(e) + 1; x++)
    for (let y = rang(nord) - 1; y <= rang(sud) + 1; y++) {
      const t = `${x}/${y}`;
      tuiles.set(t, (tuiles.get(t) ?? new Set()).add(s.nom));
    }
}

const liste = [...tuiles.keys()];
const trous = new Set(), erreurs = [];
let plusBas = Infinity;
for (let i = 0; i < liste.length; i += 16) {
  await Promise.all(
    liste.slice(i, i + 16).map(async (t) => {
      const url = RELIEF.url.replace("{z}/{x}/{y}", `${zoom}/${t}`);
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error(String(r.status));
        // Sous −500 m : pixel sans donnée (aucune station n'est si bas).
        const min = altitudeMin(Buffer.from(await r.arrayBuffer()));
        if (min < -500) tuiles.get(t).forEach((n) => trous.add(n));
        else plusBas = Math.min(plusBas, min);
      } catch (err) {
        erreurs.push(`${url} : ${err.message}`);
      }
    })
  );
}

console.log(`Relief, niveau ${zoom} : ${liste.length} tuiles lues, ${trous.size} station(s) avec un trou, ${erreurs.length} erreur(s). Altitude la plus basse hors trous : ${Math.round(plusBas)} m.`);
if (trous.size) console.log([...trous].sort().join("\n"));
if (erreurs.length) console.log(erreurs.slice(0, 10).join("\n"));
process.exitCode = trous.size || erreurs.length ? 1 : 0;
