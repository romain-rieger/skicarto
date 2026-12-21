// Panneau « Ma position » : texte à transmettre aux secours, vitesse, record du jour.
import { describe, expect, it } from "vitest";
import { distanceM, lienSms, majRecord, mesuresBandeau, texteAlerte, vitesseKmh } from "../src/position";

const p = (lat: number, lon: number, t: number, precision = 5, vitesse: number | null = null) => ({ lat, lon, t, precision, vitesse });

describe("distanceM", () => {
  it("vaut 0 pour deux points identiques", () => {
    expect(distanceM(45, 6, 45, 6)).toBe(0);
  });
  it("donne environ 111 km pour un degré de latitude", () => {
    expect(distanceM(45, 6, 46, 6)).toBeGreaterThan(111000);
    expect(distanceM(45, 6, 46, 6)).toBeLessThan(111400);
  });
});

describe("vitesseKmh", () => {
  it("prend la vitesse fournie par le GPS quand elle existe (m/s → km/h)", () => {
    expect(vitesseKmh(null, p(45, 6, 0, 5, 10))).toBeCloseTo(36);
  });
  it("la calcule entre deux positions sinon", () => {
    // 0,001° de latitude ≈ 111 m en 10 s ≈ 40 km/h
    expect(vitesseKmh(p(45, 6, 0), p(45.001, 6, 10000))).toBeCloseTo(40, 0);
  });
  it("ignore une position imprécise (> 25 m)", () => {
    expect(vitesseKmh(p(45, 6, 0), p(45.001, 6, 10000, 40))).toBeNull();
  });
  it("ignore deux positions trop rapprochées dans le temps", () => {
    expect(vitesseKmh(p(45, 6, 0), p(45.0001, 6, 500))).toBeNull();
  });
  it("écarte les sauts du GPS au-delà de 150 km/h", () => {
    expect(vitesseKmh(p(45, 6, 0), p(45.01, 6, 5000))).toBeNull();
    expect(vitesseKmh(null, p(45, 6, 0, 5, 60))).toBeNull();
  });
  it("renvoie null sans vitesse GPS ni position précédente", () => {
    expect(vitesseKmh(null, p(45, 6, 0))).toBeNull();
  });
});

describe("majRecord : vitesse max de la journée", () => {
  it("garde le maximum dans la journée", () => {
    let r = majRecord(null, 42, "2026-12-21");
    r = majRecord(r, 30, "2026-12-21");
    expect(r).toEqual({ jour: "2026-12-21", max: 42 });
    expect(majRecord(r, 55, "2026-12-21").max).toBe(55);
  });
  it("repart de zéro un autre jour", () => {
    expect(majRecord({ jour: "2026-12-21", max: 80 }, 20, "2026-12-22")).toEqual({ jour: "2026-12-22", max: 20 });
  });
  it("ne change rien sans vitesse valide", () => {
    expect(majRecord({ jour: "2026-12-21", max: 80 }, null, "2026-12-21")).toEqual({ jour: "2026-12-21", max: 80 });
  });
});

describe("texteAlerte : position à transmettre", () => {
  const pos = { lat: 45.092137, lon: 6.070312, altitude: 2310.4, precision: 8.2, t: Date.UTC(2026, 11, 21, 13, 32) };
  it("donne les coordonnées décimales, l'altitude, la précision et l'heure de Paris", () => {
    expect(texteAlerte(pos, "fr")).toBe(
      "Ma position GPS : 45.09214, 6.07031 (altitude 2310 m, précision ±8 m, 14:32). https://maps.google.com/?q=45.09214,6.07031"
    );
  });
  it("omet l'altitude inconnue", () => {
    expect(texteAlerte({ ...pos, altitude: null }, "en")).toBe(
      "My GPS position: 45.09214, 6.07031 (accuracy ±8 m, 14:32). https://maps.google.com/?q=45.09214,6.07031"
    );
  });
});

describe("lienSms", () => {
  it("prépare un SMS avec le texte encodé, lisible par iPhone et Android", () => {
    expect(lienSms("114", "a b&c")).toBe("sms:114?&body=a%20b%26c");
  });
});

describe("mesuresBandeau : altitude et vitesses affichées en bas de la carte", () => {
  it("donne altitude, vitesse et record du jour, arrondis", () => {
    expect(mesuresBandeau({ altitude: 1849.6, vitesse: 37.4, max: 61.8 }, "fr")).toEqual([
      { libelle: "Altitude", valeur: "1\u202f850 m" },
      { libelle: "Vitesse", valeur: "37 km/h" },
      { libelle: "Max du jour", valeur: "62 km/h" },
    ]);
  });
  it("affiche un tiret pour une mesure absente", () => {
    expect(mesuresBandeau({ altitude: null, vitesse: null, max: null }, "fr").map((m) => m.valeur)).toEqual(["–", "–", "–"]);
  });
  it("traduit les libellés en anglais", () => {
    expect(mesuresBandeau({ altitude: 179, vitesse: 0, max: 0 }, "en")).toEqual([
      { libelle: "Altitude", valeur: "179 m" },
      { libelle: "Speed", valeur: "0 km/h" },
      { libelle: "Today's max", valeur: "0 km/h" },
    ]);
  });
});
