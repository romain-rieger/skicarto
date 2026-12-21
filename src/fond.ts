// Fond de carte mixte : IGN en France, swisstopo en Suisse, découpés à la frontière.
// MapLibre demande les tuiles « mixte://plan/{z}/{x}/{y} » (ou photo) ; chaque tuile est classée
// par rapport au contour de la Suisse (public/data/suisse.json) :
//   dehors : tuile IGN seule ; dedans : tuile swisstopo seule ;
//   bord : tuile IGN, puis tuile swisstopo dessinée seulement à l'intérieur du contour.
import * as maplibregl from "maplibre-gl";
import { classerTuile, type Contour } from "./logique";

const TAILLE = 256;

const ign = (couche: string, format: string, grille: string) => (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}&STYLE=normal&TILEMATRIXSET=${grille}&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=${format}`;
const swisstopo = (couche: string) => (z: number, x: number, y: number) =>
  `https://wmts.geo.admin.ch/1.0.0/${couche}/default/current/3857/${z}/${x}/${y}.jpeg`;

const FONDS = {
  plan: { ign: ign("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png", "PM"), suisse: swisstopo("ch.swisstopo.pixelkarte-farbe") },
  photo: { ign: ign("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg", "PM_0_19"), suisse: swisstopo("ch.swisstopo.swissimage") },
};

export const ATTRIBUTION_SWISSTOPO = '<a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener">© swisstopo</a>';

async function telecharger(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.arrayBuffer();
}

// Contour de la Suisse projeté en pixels de la tuile (Web Mercator), anneaux et trous en règle pair-impair.
function decouper(ctx: OffscreenCanvasRenderingContext2D, contour: Contour, z: number, x: number, y: number) {
  const n = 2 ** z;
  const px = (lon: number) => (((lon + 180) / 360) * n - x) * TAILLE;
  const py = (lat: number) => {
    const r = (lat * Math.PI) / 180;
    return (((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - y) * TAILLE;
  };
  ctx.beginPath();
  for (const poly of contour)
    for (const anneau of poly) {
      anneau.forEach(([lon, lat], i) => (i ? ctx.lineTo(px(lon), py(lat)) : ctx.moveTo(px(lon), py(lat))));
      ctx.closePath();
    }
  ctx.clip("evenodd");
}

export function installerFondMixte(urlContour: string) {
  const contour: Promise<Contour | null> = fetch(urlContour)
    .then((r) => (r.ok ? r.json() : null))
    .then((g) => (g ? (g.coordinates as Contour) : null))
    .catch(() => null); // sans contour : fond IGN partout

  maplibregl.addProtocol("mixte", async (params, abort) => {
    const [, fond, zs, xs, ys] = params.url.match(/^mixte:\/\/(plan|photo)\/(\d+)\/(\d+)\/(\d+)$/) ?? [];
    const [z, x, y] = [Number(zs), Number(xs), Number(ys)];
    const urls = FONDS[fond as keyof typeof FONDS];
    const c = await contour;
    const place = c ? classerTuile(z, x, y, c) : "dehors";
    const signal = abort.signal;
    if (place === "dehors") return { data: await telecharger(urls.ign(z, x, y), signal) };
    if (place === "dedans") {
      try {
        return { data: await telecharger(urls.suisse(z, x, y), signal) };
      } catch (err) {
        if (signal.aborted) throw err;
        return { data: await telecharger(urls.ign(z, x, y), signal) }; // swisstopo indisponible
      }
    }
    // Tuile coupée par la frontière : assemblage des deux fonds.
    const [a, b] = await Promise.allSettled([telecharger(urls.ign(z, x, y), signal), telecharger(urls.suisse(z, x, y), signal)]);
    if (b.status === "rejected" && a.status === "fulfilled") return { data: a.value };
    if (a.status === "rejected" && b.status === "fulfilled") return { data: b.value };
    if (a.status === "rejected") throw a.reason;
    const toile = new OffscreenCanvas(TAILLE, TAILLE);
    const ctx = toile.getContext("2d")!;
    ctx.drawImage(await createImageBitmap(new Blob([a.value])), 0, 0, TAILLE, TAILLE);
    decouper(ctx, c!, z, x, y);
    ctx.drawImage(await createImageBitmap(new Blob([(b as PromiseFulfilledResult<ArrayBuffer>).value])), 0, 0, TAILLE, TAILLE);
    const blob = await toile.convertToBlob({ type: fond === "photo" ? "image/jpeg" : "image/png", quality: 0.9 });
    return { data: await blob.arrayBuffer() };
  });
}
