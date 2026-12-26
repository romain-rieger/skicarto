// Garde-fou contre le retour du bug de relief 3D (tuiles vides au-delà du niveau 13).
// Contrôle sans réseau ; la vérification des tuiles elles-mêmes est « npm run relief ».
import { describe, expect, it } from "vitest";
import { RELIEF } from "../src/relief";

describe("relief 3D", () => {
  it("ne demande pas les niveaux où Terrain Tiles a des tuiles vides", () => {
    expect(RELIEF.maxzoom).toBeLessThanOrEqual(13);
  });
});
