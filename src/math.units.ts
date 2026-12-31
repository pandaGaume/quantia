/**
 * Defines Quantia quantities and their unit tables, conversion rules and registry.
 * The registry ties each unit to its owning quantity for conversion and serialization.
 */

import { AbstractRange } from "./math";

/**
 * Strategy for conversions that require more than a linear scale factor.
 *
 * @remarks
 * Temperature uses source-specific affine converters. This interface does not register a custom Unit or a new quantity
 * with Quantia.
 */
export interface IUnitConverter {
    /**
     * Check whether this source-unit strategy supports a target.
     *
     * @param u - Target unit instance.
     * @returns True if convert can handle that exact target.
     */
    accept(u: Unit): boolean;
    /**
     * Convert from the source unit associated with this strategy.
     *
     * @param v - Scalar in the source unit.
     * @param u - Supported target unit.
     * @returns Converted scalar. Quantity.Convert checks the result is finite.
     */
    convert(v: number, u: Unit): number;
}

const unitOwners = new WeakMap<Unit, string>();

/**
 * Definition of a named physical unit and its conversion metadata.
 *
 * @remarks
 * Built-in instances and their containing tables are frozen during registry initialization. Human-readable symbols are
 * not unique. Quantity.Convert accepts only registered built-in identities; constructing a Unit does not register it.
 *
 * @example
 * ```ts
 * const metre = Length.Units.m;
 * metre.symbol; // "m"
 * ```
 */
export class Unit {
    /**
     * Create a unit metadata record. This does not register a convertible unit.
     *
     * @param name - Human-readable name.
     * @param symbol - Display label, not a unique identifier.
     * @param value - Linear factor: one unit equals this many reference units; zero means no generic linear path.
     * @param ucum - Optional inherited UCUM identifier for external projections.
     * @param converter - Optional source-specific affine or nonlinear conversion strategy.
     */
    public constructor(
        /**
         * Human-readable unit name.
         */
        public readonly name: string,
        /**
         * Display label; never use it as a unique machine identity.
         */
        public readonly symbol: string,
        /**
         * Linear factor relative to the owning quantity reference unit.
         */
        public readonly value: number = 0,
        /**
         * Optional UCUM code used by external projection tables.
         */
        public readonly ucum?: string,
        /**
         * Optional strategy for conversions that need more than a scale factor.
         */
        public readonly converter?: IUnitConverter,
    ) {}
}

/**
 * Plain-data identity for a physical unit, suitable for JSON metadata.
 *
 * @remarks
 * quantity is a concrete registry key; unit is a key within that class Units table. The display symbol and the semantic
 * QuantityKind are not substitutes. Resolution is performed by resolveUnit.
 *
 * @example
 * ```ts
 * const tag: IUnitTag = { quantity: "Length", unit: "Km" };
 * ```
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
 * Declarative unit requirement for a consumer or connection boundary.
 *
 * @remarks
 * This is metadata only. Quantia does not validate application wiring automatically; the consumer must resolve the tags
 * and enforce the requirement.
 */
export interface IUnitExpectation {
    /**
     * Concrete quantity name accepted by the consumer.
     */
    quantity: string;
    /**
     * Optional exact unit-table key. Omit it to accept any supported unit of the quantity.
     */
    unit?: string;
    /**
     * Whether the consumer requires explicit unit metadata instead of an untagged scalar.
     */
    requires?: boolean;
}

const _defaultDecimalPrecision = 6;

/**
 * Base class for a mutable scalar with optional physical-unit metadata.
 *
 * @remarks
 * Public operations delegate domain validation and arithmetic policy to protected hooks. The base class knows no
 * concrete physical quantity. Unit conversion never infers missing units. Read with getValue, copy with clone, and
 * mutate deliberately with value or tryConvert. Nominal subclass brands distinguish physical classes in TypeScript;
 * runtime checks also protect JavaScript callers.
 */
export abstract class Quantity {
    /**
     * Convert a scalar between two registered units of the same concrete quantity.
     *
     * @remarks
     * Compatibility is checked before identity, affine or linear conversion. Two classes with the same semantic
     * QuantityKind are not necessarily interchangeable. Custom Unit instances are not registered automatically.
     *
     * @param value - Finite scalar interpreted in from.
     * @param from - Registered source unit.
     * @param to - Registered target unit belonging to the same quantity.
     * @returns Converted finite value; neither unit is changed.
     * @throws TypeError if units are missing, unregistered, incompatible, or have different Count labels.
     * @throws RangeError if the input or conversion result is non-finite.
     * @example
     * ```ts
     * Quantity.Convert(1, Length.Units.Km, Length.Units.m); // 1000
     * ```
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

    /**
     * Legacy mutable numeric storage in the current unit.
     *
     * @remarks
     * Direct writes bypass validation. Prefer the value accessor; this field is retained from the initial extraction
     * and is not a safe scientific input boundary.
     */
    public _value: number;
    private _unit?: Unit;
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: string;

    /**
     * Round a scalar to a fixed number of decimal places.
     *
     * @param value - Scalar to round with JavaScript Math.round semantics.
     * @param decimalPrecision - Integer from 0 to 15; defaults to 6. Zero rounds to an integer.
     * @returns Rounded scalar; no physical unit is involved.
     * @throws RangeError if the precision is outside the supported integer range.
     */
    static round(value: number, decimalPrecision: number = _defaultDecimalPrecision): number {
        const dp: number = decimalPrecision;
        if (!Number.isInteger(dp) || dp < 0 || dp > 15)
            throw new RangeError("Precision must be an integer from 0 to 15");
        return Math.round(value * Math.pow(10, dp)) / Math.pow(10, dp);
    }

    /**
     * Construct a scalar with an optional explicit unit, or copy the same concrete quantity.
     *
     * @remarks
     * There is no implicit SI unit. A copied Quantity keeps its original unit; the unit argument is ignored in that
     * case. Use clone(target) to copy and convert. The protected validateValue hook runs before the concrete subclass
     * constructor has initialized its fields.
     *
     * @param value - Finite scalar or an instance of the same concrete quantity class.
     * @param unit - Built-in unit from this class, for numeric input.
     * @throws TypeError for a different quantity class or a unit outside this class.
     * @throws RangeError for a non-finite value or a rejected domain constraint.
     */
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
        this.validateValue(this._value, this._unit);
    }

    /**
     * Validate a candidate value before storing it.
     *
     * @remarks
     * The base hook enforces finite values only. Override this hook to add domain constraints and call
     * super.validateValue first. It is invoked during base construction and value assignment, so an override must not
     * read subclass instance fields that have not been initialized yet. No concrete physical quantity is known by the
     * base implementation.
     *
     * @param value - Candidate scalar in the supplied unit.
     * @param _unit - Current or requested unit, available to subclass validation.
     * @throws RangeError when the candidate is invalid.
     */
    protected validateValue(value: number, _unit?: Unit): void {
        if (!Number.isFinite(value)) throw new RangeError("Expected a finite value");
        void _unit;
    }

    /**
     * The unit in which value is currently stored.
     *
     * @remarks
     * Setting a different defined unit converts this instance in place. Undefined, identical units, and assignments to
     * a currently unitless quantity have no effect; assigning a unit never guesses the meaning of an untagged number.
     * Use a constructor or tryParse to establish an initial unit.
     *
     * @throws TypeError when a requested conversion fails.
     */
    public get unit(): Unit | undefined {
        return this._unit;
    }

    /**
     * The unit in which value is currently stored.
     *
     * @remarks
     * Setting a different defined unit converts this instance in place. Undefined, identical units, and assignments to
     * a currently unitless quantity have no effect; assigning a unit never guesses the meaning of an untagged number.
     * Use a constructor or tryParse to establish an initial unit.
     *
     * @throws TypeError when a requested conversion fails.
     */
    public set unit(target: Unit | undefined) {
        if (target && this._unit && this._unit !== target) {
            if (!this.tryConvert(target)) throw new TypeError("Incompatible target unit");
        }
    }
    /**
     * The numeric value in the current unit.
     *
     * @remarks
     * Assignment mutates this instance and runs finite-value and subclass validation before storing the candidate. It
     * does not change the unit.
     *
     * @throws RangeError for a non-finite or domain-invalid candidate.
     */
    public get value(): number {
        return this._value;
    }

    /**
     * The numeric value in the current unit.
     *
     * @remarks
     * Assignment mutates this instance and runs finite-value and subclass validation before storing the candidate. It
     * does not change the unit.
     *
     * @throws RangeError for a non-finite or domain-invalid candidate.
     */
    public set value(value: number) {
        if (!Number.isFinite(value)) throw new RangeError("Expected a finite value");
        this.validateValue(value, this._unit);
        this._value = value;
    }

    /**
     * Attempt to convert this instance in place.
     *
     * @param targetUnit - Registered destination unit in the same quantity.
     * @returns True after a successful conversion, including identity; false if the source unit is missing or
     * conversion fails. Failure preserves both value and unit.
     * @example
     * ```ts
     * const distance = new Length(1, Length.Units.Km);
     * distance.tryConvert(Length.Units.m); // true; distance.value is now 1000
     * ```
     */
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

    /**
     * Create an independent instance of the same concrete quantity class.
     *
     * @param unit - Optional destination unit; omitted to preserve the current unit.
     * @returns A new instance. Mutating the clone does not mutate the source.
     * @throws TypeError if a requested conversion cannot be performed.
     */
    public clone(unit?: Unit): this {
        const Ctor = this.constructor as new (v: number | Quantity, u?: Unit) => this;
        const n = new Ctor(this);
        if (unit) {
            if (!n.tryConvert(unit)) throw new TypeError("Incompatible target unit");
        }
        return n;
    }

    /**
     * Read a scalar, optionally converted, without mutating this quantity.
     *
     * @param unit - Optional destination unit. Omit it to read the raw value in the current unit, including a unitless
     * value.
     * @returns The stored or converted scalar.
     * @throws TypeError if conversion is requested without a source unit or between incompatible units.
     * @throws RangeError if conversion has no finite result.
     * @example
     * ```ts
     * const distance = new Length(1, Length.Units.Au);
     * const metres = distance.getValue(Length.Units.m);
     * // distance.value is still 1 and distance.unit is still Length.Units.Au.
     * ```
     */
    public getValue(unit?: Unit): number {
        if (!unit) return this._value;
        if (!this._unit) throw new TypeError("Source unit is missing");
        return Quantity.Convert(this._value, this._unit, unit);
    }

    /**
     * Compare exact numeric values after a possible unit conversion.
     *
     * @remarks
     * Different concrete classes return false. No floating-point tolerance is applied. Unitless instances use legacy
     * raw-value comparison when no conversion target is available; require explicit units before using equality as a
     * scientific check.
     *
     * @param v - Quantity to compare.
     * @returns True for exact equality under the current unit convention.
     * @throws TypeError if comparison requires a conversion that cannot be performed.
     */
    public equals(v: Quantity): boolean {
        if (this.constructor !== v.constructor) return false;
        if (v._unit === this._unit) {
            return this._value === v._value;
        }
        return this._value === v.getValue(this._unit);
    }

    /**
     * Subtract a compatible quantity, returning a new instance in the left operand unit.
     *
     * @param v - Same concrete quantity with an explicit compatible unit.
     * @returns A new instance of this concrete class; operands are unchanged.
     * @throws TypeError for unitless or incompatible operands, different Count labels, or a subclass that refuses
     * generic arithmetic.
     * @throws RangeError if the result is non-finite or violates subclass constraints.
     */
    public subtract(v: this): this {
        this.assertArithmetic(v);
        const Ctor = this.constructor as new (value: number, unit?: Unit) => this;
        return new Ctor(this._value - v.getValue(this._unit), this._unit);
    }
    /**
     * Add a compatible quantity, returning a new instance in the left operand unit.
     *
     * @param v - Same concrete quantity with an explicit compatible unit.
     * @returns A new instance of this concrete class; operands are unchanged.
     * @throws TypeError for unitless or incompatible operands, different Count labels, or a subclass that refuses
     * generic arithmetic.
     * @throws RangeError if the result is non-finite or violates subclass constraints.
     * @example
     * ```ts
     * new Length(1, Length.Units.m).add(new Length(500, Length.Units.mm)).value; // 1.5
     * ```
     */
    public add(v: this): this {
        this.assertArithmetic(v);
        const Ctor = this.constructor as new (value: number, unit?: Unit) => this;
        return new Ctor(this._value + v.getValue(this._unit), this._unit);
    }
    /**
     * Check whether this concrete quantity permits generic addition and subtraction.
     *
     * @remarks
     * The base hook checks explicit units, concrete class identity and conversion compatibility. A subclass can
     * override it to reject operations that are meaningless for its domain, without adding domain-specific branches to
     * Quantity.
     *
     * @param v - Right operand.
     * @throws TypeError when the operands or operation are incompatible.
     */
    protected assertArithmetic(v: Quantity): void {
        if (!this._unit || !v.unit || this.constructor !== v.constructor)
            throw new TypeError("Arithmetic requires compatible quantities and explicit units");
        Quantity.Convert(v.value, v.unit, this._unit);
    }
    /**
     * Parse a finite scalar followed by a known unit-table key.
     *
     * @remarks
     * The complete trimmed input must contain exactly two whitespace-separated tokens. Matching is case-sensitive and
     * uses the Units map key, not the display symbol or UCUM code. Validation happens before mutation.
     *
     * @param str - Text such as "12 Km" for Length.
     * @returns True after storing the parsed value and unit; false without changes if parsing or validation fails.
     * @example
     * ```ts
     * const length = new Length(0, Length.Units.m);
     * length.tryParse("12 Km"); // true
     * length.tryParse("12 km"); // false: the key is Km
     * ```
     */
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

    /**
     * Resolve a case-sensitive unit-table key for this concrete quantity.
     *
     * @remarks
     * The inherited method name is historical: the argument is a Units map key, not necessarily the display symbol.
     * Implementations must ignore inherited object properties.
     *
     * @param symbol - Key such as Km or Au in Length.Units.
     * @returns The shared Unit instance, or undefined for an unknown key.
     */
    public abstract unitForSymbol(symbol: string): Unit | undefined;
}

