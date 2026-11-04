import { AbstractRange } from "./math";

/**
 * Strategy a `Quantity` subclass can attach to a `Unit` to handle
 * conversions that are NOT a pure linear scale of the base unit
 * (Celsius ↔ Kelvin offset, Fahrenheit ↔ Celsius affine, etc.).
 *
 * The host `Quantity.Convert` static method consults `accept(target)`
 * first; when it returns true the converter is invoked, otherwise the
 * generic linear formula `value × (from.value / to.value)` applies.
 */
export interface IUnitConverter {
    accept(u: Unit): boolean;
    convert(v: number, u: Unit): number;
}

const unitOwners = new WeakMap<Unit, string>();

export class Unit {
    /**
     * @param name    Human-readable name, e.g. "millimeter per second".
     * @param symbol  Display symbol, e.g. "mm/s". For humans, not machines: it
     *                carries typographic characters ("\u00b5", "\u00b3", "\u00b7") that no
     *                interchange format accepts, and it collides across
     *                quantities ("g" is both gram and standard gravity).
     * @param value   Conversion factor to the quantity's base unit, as
     *                "1 <this> = value <base>".
     * @param ucum    Canonical machine identifier: the case-sensitive UCUM
     *                code. This is the repository's mandatory unit identity,
     *                the one every exposition derives from (QUDT, WoT, OPC UA,
     *                Sparkplug). Undefined only where UCUM genuinely has no
     *                code, which is documented at the declaration site; an
     *                approximate code would be worse than none, since it
     *                travels without signalling that it is approximate.
     * @param converter Non-linear conversion strategy, for affine scales.
     */
    public constructor(
        public readonly name: string,
        public readonly symbol: string,
        public readonly value: number = 0,
        public readonly ucum?: string,
        public readonly converter?: IUnitConverter,
    ) {}
}

/**
 * Serializable physical-unit tag carried by a signal/measurement tensor
 * (`ITensor.unit`). Plain JSON (strings + a number) so it survives
 * `.spikypanda` and metadata-sidecar round-trips; `resolveUnit()` maps it
 * back to the concrete `Unit` at runtime. See
 * docs/architecture/unit-tag-convention.md.
 */
export interface IUnitTag {
    /** Physical quantity kind = which Quantity subclass owns the unit
     *  vocabulary (e.g. "Acceleration", "Current", "Speed"). */
    quantity: string;
    /** Unit KEY within that quantity as `<Quantity>.unitForSymbol` expects
     *  (the `Units` map key, e.g. "g", "mps2", "amp", "mmps") , NOT the
     *  display symbol. */
    unit: string;
    /** Sampling rate (Hz) for a time-series tensor; needed by ISO/DSP nodes
     *  (band coverage, Nyquist). Separate from the unit, travels with it. */
    sampleRateHz?: number;
}

/**
 * A port's declared unit expectation (a wiring-time contract on
 * `IPortDescriptor.unit`). `unit` omitted = any unit of `quantity`
 * accepted; `requires: true` = the port refuses an untagged tensor.
 */
export interface IUnitExpectation {
    quantity: string;
    unit?: string;
    requires?: boolean;
}

const _defaultDecimalPrecision = 6;

/**
 * Base for every physical-quantity wrapper (Temperature, Pressure,
 * Length, ...). Stores a numeric `_value` interpreted in `_unit`. The
 * concrete subclasses populate a static `Units` map of named-unit
 * singletons; `getValue(unit)` and `tryConvert(unit)` route between
 * them.
 *
 * Conversion lookup:
 *   1. If both sides are the same Unit instance → identity.
 *   2. If `from.converter` accepts `to` → delegate (affine path).
 *   3. Otherwise linear: `value × (from.value / to.value)`.
 *      `from.value` MUST be the conversion factor "1 from = N base"
 *      where `base` is the subclass's reference unit.
 */
export abstract class Quantity {
    /**
     * Convert a raw scalar from one Unit to another. Used by
     * `getValue` and `tryConvert` so all three call sites share one
     * code path.
     */
    public static Convert(value: number, from: Unit, to: Unit): number {
        if (!Number.isFinite(value)) throw new RangeError("Expected a finite value");
        const owner = from && unitOwners.get(from);
        if (!owner || owner !== (to && unitOwners.get(to))) throw new TypeError("Incompatible or missing units");
        if (owner === "Count" && from !== to) throw new TypeError("Counts with different labels cannot be converted");
        if (from === to) return value;
        const converted =
            from.converter && from.converter.accept(to)
                ? from.converter.convert(value, to)
                : from.value && to.value
                  ? value * (from.value / to.value)
                  : NaN;
        if (!Number.isFinite(converted)) throw new RangeError("Conversion has no finite result");
        return converted;
    }

    public _value: number;
    private _unit?: Unit;
    declare protected readonly _kind: string;

    static round(value: number, decimalPrecision: number = _defaultDecimalPrecision): number {
        const dp: number = decimalPrecision;
        if (!Number.isInteger(dp) || dp < 0 || dp > 15)
            throw new RangeError("Precision must be an integer from 0 to 15");
        return Math.round(value * Math.pow(10, dp)) / Math.pow(10, dp);
    }

    public constructor(value: number | Quantity, unit?: Unit) {
        if (value instanceof Quantity) {
            const q: Quantity = value;
            if (q.constructor !== this.constructor) throw new TypeError("Cannot copy a different quantity");
            this._value = q.value;
            this._unit = q._unit;
        } else {
            this._value = value;
            this._unit = unit;
        }
        if (!Number.isFinite(this._value)) throw new RangeError("Expected a finite value");
        const cls = this.constructor as typeof Quantity & { Units?: Record<string, Unit> };
        if (this._unit && cls.Units && !Object.values(cls.Units).includes(this._unit)) {
            throw new TypeError("Unit does not belong to this quantity");
        }
        this.validateTemperature(this._value, this._unit);
    }

    private validateTemperature(value: number, unit?: Unit): void {
        if (this instanceof Temperature && unit && Quantity.Convert(value, unit, Temperature.Units.k) < 0) {
            throw new RangeError("Temperature is below absolute zero");
        }
    }

    public get unit(): Unit | undefined {
        return this._unit;
    }

    public set unit(target: Unit | undefined) {
        if (target && this._unit && this._unit !== target) {
            if (!this.tryConvert(target)) throw new TypeError("Incompatible target unit");
        }
    }
    public get value(): number {
        return this._value;
    }

    public set value(value: number) {
        if (!Number.isFinite(value)) throw new RangeError("Expected a finite value");
        this.validateTemperature(value, this._unit);
        this._value = value;
    }

    public tryConvert(targetUnit: Unit): boolean {
        if (!this._unit) return false;
        try {
            const value = Quantity.Convert(this._value, this._unit, targetUnit);
            this._value = value;
            this._unit = targetUnit;
            return true;
        } catch {
            return false;
        }
    }

    public clone(unit?: Unit): this {
        const Ctor = this.constructor as new (v: number | Quantity, u?: Unit) => this;
        const n = new Ctor(this);
        if (unit) {
            if (!n.tryConvert(unit)) throw new TypeError("Incompatible target unit");
        }
        return n;
    }

