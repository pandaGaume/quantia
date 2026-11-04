import { describe, expect, it } from "vitest";
import { Length, QuantityRange, Temperature, type Unit } from "../src";

/** Application-specific rule built on a generic hook, with no changes to Quantity. */
class NonNegativeLength extends Length {
    protected override validateValue(value: number, unit?: Unit): void {
        super.validateValue(value, unit);
        if (value < 0) throw new RangeError("Non-negative lengths only");
    }
}

describe("concrete validation policies", () => {
    it("allows a non-temperature subclass to validate construction and assignment", () => {
        expect(new Length(-1, Length.Units.m).value).toBe(-1);
        expect(() => new NonNegativeLength(-1, Length.Units.m)).toThrow(RangeError);
        const value = new NonNegativeLength(2, Length.Units.m);
        expect(() => {
            value.value = -1;
        }).toThrow(RangeError);
        expect(value.value).toBe(2);
        expect(value.tryParse("-1 m")).toBe(false);
        expect(value.value).toBe(2);
    });
    it("preserves finite validation for every specialization", () => {
        expect(() => new NonNegativeLength(Infinity, Length.Units.m)).toThrow(RangeError);
        expect(() => new Temperature(-1, Temperature.Units.k)).toThrow(RangeError);
        const absoluteZero = new Temperature(0, Temperature.Units.k);
        expect(() => {
            absoluteZero.value = -1;
        }).toThrow(RangeError);
        expect(absoluteZero.value).toBe(0);
    });
    it("lets ranges dispatch to the concrete arithmetic policy", () => {
        const range = new QuantityRange(
            new Temperature(0, Temperature.Units.c),
            new Temperature(10, Temperature.Units.c),
        );
        expect(() => range.delta).toThrow("Use difference() or addDelta()");
    });
});
