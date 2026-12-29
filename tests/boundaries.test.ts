/**
 * Exercises invalid inputs, quantity ownership and unit registry boundaries.
 * A matching numeric scale alone must never authorize conversion between unrelated quantities.
 */

import { describe, expect, it } from "vitest";
import {
    Quantity,
    AmountOfSubstance,
    Mass,
    MolarMass,
    Length,
    Timespan,
    Temperature,
    TemperatureDelta,
    Count,
    Frequency,
    AngularVelocity,
    Range,
    QuantityRange,
    resolveUnit,
} from "../src";

describe("Quantia independent boundaries", () => {
    it("keeps an amount of substance separate from mass and molar mass", () => {
        const mol = AmountOfSubstance.Units.mol;
        expect(resolveUnit({ quantity: "AmountOfSubstance", unit: "mol" })).toBe(mol);
        expect(resolveUnit({ quantity: "AmountOfSubstance", unit: "Mol" })).toBeUndefined();
        const amount = new AmountOfSubstance(2, mol);
        expect(amount.tryParse("3 __proto__")).toBe(false);
        expect(amount.tryConvert(Mass.Units.kg)).toBe(false);
        expect(() => amount.getValue(MolarMass.Units.kgpmol)).toThrow(TypeError);
        expect(() => new Mass(1, mol)).toThrow(TypeError);
        expect(amount.value).toBe(2);
        expect(amount.unit).toBe(mol);
        // @ts-expect-error Amount and mass have different nominal types.
        expect(() => amount.add(new Mass(1, Mass.Units.kg))).toThrow(TypeError);
    });

    it("preserves zero and supports explicitly absent parameters", () => {
        expect(Length.ForParameter(0, 42, Length.Units.m).value).toBe(0);
        expect(Length.ForParameter(undefined, 42, Length.Units.m).value).toBe(42);
        expect(Quantity.round(1.7, 0)).toBe(2);
    });
    it("rejects cross-kind conversion and leaves failed mutations unchanged", () => {
        const distance = new Length(12, Length.Units.m);
        expect(() => distance.getValue(Timespan.Units.s)).toThrow(TypeError);
        expect(distance.tryConvert(Timespan.Units.s)).toBe(false);
        expect(distance.value).toBe(12);
        expect(distance.unit).toBe(Length.Units.m);
        expect(() => distance.clone(Timespan.Units.s)).toThrow(TypeError);
        expect(() => new Length(1, Timespan.Units.s)).toThrow(TypeError);
        expect(() => new Length(new Timespan(1))).toThrow(TypeError);
        expect(new Length(1).equals(new Timespan(1))).toBe(false);
        expect(() => new Frequency(1, Frequency.Units.Hz).getValue(AngularVelocity.Units.radps)).toThrow(TypeError);
    });
    it("rejects mixed arithmetic in JavaScript and TypeScript", () => {
        const distance = new Length(1, Length.Units.m);
        expect(() => distance.add(new Timespan(2, Timespan.Units.s) as unknown as Length)).toThrow(TypeError);
        const typeChecks = () => {
            // @ts-expect-error Physical quantities have distinct nominal types.
            distance.add(new Timespan(2, Timespan.Units.s));
        };
        expect(typeChecks).toBeTypeOf("function");
        expect(() => new Length(1).add(new Length(2))).toThrow(TypeError);
        expect(() => new Length(1).getValue(Length.Units.m)).toThrow(TypeError);
    });
    it("requires finite values and rejects invalid parsing without changing the source", () => {
        const distance = new Length(3, Length.Units.m);
        for (const invalid of ["12 nonsense", "12", "Infinity m", "12 __proto__", "12 m extra"]) {
            expect(distance.tryParse(invalid)).toBe(false);
            expect(distance.value).toBe(3);
            expect(distance.unit).toBe(Length.Units.m);
        }
        expect(distance.tryParse("0 Km")).toBe(true);
        expect(distance.value).toBe(0);
        expect(distance.unit).toBe(Length.Units.Km);
        expect(() => new Length(Infinity, Length.Units.m)).toThrow(RangeError);
        expect(() => {
            distance.value = NaN;
        }).toThrow(RangeError);
    });
    it("separates absolute temperature from an interval", () => {
        const warm = new Temperature(20, Temperature.Units.c);
        const interval = warm.difference(new Temperature(10, Temperature.Units.k));
        expect(interval).toBeInstanceOf(TemperatureDelta);
        expect(interval.getValue(TemperatureDelta.Units.k)).toBeCloseTo(283.15, 10);
        expect(interval.getValue(TemperatureDelta.Units.c)).toBeCloseTo(283.15, 10);
        expect(new TemperatureDelta(18, TemperatureDelta.Units.f).getValue(TemperatureDelta.Units.k)).toBe(10);
        expect(warm.addDelta(new TemperatureDelta(18, TemperatureDelta.Units.f)).value).toBeCloseTo(30, 10);
        expect(warm.value).toBe(20);
        expect(() => new Temperature(-1, Temperature.Units.k)).toThrow(RangeError);
        expect(() => {
            warm.value = -300;
        }).toThrow(RangeError);
        expect(warm.tryParse("-1 k")).toBe(false);
        expect(() => warm.add(new Temperature(10, Temperature.Units.c))).toThrow(TypeError);
        expect(() => warm.subtract(new Temperature(10, Temperature.Units.c))).toThrow(TypeError);
        expect(() => interval.getValue(Temperature.Units.k)).toThrow(TypeError);
    });
    it("handles zero endpoints and invalidates range deltas", () => {
        const numeric = new Range(0, 10);
        expect(numeric.delta).toBe(10);
        numeric.unionInPlace(-1, 20);
        expect(numeric.delta).toBe(21);
        expect(Range.Max().clamp(-42)).toBe(-42);
        const end = new Length(1, Length.Units.Km);
        const quantities = new QuantityRange(new Length(0, Length.Units.m), end);
        expect(quantities.delta.getValue(Length.Units.m)).toBe(1000);
        end.value = 2;
        expect(quantities.delta.getValue(Length.Units.m)).toBe(2000);
    });
    it("keeps count labels distinct and prevents prototype lookup", () => {
        expect(() => Quantity.Convert(8, Count.Units.bins, Count.Units.frames)).toThrow(TypeError);
        expect(resolveUnit({ quantity: "Length", unit: "__proto__" })).toBeUndefined();
        expect(resolveUnit({ quantity: "__proto__", unit: "m" })).toBeUndefined();
        expect(resolveUnit({ quantity: "TemperatureDelta", unit: "k" })).toBe(TemperatureDelta.Units.k);
    });
    it("freezes shared unit tables and preserves independent instances", () => {
        expect(Object.isFrozen(Length.Units)).toBe(true);
        expect(Object.isFrozen(Length.Units.m)).toBe(true);
        const a = new Length(1, Length.Units.Km);
        const b = a.clone(Length.Units.m);
        expect(b).toBeInstanceOf(Length);
        expect(b.value).toBe(1000);
        expect(a.value).toBe(1);
    });
});