    public getValue(unit?: Unit): number {
        if (!unit) return this._value;
        if (!this._unit) throw new TypeError("Source unit is missing");
        return Quantity.Convert(this._value, this._unit, unit);
    }

    public equals(v: Quantity): boolean {
        if (this.constructor !== v.constructor) return false;
        if (v._unit === this._unit) {
            return this._value === v._value;
        }
        return this._value === v.getValue(this._unit);
    }

    public subtract(v: this): this {
        this.assertArithmetic(v);
        const Ctor = this.constructor as new (value: number, unit?: Unit) => this;
        return new Ctor(this._value - v.getValue(this._unit), this._unit);
    }
    public add(v: this): this {
        this.assertArithmetic(v);
        const Ctor = this.constructor as new (value: number, unit?: Unit) => this;
        return new Ctor(this._value + v.getValue(this._unit), this._unit);
    }
    private assertArithmetic(v: Quantity): void {
        if (!this._unit || !v.unit || this.constructor !== v.constructor)
            throw new TypeError("Arithmetic requires compatible quantities and explicit units");
        Quantity.Convert(v.value, v.unit, this._unit);
        if (this instanceof Temperature)
            throw new TypeError("Use difference() or addDelta() for absolute temperatures");
    }
    /** Strict key parser. A failed parse leaves the value and unit unchanged. */
    public tryParse(str: string): boolean {
        const parts = str.trim().split(/\s+/);
        if (parts.length !== 2) return false;
        const value = Number(parts[0]);
        const unit = this.unitForSymbol(parts[1] ?? "");
        if (!Number.isFinite(value) || !unit) return false;
        const Ctor = this.constructor as new (value: number, unit: Unit) => this;
        try {
            new Ctor(value, unit);
        } catch {
            return false;
        }
        this._value = value;
        this._unit = unit;
        return true;
    }

    public abstract unitForSymbol(symbol: string): Unit | undefined;
}

export class QuantityRange<T extends Quantity> extends AbstractRange<T> {
    public override get delta(): T {
        return this.computeDelta(this.min, this.max as T);
    }
    protected computeDelta(a: T, b: T): T {
        if (!a || !b) {
            // No defined endpoints → return a "zero" of the same
            // concrete type if we have at least one anchor.
            const Anchor = (a ?? b) as T | undefined;
            if (!Anchor) {
                return undefined as unknown as T;
            }
            const Ctor = Anchor.constructor as new (val: number, u?: Unit) => T;
            return new Ctor(0, Anchor.unit);
        }
        if (a instanceof Temperature || b instanceof Temperature)
            throw new TypeError("Use Temperature.difference() for absolute-temperature intervals");
        return b.subtract(a);
    }
}

/**
 * Timespan: base = second. SI prefix factors are `1eN`, not the
 * `10eN` pattern the original module used (which would have been
 * 10× off everywhere; e.g. `10e-3 = 0.01`, not `0.001`).
 */