/**
 * A pair of endpoints represented by compatible quantities.
 *
 * @typeParam T - Concrete quantity type shared by the endpoints.
 * @remarks
 * Endpoints are mutable references, so delta is recomputed on every read. With two endpoints, delta calls
 * max.subtract(min) and inherits that quantity arithmetic policy. A missing maximum retains the extraction legacy of
 * returning a zero quantity, not infinity or an uncertainty estimate. Absolute-temperature intervals must use
 * Temperature.difference. The constructor does not enforce endpoint ordering.
 */
export class QuantityRange<T extends Quantity> extends AbstractRange<T> {
    /**
     * Compute max minus min using the concrete quantity arithmetic policy.
     *
     * @returns A fresh difference quantity on each read.
     * @throws TypeError if endpoints are incompatible or their class rejects generic subtraction.
     */
    public override get delta(): T {
        return this.computeDelta(this.min, this.max as T);
    }
    /**
     * Apply the concrete quantity subtraction policy to the endpoints.
     * @param a - Lower endpoint.
     * @param b - Upper endpoint, if present.
     * @returns A fresh difference, or the legacy zero fallback when an endpoint is absent.
     */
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
        return b.subtract(a);
    }
}

/**
 * A duration expressed in a time unit.
 *
 * @remarks
 * Reference unit: second. This is a conversion reference, not a constructor default: pass an explicit unit. Julian
 * years contain exactly 365.25 days; Julian centuries contain 36525 days. These are fixed durations, not UTC dates or
 * calendar arithmetic.
 *
 * @example
 * ```ts
 * const value = new Timespan(1, Timespan.Units.s);
 * const copy = value.clone();
 * ```
 */
export class Timespan extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Timespan";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Timespan instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Timespan | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Timespan {
        return value !== undefined && value !== null
            ? new Timespan(value, defaultUnit)
            : new Timespan(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Timespan. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Time";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Yoctosecond (display symbol: ys).
         *
         * One unit equals 1e-24 reference units (second).
         */
        ys: new Unit("yoctosecond", "ys", 1e-24, "ys"),
        /**
         * Zeptosecond (display symbol: zs).
         *
         * One unit equals 1e-21 reference units (second).
         */
        zs: new Unit("zeptosecond", "zs", 1e-21, "zs"),
        /**
         * Attosecond (display symbol: as).
         *
         * One unit equals 1e-18 reference units (second).
         */
        as: new Unit("attosecond", "as", 1e-18, "as"),
        /**
         * Femtosecond (display symbol: fs).
         *
         * One unit equals 1e-15 reference units (second).
         */
        fs: new Unit("femtosecond", "fs", 1e-15, "fs"),
        /**
         * Picosecond (display symbol: ps).
         *
         * One unit equals 1e-12 reference units (second).
         */
        ps: new Unit("picosecond", "ps", 1e-12, "ps"),
        /**
         * Nanosecond (display symbol: ns).
         *
         * One unit equals 1e-9 reference units (second).
         */
        ns: new Unit("nanosecond", "ns", 1e-9, "ns"),
        // "tick" is a UE5-flavoured 100 ns sample; symbol made
        // distinct from "ns" to remove the legacy collision.
        /**
         * Tick (display symbol: tk).
         *
         * One unit equals 1e-7 reference units (second).
         */
        tick: new Unit("tick", "tk", 1e-7, "100.ns"),
        /**
         * Microsecond (display symbol: µs).
         *
         * One unit equals 1e-6 reference units (second).
         */
        mis: new Unit("microsecond", "µs", 1e-6, "us"),
        /**
         * Millisecond (display symbol: ms).
         *
         * One unit equals 1e-3 reference units (second).
         */
        ms: new Unit("millisecond", "ms", 1e-3, "ms"),
        /**
         * Second (display symbol: s).
         *
         * One unit equals 1 reference units (second).
         */
        s: new Unit("second", "s", 1, "s"),
        /**
         * Minute (display symbol: m).
         *
         * One unit equals 60 reference units (second).
         */
        Min: new Unit("minute", "m", 60, "min"),
        /**
         * Hour (display symbol: h).
         *
         * One unit equals 3600 reference units (second).
         */
        Hour: new Unit("hour", "h", 3600, "h"),
        /**
         * Day (display symbol: d).
         *
         * One unit equals 86400 reference units (second).
         */
        Day: new Unit("day", "d", 86400, "d"),
        /**
         * Week (display symbol: w).
         *
         * One unit equals 86400 * 7 reference units (second).
         */
        Week: new Unit("week", "w", 86400 * 7, "wk"),
        /**
         * Year (display symbol: y).
         *
         * One unit equals 86400 * 365.25 reference units (second).
         */
        Yr: new Unit("year", "y", 86400 * 365.25, "a_j"),
        /**
         * Century (display symbol: c).
         *
         * One unit equals 86400 * 36525 reference units (second).
         */
        Cy: new Unit("century", "c", 86400 * 36525, "100.a_j"),
    };

    /**
     * Resolve a key in Timespan.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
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

/**
 * An absolute thermodynamic temperature.
 *
 * @remarks
 * Reference unit: kelvin. This is a conversion reference, not a constructor default: pass an explicit unit. Celsius and
 * Fahrenheit require affine conversion. Values below zero kelvin are rejected. Use difference() for an interval and
 * addDelta() to apply one; generic add() and subtract() are deliberately refused.
 *
 * @example
 * ```ts
 * const value = new Temperature(1, Temperature.Units.k);
 * const copy = value.clone();
 * ```
 */
export class Temperature extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Temperature";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Temperature instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Temperature | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Temperature {
        return value !== undefined && value !== null
            ? new Temperature(value, defaultUnit)
            : new Temperature(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Temperature. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Temperature";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kelvin; affine converters handle Celsius and Fahrenheit offsets. See the unit
     * catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kelvin (display symbol: K).
         *
         * Uses the source-unit affine converter where an offset is required.
         */
        k: new Unit("kelvin", "K", 1, "K", new KConverter()),
        /**
         * Celsius (display symbol: °C).
         *
         * Uses the source-unit affine converter where an offset is required.
         */
        c: new Unit("celsius", "°C", 1, "Cel", new CConverter()),
        /**
         * Fahrenheit (display symbol: °F).
         *
         * Uses the source-unit affine converter where an offset is required.
         */
        f: new Unit("fahrenheit", "°F", 1, "[degF]", new FConverter()),
    };

    /**
     * Resolve a key in Temperature.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Temperature.Units, str) ? Temperature.Units[str] : undefined;
    }
    /**
     * Enforce finite values and the absolute-zero constraint.
     *
     * @remarks
     * This override owns the thermodynamic rule; Quantity remains domain-neutral. Without unit metadata, only
     * finite-value validation can run.
     *
     * @param value - Candidate absolute temperature in unit.
     * @param unit - Optional source unit.
     * @throws RangeError if the candidate is non-finite or below zero kelvin.
     */
    protected override validateValue(value: number, unit?: Unit): void {
        super.validateValue(value, unit);
        if (unit && Quantity.Convert(value, unit, Temperature.Units.k) < 0) {
            throw new RangeError("Temperature is below absolute zero");
        }
    }

    /**
     * Refuse generic addition and subtraction of absolute temperatures.
     *
     * @throws TypeError for every call. Use difference and addDelta to make the intended operation explicit.
     */
    protected override assertArithmetic(): void {
        throw new TypeError("Use difference() or addDelta() for absolute temperatures");
    }

    /**
     * Compute this absolute temperature minus another as a temperature interval.
     *
     * @param other - Absolute temperature with explicit unit metadata.
     * @returns A new TemperatureDelta in kelvin; operands are unchanged. A negative interval is valid.
     * @throws TypeError if either operand cannot be converted to kelvin.
     * @example
     * ```ts
     * new Temperature(20, Temperature.Units.c)
     *     .difference(new Temperature(10, Temperature.Units.c)).value; // 10
     * ```
     */
    public difference(other: Temperature): TemperatureDelta {
        return new TemperatureDelta(
            this.getValue(Temperature.Units.k) - other.getValue(Temperature.Units.k),
            TemperatureDelta.Units.k,
        );
    }
    /**
     * Apply a temperature interval to this absolute temperature.
     *
     * @param delta - Temperature difference, with an explicit interval unit.
     * @returns A new Temperature in this instance unit; operands are unchanged.
     * @throws TypeError for missing or incompatible unit metadata.
     * @throws RangeError if the resulting absolute temperature is below zero kelvin.
     */
    public addDelta(delta: TemperatureDelta): Temperature {
        const kelvin = this.getValue(Temperature.Units.k) + delta.getValue(TemperatureDelta.Units.k);
        if (kelvin < 0) throw new RangeError("Temperature is below absolute zero");
        const result = new Temperature(kelvin, Temperature.Units.k);
        if (this.unit && !result.tryConvert(this.unit)) throw new TypeError("Incompatible target unit");
        return result;
    }
}

/**
 * An amount of mass.
 *
 * @remarks
 * Reference unit: kilogram. This is a conversion reference, not a constructor default: pass an explicit unit. Mass is
 * distinct from Force. Solar and Planck masses are inherited catalogue constants; select a separate versioned
 * scientific catalogue when precision or provenance is critical.
 *
 * @example
 * ```ts
 * const value = new Mass(1, Mass.Units.kg);
 * const copy = value.clone();
 * ```
 */
export class Mass extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Mass";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Mass instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(value: Mass | number | undefined | null, defaultValue: number, defaultUnit: Unit): Mass {
        return value !== undefined && value !== null
            ? new Mass(value, defaultUnit)
            : new Mass(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Mass. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Mass";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Atomic mass unit (display symbol: u).
         *
         * One unit equals 1.6605390666e-27 reference units (kilogram).
         */
        u: new Unit("atomic mass unit", "u", 1.6605390666e-27, "u"),
        /**
         * Planck mass (display symbol: pm).
         *
         * One unit equals 2.176434e-8 reference units (kilogram).
         */
        pm: new Unit("planck mass", "pm", 2.176434e-8, undefined),
        /**
         * Microgram (display symbol: µg).
         *
         * One unit equals 1e-9 reference units (kilogram).
         */
        mug: new Unit("microgram", "µg", 1e-9, "ug"),
        /**
         * Milligram (display symbol: mg).
         *
         * One unit equals 1e-6 reference units (kilogram).
         */
        mg: new Unit("milligram", "mg", 1e-6, "mg"),
        /**
         * Gram (display symbol: g).
         *
         * One unit equals 1e-3 reference units (kilogram).
         */
        g: new Unit("gram", "g", 1e-3, "g"),
        /**
         * Pound (display symbol: lb).
         *
         * One unit equals 0.45359237 reference units (kilogram).
         */
        pound: new Unit("pound", "lb", 0.45359237, "[lb_av]"),
        /**
         * Kilogram (display symbol: kg).
         *
         * One unit equals 1 reference units (kilogram).
         */
        kg: new Unit("kilogram", "kg", 1, "kg"),
        /**
         * Metric ton (display symbol: t).
         *
         * One unit equals 1000 reference units (kilogram).
         */
        T: new Unit("metric ton", "t", 1000, "t"),
        /**
         * Solar mass (display symbol: M☉).
         *
         * One unit equals 1.98855e30 reference units (kilogram).
         */
        Sm: new Unit("solar mass", "M☉", 1.98855e30, undefined),
    };

    /**
     * Resolve a key in Mass.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Mass.Units, str) ? Mass.Units[str] : undefined;
    }
}

/**
 * A rate of energy transfer.
 *
 * @remarks
 * Reference unit: watt. This is a conversion reference, not a constructor default: pass an explicit unit. Electrical
 * apparent power and reactive power have separate quantity classes and cannot be converted to Power by a unit-scale
 * operation.
 *
 * @example
 * ```ts
 * const value = new Power(1, Power.Units.watt);
 * const copy = value.clone();
 * ```
 */
export class Power extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Power";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Power instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Power | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Power {
        return value !== undefined && value !== null
            ? new Power(value, defaultUnit)
            : new Power(defaultValue, defaultUnit);
    }
    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Power. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Power";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to watt. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Watt (display symbol: W).
         *
         * One unit equals 1 reference units (watt).
         */
        watt: new Unit("watt", "W", 1, "W"),
        /**
         * Kilowatt (display symbol: kW).
         *
         * One unit equals 1e3 reference units (watt).
         */
        kwatt: new Unit("kilowatt", "kW", 1e3, "kW"),
        /**
         * Megawatt (display symbol: MW).
         *
         * One unit equals 1e6 reference units (watt).
         */
        Mwatt: new Unit("megawatt", "MW", 1e6, "MW"),
    };

    /**
     * Resolve a key in Power.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Power.Units, str) ? Power.Units[str] : undefined;
    }
}

/**
 * An electrical potential difference.
 *
 * @remarks
 * Reference unit: volt. This is a conversion reference, not a constructor default: pass an explicit unit. Supply the
 * unit explicitly. Converting millivolts to volts changes the numeric scale, not the circuit model.
 *
 * @example
 * ```ts
 * const value = new Voltage(1, Voltage.Units.volt);
 * const copy = value.clone();
 * ```
 */
export class Voltage extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Voltage";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Voltage instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Voltage | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Voltage {
        return value !== undefined && value !== null
            ? new Voltage(value, defaultUnit)
            : new Voltage(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Voltage. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Voltage";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to volt. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Volt (display symbol: V).
         *
         * One unit equals 1 reference units (volt).
         */
        volt: new Unit("volt", "V", 1, "V"),
        /**
         * Millivolt (display symbol: mV).
         *
         * One unit equals 1e-3 reference units (volt).
         */
        mvolt: new Unit("millivolt", "mV", 1e-3, "mV"),
        /**
         * Kilovolt (display symbol: kV).
         *
         * One unit equals 1e3 reference units (volt).
         */
        kvolt: new Unit("kilovolt", "kV", 1e3, "kV"),
    };

    /**
     * Resolve a key in Voltage.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Voltage.Units, str) ? Voltage.Units[str] : undefined;
    }
}

/**
 * An electrical current.
 *
 * @remarks
 * Reference unit: ampere. This is a conversion reference, not a constructor default: pass an explicit unit. The
 * registry key is Current, while its semantic QuantityKind is ElectricCurrent. Tags use the registry key.
 *
 * @example
 * ```ts
 * const value = new Current(1, Current.Units.amp);
 * const copy = value.clone();
 * ```
 */
