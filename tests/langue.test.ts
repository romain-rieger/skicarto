// Choix de la langue : le site doit démarrer même si le navigateur bloque le stockage local.
import { afterEach, describe, expect, it, vi } from "vitest";
import { langueInitiale, memoriserLangue } from "../src/i18n";

const stockageBloque = {
  getItem: () => {
    throw new DOMException("refusé", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("refusé", "SecurityError");
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("langueInitiale", () => {
  it("reprend la langue mémorisée", () => {
    vi.stubGlobal("localStorage", { getItem: () => "en", setItem: () => {} });
    vi.stubGlobal("navigator", { language: "fr-FR" });
    expect(langueInitiale()).toBe("en");
  });
  it("suit la langue du navigateur sans choix mémorisé", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("navigator", { language: "fr-CA" });
    expect(langueInitiale()).toBe("fr");
  });
  it("ne plante pas si le stockage local est bloqué", () => {
    vi.stubGlobal("localStorage", stockageBloque);
    vi.stubGlobal("navigator", { language: "de-DE" });
    expect(langueInitiale()).toBe("en");
  });
});

describe("memoriserLangue", () => {
  it("ne plante pas si le stockage local est bloqué", () => {
    vi.stubGlobal("localStorage", stockageBloque);
    expect(() => memoriserLangue("fr")).not.toThrow();
  });
});
