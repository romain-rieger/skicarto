// Relief 3D : modèle numérique de terrain libre (Terrain Tiles, AWS Open Data), encodage « terrarium ».
// Au-delà du niveau 13, ce service renvoie par endroits des tuiles vides (altitude −32 768 m) :
// le relief s'effondre alors en parois verticales et la carte disparaît (Villard de Lans, par exemple).
// Vérification sur toutes les stations : npm run relief.
// Module sans import : il est aussi lu par scripts/verifier-relief.mjs.
export const RELIEF = {
  url: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
  maxzoom: 13,
};
