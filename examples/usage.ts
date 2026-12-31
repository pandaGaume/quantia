/** Typechecked examples for unit-aware application boundaries. */
import { SpectralRadiance, Angle, Length, QuantityRange, Temperature, TemperatureDelta, type Unit } from "../src";
import { registerUnitProjection, qudtProjection, projectUnit, type IQudtProjection } from "../src/projections";

/** Return scalars normalized for a scientific or rendering kernel. */
export function normalizedInputs(): { metres: number; radians: number; kelvin: number } {
    const distance = new Length(1, Length.Units.Au);
    const angle = new Angle(90, Angle.Units.d);
    const temperature = new Temperature(20, Temperature.Units.c);
    return {
        metres: distance.getValue(Length.Units.m),
        radians: angle.getValue(Angle.Units.r),
        kelvin: temperature.getValue(Temperature.Units.k),
    };
}

/** Distinguish applying an interval from subtracting absolute temperatures. */
export function temperatureExample(): number {
    const room = new Temperature(20, Temperature.Units.c);
    const warmer = room.addDelta(new TemperatureDelta(18, TemperatureDelta.Units.f));
    return warmer.difference(room).getValue(TemperatureDelta.Units.k);
}

/** Demonstrate that quantity ranges recompute differences after endpoint mutation. */
export function mutableRangeExample(): number {
    const end = new Length(1, Length.Units.Km);
    const interval = new QuantityRange(new Length(0, Length.Units.m), end);
    end.value = 2;
    return interval.delta.getValue(Length.Units.m);
}

/** Refine Length with an application rule without modifying the generic Quantity class. */
export class NonNegativeLength extends Length {
    /** This hook runs during construction and assignment; it reads no subclass instance fields. */
    protected override validateValue(value: number, unit?: Unit): void {
        super.validateValue(value, unit);
        if (value < 0) throw new RangeError("This application requires a non-negative length");
    }
}

/** Register the optional mapping explicitly before asking for projected metadata. */
export function projectionExample(): IQudtProjection | undefined {
    registerUnitProjection(qudtProjection);
    return projectUnit<IQudtProjection>({ quantity: "Length", unit: "m" }, "qudt");
}

/** Normalize a wavelength density to the per-nanometer scale used by the transport table. */
export function spectralExample(): number {
    return new SpectralRadiance(250, SpectralRadiance.Units.Wm2srum).getValue(SpectralRadiance.Units.Wm2srnm);
}
