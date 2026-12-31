import { describe, expect, it } from "vitest";
import {
    Angle,
    Dimensionless,
    ExtinctionCoefficient,
    Irradiance,
    NormalizedRadiance,
    Quantity,
    Radiance,
    SolidAngle,
    SpectralIrradiance,
    SpectralRadiance,
    resolveUnit,
    resolveQuantityKind,
} from "../src";
import { SpectralRadiance as PublicRadiance } from "../src/quantities";

describe("radiometric quantities", () => {
    it("preserves integrated radiance across wavelength scales", () => {
        const u = SpectralRadiance.Units;
        const l = new SpectralRadiance(250, u.Wm2srum);
        expect(l.getValue(u.Wm2srnm) * 10).toBeCloseTo(250 * 0.01, 12);
        expect(l.getValue(u.mWm2srnm)).toBeCloseTo(250, 10);
        expect(l.getValue(u.Wm2srm)).toBeCloseTo(2.5e8, 5);
        expect(l.value).toBe(250);
        expect(PublicRadiance).toBe(SpectralRadiance);
    });
    it("converts spectral irradiance in the same wavelength convention", () => {
        const u = SpectralIrradiance.Units;
        expect(Quantity.Convert(1, u.Wm2nm, u.Wm2um)).toBeCloseTo(1000, 10);
        expect(Quantity.Convert(1, u.Wm2m, u.Wm2nm)).toBeCloseTo(1e-9, 16);
        expect(Quantity.Convert(10, u.mWm2nm, u.Wm2nm)).toBeCloseTo(0.01, 12);
    });
    it("keeps direction, normalization and integration explicit", () => {
        const l = new Radiance(500, Radiance.Units.mWm2sr).getValue(Radiance.Units.Wm2sr);
        const e = new Irradiance(2000, Irradiance.Units.mWm2).getValue(Irradiance.Units.Wm2);
        const n = new NormalizedRadiance(l / e, NormalizedRadiance.Units.perSr);
        expect(n.getValue(NormalizedRadiance.Units.perMsr)).toBeCloseTo(0.00025, 12);
        expect(() => n.getValue(Dimensionless.Units.ratio)).toThrow(TypeError);
        expect(() => n.getValue(Radiance.Units.Wm2sr)).toThrow(TypeError);
        expect(() => Quantity.Convert(1, SpectralRadiance.Units.Wm2srnm, Radiance.Units.Wm2sr)).toThrow(TypeError);
        expect(() => Quantity.Convert(1, Radiance.Units.Wm2sr, Irradiance.Units.Wm2)).toThrow(TypeError);
    });
    it("converts square degrees to solid angle", () => {
        const u = SolidAngle.Units;
        expect(Quantity.Convert(1, u.deg2, u.sr)).toBeCloseTo(0.00030461741978670857, 15);
        expect(Quantity.Convert(1000, u.msr, u.sr)).toBe(1);
        expect(() => Quantity.Convert(1, u.sr, Angle.Units.r)).toThrow(TypeError);
    });
    it("retains optical depth across path units", () => {
        const u = ExtinctionCoefficient.Units;
        const beta = new ExtinctionCoefficient(0.2, u.perKm);
        expect(beta.getValue(u.perM) * 500).toBeCloseTo(0.1, 12);
        expect(beta.getValue(u.perMm)).toBeCloseTo(200, 10);
        expect(ExtinctionCoefficient.ForParameter(0, 1, u.perM).value).toBe(0);
    });
    it("registers stable tags for all seven classes", () => {
        for (const cls of [
            Radiance,
            Irradiance,
            SpectralRadiance,
            SpectralIrradiance,
            NormalizedRadiance,
            SolidAngle,
            ExtinctionCoefficient,
        ]) {
            expect(resolveQuantityKind(cls.QuantityKind)).toBe(cls.QuantityKind);
            expect(Object.isFrozen(cls.Units)).toBe(true);
            for (const [unit, definition] of Object.entries(cls.Units)) {
                expect(resolveUnit({ quantity: cls.QuantityKind, unit })).toBe(definition);
            }
        }
        expect(resolveUnit({ quantity: "SpectralRadiance", unit: "Wm2srnm" })?.ucum).toBe("W/(m2.sr.nm)");
    });
});