export class Current extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Current";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Current instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Current | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Current {
        return value !== undefined && value !== null
            ? new Current(value, defaultUnit)
            : new Current(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Current. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ElectricCurrent";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to ampere. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Ampere (display symbol: A).
         *
         * One unit equals 1 reference units (ampere).
         */
        amp: new Unit("ampere", "A", 1, "A"),
        /**
         * Milliampere (display symbol: mA).
         *
         * One unit equals 1e-3 reference units (ampere).
         */
        mamp: new Unit("milliampere", "mA", 1e-3, "mA"),
    };

    /**
     * Resolve a key in Current.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Current.Units, str) ? Current.Units[str] : undefined;
    }
}

/**
 * Radiant power emitted by a source.
 *
 * @remarks
 * Reference unit: watt. This is a conversion reference, not a constructor default: pass an explicit unit. This is
 * radiometric power, not apparent brightness, lux, or a display colour. The inherited solar-luminosity constant is
 * approximate. Despite sharing the semantic kind Power, this class has a distinct conversion owner.
 *
 * @example
 * ```ts
 * const value = new Luminosity(1, Luminosity.Units.watt);
 * const copy = value.clone();
 * ```
 */
export class Luminosity extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Luminosity";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Luminosity instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Luminosity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Luminosity {
        return value !== undefined && value !== null
            ? new Luminosity(value, defaultUnit)
            : new Luminosity(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Luminosity. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Power";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to watt. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Watt (display symbol: W).
         *
         * One unit equals 1 reference units (watt).
         */
        watt: new Unit("watt", "W", 1, "W"),
        /**
         * Solar luminosity (display symbol: L☉).
         *
         * One unit equals 3.846e26 reference units (watt).
         */
        Lsun: new Unit("solar luminosity", "L☉", 3.846e26, undefined),
    };

    /**
     * Resolve a key in Luminosity.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Luminosity.Units, str) ? Luminosity.Units[str] : undefined;
    }
}

/**
 * A three-dimensional volume.
 *
 * @remarks
 * Reference unit: cubic metre. This is a conversion reference, not a constructor default: pass an explicit unit. Litres
 * and millilitres are linear scale changes relative to cubic metres. Geometry is not inferred from a volume.
 *
 * @example
 * ```ts
 * const value = new Volume(1, Volume.Units.m3);
 * const copy = value.clone();
 * ```
 */
export class Volume extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Volume";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Volume instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Volume | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Volume {
        return value !== undefined && value !== null
            ? new Volume(value, defaultUnit)
            : new Volume(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Volume. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Volume";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to cubic metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Cubic meter (display symbol: m³).
         *
         * One unit equals 1 reference units (cubic metre).
         */
        m3: new Unit("cubic meter", "m³", 1, "m3"),
        /**
         * Litre (display symbol: L).
         *
         * One unit equals 1e-3 reference units (cubic metre).
         */
        L: new Unit("litre", "L", 1e-3, "L"),
        /**
         * Millilitre (display symbol: mL).
         *
         * One unit equals 1e-6 reference units (cubic metre).
         */
        mL: new Unit("millilitre", "mL", 1e-6, "mL"),
        /**
         * Cubic centimeter (display symbol: cm³).
         *
         * One unit equals 1e-6 reference units (cubic metre).
         */
        cm3: new Unit("cubic centimeter", "cm³", 1e-6, "cm3"),
    };

    /**
     * Resolve a key in Volume.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Volume.Units, str) ? Volume.Units[str] : undefined;
    }
}

/**
 * A two-dimensional area.
 *
 * @remarks
 * Reference unit: square metre. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Squared length factors belong in the unit table: 1 square kilometre is one million square metres.
 *
 * @example
 * ```ts
 * const value = new Area(1, Area.Units.m2);
 * const copy = value.clone();
 * ```
 */
export class Area extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Area";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Area instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(value: Area | number | undefined | null, defaultValue: number, defaultUnit: Unit): Area {
        return value !== undefined && value !== null
            ? new Area(value, defaultUnit)
            : new Area(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Area. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Area";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to square metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Square meter (display symbol: m²).
         *
         * One unit equals 1 reference units (square metre).
         */
        m2: new Unit("square meter", "m²", 1, "m2"),
        /**
         * Square centimeter (display symbol: cm²).
         *
         * One unit equals 1e-4 reference units (square metre).
         */
        cm2: new Unit("square centimeter", "cm²", 1e-4, "cm2"),
        /**
         * Square millimeter (display symbol: mm²).
         *
         * One unit equals 1e-6 reference units (square metre).
         */
        mm2: new Unit("square millimeter", "mm²", 1e-6, "mm2"),
        /**
         * Square kilometer (display symbol: km²).
         *
         * One unit equals 1e6 reference units (square metre).
         */
        km2: new Unit("square kilometer", "km²", 1e6, "km2"),
        /**
         * Square inch (display symbol: in²).
         *
         * One unit equals 0.00064516 reference units (square metre).
         */
        in2: new Unit("square inch", "in²", 0.00064516, "[sin_i]"),
        /**
         * Square foot (display symbol: ft²).
         *
         * One unit equals 0.09290304 reference units (square metre).
         */
        ft2: new Unit("square foot", "ft²", 0.09290304, "[sft_i]"),
        /**
         * Hectare (display symbol: ha).
         *
         * One unit equals 1e4 reference units (square metre).
         */
        ha: new Unit("hectare", "ha", 1e4, "har"),
    };

    /**
     * Resolve a key in Area.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Area.Units, str) ? Area.Units[str] : undefined;
    }
}

/**
 * Volume transported per unit time.
 *
 * @remarks
 * Reference unit: cubic metre per second. This is a conversion reference, not a constructor default: pass an explicit
 * unit. This is not MassFlow. Conversion between mass and volume flow also requires a material density and is outside
 * unit conversion.
 *
 * @example
 * ```ts
 * const value = new VolumetricFlow(1, VolumetricFlow.Units.m3ps);
 * const copy = value.clone();
 * ```
 */
export class VolumetricFlow extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "VolumetricFlow";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new VolumetricFlow instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: VolumetricFlow | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): VolumetricFlow {
        return value !== undefined && value !== null
            ? new VolumetricFlow(value, defaultUnit)
            : new VolumetricFlow(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains VolumetricFlow. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "VolumeFlowRate";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to cubic metre per second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Cubic meter per second (display symbol: m³/s).
         *
         * One unit equals 1 reference units (cubic metre per second).
         */
        m3ps: new Unit("cubic meter per second", "m³/s", 1, "m3/s"),
        /**
         * Cubic meter per minute (display symbol: m³/min).
         *
         * One unit equals 1 / 60 reference units (cubic metre per second).
         */
        m3pmin: new Unit("cubic meter per minute", "m³/min", 1 / 60, "m3/min"),
        /**
         * Litre per second (display symbol: L/s).
         *
         * One unit equals 1e-3 reference units (cubic metre per second).
         */
        Lps: new Unit("litre per second", "L/s", 1e-3, "L/s"),
        /**
         * Litre per minute (display symbol: L/min).
         *
         * One unit equals 1e-3 / 60 reference units (cubic metre per second).
         */
        Lpmin: new Unit("litre per minute", "L/min", 1e-3 / 60, "L/min"),
        /**
         * Millilitre per minute (display symbol: mL/min).
         *
         * One unit equals 1e-6 / 60 reference units (cubic metre per second).
         */
        mLpmin: new Unit("millilitre per minute", "mL/min", 1e-6 / 60, "mL/min"),
        /**
         * Cubic meter per hour (display symbol: m³/h).
         *
         * One unit equals 1 / 3600 reference units (cubic metre per second).
         */
        m3ph: new Unit("cubic meter per hour", "m³/h", 1 / 3600, "m3/h"),
        /**
         * Cubic feet per minute (display symbol: cfm).
         *
         * One unit equals 0.02831684659 / 60 reference units (cubic metre per second).
         */
        cfm: new Unit("cubic feet per minute", "cfm", 0.02831684659 / 60, "[cft_i]/min"),
        /**
         * US gallon per minute (display symbol: gpm).
         *
         * One unit equals 3.785411784e-3 / 60 reference units (cubic metre per second).
         */
        gpm: new Unit("US gallon per minute", "gpm", 3.785411784e-3 / 60, "[gal_us]/min"),
    };

    /**
     * Resolve a key in VolumetricFlow.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(VolumetricFlow.Units, str) ? VolumetricFlow.Units[str] : undefined;
    }
}

/**
 * A plane angle.
 *
 * @remarks
 * Reference unit: degree. This is a conversion reference, not a constructor default: pass an explicit unit. The
 * reference scale here is degrees, not radians. Call getValue(Angle.Units.r) before using JavaScript trigonometric
 * functions. Conversion does not wrap or normalize angles.
 *
 * @example
 * ```ts
 * const value = new Angle(1, Angle.Units.d);
 * const copy = value.clone();
 * ```
 */
export class Angle extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Angle";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Angle instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Angle | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Angle {
        return value !== undefined && value !== null
            ? new Angle(value, defaultUnit)
            : new Angle(defaultValue, defaultUnit);
    }

    /** Pi divided by two, in radians. This constant is not a Quantity instance. */
    public static PIBY2 = Math.PI / 2;
    /** Pi divided by four, in radians. */
    public static PIBY4 = Math.PI / 4;
    /** Multiply a degree value by this factor to obtain radians. */
    public static DE2RA = Math.PI / 180;
    /** Multiply a radian value by this factor to obtain degrees. */
    public static RA2DE = 180 / Math.PI;
    /** Half of the degree-to-radian factor, useful when forming half angles. */
    public static DE2RABY2 = Math.PI / 360;

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Angle. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "PlaneAngle";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to degree. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Degree (display symbol: °).
         *
         * One unit equals 1 reference units (degree).
         */
        d: new Unit("degree", "°", 1, "deg"),
        /**
         * Radian (display symbol: rad).
         *
         * One unit equals Angle.RA2DE reference units (degree).
         */
        r: new Unit("radian", "rad", Angle.RA2DE, "rad"),
    };

    /**
     * Resolve a key in Angle.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Angle.Units, str) ? Angle.Units[str] : undefined;
    }
}

/**
 * A distance or a geometric length.
 *
 * @remarks
 * Reference unit: metre. This is a conversion reference, not a constructor default: pass an explicit unit. The table
 * includes SI prefixes and astronomical distances. Unit keys are case-sensitive: Km and Au are keys; km and AU are
 * display symbols. Converting a length does not select a coordinate frame.
 *
 * @example
 * ```ts
 * const value = new Length(1, Length.Units.m);
 * const copy = value.clone();
 * ```
 */
