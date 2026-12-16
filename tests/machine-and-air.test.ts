import { describe, expect, it } from "vitest";
import {
    BackEmfConstant,
    Concentration,
    ConcentrationRate,
    Frequency,
    ReactiveEnergy,
    RotationalViscousFriction,
    TorqueConstant,
    quantityNames,
    quantityUnits,
    resolveUnit,
    unitSymbol,
} from "../src/index";

describe("quantities of machines and of cabin air", () => {
    it("convert on known values", () => {
        expect(
            new BackEmfConstant(9.55, BackEmfConstant.Units.mVsprad).getValue(BackEmfConstant.Units.Vsprad),
        ).toBeCloseTo(0.00955, 12);
        expect(new TorqueConstant(9.55, TorqueConstant.Units.mNmpA).getValue(TorqueConstant.Units.NmpA)).toBeCloseTo(
            0.00955,
            12,
        );
        expect(
            new RotationalViscousFriction(2, RotationalViscousFriction.Units.Nmsprad).getValue(
                RotationalViscousFriction.Units.mNmsprad,
            ),
        ).toBeCloseTo(2000, 9);
        expect(new Concentration(0.04, Concentration.Units.percent).getValue(Concentration.Units.ppm)).toBeCloseTo(
            400,
            9,
        );
        expect(
            new ConcentrationRate(2, ConcentrationRate.Units.ppmpmin).getValue(ConcentrationRate.Units.ppmph),
        ).toBeCloseTo(120, 9);
        expect(new ReactiveEnergy(1, ReactiveEnergy.Units.varh).getValue(ReactiveEnergy.Units.vars)).toBe(3600);
        expect(new Frequency(60, Frequency.Units.permin).getValue(Frequency.Units.Hz)).toBeCloseTo(1, 12);
    });

    it("keep a torque constant apart from a back-EMF constant", () => {
        expect(() => new TorqueConstant(1, BackEmfConstant.Units.Vsprad)).toThrow(TypeError);
    });

    it("are found by their tags", () => {
        for (const quantity of [
            "TorqueConstant",
            "BackEmfConstant",
            "RotationalViscousFriction",
            "Concentration",
            "ConcentrationRate",
            "ReactiveEnergy",
        ]) {
            expect(quantityNames()).toContain(quantity);
            for (const unit of Object.keys(quantityUnits(quantity)!))
                expect(resolveUnit({ quantity, unit })).toBeDefined();
        }
        expect(unitSymbol({ quantity: "ConcentrationRate", unit: "ppmpmin" })).toBe("ppm/min");
    });
});