export class Timespan extends Quantity {
    declare protected readonly _kind: "Timespan";
    public static ForParameter(
        value: Timespan | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Timespan {
        return value !== undefined && value !== null
            ? new Timespan(value, defaultUnit)
            : new Timespan(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Time";

    public static Units: { [key: string]: Unit } = {
        ys: new Unit("yoctosecond", "ys", 1e-24, "ys"),
        zs: new Unit("zeptosecond", "zs", 1e-21, "zs"),
        as: new Unit("attosecond", "as", 1e-18, "as"),
        fs: new Unit("femtosecond", "fs", 1e-15, "fs"),
        ps: new Unit("picosecond", "ps", 1e-12, "ps"),
        ns: new Unit("nanosecond", "ns", 1e-9, "ns"),
        // "tick" is a UE5-flavoured 100 ns sample; symbol made
        // distinct from "ns" to remove the legacy collision.
        tick: new Unit("tick", "tk", 1e-7, "100.ns"),
        mis: new Unit("microsecond", "µs", 1e-6, "us"),
        ms: new Unit("millisecond", "ms", 1e-3, "ms"),
        s: new Unit("second", "s", 1, "s"),
        Min: new Unit("minute", "m", 60, "min"),
        Hour: new Unit("hour", "h", 3600, "h"),
        Day: new Unit("day", "d", 86400, "d"),
        Week: new Unit("week", "w", 86400 * 7, "wk"),
        Yr: new Unit("year", "y", 86400 * 365.25, "a_j"),
        Cy: new Unit("century", "c", 86400 * 36525, "100.a_j"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Timespan.Units, str) ? Timespan.Units[str] : undefined;
    }
}

// ─────────────────────────────────────────────────────────────────────
// Temperature
//
// Temperature is the canonical affine quantity: the unit conversions
// have an offset (K ↔ C) plus a scale (C ↔ F), so the linear
// `value × (from.value / to.value)` cannot represent them. Each Unit
// declares an `IUnitConverter` that handles the conversion exactly,
// keyed off the literal 273.15 and the 1.8 scale.
//
// The `Unit.value` field is unused for the affine path; we set the
// reference unit (kelvin) to 1 so any code that bypasses the converter
// at least does not divide by zero. The previous module used -273.15
// on kelvin, with three converters all using the wrong sign (subtract
// when the formula said add and vice versa) , none of those
// conversions produced the correct result.
// ─────────────────────────────────────────────────────────────────────

class KConverter implements IUnitConverter {
    public accept(unit: Unit): boolean {
        return unit === Temperature.Units.c || unit === Temperature.Units.f;
    }
    public convert(value: number, unit: Unit): number {
        switch (unit) {
            case Temperature.Units.c:
                return value - 273.15;
            case Temperature.Units.f:
                return (value - 273.15) * 1.8 + 32;
            default:
                return value;
        }
    }
}

class CConverter implements IUnitConverter {
    public accept(unit: Unit): boolean {
        return unit === Temperature.Units.k || unit === Temperature.Units.f;
    }
    public convert(value: number, unit: Unit): number {
        switch (unit) {
            case Temperature.Units.k:
                return value + 273.15;
            case Temperature.Units.f:
                return value * 1.8 + 32;
            default:
                return value;
        }
    }
}

class FConverter implements IUnitConverter {
    public accept(unit: Unit): boolean {
        return unit === Temperature.Units.k || unit === Temperature.Units.c;
    }
    public convert(value: number, unit: Unit): number {
        switch (unit) {
            case Temperature.Units.k:
                return (value - 32) / 1.8 + 273.15;
            case Temperature.Units.c:
                return (value - 32) / 1.8;
            default:
                return value;
        }
    }
}

export class Temperature extends Quantity {
    declare protected readonly _kind: "Temperature";
    public static ForParameter(
        value: Temperature | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Temperature {
        return value !== undefined && value !== null
            ? new Temperature(value, defaultUnit)
            : new Temperature(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Temperature";

    public static Units: { [key: string]: Unit } = {
        k: new Unit("kelvin", "K", 1, "K", new KConverter()),
        c: new Unit("celsius", "°C", 1, "Cel", new CConverter()),
        f: new Unit("fahrenheit", "°F", 1, "[degF]", new FConverter()),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Temperature.Units, str) ? Temperature.Units[str] : undefined;
    }
    /** Absolute minus absolute yields an interval, represented in kelvin. */
    public difference(other: Temperature): TemperatureDelta {
        return new TemperatureDelta(
            this.getValue(Temperature.Units.k) - other.getValue(Temperature.Units.k),
            TemperatureDelta.Units.k,
        );
    }
    public addDelta(delta: TemperatureDelta): Temperature {
        const kelvin = this.getValue(Temperature.Units.k) + delta.getValue(TemperatureDelta.Units.k);
        if (kelvin < 0) throw new RangeError("Temperature is below absolute zero");
        const result = new Temperature(kelvin, Temperature.Units.k);
        if (this.unit && !result.tryConvert(this.unit)) throw new TypeError("Incompatible target unit");
        return result;
    }
}

/**
 * Mass: base = kilogram. The legacy module labelled the milligram
 * row "microgram" (the value 1e-6 kg IS one milligram); fixed here.
 * `pm` retained as "planck mass" approximation; for a high-precision
 * value swap to 2.176434e-8 kg.
 */
export class Mass extends Quantity {
    declare protected readonly _kind: "Mass";
    public static ForParameter(value: Mass | number | undefined | null, defaultValue: number, defaultUnit: Unit): Mass {
        return value !== undefined && value !== null
            ? new Mass(value, defaultUnit)
            : new Mass(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Mass";

    public static Units: { [key: string]: Unit } = {
        u: new Unit("atomic mass unit", "u", 1.6605390666e-27, "u"),
        pm: new Unit("planck mass", "pm", 2.176434e-8, undefined),
        mug: new Unit("microgram", "µg", 1e-9, "ug"),
        mg: new Unit("milligram", "mg", 1e-6, "mg"),
        g: new Unit("gram", "g", 1e-3, "g"),
        pound: new Unit("pound", "lb", 0.45359237, "[lb_av]"),
        kg: new Unit("kilogram", "kg", 1, "kg"),
        T: new Unit("metric ton", "t", 1000, "t"),
        Sm: new Unit("solar mass", "M☉", 1.98855e30, undefined),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Mass.Units, str) ? Mass.Units[str] : undefined;
    }
}

export class Power extends Quantity {
    declare protected readonly _kind: "Power";
    public static ForParameter(
        value: Power | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Power {
        return value !== undefined && value !== null
            ? new Power(value, defaultUnit)
            : new Power(defaultValue, defaultUnit);
    }
    public static QuantityKind = "Power";

    public static Units: { [key: string]: Unit } = {
        watt: new Unit("watt", "W", 1, "W"),
        kwatt: new Unit("kilowatt", "kW", 1e3, "kW"),
        Mwatt: new Unit("megawatt", "MW", 1e6, "MW"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Power.Units, str) ? Power.Units[str] : undefined;
    }
}

export class Voltage extends Quantity {
    declare protected readonly _kind: "Voltage";
    public static ForParameter(
        value: Voltage | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Voltage {
        return value !== undefined && value !== null
            ? new Voltage(value, defaultUnit)
            : new Voltage(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Voltage";

    public static Units: { [key: string]: Unit } = {
        volt: new Unit("volt", "V", 1, "V"),
        mvolt: new Unit("millivolt", "mV", 1e-3, "mV"),
        kvolt: new Unit("kilovolt", "kV", 1e3, "kV"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Voltage.Units, str) ? Voltage.Units[str] : undefined;
    }
}

export class Current extends Quantity {
    declare protected readonly _kind: "Current";
    public static ForParameter(
        value: Current | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Current {
        return value !== undefined && value !== null
            ? new Current(value, defaultUnit)
            : new Current(defaultValue, defaultUnit);
    }

    public static QuantityKind = "ElectricCurrent";

    public static Units: { [key: string]: Unit } = {
        amp: new Unit("ampere", "A", 1, "A"),
        mamp: new Unit("milliampere", "mA", 1e-3, "mA"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Current.Units, str) ? Current.Units[str] : undefined;
    }
}

export class Luminosity extends Quantity {
    declare protected readonly _kind: "Luminosity";
    public static ForParameter(
        value: Luminosity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Luminosity {
        return value !== undefined && value !== null
            ? new Luminosity(value, defaultUnit)
            : new Luminosity(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Power";

    public static Units: { [key: string]: Unit } = {
        watt: new Unit("watt", "W", 1, "W"),
        Lsun: new Unit("solar luminosity", "L☉", 3.846e26, undefined),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Luminosity.Units, str) ? Luminosity.Units[str] : undefined;
    }
}

/**
 * Volume: base = cubic metre. The original file shipped only `m3`;
 * the litre and millilitre additions cover the cases SceneItem /
 * AtmosphereStateNode will need to type tank volumes and species
 * inventories.
 */
export class Volume extends Quantity {
    declare protected readonly _kind: "Volume";
    public static ForParameter(
        value: Volume | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Volume {
        return value !== undefined && value !== null
            ? new Volume(value, defaultUnit)
            : new Volume(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Volume";

    public static Units: { [key: string]: Unit } = {
        m3: new Unit("cubic meter", "m³", 1, "m3"),
        L: new Unit("litre", "L", 1e-3, "L"),
        mL: new Unit("millilitre", "mL", 1e-6, "mL"),
        cm3: new Unit("cubic centimeter", "cm³", 1e-6, "cm3"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Volume.Units, str) ? Volume.Units[str] : undefined;
    }
}

/**
 * Area: base = square metre.
 *
 * Used by `AtmosphereGateNode` (P7) to type the open-passive throat
 * area. Conversion factors are derived from the corresponding Length
 * factors (a²) , kept inline here rather than computed lazily so the
 * `Quantity.Convert` linear path stays branch-free.
 */
export class Area extends Quantity {
    declare protected readonly _kind: "Area";
    public static ForParameter(value: Area | number | undefined | null, defaultValue: number, defaultUnit: Unit): Area {
        return value !== undefined && value !== null
            ? new Area(value, defaultUnit)
            : new Area(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Area";

    public static Units: { [key: string]: Unit } = {
        m2: new Unit("square meter", "m²", 1, "m2"),
        cm2: new Unit("square centimeter", "cm²", 1e-4, "cm2"),
        mm2: new Unit("square millimeter", "mm²", 1e-6, "mm2"),
        km2: new Unit("square kilometer", "km²", 1e6, "km2"),
        in2: new Unit("square inch", "in²", 0.00064516, "[sin_i]"),
        ft2: new Unit("square foot", "ft²", 0.09290304, "[sft_i]"),
        ha: new Unit("hectare", "ha", 1e4, "har"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Area.Units, str) ? Area.Units[str] : undefined;
    }
}

/**
 * Volumetric flow rate: base = cubic metre per second.
 *
 * Used by `AtmosphereGateNode` (P7) to type the hvac-forced flow.
 * The catalog covers SI (m³/s, L/s, L/min, m³/h) plus the two
 * industrial-HVAC standards (cfm, US gpm) so the property panel can
 * render whatever the user thinks in.
 *
 *   1 L/s    = 1e-3 m³/s
 *   1 L/min  = 1e-3 / 60 m³/s
 *   1 m³/h   = 1/3600 m³/s
 *   1 cfm    = 0.3048³ × 0.02831685 / 60 ≈ 4.7194745e-4 m³/s
 *              (1 ft³ = 0.02831684659 m³, divided by 60 s/min)
 *   1 US gpm = 3.785411784 L / 60 s ≈ 6.30901964e-5 m³/s
 */
export class VolumetricFlow extends Quantity {
    declare protected readonly _kind: "VolumetricFlow";
    public static ForParameter(
        value: VolumetricFlow | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): VolumetricFlow {
        return value !== undefined && value !== null
            ? new VolumetricFlow(value, defaultUnit)
            : new VolumetricFlow(defaultValue, defaultUnit);
    }

    public static QuantityKind = "VolumeFlowRate";

    public static Units: { [key: string]: Unit } = {
        m3ps: new Unit("cubic meter per second", "m³/s", 1, "m3/s"),
        m3pmin: new Unit("cubic meter per minute", "m³/min", 1 / 60, "m3/min"),
        Lps: new Unit("litre per second", "L/s", 1e-3, "L/s"),
        Lpmin: new Unit("litre per minute", "L/min", 1e-3 / 60, "L/min"),
        mLpmin: new Unit("millilitre per minute", "mL/min", 1e-6 / 60, "mL/min"),
        m3ph: new Unit("cubic meter per hour", "m³/h", 1 / 3600, "m3/h"),
        cfm: new Unit("cubic feet per minute", "cfm", 0.02831684659 / 60, "[cft_i]/min"),
        gpm: new Unit("US gallon per minute", "gpm", 3.785411784e-3 / 60, "[gal_us]/min"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(VolumetricFlow.Units, str) ? VolumetricFlow.Units[str] : undefined;
    }
}

export class Angle extends Quantity {
    declare protected readonly _kind: "Angle";
    public static ForParameter(
        value: Angle | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Angle {
        return value !== undefined && value !== null
            ? new Angle(value, defaultUnit)
            : new Angle(defaultValue, defaultUnit);
    }

    public static PIBY2 = Math.PI / 2;
    public static PIBY4 = Math.PI / 4;
    public static DE2RA = Math.PI / 180;
    public static RA2DE = 180 / Math.PI;
    public static DE2RABY2 = Math.PI / 360;

    public static QuantityKind = "PlaneAngle";

    public static Units: { [key: string]: Unit } = {
        d: new Unit("degree", "°", 1, "deg"),
        r: new Unit("radian", "rad", Angle.RA2DE, "rad"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Angle.Units, str) ? Angle.Units[str] : undefined;
    }
}

/**
 * Length: base = metre. All SI prefixes corrected to `1eN` (the old
 * module had a systematic `10eN` mistake that put every prefix
 * 10× off in the same direction). `Mi` and `Nmi` were carrying the
 * factor for km-base (1.609, 1.852) but used in metre-base context;
 * fixed to 1609.344 and 1852 respectively.
 */
export class Length extends Quantity {
    declare protected readonly _kind: "Length";
    public static ForParameter(
        value: Length | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Length {
        return value !== undefined && value !== null
            ? new Length(value, defaultUnit)
            : new Length(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Length";

    public static Units: { [key: string]: Unit } = {
        ym: new Unit("yoctometer", "ym", 1e-24, "ym"),
        zm: new Unit("zeptometer", "zm", 1e-21, "zm"),
        am: new Unit("attometer", "am", 1e-18, "am"),
        fm: new Unit("femtometer", "fm", 1e-15, "fm"),
        pm: new Unit("picometer", "pm", 1e-12, "pm"),
        nm: new Unit("nanometer", "nm", 1e-9, "nm"),
        mim: new Unit("micrometer", "µm", 1e-6, "um"),
        mm: new Unit("millimeter", "mm", 1e-3, "mm"),
        cm: new Unit("centimeter", "cm", 1e-2, "cm"),
        in: new Unit("inch", "in", 0.0254, "[in_i]"),
        dm: new Unit("decimeter", "dm", 1e-1, "dm"),
        m: new Unit("meter", "m", 1, "m"),
        Mi: new Unit("mile", "mi", 1609.344, "[mi_i]"),
        Nmi: new Unit("nautical mile", "Nmi", 1852, "[nmi_i]"),
        Dam: new Unit("decameter", "dam", 10, "dam"),
        Hm: new Unit("hectometer", "hm", 100, "hm"),
        Km: new Unit("kilometer", "km", 1000, "km"),
        Sr: new Unit("solar radius", "R☉", 6.957e8, undefined),
        Mm: new Unit("megameter", "Mm", 1e6, "Mm"),
        Ls: new Unit("light second", "Ls", 299792458, "[c].s"),
        Gm: new Unit("gigameter", "Gm", 1e9, "Gm"),
        Au: new Unit("astronomical unit", "AU", 1.495978707e11, "AU"),
        Tm: new Unit("terameter", "Tm", 1e12, "Tm"),
        Pm: new Unit("petameter", "Pm", 1e15, "Pm"),
        Ly: new Unit("light year", "ly", 9.4607304725808e15, "[ly]"),
        Pc: new Unit("parsec", "pc", 3.0857e16, "pc"),
        Em: new Unit("exameter", "Em", 1e18, "Em"),
        Zm: new Unit("zettameter", "Zm", 1e21, "Zm"),
        Ym: new Unit("yottameter", "Ym", 1e24, "Ym"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Length.Units, str) ? Length.Units[str] : undefined;
    }
}

/**
 * Speed: base = metre per second. Now populated (the legacy module
 * shipped Speed with `Units = {}` and a `ForParameter` that returned
 * `Length`, both of which made the class unusable).
 */
export class Speed extends Quantity {
    declare protected readonly _kind: "Speed";
    public static ForParameter(
        value: Speed | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Speed {
        return value !== undefined && value !== null
            ? new Speed(value, defaultUnit)
            : new Speed(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Speed";

    public static Units: { [key: string]: Unit } = {
        mps: new Unit("meter per second", "m/s", 1, "m/s"),
        // mm/s is the ISO 20816-3 broadband velocity-RMS unit (severity node).
        mmps: new Unit("millimeter per second", "mm/s", 1e-3, "mm/s"),
        kph: new Unit("kilometer per hour", "km/h", 1000 / 3600, "km/h"),
        mph: new Unit("mile per hour", "mph", 1609.344 / 3600, "[mi_i]/h"),
        knot: new Unit("knot", "kn", 1852 / 3600, "[kn_i]"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Speed.Units, str) ? Speed.Units[str] : undefined;
    }
}

export class Frequency extends Quantity {
    declare protected readonly _kind: "Frequency";
    public static ForParameter(
        value: Frequency | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Frequency {
        return value !== undefined && value !== null
            ? new Frequency(value, defaultUnit)
            : new Frequency(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Frequency";

    public static Units: { [key: string]: Unit } = {
        Hz: new Unit("hertz", "Hz", 1, "Hz"),
        kHz: new Unit("kilohertz", "kHz", 1e3, "kHz"),
        MHz: new Unit("megahertz", "MHz", 1e6, "MHz"),
        GHz: new Unit("gigahertz", "GHz", 1e9, "GHz"),
        rps: new Unit("revolutions per second", "rps", 1, "{rev}/s"),
        rpm: new Unit("revolutions per minute", "rpm", 1 / 60, "{rev}/min"),
        // A slew rate expressed in whatever engineering unit the signal
        // carries, so only the "per second" is dimensioned. Same annotation
        // pattern as rps: the count is named, not measured.
        unitsps: new Unit("engineering units per second", "units/s", 1, "{units}/s"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Frequency.Units, str) ? Frequency.Units[str] : undefined;
    }
}

export class Acceleration extends Quantity {
    declare protected readonly _kind: "Acceleration";
    public static ForParameter(
        value: Acceleration | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Acceleration {
        return value !== undefined && value !== null
            ? new Acceleration(value, defaultUnit)
            : new Acceleration(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Acceleration";

    public static Units: { [key: string]: Unit } = {
        mps2: new Unit("meter per second squared", "m/s²", 1, "m/s2"),
        g: new Unit("standard gravity", "g", 9.80665, "[g]"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Acceleration.Units, str) ? Acceleration.Units[str] : undefined;
    }
}

export class Pressure extends Quantity {
    declare protected readonly _kind: "Pressure";
    public static ForParameter(
        value: Pressure | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Pressure {
        return value !== undefined && value !== null
            ? new Pressure(value, defaultUnit)
            : new Pressure(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Pressure";

    public static Units: { [key: string]: Unit } = {
        Pa: new Unit("pascal", "Pa", 1, "Pa"),
        hPa: new Unit("hectopascal", "hPa", 1e2, "hPa"),
        kPa: new Unit("kilopascal", "kPa", 1e3, "kPa"),
        MPa: new Unit("megapascal", "MPa", 1e6, "MPa"),
        bar: new Unit("bar", "bar", 1e5, "bar"),
        mbar: new Unit("millibar", "mbar", 1e2, "mbar"),
        atm: new Unit("atmosphere", "atm", 101325, "atm"),
        psi: new Unit("pound per square inch", "psi", 6894.757, "[psi]"),
        torr: new Unit("torr", "Torr", 133.322368, "mm[Hg]"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Pressure.Units, str) ? Pressure.Units[str] : undefined;
    }
}

export class Dimensionless extends Quantity {
    declare protected readonly _kind: "Dimensionless";
    public static ForParameter(
        value: Dimensionless | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Dimensionless {
        return value !== undefined && value !== null
            ? new Dimensionless(value, defaultUnit)
            : new Dimensionless(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Dimensionless";

    public static Units: { [key: string]: Unit } = {
        none: new Unit("dimensionless", "", 1, "1"),
        ratio: new Unit("ratio", "ratio", 1, "1"),
        percent: new Unit("percent", "%", 0.01, "%"),
        ppm: new Unit("parts per million", "ppm", 1e-6, "[ppm]"),
        ppb: new Unit("parts per billion", "ppb", 1e-9, "[ppb]"),
        // A scale factor written as "2x". A pure ratio, kept apart from
        // `ratio` only so the panel can print the multiplication sign the
        // scene editor has always shown.
        times: new Unit("times", "×", 1, "1"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Dimensionless.Units, str) ? Dimensionless.Units[str] : undefined;
    }
}

// ─────────────────────────────────────────────────────────────────────
// Chemistry quantities (P9.0)
//
// Used by `GasNode`, `PollutantNode` and `CompositionNode` in the
// chemistry plugin. Canonical SI bases throughout (kg/mol, kg/m³,
// J/(kg·K), W/(m·K), Pa·s); secondary units cover the conventions
// engineers actually write in: g/mol for molar mass, g/cm³ for
// density at STP, mg/m³ and μg/m³ for environmental concentrations,
// kJ/(kg·K) for specific heats, cP (centipoise = mPa·s) for fluid
// viscosity, μPa·s for low-pressure gas viscosity.
// ─────────────────────────────────────────────────────────────────────

/**
 * Molar mass: base = kilogram per mole. The g/mol unit is the
 * conventional one in chemistry tables, so the storage layer
 * (canonical SI) and the user-facing layer (g/mol) round-trip via
 * the Quantity API as usual.
 */
export class MolarMass extends Quantity {
    declare protected readonly _kind: "MolarMass";
    public static ForParameter(
        value: MolarMass | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MolarMass {
        return value !== undefined && value !== null
            ? new MolarMass(value, defaultUnit)
            : new MolarMass(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MolarMass";

    public static Units: { [key: string]: Unit } = {
        kgpmol: new Unit("kilogram per mole", "kg/mol", 1, "kg/mol"),
        gpmol: new Unit("gram per mole", "g/mol", 1e-3, "g/mol"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MolarMass.Units, str) ? MolarMass.Units[str] : undefined;
    }
}

/**
 * Mass density: base = kilogram per cubic metre. Used for gases at
 * STP / NTP, liquids, and particulate material densities. Distinct
 * from `MassConcentration` semantically (intrinsic property of a
 * substance vs. trace-species level) even though the dimensions
 * coincide , keeping the two type-distinct guards against accidental
 * mixing in formulas where context matters.
 */
export class Density extends Quantity {
    declare protected readonly _kind: "Density";
    public static ForParameter(
        value: Density | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Density {
        return value !== undefined && value !== null
            ? new Density(value, defaultUnit)
            : new Density(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Density";

    public static Units: { [key: string]: Unit } = {
        kgpm3: new Unit("kilogram per cubic meter", "kg/m³", 1, "kg/m3"),
        gpcm3: new Unit("gram per cubic centimeter", "g/cm³", 1000, "g/cm3"),
        gpL: new Unit("gram per litre", "g/L", 1, "g/L"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Density.Units, str) ? Density.Units[str] : undefined;
    }
}

/**
 * Mass concentration of a trace species: base = kilogram per cubic
 * metre. Environmental measurement units (mg/m³, μg/m³) dominate at
 * call sites , TWA / STEL / IDLH limits, indoor-air-quality reports.
 * Dimensionally identical to `Density` but kept separate so the
 * Quantity type carries the semantic context.
 */
/**
 * Mass flow rate: base = kilogram per second.
 *
 * Added 2026-09-25 for the habitat's filters and scrubbers, whose loading
 * and transport are declared in kg/s by the register's descriptors, so a
 * request written in g/min or kg/h converts through the same table.
 */
export class MassFlow extends Quantity {
    declare protected readonly _kind: "MassFlow";
    public static ForParameter(
        value: MassFlow | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassFlow {
        return value !== undefined && value !== null
            ? new MassFlow(value, defaultUnit)
            : new MassFlow(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MassFlowRate";

    public static Units: { [key: string]: Unit } = {
        kgps: new Unit("kilogram per second", "kg/s", 1, "kg/s"),
        gps: new Unit("gram per second", "g/s", 1e-3, "g/s"),
        gpmin: new Unit("gram per minute", "g/min", 1e-3 / 60, "g/min"),
        kgpmin: new Unit("kilogram per minute", "kg/min", 1 / 60, "kg/min"),
        kgph: new Unit("kilogram per hour", "kg/h", 1 / 3600, "kg/h"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassFlow.Units, str) ? MassFlow.Units[str] : undefined;
    }
}

export class MassConcentration extends Quantity {
    declare protected readonly _kind: "MassConcentration";
    public static ForParameter(
        value: MassConcentration | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassConcentration {
        return value !== undefined && value !== null
            ? new MassConcentration(value, defaultUnit)
            : new MassConcentration(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MassConcentration";

    public static Units: { [key: string]: Unit } = {
        kgpm3: new Unit("kilogram per cubic meter", "kg/m³", 1, "kg/m3"),
        mgpm3: new Unit("milligram per cubic meter", "mg/m³", 1e-6, "mg/m3"),
        ugpm3: new Unit("microgram per cubic meter", "µg/m³", 1e-9, "ug/m3"),
        mgpL: new Unit("milligram per litre", "mg/L", 1e-3, "mg/L"),
        ugpL: new Unit("microgram per litre", "µg/L", 1e-6, "ug/L"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassConcentration.Units, str) ? MassConcentration.Units[str] : undefined;
    }
}

/**
 * Specific heat capacity at constant pressure (per unit mass): base
 * = joule per kilogram per kelvin. Engineering tables often quote
 * kJ/(kg·K) , water is ~4.184 kJ/(kg·K), air ~1.005 kJ/(kg·K).
 */
export class MassSpecificHeat extends Quantity {
    declare protected readonly _kind: "MassSpecificHeat";
    public static ForParameter(
        value: MassSpecificHeat | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassSpecificHeat {
        return value !== undefined && value !== null
            ? new MassSpecificHeat(value, defaultUnit)
            : new MassSpecificHeat(defaultValue, defaultUnit);
    }

    public static QuantityKind = "SpecificHeatCapacity";

    public static Units: { [key: string]: Unit } = {
        JpkgK: new Unit("joule per kilogram per kelvin", "J/(kg·K)", 1, "J/(kg.K)"),
        kJpkgK: new Unit("kilojoule per kilogram per kelvin", "kJ/(kg·K)", 1e3, "kJ/(kg.K)"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassSpecificHeat.Units, str) ? MassSpecificHeat.Units[str] : undefined;
    }
}

/**
 * Thermal conductivity: base = watt per metre per kelvin. Air sits
 * around 0.026 W/(m·K) at room temperature; copper ~400 W/(m·K).
 * The mW/(m·K) form is the conventional one for gas tables.
 */
export class ThermalConductivity extends Quantity {
    declare protected readonly _kind: "ThermalConductivity";
    public static ForParameter(
        value: ThermalConductivity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ThermalConductivity {
        return value !== undefined && value !== null
            ? new ThermalConductivity(value, defaultUnit)
            : new ThermalConductivity(defaultValue, defaultUnit);
    }

    public static QuantityKind = "ThermalConductivity";

    public static Units: { [key: string]: Unit } = {
        WpmK: new Unit("watt per meter per kelvin", "W/(m·K)", 1, "W/(m.K)"),
        mWpmK: new Unit("milliwatt per meter per kelvin", "mW/(m·K)", 1e-3, "mW/(m.K)"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ThermalConductivity.Units, str) ? ThermalConductivity.Units[str] : undefined;
    }
}

/**
 * Dynamic (shear) viscosity: base = pascal-second. The conventional
 * units are the centipoise (cP ≡ mPa·s, water at 20 °C ≈ 1 cP) and
 * the micropascal-second (μPa·s, air at 20 °C ≈ 18 μPa·s).
 */
export class DynamicViscosity extends Quantity {
    declare protected readonly _kind: "DynamicViscosity";
    public static ForParameter(
        value: DynamicViscosity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): DynamicViscosity {
        return value !== undefined && value !== null
            ? new DynamicViscosity(value, defaultUnit)
            : new DynamicViscosity(defaultValue, defaultUnit);
    }

    public static QuantityKind = "DynamicViscosity";

    public static Units: { [key: string]: Unit } = {
        Pas: new Unit("pascal-second", "Pa·s", 1, "Pa.s"),
        cP: new Unit("centipoise", "cP", 1e-3, "cP"),
        mPas: new Unit("millipascal-second", "mPa·s", 1e-3, "mPa.s"),
        uPas: new Unit("micropascal-second", "µPa·s", 1e-6, "uPa.s"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(DynamicViscosity.Units, str) ? DynamicViscosity.Units[str] : undefined;
    }
}

/**
 * Force: base = newton. Declared eight times across the mechanical
 * plugins (bearing load, unbalance force, contact force) with no
 * quantity behind it until now.
 */
export class Force extends Quantity {
    declare protected readonly _kind: "Force";
    public static ForParameter(
        value: Force | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Force {
        return value !== undefined && value !== null
            ? new Force(value, defaultUnit)
            : new Force(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Force";

    public static Units: { [key: string]: Unit } = {
        N: new Unit("newton", "N", 1, "N"),
        mN: new Unit("millinewton", "mN", 1e-3, "mN"),
        kN: new Unit("kilonewton", "kN", 1e3, "kN"),
        lbf: new Unit("pound-force", "lbf", 4.4482216152605, "[lbf_av]"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Force.Units, str) ? Force.Units[str] : undefined;
    }
}

/**
 * Translational stiffness: base = newton per metre. This is the
 * bearing stiffness `k` of the gravity-sag relation
 * `delta = m_rotor * g_radial / k_bearing`, so it is a load-bearing
 * quantity of the microgravity work rather than a convenience.
 */
export class Stiffness extends Quantity {
    declare protected readonly _kind: "Stiffness";
    public static ForParameter(
        value: Stiffness | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Stiffness {
        return value !== undefined && value !== null
            ? new Stiffness(value, defaultUnit)
            : new Stiffness(defaultValue, defaultUnit);
    }

    public static QuantityKind = "ForcePerLength";

    public static Units: { [key: string]: Unit } = {
        Npm: new Unit("newton per meter", "N/m", 1, "N/m"),
        kNpm: new Unit("kilonewton per meter", "kN/m", 1e3, "kN/m"),
        MNpm: new Unit("meganewton per meter", "MN/m", 1e6, "MN/m"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Stiffness.Units, str) ? Stiffness.Units[str] : undefined;
    }
}

/**
 * Torque: base = newton-metre. Dimensionally an energy, kept apart
 * deliberately: a load torque and a joule are not interchangeable at a
 * port, and the separation is the only thing that says so.
 */
export class Torque extends Quantity {
    declare protected readonly _kind: "Torque";
    public static ForParameter(
        value: Torque | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Torque {
        return value !== undefined && value !== null
            ? new Torque(value, defaultUnit)
            : new Torque(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Torque";

    public static Units: { [key: string]: Unit } = {
        Nm: new Unit("newton meter", "N·m", 1, "N.m"),
        mNm: new Unit("millinewton meter", "mN·m", 1e-3, "mN.m"),
        kNm: new Unit("kilonewton meter", "kN·m", 1e3, "kN.m"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Torque.Units, str) ? Torque.Units[str] : undefined;
    }
}

/**
 * Inductance: base = henry. The dq machine model declares Ld and Lq
 * in henries and millihenries.
 */
export class Inductance extends Quantity {
    declare protected readonly _kind: "Inductance";
    public static ForParameter(
        value: Inductance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Inductance {
        return value !== undefined && value !== null
            ? new Inductance(value, defaultUnit)
            : new Inductance(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Inductance";

    public static Units: { [key: string]: Unit } = {
        H: new Unit("henry", "H", 1, "H"),
        mH: new Unit("millihenry", "mH", 1e-3, "mH"),
        uH: new Unit("microhenry", "\u00b5H", 1e-6, "uH"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Inductance.Units, str) ? Inductance.Units[str] : undefined;
    }
}

/**
 * Magnetic flux: base = weber. Permanent-magnet flux linkage, the
 * term that turns rotor angle into back-EMF.
 */
export class MagneticFlux extends Quantity {
    declare protected readonly _kind: "MagneticFlux";
    public static ForParameter(
        value: MagneticFlux | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MagneticFlux {
        return value !== undefined && value !== null
            ? new MagneticFlux(value, defaultUnit)
            : new MagneticFlux(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MagneticFlux";

    public static Units: { [key: string]: Unit } = {
        Wb: new Unit("weber", "Wb", 1, "Wb"),
        mWb: new Unit("milliweber", "mWb", 1e-3, "mWb"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MagneticFlux.Units, str) ? MagneticFlux.Units[str] : undefined;
    }
}

/**
 * Electrical resistance: base = ohm. Stator winding resistance, and
 * the only quantity here whose UCUM code is spelled out rather than
 * symbolic, "Ohm" and not the greek letter.
 */
export class Resistance extends Quantity {
    declare protected readonly _kind: "Resistance";
    public static ForParameter(
        value: Resistance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Resistance {
        return value !== undefined && value !== null
            ? new Resistance(value, defaultUnit)
            : new Resistance(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Resistance";

    public static Units: { [key: string]: Unit } = {
        ohm: new Unit("ohm", "\u03a9", 1, "Ohm"),
        mohm: new Unit("milliohm", "m\u03a9", 1e-3, "mOhm"),
        kohm: new Unit("kiloohm", "k\u03a9", 1e3, "kOhm"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Resistance.Units, str) ? Resistance.Units[str] : undefined;
    }
}

/**
 * Apparent power: base = volt-ampere. Separate from `Power` because
 * the distinction between S, P and Q is the whole content of a power
 * factor, and a port that accepts watts must not silently accept VA.
 */
export class ApparentPower extends Quantity {
    declare protected readonly _kind: "ApparentPower";
    public static ForParameter(
        value: ApparentPower | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ApparentPower {
        return value !== undefined && value !== null
            ? new ApparentPower(value, defaultUnit)
            : new ApparentPower(defaultValue, defaultUnit);
    }

    public static QuantityKind = "ApparentPower";

    public static Units: { [key: string]: Unit } = {
        VA: new Unit("volt-ampere", "VA", 1, "V.A"),
        kVA: new Unit("kilovolt-ampere", "kVA", 1e3, "kV.A"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ApparentPower.Units, str) ? ApparentPower.Units[str] : undefined;
    }
}

/**
 * Reactive power: base = var.
 *
 * UCUM has no code for the var, and none is possible: it is
 * dimensionally identical to the watt and the volt-ampere, the three
 * being told apart by what they mean and not by what they measure.
 * "V.A" is therefore exact as a unit and insufficient as an identity,
 * which is precisely why the quantity kind travels alongside the code
 * rather than being derived from it.
 */
export class ReactivePower extends Quantity {
    declare protected readonly _kind: "ReactivePower";
    public static ForParameter(
        value: ReactivePower | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ReactivePower {
        return value !== undefined && value !== null
            ? new ReactivePower(value, defaultUnit)
            : new ReactivePower(defaultValue, defaultUnit);
    }

    public static QuantityKind = "ReactivePower";

    public static Units: { [key: string]: Unit } = {
        var: new Unit("volt-ampere reactive", "var", 1, "V.A"),
        kvar: new Unit("kilovolt-ampere reactive", "kvar", 1e3, "kV.A"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ReactivePower.Units, str) ? ReactivePower.Units[str] : undefined;
    }
}

/**
 * Energy: base = joule. Watt-hours included because consumption
 * budgets are stated in them and converting at the call site is how
 * factors of 3600 get lost.
 */
export class Energy extends Quantity {
    declare protected readonly _kind: "Energy";
    public static ForParameter(
        value: Energy | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Energy {
        return value !== undefined && value !== null
            ? new Energy(value, defaultUnit)
            : new Energy(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Energy";

    public static Units: { [key: string]: Unit } = {
        J: new Unit("joule", "J", 1, "J"),
        kJ: new Unit("kilojoule", "kJ", 1e3, "kJ"),
        Wh: new Unit("watt hour", "Wh", 3600, "W.h"),
        kWh: new Unit("kilowatt hour", "kWh", 3.6e6, "kW.h"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Energy.Units, str) ? Energy.Units[str] : undefined;
    }
}

/**
 * Mass moment of inertia: base = kilogram square metre. The rotor
 * inertia J of the mechanical equation of motion.
 */
export class MomentOfInertia extends Quantity {
    declare protected readonly _kind: "MomentOfInertia";
    public static ForParameter(
        value: MomentOfInertia | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MomentOfInertia {
        return value !== undefined && value !== null
            ? new MomentOfInertia(value, defaultUnit)
            : new MomentOfInertia(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MomentOfInertia";

    public static Units: { [key: string]: Unit } = {
        kgm2: new Unit("kilogram square meter", "kg\u00b7m\u00b2", 1, "kg.m2"),
        gcm2: new Unit("gram square centimeter", "g\u00b7cm\u00b2", 1e-7, "g.cm2"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MomentOfInertia.Units, str) ? MomentOfInertia.Units[str] : undefined;
    }
}

/**
 * First moment of mass: base = kilogram-metre.
 *
 * This is static unbalance, `m * r`, the quantity a balancing machine
 * reports and the input of the unbalance fault. Balancing practice
 * states it in gram-millimetres, six orders of magnitude below the
 * base, which is exactly the kind of gap that must not be left to a
 * literal at the call site.
 */
export class MassMoment extends Quantity {
    declare protected readonly _kind: "MassMoment";
    public static ForParameter(
        value: MassMoment | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassMoment {
        return value !== undefined && value !== null
            ? new MassMoment(value, defaultUnit)
            : new MassMoment(defaultValue, defaultUnit);
    }

    public static QuantityKind = "MassMoment";

    public static Units: { [key: string]: Unit } = {
        kgm: new Unit("kilogram meter", "kg\u00b7m", 1, "kg.m"),
        gmm: new Unit("gram millimeter", "g\u00b7mm", 1e-6, "g.mm"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassMoment.Units, str) ? MassMoment.Units[str] : undefined;
    }
}

/**
 * Angular velocity: base = radian per second.
 *
 * Distinct from `Frequency` even though rpm appears in both. A shaft
 * turning at 3000 rpm has a mechanical frequency of 50 Hz and an
 * angular velocity of 314 rad/s; the factor of 2*pi between them is
 * the single most reliable source of error in rotating-machine code,
 * and it belongs in the unit system rather than in each formula.
 */
export class AngularVelocity extends Quantity {
    declare protected readonly _kind: "AngularVelocity";
    public static ForParameter(
        value: AngularVelocity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): AngularVelocity {
        return value !== undefined && value !== null
            ? new AngularVelocity(value, defaultUnit)
            : new AngularVelocity(defaultValue, defaultUnit);
    }

    public static QuantityKind = "AngularVelocity";

    public static Units: { [key: string]: Unit } = {
        radps: new Unit("radian per second", "rad/s", 1, "rad/s"),
        degps: new Unit("degree per second", "\u00b0/s", Math.PI / 180, "deg/s"),
        rpm: new Unit("revolutions per minute", "rpm", (2 * Math.PI) / 60, "{rev}/min"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(AngularVelocity.Units, str) ? AngularVelocity.Units[str] : undefined;
    }
}

/**
 * Logarithmic level: base = decibel.
 *
 * Its own quantity, and not a member of `Dimensionless`, because the
 * generic linear conversion is meaningless on a logarithmic scale: a
 * class holding both dB and percent would let `Convert` turn one into
 * the other and produce a number that looks like an answer. Within
 * this class conversion is legitimate, one bel being ten decibels.
 */
export class Level extends Quantity {
    declare protected readonly _kind: "Level";
    public static ForParameter(
        value: Level | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Level {
        return value !== undefined && value !== null
            ? new Level(value, defaultUnit)
            : new Level(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Level";

    public static Units: { [key: string]: Unit } = {
        dB: new Unit("decibel", "dB", 1, "dB"),
        B: new Unit("bel", "B", 10, "B"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Level.Units, str) ? Level.Units[str] : undefined;
    }
}

/**
 * A count of things: base = one, of whatever is being counted.
 *
 * Window lengths, FFT bins, filter coefficients, octave bands. All are
 * dimensionless, and writing them as such would be true and useless: the
 * panel would print nothing where it used to print "samples", and a port
 * expecting bins would accept frames.
 *
 * UCUM's answer is the annotation, a name in braces carrying no dimension:
 * "{samples}" is the number one, labelled. So the label survives into every
 * exposition instead of being a display string the unit system never saw.
 *
 * Separate from `Dimensionless` because conversion between members is
 * meaningless here: 8 bins is not 8 frames in any factor, whereas a ratio
 * really does convert to a percentage.
 */
export class Count extends Quantity {
    declare protected readonly _kind: "Count";
    public static ForParameter(
        value: Count | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Count {
        return value !== undefined && value !== null
            ? new Count(value, defaultUnit)
            : new Count(defaultValue, defaultUnit);
    }

    public static QuantityKind = "Dimensionless";

    public static Units: { [key: string]: Unit } = {
        persons: new Unit("persons", "persons", 1, "{person}"),
        samples: new Unit("samples", "samples", 1, "{samples}"),
        bins: new Unit("bins", "bins", 1, "{bins}"),
        bands: new Unit("bands", "bands", 1, "{bands}"),
        coeffs: new Unit("coefficients", "coeffs", 1, "{coeffs}"),
        steps: new Unit("steps", "steps", 1, "{steps}"),
        rows: new Unit("rows", "rows", 1, "{rows}"),
        frames: new Unit("frames", "frames", 1, "{frames}"),
    };

    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Count.Units, str) ? Count.Units[str] : undefined;
    }
}

// ─────────────────────────────────────────────────────────────────────
// Unit-tag resolution
//
// QUANTITY_REGISTRY maps an IUnitTag.quantity string to the Quantity
// subclass that owns the `Units` vocabulary; resolveUnit() returns the
// concrete Unit (or undefined for an unknown quantity/unit key). Declared
// AFTER every class so the registry references initialized bindings.
// ─────────────────────────────────────────────────────────────────────

/** Temperature intervals have no absolute offset. */
export class TemperatureDelta extends Quantity {
    declare protected readonly _kind: "TemperatureDelta";
    public static QuantityKind = "TemperatureDifference";
    public static Units: { [key: string]: Unit } = {
        k: new Unit("kelvin interval", "K", 1, "K"),
        c: new Unit("celsius interval", "Δ°C", 1, "K"),
        // No absolute-temperature UCUM identifier is asserted for this interval.
        f: new Unit("fahrenheit interval", "Δ°F", 5 / 9),
    };
    public unitForSymbol(key: string): Unit | undefined {
        return Object.hasOwn(TemperatureDelta.Units, key) ? TemperatureDelta.Units[key] : undefined;
    }
}

interface IQuantityClass {
    QuantityKind: string;
    Units: { [key: string]: Unit };
}

const QUANTITY_REGISTRY: { [quantity: string]: IQuantityClass } = {
    Timespan,
    Temperature,
    TemperatureDelta,
    Mass,
    Power,
    Voltage,
    Current,
    Luminosity,
    Volume,
    Area,
    VolumetricFlow,
    Angle,
    Length,
    Speed,
    Frequency,
    Acceleration,
    Pressure,
    Dimensionless,
    MolarMass,
    Density,
    MassFlow,
    MassConcentration,
    MassSpecificHeat,
    ThermalConductivity,
    DynamicViscosity,
    Force,
    Stiffness,
    Torque,
    Inductance,
    MagneticFlux,
    Resistance,
    ApparentPower,
    ReactivePower,
    Energy,
    MomentOfInertia,
    MassMoment,
    AngularVelocity,
    Level,
    Count,
};

/** Every registered quantity name, for tooling that has to walk the system. */
for (const [name, cls] of Object.entries(QUANTITY_REGISTRY)) {
    for (const unit of Object.values(cls.Units)) {
        unitOwners.set(unit, name);
        Object.freeze(unit);
    }
    Object.freeze(cls.Units);
    Object.defineProperty(cls, "Units", { writable: false, configurable: false });
}

export function quantityNames(): ReadonlyArray<string> {
    return Object.keys(QUANTITY_REGISTRY);
}

/** The `Units` map of one registered quantity, or undefined if unknown. */
export function quantityUnits(quantity: string): { [key: string]: Unit } | undefined {
    return Object.hasOwn(QUANTITY_REGISTRY, quantity) ? QUANTITY_REGISTRY[quantity]?.Units : undefined;
}

/**
 * The semantic kind a quantity measures, e.g. "ElectricCurrent" for
 * `Current`.
 *
 * Declared on each class rather than derived from its name: the two coincide
 * often enough to make derivation tempting and not always, `Current` giving
 * `ElectricCurrent` and `Angle` giving `PlaneAngle`. It is the second half of
 * an identity whose first half is the UCUM code, and it is what carries the
 * distinctions UCUM cannot express, watt against volt-ampere against var.
 */
export function resolveQuantityKind(quantity: string): string | undefined {
    return Object.hasOwn(QUANTITY_REGISTRY, quantity) ? QUANTITY_REGISTRY[quantity]?.QuantityKind : undefined;
}

/**
 * Resolve a serializable {@link IUnitTag} to the concrete {@link Unit}
 * instance, or `undefined` when the quantity or unit key is unknown.
 */
export function resolveUnit(tag: IUnitTag): Unit | undefined {
    const q = Object.hasOwn(QUANTITY_REGISTRY, tag.quantity) ? QUANTITY_REGISTRY[tag.quantity] : undefined;
    return q && Object.hasOwn(q.Units, tag.unit) ? q.Units[tag.unit] : undefined;
}

/**
 * The display symbol of a tagged unit, for a panel or a label.
 *
 * The one place a display string is legitimate is the last step before a
 * human reads it. Everywhere else the tag travels, so that the symbol's
 * typographic characters and its cross-quantity collisions ("g" is gram and
 * standard gravity) stay a rendering concern rather than an identity.
 */
export function unitSymbol(tag?: IUnitTag): string | undefined {
    return tag ? resolveUnit(tag)?.symbol : undefined;
}