export class Length extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Length";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Length instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Length | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Length {
        return value !== undefined && value !== null
            ? new Length(value, defaultUnit)
            : new Length(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Length. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Length";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Yoctometer (display symbol: ym).
         *
         * One unit equals 1e-24 reference units (metre).
         */
        ym: new Unit("yoctometer", "ym", 1e-24, "ym"),
        /**
         * Zeptometer (display symbol: zm).
         *
         * One unit equals 1e-21 reference units (metre).
         */
        zm: new Unit("zeptometer", "zm", 1e-21, "zm"),
        /**
         * Attometer (display symbol: am).
         *
         * One unit equals 1e-18 reference units (metre).
         */
        am: new Unit("attometer", "am", 1e-18, "am"),
        /**
         * Femtometer (display symbol: fm).
         *
         * One unit equals 1e-15 reference units (metre).
         */
        fm: new Unit("femtometer", "fm", 1e-15, "fm"),
        /**
         * Picometer (display symbol: pm).
         *
         * One unit equals 1e-12 reference units (metre).
         */
        pm: new Unit("picometer", "pm", 1e-12, "pm"),
        /**
         * Nanometer (display symbol: nm).
         *
         * One unit equals 1e-9 reference units (metre).
         */
        nm: new Unit("nanometer", "nm", 1e-9, "nm"),
        /**
         * Micrometer (display symbol: µm).
         *
         * One unit equals 1e-6 reference units (metre).
         */
        mim: new Unit("micrometer", "µm", 1e-6, "um"),
        /**
         * Millimeter (display symbol: mm).
         *
         * One unit equals 1e-3 reference units (metre).
         */
        mm: new Unit("millimeter", "mm", 1e-3, "mm"),
        /**
         * Centimeter (display symbol: cm).
         *
         * One unit equals 1e-2 reference units (metre).
         */
        cm: new Unit("centimeter", "cm", 1e-2, "cm"),
        /**
         * Inch (display symbol: in).
         *
         * One unit equals 0.0254 reference units (metre).
         */
        in: new Unit("inch", "in", 0.0254, "[in_i]"),
        /**
         * Decimeter (display symbol: dm).
         *
         * One unit equals 1e-1 reference units (metre).
         */
        dm: new Unit("decimeter", "dm", 1e-1, "dm"),
        /**
         * Meter (display symbol: m).
         *
         * One unit equals 1 reference units (metre).
         */
        m: new Unit("meter", "m", 1, "m"),
        /**
         * Mile (display symbol: mi).
         *
         * One unit equals 1609.344 reference units (metre).
         */
        Mi: new Unit("mile", "mi", 1609.344, "[mi_i]"),
        /**
         * Nautical mile (display symbol: Nmi).
         *
         * One unit equals 1852 reference units (metre).
         */
        Nmi: new Unit("nautical mile", "Nmi", 1852, "[nmi_i]"),
        /**
         * Decameter (display symbol: dam).
         *
         * One unit equals 10 reference units (metre).
         */
        Dam: new Unit("decameter", "dam", 10, "dam"),
        /**
         * Hectometer (display symbol: hm).
         *
         * One unit equals 100 reference units (metre).
         */
        Hm: new Unit("hectometer", "hm", 100, "hm"),
        /**
         * Kilometer (display symbol: km).
         *
         * One unit equals 1000 reference units (metre).
         */
        Km: new Unit("kilometer", "km", 1000, "km"),
        /**
         * Solar radius (display symbol: R☉).
         *
         * One unit equals 6.957e8 reference units (metre).
         */
        Sr: new Unit("solar radius", "R☉", 6.957e8, undefined),
        /**
         * Megameter (display symbol: Mm).
         *
         * One unit equals 1e6 reference units (metre).
         */
        Mm: new Unit("megameter", "Mm", 1e6, "Mm"),
        /**
         * Light second (display symbol: Ls).
         *
         * One unit equals 299792458 reference units (metre).
         */
        Ls: new Unit("light second", "Ls", 299792458, "[c].s"),
        /**
         * Gigameter (display symbol: Gm).
         *
         * One unit equals 1e9 reference units (metre).
         */
        Gm: new Unit("gigameter", "Gm", 1e9, "Gm"),
        /**
         * Astronomical unit (display symbol: AU).
         *
         * One unit equals 1.495978707e11 reference units (metre).
         */
        Au: new Unit("astronomical unit", "AU", 1.495978707e11, "AU"),
        /**
         * Terameter (display symbol: Tm).
         *
         * One unit equals 1e12 reference units (metre).
         */
        Tm: new Unit("terameter", "Tm", 1e12, "Tm"),
        /**
         * Petameter (display symbol: Pm).
         *
         * One unit equals 1e15 reference units (metre).
         */
        Pm: new Unit("petameter", "Pm", 1e15, "Pm"),
        /**
         * Light year (display symbol: ly).
         *
         * One unit equals 9.4607304725808e15 reference units (metre).
         */
        Ly: new Unit("light year", "ly", 9.4607304725808e15, "[ly]"),
        /**
         * Parsec (display symbol: pc).
         *
         * One unit equals 3.0857e16 reference units (metre).
         */
        Pc: new Unit("parsec", "pc", 3.0857e16, "pc"),
        /**
         * Exameter (display symbol: Em).
         *
         * One unit equals 1e18 reference units (metre).
         */
        Em: new Unit("exameter", "Em", 1e18, "Em"),
        /**
         * Zettameter (display symbol: Zm).
         *
         * One unit equals 1e21 reference units (metre).
         */
        Zm: new Unit("zettameter", "Zm", 1e21, "Zm"),
        /**
         * Yottameter (display symbol: Ym).
         *
         * One unit equals 1e24 reference units (metre).
         */
        Ym: new Unit("yottameter", "Ym", 1e24, "Ym"),
    };

    /**
     * Resolve a key in Length.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Length.Units, str) ? Length.Units[str] : undefined;
    }
}

/**
 * A linear distance travelled per unit time.
 *
 * @remarks
 * Reference unit: metre per second. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Speed is distinct from AngularVelocity and Frequency. Deriving a tangential speed from angular velocity requires a
 * radius.
 *
 * @example
 * ```ts
 * const value = new Speed(1, Speed.Units.mps);
 * const copy = value.clone();
 * ```
 */
export class Speed extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Speed";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Speed instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Speed | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Speed {
        return value !== undefined && value !== null
            ? new Speed(value, defaultUnit)
            : new Speed(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Speed. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Speed";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to metre per second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Meter per second (display symbol: m/s).
         *
         * One unit equals 1 reference units (metre per second).
         */
        mps: new Unit("meter per second", "m/s", 1, "m/s"),
        // mm/s is the ISO 20816-3 broadband velocity-RMS unit (severity node).
        /**
         * Millimeter per second (display symbol: mm/s).
         *
         * One unit equals 1e-3 reference units (metre per second).
         */
        mmps: new Unit("millimeter per second", "mm/s", 1e-3, "mm/s"),
        /**
         * Kilometer per hour (display symbol: km/h).
         *
         * One unit equals 1000 / 3600 reference units (metre per second).
         */
        kph: new Unit("kilometer per hour", "km/h", 1000 / 3600, "km/h"),
        /**
         * Mile per hour (display symbol: mph).
         *
         * One unit equals 1609.344 / 3600 reference units (metre per second).
         */
        mph: new Unit("mile per hour", "mph", 1609.344 / 3600, "[mi_i]/h"),
        /**
         * Knot (display symbol: kn).
         *
         * One unit equals 1852 / 3600 reference units (metre per second).
         */
        knot: new Unit("knot", "kn", 1852 / 3600, "[kn_i]"),
    };

    /**
     * Resolve a key in Speed.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Speed.Units, str) ? Speed.Units[str] : undefined;
    }
}

/**
 * A rate of repeated events.
 *
 * @remarks
 * Reference unit: hertz. This is a conversion reference, not a constructor default: pass an explicit unit. Revolutions
 * per second and per minute are cycle rates in this class. AngularVelocity includes the factor 2*pi and remains a
 * different physical quantity.
 *
 * @example
 * ```ts
 * const value = new Frequency(1, Frequency.Units.Hz);
 * const copy = value.clone();
 * ```
 */
export class Frequency extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Frequency";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Frequency instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Frequency | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Frequency {
        return value !== undefined && value !== null
            ? new Frequency(value, defaultUnit)
            : new Frequency(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Frequency. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Frequency";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to hertz. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Hertz (display symbol: Hz).
         *
         * One unit equals 1 reference units (hertz).
         */
        Hz: new Unit("hertz", "Hz", 1, "Hz"),
        /**
         * Kilohertz (display symbol: kHz).
         *
         * One unit equals 1e3 reference units (hertz).
         */
        kHz: new Unit("kilohertz", "kHz", 1e3, "kHz"),
        /**
         * Megahertz (display symbol: MHz).
         *
         * One unit equals 1e6 reference units (hertz).
         */
        MHz: new Unit("megahertz", "MHz", 1e6, "MHz"),
        /**
         * Gigahertz (display symbol: GHz).
         *
         * One unit equals 1e9 reference units (hertz).
         */
        GHz: new Unit("gigahertz", "GHz", 1e9, "GHz"),
        /**
         * Revolutions per second (display symbol: rps).
         *
         * One unit equals 1 reference units (hertz).
         */
        rps: new Unit("revolutions per second", "rps", 1, "{rev}/s"),
        /**
         * Revolutions per minute (display symbol: rpm).
         *
         * One unit equals 1 / 60 reference units (hertz).
         */
        rpm: new Unit("revolutions per minute", "rpm", 1 / 60, "{rev}/min"),
        /**
         * Per minute (display symbol: 1/min).
         *
         * One unit equals 1 / 60 reference units (hertz). A rate that counts no revolution, such as a share renewed.
         */
        permin: new Unit("per minute", "1/min", 1 / 60, "/min"),
        // A slew rate expressed in whatever engineering unit the signal
        // carries, so only the "per second" is dimensioned. Same annotation
        // pattern as rps: the count is named, not measured.
        /**
         * Engineering units per second (display symbol: units/s).
         *
         * One unit equals 1 reference units (hertz).
         */
        unitsps: new Unit("engineering units per second", "units/s", 1, "{units}/s"),
    };

    /**
     * Resolve a key in Frequency.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Frequency.Units, str) ? Frequency.Units[str] : undefined;
    }
}

/**
 * A rate of change of linear velocity.
 *
 * @remarks
 * Reference unit: metre per second squared. This is a conversion reference, not a constructor default: pass an explicit
 * unit. The g unit denotes standard gravity, not a gram of mass. Quantity-qualified tags disambiguate the symbol.
 *
 * @example
 * ```ts
 * const value = new Acceleration(1, Acceleration.Units.mps2);
 * const copy = value.clone();
 * ```
 */
export class Acceleration extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Acceleration";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Acceleration instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Acceleration | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Acceleration {
        return value !== undefined && value !== null
            ? new Acceleration(value, defaultUnit)
            : new Acceleration(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Acceleration. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Acceleration";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to metre per second squared. See the unit catalogue guide for every key and
     * symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Meter per second squared (display symbol: m/s²).
         *
         * One unit equals 1 reference units (metre per second squared).
         */
        mps2: new Unit("meter per second squared", "m/s²", 1, "m/s2"),
        /**
         * Standard gravity (display symbol: g).
         *
         * One unit equals 9.80665 reference units (metre per second squared).
         */
        g: new Unit("standard gravity", "g", 9.80665, "[g]"),
    };

    /**
     * Resolve a key in Acceleration.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Acceleration.Units, str) ? Acceleration.Units[str] : undefined;
    }
}

/**
 * Force per unit area.
 *
 * @remarks
 * Reference unit: pascal. This is a conversion reference, not a constructor default: pass an explicit unit. The wrapper
 * does not distinguish gauge pressure from absolute pressure. Carry that measurement convention in the consuming
 * application.
 *
 * @example
 * ```ts
 * const value = new Pressure(1, Pressure.Units.Pa);
 * const copy = value.clone();
 * ```
 */
export class Pressure extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Pressure";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Pressure instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Pressure | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Pressure {
        return value !== undefined && value !== null
            ? new Pressure(value, defaultUnit)
            : new Pressure(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Pressure. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Pressure";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to pascal. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Pascal (display symbol: Pa).
         *
         * One unit equals 1 reference units (pascal).
         */
        Pa: new Unit("pascal", "Pa", 1, "Pa"),
        /**
         * Hectopascal (display symbol: hPa).
         *
         * One unit equals 1e2 reference units (pascal).
         */
        hPa: new Unit("hectopascal", "hPa", 1e2, "hPa"),
        /**
         * Kilopascal (display symbol: kPa).
         *
         * One unit equals 1e3 reference units (pascal).
         */
        kPa: new Unit("kilopascal", "kPa", 1e3, "kPa"),
        /**
         * Megapascal (display symbol: MPa).
         *
         * One unit equals 1e6 reference units (pascal).
         */
        MPa: new Unit("megapascal", "MPa", 1e6, "MPa"),
        /**
         * Bar (display symbol: bar).
         *
         * One unit equals 1e5 reference units (pascal).
         */
        bar: new Unit("bar", "bar", 1e5, "bar"),
        /**
         * Millibar (display symbol: mbar).
         *
         * One unit equals 1e2 reference units (pascal).
         */
        mbar: new Unit("millibar", "mbar", 1e2, "mbar"),
        /**
         * Atmosphere (display symbol: atm).
         *
         * One unit equals 101325 reference units (pascal).
         */
        atm: new Unit("atmosphere", "atm", 101325, "atm"),
        /**
         * Pound per square inch (display symbol: psi).
         *
         * One unit equals 6894.757 reference units (pascal).
         */
        psi: new Unit("pound per square inch", "psi", 6894.757, "[psi]"),
        /**
         * Torr (display symbol: Torr).
         *
         * One unit equals 133.322368 reference units (pascal).
         */
        torr: new Unit("torr", "Torr", 133.322368, "mm[Hg]"),
    };

    /**
     * Resolve a key in Pressure.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Pressure.Units, str) ? Pressure.Units[str] : undefined;
    }
}

/**
 * A ratio or another dimensionless scalar.
 *
 * @remarks
 * Reference unit: unit ratio. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Percent, ppm and ppb are scaled ratios. This class does not enforce a 0..1 interval; use Count for labelled counts
 * and Level for logarithmic quantities.
 *
 * @example
 * ```ts
 * const value = new Dimensionless(1, Dimensionless.Units.ratio);
 * const copy = value.clone();
 * ```
 */
export class Dimensionless extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Dimensionless";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Dimensionless instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Dimensionless | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Dimensionless {
        return value !== undefined && value !== null
            ? new Dimensionless(value, defaultUnit)
            : new Dimensionless(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Dimensionless. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Dimensionless";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to unit ratio. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Dimensionless (no display symbol).
         *
         * One unit equals 1 reference units (unit ratio).
         */
        none: new Unit("dimensionless", "", 1, "1"),
        /**
         * Ratio (display symbol: ratio).
         *
         * One unit equals 1 reference units (unit ratio).
         */
        ratio: new Unit("ratio", "ratio", 1, "1"),
        /**
         * Percent (display symbol: %).
         *
         * One unit equals 0.01 reference units (unit ratio).
         */
        percent: new Unit("percent", "%", 0.01, "%"),
        /**
         * Parts per million (display symbol: ppm).
         *
         * One unit equals 1e-6 reference units (unit ratio).
         */
        ppm: new Unit("parts per million", "ppm", 1e-6, "[ppm]"),
        /**
         * Parts per billion (display symbol: ppb).
         *
         * One unit equals 1e-9 reference units (unit ratio).
         */
        ppb: new Unit("parts per billion", "ppb", 1e-9, "[ppb]"),
        // A scale factor written as "2x". A pure ratio, kept apart from
        // `ratio` only so the panel can print the multiplication sign the
        // scene editor has always shown.
        /**
         * Times (display symbol: ×).
         *
         * One unit equals 1 reference units (unit ratio).
         */
        times: new Unit("times", "×", 1, "1"),
    };

    /**
     * Resolve a key in Dimensionless.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Dimensionless.Units, str) ? Dimensionless.Units[str] : undefined;
    }
}

// ─────────────────────────────────────────────────────────────────────
// Chemistry quantities (P9.0)
//
// Used by `GasNode`, `PollutantNode` and `CompositionNode` in the
// chemistry plugin. Canonical SI bases throughout (mol, kg/mol, kg/m³,
// J/(kg·K), W/(m·K), Pa·s); secondary units cover the conventions
// engineers actually write in: g/mol for molar mass, g/cm³ for
// density at STP, mg/m³ and μg/m³ for environmental concentrations,
// kJ/(kg·K) for specific heats, cP (centipoise = mPa·s) for fluid
// viscosity, μPa·s for low-pressure gas viscosity.
// ─────────────────────────────────────────────────────────────────────

/**
 * Amount of a chemical species, measured in moles.
 *
 * @remarks
 * Pass the mole explicitly as the reference unit. Computing mass also requires the species' molar mass.
 *
 * @example
 * ```ts
 * const amount = new AmountOfSubstance(0.25, AmountOfSubstance.Units.mol);
 * amount.getValue(AmountOfSubstance.Units.mol); // 0.25
 * ```
 */
