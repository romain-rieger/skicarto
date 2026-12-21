import { defineConfig } from "vite";

// base "./" : le site fonctionne aussi depuis un sous-dossier (GitHub Pages).
// maplibre-gl est exclu du pré-empaquetage : sa version 6 charge son « worker »
// (calculs en arrière-plan) par un chemin relatif que le pré-empaquetage casse.
export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: 5173 },
  optimizeDeps: { exclude: ["maplibre-gl"] },
});