export class AmountOfSubstance extends Quantity {
    /** @internal Nominal brand with no runtime storage. */
    declare protected readonly _kind: "AmountOfSubstance";

    /**
     * Resolve an optional amount, preserving zero and copying quantity inputs.
     *
     * @param value - Scalar or existing amount. Null or undefined selects the default.
     * @param defaultValue - Scalar used when value is absent.
     * @param defaultUnit - Unit for scalar inputs. Existing amounts retain their unit.
     * @returns A new AmountOfSubstance instance.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite value.
     */
    public static ForParameter(
        value: AmountOfSubstance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): AmountOfSubstance {
        return new AmountOfSubstance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind and serialized registry name. */
    public static QuantityKind = "AmountOfSubstance";

    /** Frozen unit table keyed by case-sensitive identifiers. */
    public static Units: { [key: string]: Unit } = {
        /** Mole, the SI reference unit for amount of substance. */
        mol: new Unit("mole", "mol", 1, "mol"),
    };

    /**
     * Resolve a key in AmountOfSubstance.Units.
     *
     * @param str - Exact, case-sensitive unit key.
     * @returns The registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(AmountOfSubstance.Units, str) ? AmountOfSubstance.Units[str] : undefined;
    }
}

/**
 * Mass per amount of substance.
 *
 * @remarks
 * Reference unit: kilogram per mole. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Converting g/mol to kg/mol is a scale change. Converting a mixture composition into molar mass requires a separate
 * material model.
 *
 * @example
 * ```ts
 * const value = new MolarMass(1, MolarMass.Units.kgpmol);
 * const copy = value.clone();
 * ```
 */
export class MolarMass extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MolarMass";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MolarMass instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MolarMass | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MolarMass {
        return value !== undefined && value !== null
            ? new MolarMass(value, defaultUnit)
            : new MolarMass(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MolarMass. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "MolarMass";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram per mole. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram per mole (display symbol: kg/mol).
         *
         * One unit equals 1 reference units (kilogram per mole).
         */
        kgpmol: new Unit("kilogram per mole", "kg/mol", 1, "kg/mol"),
        /**
         * Gram per mole (display symbol: g/mol).
         *
         * One unit equals 1e-3 reference units (kilogram per mole).
         */
        gpmol: new Unit("gram per mole", "g/mol", 1e-3, "g/mol"),
    };

    /**
     * Resolve a key in MolarMass.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MolarMass.Units, str) ? MolarMass.Units[str] : undefined;
    }
}

/**
 * Mass per unit volume of material.
 *
 * @remarks
 * Reference unit: kilogram per cubic metre. This is a conversion reference, not a constructor default: pass an explicit
 * unit. Density describes a bulk material. MassConcentration uses similar dimensions but represents a different
 * measurement and has its own conversion owner.
 *
 * @example
 * ```ts
 * const value = new Density(1, Density.Units.kgpm3);
 * const copy = value.clone();
 * ```
 */
export class Density extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Density";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Density instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Density | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Density {
        return value !== undefined && value !== null
            ? new Density(value, defaultUnit)
            : new Density(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Density. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Density";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram per cubic metre. See the unit catalogue guide for every key and
     * symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram per cubic meter (display symbol: kg/m³).
         *
         * One unit equals 1 reference units (kilogram per cubic metre).
         */
        kgpm3: new Unit("kilogram per cubic meter", "kg/m³", 1, "kg/m3"),
        /**
         * Gram per cubic centimeter (display symbol: g/cm³).
         *
         * One unit equals 1000 reference units (kilogram per cubic metre).
         */
        gpcm3: new Unit("gram per cubic centimeter", "g/cm³", 1000, "g/cm3"),
        /**
         * Gram per litre (display symbol: g/L).
         *
         * One unit equals 1 reference units (kilogram per cubic metre).
         */
        gpL: new Unit("gram per litre", "g/L", 1, "g/L"),
    };

    /**
     * Resolve a key in Density.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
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
 * Mass transported per unit time.
 *
 * @remarks
 * Reference unit: kilogram per second. This is a conversion reference, not a constructor default: pass an explicit
 * unit. Volume flow is represented by VolumetricFlow. The library does not silently assume a density.
 *
 * @example
 * ```ts
 * const value = new MassFlow(1, MassFlow.Units.kgps);
 * const copy = value.clone();
 * ```
 */
export class MassFlow extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MassFlow";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MassFlow instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MassFlow | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassFlow {
        return value !== undefined && value !== null
            ? new MassFlow(value, defaultUnit)
            : new MassFlow(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MassFlow. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "MassFlowRate";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram per second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram per second (display symbol: kg/s).
         *
         * One unit equals 1 reference units (kilogram per second).
         */
        kgps: new Unit("kilogram per second", "kg/s", 1, "kg/s"),
        /**
         * Gram per second (display symbol: g/s).
         *
         * One unit equals 1e-3 reference units (kilogram per second).
         */
        gps: new Unit("gram per second", "g/s", 1e-3, "g/s"),
        /**
         * Gram per minute (display symbol: g/min).
         *
         * One unit equals 1e-3 / 60 reference units (kilogram per second).
         */
        gpmin: new Unit("gram per minute", "g/min", 1e-3 / 60, "g/min"),
        /**
         * Kilogram per minute (display symbol: kg/min).
         *
         * One unit equals 1 / 60 reference units (kilogram per second).
         */
        kgpmin: new Unit("kilogram per minute", "kg/min", 1 / 60, "kg/min"),
        /**
         * Kilogram per hour (display symbol: kg/h).
         *
         * One unit equals 1 / 3600 reference units (kilogram per second).
         */
        kgph: new Unit("kilogram per hour", "kg/h", 1 / 3600, "kg/h"),
    };

    /**
     * Resolve a key in MassFlow.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassFlow.Units, str) ? MassFlow.Units[str] : undefined;
    }
}

/**
 * Mass of a constituent per unit mixture volume.
 *
 * @remarks
 * Reference unit: kilogram per cubic metre. This is a conversion reference, not a constructor default: pass an explicit
 * unit. Do not interpret this automatically as a mixing ratio or bulk density. Such transformations require additional
 * physical information.
 *
 * @example
 * ```ts
 * const value = new MassConcentration(1, MassConcentration.Units.kgpm3);
 * const copy = value.clone();
 * ```
 */
export class MassConcentration extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MassConcentration";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MassConcentration instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MassConcentration | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassConcentration {
        return value !== undefined && value !== null
            ? new MassConcentration(value, defaultUnit)
            : new MassConcentration(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MassConcentration. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "MassConcentration";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram per cubic metre. See the unit catalogue guide for every key and
     * symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram per cubic meter (display symbol: kg/m³).
         *
         * One unit equals 1 reference units (kilogram per cubic metre).
         */
        kgpm3: new Unit("kilogram per cubic meter", "kg/m³", 1, "kg/m3"),
        /**
         * Milligram per cubic meter (display symbol: mg/m³).
         *
         * One unit equals 1e-6 reference units (kilogram per cubic metre).
         */
        mgpm3: new Unit("milligram per cubic meter", "mg/m³", 1e-6, "mg/m3"),
        /**
         * Microgram per cubic meter (display symbol: µg/m³).
         *
         * One unit equals 1e-9 reference units (kilogram per cubic metre).
         */
        ugpm3: new Unit("microgram per cubic meter", "µg/m³", 1e-9, "ug/m3"),
        /**
         * Milligram per litre (display symbol: mg/L).
         *
         * One unit equals 1e-3 reference units (kilogram per cubic metre).
         */
        mgpL: new Unit("milligram per litre", "mg/L", 1e-3, "mg/L"),
        /**
         * Microgram per litre (display symbol: µg/L).
         *
         * One unit equals 1e-6 reference units (kilogram per cubic metre).
         */
        ugpL: new Unit("microgram per litre", "µg/L", 1e-6, "ug/L"),
    };

    /**
     * Resolve a key in MassConcentration.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassConcentration.Units, str) ? MassConcentration.Units[str] : undefined;
    }
}

/**
 * Heat capacity per unit mass.
 *
 * @remarks
 * Reference unit: joule per kilogram kelvin. This is a conversion reference, not a constructor default: pass an
 * explicit unit. The temperature factor in this unit is an interval. This wrapper stores a coefficient; it does not
 * compute heat transfer.
 *
 * @example
 * ```ts
 * const value = new MassSpecificHeat(1, MassSpecificHeat.Units.JpkgK);
 * const copy = value.clone();
 * ```
 */
export class MassSpecificHeat extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MassSpecificHeat";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MassSpecificHeat instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MassSpecificHeat | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassSpecificHeat {
        return value !== undefined && value !== null
            ? new MassSpecificHeat(value, defaultUnit)
            : new MassSpecificHeat(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MassSpecificHeat. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "SpecificHeatCapacity";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to joule per kilogram kelvin. See the unit catalogue guide for every key and
     * symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Joule per kilogram per kelvin (display symbol: J/(kg·K)).
         *
         * One unit equals 1 reference units (joule per kilogram kelvin).
         */
        JpkgK: new Unit("joule per kilogram per kelvin", "J/(kg·K)", 1, "J/(kg.K)"),
        /**
         * Kilojoule per kilogram per kelvin (display symbol: kJ/(kg·K)).
         *
         * One unit equals 1e3 reference units (joule per kilogram kelvin).
         */
        kJpkgK: new Unit("kilojoule per kilogram per kelvin", "kJ/(kg·K)", 1e3, "kJ/(kg.K)"),
    };

    /**
     * Resolve a key in MassSpecificHeat.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassSpecificHeat.Units, str) ? MassSpecificHeat.Units[str] : undefined;
    }
}

/**
 * A material thermal-conduction coefficient.
 *
 * @remarks
 * Reference unit: watt per metre kelvin. This is a conversion reference, not a constructor default: pass an explicit
 * unit. The kelvin denominator denotes a temperature difference. Geometry and boundary conditions remain the
 * responsibility of the heat-transfer model.
 *
 * @example
 * ```ts
 * const value = new ThermalConductivity(1, ThermalConductivity.Units.WpmK);
 * const copy = value.clone();
 * ```
 */
export class ThermalConductivity extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "ThermalConductivity";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new ThermalConductivity instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: ThermalConductivity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ThermalConductivity {
        return value !== undefined && value !== null
            ? new ThermalConductivity(value, defaultUnit)
            : new ThermalConductivity(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains ThermalConductivity. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "ThermalConductivity";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to watt per metre kelvin. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Watt per meter per kelvin (display symbol: W/(m·K)).
         *
         * One unit equals 1 reference units (watt per metre kelvin).
         */
        WpmK: new Unit("watt per meter per kelvin", "W/(m·K)", 1, "W/(m.K)"),
        /**
         * Milliwatt per meter per kelvin (display symbol: mW/(m·K)).
         *
         * One unit equals 1e-3 reference units (watt per metre kelvin).
         */
        mWpmK: new Unit("milliwatt per meter per kelvin", "mW/(m·K)", 1e-3, "mW/(m.K)"),
    };

    /**
     * Resolve a key in ThermalConductivity.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ThermalConductivity.Units, str) ? ThermalConductivity.Units[str] : undefined;
    }
}

/**
 * Resistance to shear flow expressed as dynamic viscosity.
 *
 * @remarks
 * Reference unit: pascal second. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Dynamic viscosity is not kinematic viscosity. Deriving the latter requires density.
 *
 * @example
 * ```ts
 * const value = new DynamicViscosity(1, DynamicViscosity.Units.Pas);
 * const copy = value.clone();
 * ```
 */
export class DynamicViscosity extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "DynamicViscosity";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new DynamicViscosity instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: DynamicViscosity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): DynamicViscosity {
        return value !== undefined && value !== null
            ? new DynamicViscosity(value, defaultUnit)
            : new DynamicViscosity(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains DynamicViscosity. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "DynamicViscosity";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to pascal second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Pascal-second (display symbol: Pa·s).
         *
         * One unit equals 1 reference units (pascal second).
         */
        Pas: new Unit("pascal-second", "Pa·s", 1, "Pa.s"),
        /**
         * Centipoise (display symbol: cP).
         *
         * One unit equals 1e-3 reference units (pascal second).
         */
        cP: new Unit("centipoise", "cP", 1e-3, "cP"),
        /**
         * Millipascal-second (display symbol: mPa·s).
         *
         * One unit equals 1e-3 reference units (pascal second).
         */
        mPas: new Unit("millipascal-second", "mPa·s", 1e-3, "mPa.s"),
        /**
         * Micropascal-second (display symbol: µPa·s).
         *
         * One unit equals 1e-6 reference units (pascal second).
         */
        uPas: new Unit("micropascal-second", "µPa·s", 1e-6, "uPa.s"),
    };

    /**
     * Resolve a key in DynamicViscosity.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(DynamicViscosity.Units, str) ? DynamicViscosity.Units[str] : undefined;
    }
}

/**
 * A mechanical force magnitude.
 *
 * @remarks
 * Reference unit: newton. This is a conversion reference, not a constructor default: pass an explicit unit. Mass and
 * acceleration are separate quantities. Unit conversion does not evaluate F = m*a or choose a force direction.
 *
 * @example
 * ```ts
 * const value = new Force(1, Force.Units.N);
 * const copy = value.clone();
 * ```
 */
export class Force extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Force";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Force instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Force | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Force {
        return value !== undefined && value !== null
            ? new Force(value, defaultUnit)
            : new Force(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Force. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Force";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to newton. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Newton (display symbol: N).
         *
         * One unit equals 1 reference units (newton).
         */
        N: new Unit("newton", "N", 1, "N"),
        /**
         * Millinewton (display symbol: mN).
         *
         * One unit equals 1e-3 reference units (newton).
         */
        mN: new Unit("millinewton", "mN", 1e-3, "mN"),
        /**
         * Kilonewton (display symbol: kN).
         *
         * One unit equals 1e3 reference units (newton).
         */
        kN: new Unit("kilonewton", "kN", 1e3, "kN"),
        /**
         * Pound-force (display symbol: lbf).
         *
         * One unit equals 4.4482216152605 reference units (newton).
         */
        lbf: new Unit("pound-force", "lbf", 4.4482216152605, "[lbf_av]"),
    };

    /**
     * Resolve a key in Force.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Force.Units, str) ? Force.Units[str] : undefined;
    }
}

/**
 * A linear force-per-displacement coefficient.
 *
 * @remarks
 * Reference unit: newton per metre. This is a conversion reference, not a constructor default: pass an explicit unit.
 * This class represents translational stiffness. Rotational stiffness requires a different physical contract.
 *
 * @example
 * ```ts
 * const value = new Stiffness(1, Stiffness.Units.Npm);
 * const copy = value.clone();
 * ```
 */
export class Stiffness extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Stiffness";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Stiffness instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Stiffness | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Stiffness {
        return value !== undefined && value !== null
            ? new Stiffness(value, defaultUnit)
            : new Stiffness(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Stiffness. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ForcePerLength";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to newton per metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Newton per meter (display symbol: N/m).
         *
         * One unit equals 1 reference units (newton per metre).
         */
        Npm: new Unit("newton per meter", "N/m", 1, "N/m"),
        /**
         * Kilonewton per meter (display symbol: kN/m).
         *
         * One unit equals 1e3 reference units (newton per metre).
         */
        kNpm: new Unit("kilonewton per meter", "kN/m", 1e3, "kN/m"),
        /**
         * Meganewton per meter (display symbol: MN/m).
         *
         * One unit equals 1e6 reference units (newton per metre).
         */
        MNpm: new Unit("meganewton per meter", "MN/m", 1e6, "MN/m"),
    };

    /**
     * Resolve a key in Stiffness.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Stiffness.Units, str) ? Stiffness.Units[str] : undefined;
    }
}

/**
 * A moment of force.
 *
 * @remarks
 * Reference unit: newton metre. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Torque is not Energy even though their SI dimensions coincide. Quantity ownership prevents interconversion.
 *
 * @example
 * ```ts
 * const value = new Torque(1, Torque.Units.Nm);
 * const copy = value.clone();
 * ```
 */
export class Torque extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Torque";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Torque instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Torque | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Torque {
        return value !== undefined && value !== null
            ? new Torque(value, defaultUnit)
            : new Torque(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Torque. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Torque";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to newton metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Newton meter (display symbol: N·m).
         *
         * One unit equals 1 reference units (newton metre).
         */
        Nm: new Unit("newton meter", "N·m", 1, "N.m"),
        /**
         * Millinewton meter (display symbol: mN·m).
         *
         * One unit equals 1e-3 reference units (newton metre).
         */
        mNm: new Unit("millinewton meter", "mN·m", 1e-3, "mN.m"),
        /**
         * Kilonewton meter (display symbol: kN·m).
         *
         * One unit equals 1e3 reference units (newton metre).
         */
        kNm: new Unit("kilonewton meter", "kN·m", 1e3, "kN.m"),
    };

    /**
     * Resolve a key in Torque.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Torque.Units, str) ? Torque.Units[str] : undefined;
    }
}

/**
 * An electrical inductance.
 *
 * @remarks
 * Reference unit: henry. This is a conversion reference, not a constructor default: pass an explicit unit. The wrapper
 * converts the scalar unit only; it does not model frequency-dependent circuit behaviour.
 *
 * @example
 * ```ts
 * const value = new Inductance(1, Inductance.Units.H);
 * const copy = value.clone();
 * ```
 */
export class Inductance extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Inductance";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Inductance instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Inductance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Inductance {
        return value !== undefined && value !== null
            ? new Inductance(value, defaultUnit)
            : new Inductance(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Inductance. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Inductance";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to henry. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Henry (display symbol: H).
         *
         * One unit equals 1 reference units (henry).
         */
        H: new Unit("henry", "H", 1, "H"),
        /**
         * Millihenry (display symbol: mH).
         *
         * One unit equals 1e-3 reference units (henry).
         */
        mH: new Unit("millihenry", "mH", 1e-3, "mH"),
        /**
         * Microhenry (display symbol: µH).
         *
         * One unit equals 1e-6 reference units (henry).
         */
        uH: new Unit("microhenry", "\u00b5H", 1e-6, "uH"),
    };

    /**
     * Resolve a key in Inductance.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Inductance.Units, str) ? Inductance.Units[str] : undefined;
    }
}

/**
 * A magnetic flux.
 *
 * @remarks
 * Reference unit: weber. This is a conversion reference, not a constructor default: pass an explicit unit. Magnetic
 * flux density requires an area and is not represented by this quantity.
 *
 * @example
 * ```ts
 * const value = new MagneticFlux(1, MagneticFlux.Units.Wb);
 * const copy = value.clone();
 * ```
 */
export class MagneticFlux extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MagneticFlux";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MagneticFlux instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MagneticFlux | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MagneticFlux {
        return value !== undefined && value !== null
            ? new MagneticFlux(value, defaultUnit)
            : new MagneticFlux(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MagneticFlux. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "MagneticFlux";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to weber. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Weber (display symbol: Wb).
         *
         * One unit equals 1 reference units (weber).
         */
        Wb: new Unit("weber", "Wb", 1, "Wb"),
        /**
         * Milliweber (display symbol: mWb).
         *
         * One unit equals 1e-3 reference units (weber).
         */
        mWb: new Unit("milliweber", "mWb", 1e-3, "mWb"),
    };

    /**
     * Resolve a key in MagneticFlux.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MagneticFlux.Units, str) ? MagneticFlux.Units[str] : undefined;
    }
}

/**
 * An electrical resistance.
 *
 * @remarks
 * Reference unit: ohm. This is a conversion reference, not a constructor default: pass an explicit unit. Conductance
 * and complex impedance are different physical contracts and are not inferred by conversion.
 *
 * @example
 * ```ts
 * const value = new Resistance(1, Resistance.Units.ohm);
 * const copy = value.clone();
 * ```
 */
export class Resistance extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Resistance";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Resistance instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Resistance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Resistance {
        return value !== undefined && value !== null
            ? new Resistance(value, defaultUnit)
            : new Resistance(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Resistance. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Resistance";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to ohm. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Ohm (display symbol: Ω).
         *
         * One unit equals 1 reference units (ohm).
         */
        ohm: new Unit("ohm", "\u03a9", 1, "Ohm"),
        /**
         * Milliohm (display symbol: mΩ).
         *
         * One unit equals 1e-3 reference units (ohm).
         */
        mohm: new Unit("milliohm", "m\u03a9", 1e-3, "mOhm"),
        /**
         * Kiloohm (display symbol: kΩ).
         *
         * One unit equals 1e3 reference units (ohm).
         */
        kohm: new Unit("kiloohm", "k\u03a9", 1e3, "kOhm"),
    };

    /**
     * Resolve a key in Resistance.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Resistance.Units, str) ? Resistance.Units[str] : undefined;
    }
}

/**
 * The magnitude of complex electrical power.
 *
 * @remarks
 * Reference unit: volt ampere. This is a conversion reference, not a constructor default: pass an explicit unit. Its
 * UCUM code overlaps reactive power. The semantic QuantityKind is necessary for correct external projections.
 *
 * @example
 * ```ts
 * const value = new ApparentPower(1, ApparentPower.Units.VA);
 * const copy = value.clone();
 * ```
 */
export class ApparentPower extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "ApparentPower";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new ApparentPower instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: ApparentPower | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ApparentPower {
        return value !== undefined && value !== null
            ? new ApparentPower(value, defaultUnit)
            : new ApparentPower(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains ApparentPower. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ApparentPower";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to volt ampere. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Volt-ampere (display symbol: VA).
         *
         * One unit equals 1 reference units (volt ampere).
         */
        VA: new Unit("volt-ampere", "VA", 1, "V.A"),
        /**
         * Kilovolt-ampere (display symbol: kVA).
         *
         * One unit equals 1e3 reference units (volt ampere).
         */
        kVA: new Unit("kilovolt-ampere", "kVA", 1e3, "kV.A"),
    };

    /**
     * Resolve a key in ApparentPower.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ApparentPower.Units, str) ? ApparentPower.Units[str] : undefined;
    }
}

/**
 * The reactive component of electrical power.
 *
 * @remarks
 * Reference unit: var. This is a conversion reference, not a constructor default: pass an explicit unit. Its UCUM code
 * overlaps apparent power. Do not treat matching unit codes as proof that two quantities are interchangeable.
 *
 * @example
 * ```ts
 * const value = new ReactivePower(1, ReactivePower.Units.var);
 * const copy = value.clone();
 * ```
 */
export class ReactivePower extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "ReactivePower";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new ReactivePower instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: ReactivePower | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ReactivePower {
        return value !== undefined && value !== null
            ? new ReactivePower(value, defaultUnit)
            : new ReactivePower(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains ReactivePower. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ReactivePower";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to var. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Volt-ampere reactive (display symbol: var).
         *
         * One unit equals 1 reference units (var).
         */
        var: new Unit("volt-ampere reactive", "var", 1, "V.A"),
        /**
         * Kilovolt-ampere reactive (display symbol: kvar).
         *
         * One unit equals 1e3 reference units (var).
         */
        kvar: new Unit("kilovolt-ampere reactive", "kvar", 1e3, "kV.A"),
    };

    /**
     * Resolve a key in ReactivePower.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ReactivePower.Units, str) ? ReactivePower.Units[str] : undefined;
    }
}

/**
 * An amount of transferred or stored energy.
 *
 * @remarks
 * Reference unit: joule. This is a conversion reference, not a constructor default: pass an explicit unit. Watt-hours
 * are energy, not power. A kilowatt-hour is 3.6 million joules. Torque has a separate conversion owner.
 *
 * @example
 * ```ts
 * const value = new Energy(1, Energy.Units.J);
 * const copy = value.clone();
 * ```
 */
export class Energy extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Energy";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Energy instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Energy | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Energy {
        return value !== undefined && value !== null
            ? new Energy(value, defaultUnit)
            : new Energy(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Energy. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Energy";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to joule. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Joule (display symbol: J).
         *
         * One unit equals 1 reference units (joule).
         */
        J: new Unit("joule", "J", 1, "J"),
        /**
         * Kilojoule (display symbol: kJ).
         *
         * One unit equals 1e3 reference units (joule).
         */
        kJ: new Unit("kilojoule", "kJ", 1e3, "kJ"),
        /**
         * Watt hour (display symbol: Wh).
         *
         * One unit equals 3600 reference units (joule).
         */
        Wh: new Unit("watt hour", "Wh", 3600, "W.h"),
        /**
         * Kilowatt hour (display symbol: kWh).
         *
         * One unit equals 3.6e6 reference units (joule).
         */
        kWh: new Unit("kilowatt hour", "kWh", 3.6e6, "kW.h"),
    };

    /**
     * Resolve a key in Energy.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Energy.Units, str) ? Energy.Units[str] : undefined;
    }
}

/**
 * A second mass moment about a specified axis.
 *
 * @remarks
 * Reference unit: kilogram metre squared. This is a conversion reference, not a constructor default: pass an explicit
 * unit. Axis and reference origin are not encoded in the unit. Preserve those geometric conventions alongside the
 * scalar.
 *
 * @example
 * ```ts
 * const value = new MomentOfInertia(1, MomentOfInertia.Units.kgm2);
 * const copy = value.clone();
 * ```
 */
export class MomentOfInertia extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MomentOfInertia";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MomentOfInertia instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MomentOfInertia | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MomentOfInertia {
        return value !== undefined && value !== null
            ? new MomentOfInertia(value, defaultUnit)
            : new MomentOfInertia(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MomentOfInertia. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "MomentOfInertia";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram metre squared. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram square meter (display symbol: kg·m²).
         *
         * One unit equals 1 reference units (kilogram metre squared).
         */
        kgm2: new Unit("kilogram square meter", "kg\u00b7m\u00b2", 1, "kg.m2"),
        /**
         * Gram square centimeter (display symbol: g·cm²).
         *
         * One unit equals 1e-7 reference units (kilogram metre squared).
         */
        gcm2: new Unit("gram square centimeter", "g\u00b7cm\u00b2", 1e-7, "g.cm2"),
    };

    /**
     * Resolve a key in MomentOfInertia.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MomentOfInertia.Units, str) ? MomentOfInertia.Units[str] : undefined;
    }
}

/**
 * A first mass moment.
 *
 * @remarks
 * Reference unit: kilogram metre. This is a conversion reference, not a constructor default: pass an explicit unit.
 * This is not MomentOfInertia. The spatial origin and direction must be specified by the consumer.
 *
 * @example
 * ```ts
 * const value = new MassMoment(1, MassMoment.Units.kgm);
 * const copy = value.clone();
 * ```
 */
export class MassMoment extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "MassMoment";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new MassMoment instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: MassMoment | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): MassMoment {
        return value !== undefined && value !== null
            ? new MassMoment(value, defaultUnit)
            : new MassMoment(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains MassMoment. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "MassMoment";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kilogram metre. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kilogram meter (display symbol: kg·m).
         *
         * One unit equals 1 reference units (kilogram metre).
         */
        kgm: new Unit("kilogram meter", "kg\u00b7m", 1, "kg.m"),
        /**
         * Gram millimeter (display symbol: g·mm).
         *
         * One unit equals 1e-6 reference units (kilogram metre).
         */
        gmm: new Unit("gram millimeter", "g\u00b7mm", 1e-6, "g.mm"),
    };

    /**
     * Resolve a key in MassMoment.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(MassMoment.Units, str) ? MassMoment.Units[str] : undefined;
    }
}

/**
 * A rate of angular motion.
 *
 * @remarks
 * Reference unit: radian per second. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Here 60 rpm equals 2*pi rad/s. Frequency measures cycles per second and is intentionally not convertible to this
 * class.
 *
 * @example
 * ```ts
 * const value = new AngularVelocity(1, AngularVelocity.Units.radps);
 * const copy = value.clone();
 * ```
 */
export class AngularVelocity extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "AngularVelocity";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new AngularVelocity instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: AngularVelocity | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): AngularVelocity {
        return value !== undefined && value !== null
            ? new AngularVelocity(value, defaultUnit)
            : new AngularVelocity(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains AngularVelocity. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "AngularVelocity";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to radian per second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Radian per second (display symbol: rad/s).
         *
         * One unit equals 1 reference units (radian per second).
         */
        radps: new Unit("radian per second", "rad/s", 1, "rad/s"),
        /**
         * Degree per second (display symbol: °/s).
         *
         * One unit equals Math.PI / 180 reference units (radian per second).
         */
        degps: new Unit("degree per second", "\u00b0/s", Math.PI / 180, "deg/s"),
        /**
         * Revolutions per minute (display symbol: rpm).
         *
         * One unit equals (2 * Math.PI) / 60 reference units (radian per second).
         */
        rpm: new Unit("revolutions per minute", "rpm", (2 * Math.PI) / 60, "{rev}/min"),
    };

    /**
     * Resolve a key in AngularVelocity.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(AngularVelocity.Units, str) ? AngularVelocity.Units[str] : undefined;
    }
}

/**
 * A logarithmic level represented in bels or decibels.
 *
 * @remarks
 * Reference unit: decibel. This is a conversion reference, not a constructor default: pass an explicit unit. Conversion
 * within this class only rescales bels and decibels. A reference level and amplitude-versus-power convention are
 * required to derive a linear ratio.
 *
 * @example
 * ```ts
 * const value = new Level(1, Level.Units.dB);
 * const copy = value.clone();
 * ```
 */
export class Level extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Level";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Level instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Level | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Level {
        return value !== undefined && value !== null
            ? new Level(value, defaultUnit)
            : new Level(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Level. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Level";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to decibel. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Decibel (display symbol: dB).
         *
         * One unit equals 1 reference units (decibel).
         */
        dB: new Unit("decibel", "dB", 1, "dB"),
        /**
         * Bel (display symbol: B).
         *
         * One unit equals 10 reference units (decibel).
         */
        B: new Unit("bel", "B", 10, "B"),
    };

    /**
     * Resolve a key in Level.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Level.Units, str) ? Level.Units[str] : undefined;
    }
}

/**
 * A count with a semantic label.
 *
 * @remarks
 * Reference unit: one labelled item. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Bins, samples, frames and persons are not interchangeable. Conversion between different labels is refused even though
 * their numeric factors are all one. Integer and non-negative constraints are not enforced.
 *
 * @example
 * ```ts
 * const value = new Count(1, Count.Units.samples);
 * const copy = value.clone();
 * ```
 */
export class Count extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Count";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Count instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Count | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Count {
        return value !== undefined && value !== null
            ? new Count(value, defaultUnit)
            : new Count(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Count. A matching semantic kind does not by itself make two concrete classes
     * convertible.
     */
    public static QuantityKind = "Dimensionless";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to one labelled item. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Persons (display symbol: persons).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        persons: new Unit("persons", "persons", 1, "{person}"),
        /**
         * Samples (display symbol: samples).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        samples: new Unit("samples", "samples", 1, "{samples}"),
        /**
         * Bins (display symbol: bins).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        bins: new Unit("bins", "bins", 1, "{bins}"),
        /**
         * Bands (display symbol: bands).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        bands: new Unit("bands", "bands", 1, "{bands}"),
        /**
         * Coefficients (display symbol: coeffs).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        coeffs: new Unit("coefficients", "coeffs", 1, "{coeffs}"),
        /**
         * Steps (display symbol: steps).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        steps: new Unit("steps", "steps", 1, "{steps}"),
        /**
         * Rows (display symbol: rows).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        rows: new Unit("rows", "rows", 1, "{rows}"),
        /**
         * Frames (display symbol: frames).
         *
         * One unit equals 1 reference units (one labelled item).
         */
        frames: new Unit("frames", "frames", 1, "{frames}"),
    };

    /**
     * Resolve a key in Count.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Count.Units, str) ? Count.Units[str] : undefined;
    }
}

/**
 * Solid angle subtended by a surface at a point. A full sphere spans 4π steradians.
 *
 * @remarks
 * Reference unit: steradian. Values may be signed to represent differences and residuals.
 */
export class SolidAngle extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "SolidAngle";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: SolidAngle | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): SolidAngle {
        return new SolidAngle(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "SolidAngle";

    /** Registered units with factors relative to sr. */
    public static Units: { [key: string]: Unit } = {
        /** Steradian. */
        sr: new Unit("steradian", "sr", 1, "sr"),
        /** Millisteradian. */
        msr: new Unit("millisteradian", "msr", 1e-3, "msr"),
        /** Square degree. */
        deg2: new Unit("square degree", "deg²", (Math.PI / 180) ** 2, "deg2"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(SolidAngle.Units, str) ? SolidAngle.Units[str] : undefined;
    }
}

/**
 * Radiant power incident per unit area. Specify the surface normal in the application.
 *
 * @remarks
 * Reference unit: watt per square meter. Values may be signed to represent differences and residuals.
 */
export class Irradiance extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "Irradiance";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: Irradiance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Irradiance {
        return new Irradiance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "Irradiance";

    /** Registered units with factors relative to W/m². */
    public static Units: { [key: string]: Unit } = {
        /** Watt per square meter. */
        Wm2: new Unit("watt per square meter", "W/m²", 1, "W/m2"),
        /** Milliwatt per square meter. */
        mWm2: new Unit("milliwatt per square meter", "mW/m²", 1e-3, "mW/m2"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Irradiance.Units, str) ? Irradiance.Units[str] : undefined;
    }
}

/**
 * Radiant power per projected area and solid angle in a specified direction.
 *
 * @remarks
 * Reference unit: watt per square meter per steradian. Values may be signed to represent differences and residuals.
 */
export class Radiance extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "Radiance";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: Radiance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Radiance {
        return new Radiance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "Radiance";

    /** Registered units with factors relative to W/(m²·sr). */
    public static Units: { [key: string]: Unit } = {
        /** Watt per square meter per steradian. */
        Wm2sr: new Unit("watt per square meter per steradian", "W/(m²·sr)", 1, "W/(m2.sr)"),
        /** Milliwatt per square meter per steradian. */
        mWm2sr: new Unit("milliwatt per square meter per steradian", "mW/(m²·sr)", 1e-3, "mW/(m2.sr)"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Radiance.Units, str) ? Radiance.Units[str] : undefined;
    }
}

/**
 * Radiance divided by incident irradiance. Recovering radiance requires the original irradiance.
 *
 * @remarks
 * Reference unit: reciprocal steradian. Values may be signed to represent differences and residuals.
 */
export class NormalizedRadiance extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "NormalizedRadiance";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: NormalizedRadiance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): NormalizedRadiance {
        return new NormalizedRadiance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "NormalizedRadiance";

    /** Registered units with factors relative to sr⁻¹. */
    public static Units: { [key: string]: Unit } = {
        /** Reciprocal steradian. */
        perSr: new Unit("reciprocal steradian", "sr⁻¹", 1, "1/sr"),
        /** Reciprocal millisteradian. */
        perMsr: new Unit("reciprocal millisteradian", "msr⁻¹", 1e3, "1/msr"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(NormalizedRadiance.Units, str) ? NormalizedRadiance.Units[str] : undefined;
    }
}

/**
 * Extinction per unit path length. Integrating along the path gives dimensionless optical depth.
 *
 * @remarks
 * Reference unit: reciprocal meter. Values may be signed to represent differences and residuals.
 */
export class ExtinctionCoefficient extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "ExtinctionCoefficient";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: ExtinctionCoefficient | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ExtinctionCoefficient {
        return new ExtinctionCoefficient(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "ExtinctionCoefficient";

    /** Registered units with factors relative to m⁻¹. */
    public static Units: { [key: string]: Unit } = {
        /** Reciprocal meter. */
        perM: new Unit("reciprocal meter", "m⁻¹", 1, "1/m"),
        /** Reciprocal kilometer. */
        perKm: new Unit("reciprocal kilometer", "km⁻¹", 1e-3, "1/km"),
        /** Reciprocal megameter. */
        perMm: new Unit("reciprocal megameter", "Mm⁻¹", 1e-6, "1/Mm"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ExtinctionCoefficient.Units, str) ? ExtinctionCoefficient.Units[str] : undefined;
    }
}

/**
 * Radiance density per unit wavelength. The reference wavelength interval is one nanometer.
 *
 * @remarks
 * Reference unit: watt per square meter per steradian per nanometer. Values may be signed to represent differences and residuals.
 */
export class SpectralRadiance extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "SpectralRadiance";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: SpectralRadiance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): SpectralRadiance {
        return new SpectralRadiance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "SpectralRadiance";

    /** Registered units with factors relative to W/(m²·sr·nm). */
    public static Units: { [key: string]: Unit } = {
        /** Watt per square meter per steradian per nanometer. */
        Wm2srnm: new Unit("watt per square meter per steradian per nanometer", "W/(m²·sr·nm)", 1, "W/(m2.sr.nm)"),
        /** Watt per square meter per steradian per micrometer. */
        Wm2srum: new Unit("watt per square meter per steradian per micrometer", "W/(m²·sr·µm)", 1e-3, "W/(m2.sr.um)"),
        /** Milliwatt per square meter per steradian per nanometer. */
        mWm2srnm: new Unit(
            "milliwatt per square meter per steradian per nanometer",
            "mW/(m²·sr·nm)",
            1e-3,
            "mW/(m2.sr.nm)",
        ),
        /** Watt per square meter per steradian per meter. */
        Wm2srm: new Unit("watt per square meter per steradian per meter", "W/(m²·sr·m)", 1e-9, "W/(m2.sr.m)"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(SpectralRadiance.Units, str) ? SpectralRadiance.Units[str] : undefined;
    }
}

/**
 * Irradiance density per unit wavelength. The reference wavelength interval is one nanometer.
 *
 * @remarks
 * Reference unit: watt per square meter per nanometer. Values may be signed to represent differences and residuals.
 */
export class SpectralIrradiance extends Quantity {
    /** @internal Nominal brand. */
    declare protected readonly _kind: "SpectralIrradiance";

    /** Copy a quantity or wrap a scalar. Only null and undefined select the default. */
    public static ForParameter(
        value: SpectralIrradiance | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): SpectralIrradiance {
        return new SpectralIrradiance(value ?? defaultValue, defaultUnit);
    }

    /** Semantic quantity kind for unit projections. */
    public static QuantityKind = "SpectralIrradiance";

    /** Registered units with factors relative to W/(m²·nm). */
    public static Units: { [key: string]: Unit } = {
        /** Watt per square meter per nanometer. */
        Wm2nm: new Unit("watt per square meter per nanometer", "W/(m²·nm)", 1, "W/(m2.nm)"),
        /** Watt per square meter per micrometer. */
        Wm2um: new Unit("watt per square meter per micrometer", "W/(m²·µm)", 1e-3, "W/(m2.um)"),
        /** Milliwatt per square meter per nanometer. */
        mWm2nm: new Unit("milliwatt per square meter per nanometer", "mW/(m²·nm)", 1e-3, "mW/(m2.nm)"),
        /** Watt per square meter per meter. */
        Wm2m: new Unit("watt per square meter per meter", "W/(m²·m)", 1e-9, "W/(m2.m)"),
    };

    /** Resolve a case-sensitive unit key. Unknown keys return undefined. */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(SpectralIrradiance.Units, str) ? SpectralIrradiance.Units[str] : undefined;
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

/**
 * A temperature difference without an absolute origin.
 *
 * @remarks
 * Reference unit: kelvin interval. This is a conversion reference, not a constructor default: pass an explicit unit. An
 * interval of 1 kelvin equals 1 Celsius degree or 1.8 Fahrenheit degrees. No 273.15 offset applies. This type cannot be
 * converted to Temperature.
 *
 * @example
 * ```ts
 * const value = new TemperatureDelta(1, TemperatureDelta.Units.k);
 * const copy = value.clone();
 * ```
 */
export class TemperatureDelta extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "TemperatureDelta";
    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains TemperatureDelta. A matching semantic kind does not by itself make two
     * concrete classes convertible.
     */
    public static QuantityKind = "TemperatureDifference";
    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to kelvin interval. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Kelvin interval (display symbol: K).
         *
         * One unit equals 1 reference units (kelvin interval).
         */
        k: new Unit("kelvin interval", "K", 1, "K"),
        /**
         * Celsius interval (display symbol: Δ°C).
         *
         * One unit equals 1 reference units (kelvin interval).
         */
        c: new Unit("celsius interval", "Δ°C", 1, "K"),
        // No absolute-temperature UCUM identifier is asserted for this interval.
        /**
         * Fahrenheit interval (display symbol: Δ°F).
         *
         * One unit equals 5 / 9 reference units (kelvin interval).
         */
        f: new Unit("fahrenheit interval", "Δ°F", 5 / 9),
    };
    /**
     * Resolve a key in TemperatureDelta.Units.
     *
     * @param key - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(key: string): Unit | undefined {
        return Object.hasOwn(TemperatureDelta.Units, key) ? TemperatureDelta.Units[key] : undefined;
    }
}

/**
 * The torque a motor gives per unit of current.
 *
 * @remarks
 * Reference unit: newton metre per ampere. This is a conversion reference, not a constructor default: pass an explicit unit.
 * It has the dimension of BackEmfConstant, and equals it in SI for an ideal DC machine,
 * but the two are separate measurements and do not convert into each other.
 *
 * @example
 * ```ts
 * const value = new TorqueConstant(1, TorqueConstant.Units.NmpA);
 * const copy = value.clone();
 * ```
 */
export class TorqueConstant extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "TorqueConstant";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new TorqueConstant instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: TorqueConstant | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): TorqueConstant {
        return value !== undefined && value !== null
            ? new TorqueConstant(value, defaultUnit)
            : new TorqueConstant(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains TorqueConstant. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "TorqueConstant";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to newton metre per ampere. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Newton metre per ampere (display symbol: N·m/A).
         *
         * One unit equals 1 reference units (newton metre per ampere).
         */
        NmpA: new Unit("newton metre per ampere", "N\u00b7m/A", 1, "N.m/A"),
        /**
         * Millinewton metre per ampere (display symbol: mN·m/A).
         *
         * One unit equals 1e-3 reference units (newton metre per ampere).
         */
        mNmpA: new Unit("millinewton metre per ampere", "mN\u00b7m/A", 1e-3, "mN.m/A"),
    };

    /**
     * Resolve a key in TorqueConstant.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(TorqueConstant.Units, str) ? TorqueConstant.Units[str] : undefined;
    }
}

/**
 * The voltage a motor generates per unit of angular speed.
 *
 * @remarks
 * Reference unit: volt second per radian. This is a conversion reference, not a constructor default: pass an explicit unit.
 * The class does not say whether the speed is mechanical or electrical, nor whether the
 * voltage is a peak or an effective value: document it where the value is used.
 *
 * @example
 * ```ts
 * const value = new BackEmfConstant(1, BackEmfConstant.Units.Vsprad);
 * const copy = value.clone();
 * ```
 */
export class BackEmfConstant extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "BackEmfConstant";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new BackEmfConstant instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: BackEmfConstant | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): BackEmfConstant {
        return value !== undefined && value !== null
            ? new BackEmfConstant(value, defaultUnit)
            : new BackEmfConstant(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains BackEmfConstant. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "BackEmfConstant";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to volt second per radian. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Volt second per radian (display symbol: V·s/rad).
         *
         * One unit equals 1 reference units (volt second per radian).
         */
        Vsprad: new Unit("volt second per radian", "V\u00b7s/rad", 1, "V.s/rad"),
        /**
         * Millivolt second per radian (display symbol: mV·s/rad).
         *
         * One unit equals 1e-3 reference units (volt second per radian).
         */
        mVsprad: new Unit("millivolt second per radian", "mV\u00b7s/rad", 1e-3, "mV.s/rad"),
    };

    /**
     * Resolve a key in BackEmfConstant.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(BackEmfConstant.Units, str) ? BackEmfConstant.Units[str] : undefined;
    }
}

/**
 * A torque opposed to rotation, per unit of angular speed.
 *
 * @remarks
 * Reference unit: newton metre second per radian. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Not a fluid viscosity: see DynamicViscosity.
 *
 * @example
 * ```ts
 * const value = new RotationalViscousFriction(1, RotationalViscousFriction.Units.Nmsprad);
 * const copy = value.clone();
 * ```
 */
export class RotationalViscousFriction extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "RotationalViscousFriction";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new RotationalViscousFriction instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: RotationalViscousFriction | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): RotationalViscousFriction {
        return value !== undefined && value !== null
            ? new RotationalViscousFriction(value, defaultUnit)
            : new RotationalViscousFriction(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains RotationalViscousFriction. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "RotationalViscousFriction";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to newton metre second per radian. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Newton metre second per radian (display symbol: N·m·s/rad).
         *
         * One unit equals 1 reference units (newton metre second per radian).
         */
        Nmsprad: new Unit("newton metre second per radian", "N\u00b7m\u00b7s/rad", 1, "N.m.s/rad"),
        /**
         * Millinewton metre second per radian (display symbol: mN·m·s/rad).
         *
         * One unit equals 1e-3 reference units (newton metre second per radian).
         */
        mNmsprad: new Unit("millinewton metre second per radian", "mN\u00b7m\u00b7s/rad", 1e-3, "mN.m.s/rad"),
    };

    /**
     * Resolve a key in RotationalViscousFriction.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(RotationalViscousFriction.Units, str) ? RotationalViscousFriction.Units[str] : undefined;
    }
}

/**
 * The share of one gas in a mixture, by amount of substance.
 *
 * @remarks
 * Reference unit: mole fraction. This is a conversion reference, not a constructor default: pass an explicit unit.
 * For an ideal gas it is also the share by volume. A mass per volume is a
 * MassConcentration, and needs the molar mass, pressure and temperature to be compared.
 *
 * @example
 * ```ts
 * const value = new Concentration(1, Concentration.Units.fraction);
 * const copy = value.clone();
 * ```
 */
export class Concentration extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "Concentration";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new Concentration instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: Concentration | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): Concentration {
        return value !== undefined && value !== null
            ? new Concentration(value, defaultUnit)
            : new Concentration(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains Concentration. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "Concentration";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to mole fraction. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Mole fraction (display symbol: mol/mol).
         *
         * One unit equals 1 reference units (mole fraction).
         */
        fraction: new Unit("mole fraction", "mol/mol", 1, "mol/mol"),
        /**
         * Percent (display symbol: %).
         *
         * One unit equals 1e-2 reference units (mole fraction).
         */
        percent: new Unit("percent", "%", 1e-2, "%"),
        /**
         * Parts per million (display symbol: ppm).
         *
         * One unit equals 1e-6 reference units (mole fraction).
         */
        ppm: new Unit("parts per million", "ppm", 1e-6, "[ppm]"),
        /**
         * Parts per billion (display symbol: ppb).
         *
         * One unit equals 1e-9 reference units (mole fraction).
         */
        ppb: new Unit("parts per billion", "ppb", 1e-9, "[ppb]"),
    };

    /**
     * Resolve a key in Concentration.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(Concentration.Units, str) ? Concentration.Units[str] : undefined;
    }
}

/**
 * A change of concentration per unit of time.
 *
 * @remarks
 * Reference unit: mole fraction per second. This is a conversion reference, not a constructor default: pass an explicit unit.
 * See Concentration for what is shared.
 *
 * @example
 * ```ts
 * const value = new ConcentrationRate(1, ConcentrationRate.Units.ppmps);
 * const copy = value.clone();
 * ```
 */
export class ConcentrationRate extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "ConcentrationRate";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new ConcentrationRate instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: ConcentrationRate | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ConcentrationRate {
        return value !== undefined && value !== null
            ? new ConcentrationRate(value, defaultUnit)
            : new ConcentrationRate(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains ConcentrationRate. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ConcentrationRate";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to mole fraction per second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Parts per million per second (display symbol: ppm/s).
         *
         * One unit equals 1e-6 reference units (mole fraction per second).
         */
        ppmps: new Unit("parts per million per second", "ppm/s", 1e-6, "[ppm]/s"),
        /**
         * Parts per million per minute (display symbol: ppm/min).
         *
         * One unit equals 1e-6 / 60 reference units (mole fraction per second).
         */
        ppmpmin: new Unit("parts per million per minute", "ppm/min", 1e-6 / 60, "[ppm]/min"),
        /**
         * Parts per million per hour (display symbol: ppm/h).
         *
         * One unit equals 1e-6 / 3600 reference units (mole fraction per second).
         */
        ppmph: new Unit("parts per million per hour", "ppm/h", 1e-6 / 3600, "[ppm]/h"),
    };

    /**
     * Resolve a key in ConcentrationRate.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ConcentrationRate.Units, str) ? ConcentrationRate.Units[str] : undefined;
    }
}

/**
 * Reactive power accumulated over time.
 *
 * @remarks
 * Reference unit: volt-ampere reactive second. This is a conversion reference, not a constructor default: pass an explicit unit.
 * Separate from Energy, as ReactivePower is from Power: it does no work.
 *
 * @example
 * ```ts
 * const value = new ReactiveEnergy(1, ReactiveEnergy.Units.vars);
 * const copy = value.clone();
 * ```
 */
export class ReactiveEnergy extends Quantity {
    /** @internal Nominal brand; no runtime storage is emitted. */
    declare protected readonly _kind: "ReactiveEnergy";
    /**
     * Resolve an optional caller parameter without treating zero as missing.
     *
     * @param value - Scalar or same-class quantity. Null or undefined selects the default.
     * @param defaultValue - Scalar used only when value is absent.
     * @param defaultUnit - Unit assigned to numeric input and the default scalar. A quantity input is copied with its
     * existing unit instead.
     * @returns A new ReactiveEnergy instance; the input is never mutated.
     * @throws TypeError for a mismatched quantity or unit.
     * @throws RangeError for a non-finite or domain-invalid value.
     */
    public static ForParameter(
        value: ReactiveEnergy | number | undefined | null,
        defaultValue: number,
        defaultUnit: Unit,
    ): ReactiveEnergy {
        return value !== undefined && value !== null
            ? new ReactiveEnergy(value, defaultUnit)
            : new ReactiveEnergy(defaultValue, defaultUnit);
    }

    /**
     * Semantic quantity-kind name used for external projection metadata.
     *
     * @remarks
     * The serialized registry name remains ReactiveEnergy. A matching semantic kind does not by itself make two concrete
     * classes convertible.
     */
    public static QuantityKind = "ReactiveEnergy";

    /**
     * Built-in units keyed by stable, case-sensitive identifiers.
     *
     * @remarks
     * The table and Unit instances are frozen at module initialization. Pass these instances directly to constructors
     * and conversions. Factors refer to volt-ampere reactive second. See the unit catalogue guide for every key and symbol.
     */
    public static Units: { [key: string]: Unit } = {
        /**
         * Volt-ampere reactive second (display symbol: var·s).
         *
         * One unit equals 1 reference units (volt-ampere reactive second).
         */
        vars: new Unit("volt-ampere reactive second", "var\u00b7s", 1, "V.A.s"),
        /**
         * Volt-ampere reactive hour (display symbol: varh).
         *
         * One unit equals 3600 reference units (volt-ampere reactive second).
         */
        varh: new Unit("volt-ampere reactive hour", "varh", 3600, "V.A.h"),
        /**
         * Kilovolt-ampere reactive hour (display symbol: kvarh).
         *
         * One unit equals 3600e3 reference units (volt-ampere reactive second).
         */
        kvarh: new Unit("kilovolt-ampere reactive hour", "kvarh", 3600e3, "kV.A.h"),
    };

    /**
     * Resolve a key in ReactiveEnergy.Units.
     *
     * @param str - Exact, case-sensitive unit-table key, not a display symbol.
     * @returns Registered Unit instance, or undefined for an unknown key.
     */
    public unitForSymbol(str: string): Unit | undefined {
        return Object.hasOwn(ReactiveEnergy.Units, str) ? ReactiveEnergy.Units[str] : undefined;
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
    AmountOfSubstance,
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
    TorqueConstant,
    BackEmfConstant,
    RotationalViscousFriction,
    Concentration,
    ConcentrationRate,
    ReactiveEnergy,
    SolidAngle,
    Irradiance,
    Radiance,
    NormalizedRadiance,
    ExtinctionCoefficient,
    SpectralRadiance,
    SpectralIrradiance,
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

/**
 * List all registered concrete quantity names.
 *
 * @returns A fresh array of keys accepted by IUnitTag.quantity. Names are not necessarily semantic QuantityKind values.
 * @example
 * ```ts
 * quantityNames().includes("Length"); // true
 * ```
 */
export function quantityNames(): ReadonlyArray<string> {
    return Object.keys(QUANTITY_REGISTRY);
}

/**
 * Retrieve the frozen unit table for a registered quantity.
 *
 * @param quantity - Concrete class name such as Length, not a display label.
 * @returns The shared unit-key-to-Unit table, or undefined for an unknown name. The table must not be mutated.
 */
export function quantityUnits(quantity: string): { [key: string]: Unit } | undefined {
    return Object.hasOwn(QUANTITY_REGISTRY, quantity) ? QUANTITY_REGISTRY[quantity]?.Units : undefined;
}

/**
 * Resolve the semantic kind used by external projections.
 *
 * @remarks
 * For example, Current maps to ElectricCurrent. Semantic kind alone does not authorize a unit conversion: conversion
 * ownership is tied to the concrete quantity class.
 *
 * @param quantity - Registered concrete class name.
 * @returns Semantic kind, or undefined for an unknown class name.
 */
export function resolveQuantityKind(quantity: string): string | undefined {
    return Object.hasOwn(QUANTITY_REGISTRY, quantity) ? QUANTITY_REGISTRY[quantity]?.QuantityKind : undefined;
}

/**
 * Resolve a serializable quantity-and-unit tag to a built-in Unit instance.
 *
 * @param tag - Concrete quantity name and case-sensitive Units map key.
 * @returns Shared Unit instance, or undefined when either key is unknown. Display symbols and prototype properties are
 * never guessed.
 * @example
 * ```ts
 * resolveUnit({ quantity: "Length", unit: "Au" }) === Length.Units.Au; // true
 * ```
 */
export function resolveUnit(tag: IUnitTag): Unit | undefined {
    const q = Object.hasOwn(QUANTITY_REGISTRY, tag.quantity) ? QUANTITY_REGISTRY[tag.quantity] : undefined;
    return q && Object.hasOwn(q.Units, tag.unit) ? q.Units[tag.unit] : undefined;
}

/**
 * Get a human-readable symbol from an optional serializable tag.
 *
 * @param tag - Quantity-and-unit tag; may be omitted.
 * @returns Display symbol, or undefined for missing or unknown metadata. Never use the display symbol as a machine
 * identity.
 */
export function unitSymbol(tag?: IUnitTag): string | undefined {
    return tag ? resolveUnit(tag)?.symbol : undefined;
}
