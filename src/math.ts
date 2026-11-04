/**
 * A numeric parameter without a physical-unit guarantee.
 */
export type ParametricValue = number;

/**
 * Scalar arithmetic helpers that do not carry physical-unit metadata.
 *
 * @remarks
 * These helpers preserve the extracted numeric conventions and generally do not validate inputs. Use Quantity APIs for
 * checked physical conversions.
 */
export class Scalar {
    /**
     * Legacy near-zero threshold, approximately the smallest positive float32 subnormal.
     *
     * @remarks
     * This is not Number.EPSILON and is generally too small for numerical error comparisons. Pass an
     * application-appropriate tolerance to WithinEpsilon.
     */
    public static EPSILON = 1.401298e-45;
    /**
     * Multiply degrees by this factor to obtain radians.
     */
    public static DEG2RAD = Math.PI / 180;
    /**
     * Multiply radians by this factor to obtain degrees.
     */
    public static RAD2DEG = 180 / Math.PI;
    /**
     * Multiply international inches by 0.0254 to obtain metres.
     */
    public static INCH2METER = 0.0254;
    /**
     * Approximate metre-to-inch multiplier retained for convenience. Use Length conversions when a consistent
     * unit-table factor is needed.
     */
    public static METER2INCH = 39.3701;

    /**
     * The JavaScript Math.PI constant.
     */
    public static PI = Math.PI;
    /**
     * Pi divided by two.
     */
    public static PI_2 = Math.PI / 2;
    /**
     * Pi divided by four.
     */
    public static PI_4 = Math.PI / 4;

    /**
     * Test whether a scalar lies in the closed interval around zero.
     *
     * @param a - Scalar to test, often a previously computed difference.
     * @param epsilon - Non-negative tolerance; defaults to the legacy Scalar.EPSILON.
     * @returns True when -epsilon <= a <= epsilon. Inputs are not validated.
     */
    public static WithinEpsilon(a: number, epsilon: number = Scalar.EPSILON) {
        return -epsilon <= a && a <= epsilon;
    }

    /**
     * Return the legacy two-way sign of a scalar.
     *
     * @param value - Scalar to classify.
     * @returns 1 for strictly positive input; -1 otherwise, including zero and NaN. This differs from Math.sign.
     */
    public static Sign(value: number) {
        return value > 0 ? 1 : -1;
    }

    /**
     * Clamp a scalar to a closed numeric interval.
     *
     * @param value - Scalar to clamp.
     * @param min - Lower bound; the implementation uses zero if undefined is supplied.
     * @param max - Upper bound; the implementation uses one if undefined is supplied.
     * @returns A bounded scalar. Bound ordering and finiteness are not validated.
     */
    public static Clamp(value: number, min: number, max: number) {
        if (min === void 0) {
            min = 0;
        }
        if (max === void 0) {
            max = 1;
        }
        return Math.min(max, Math.max(min, value));
    }

    /**
     * Evaluate the cubic smoothstep polynomial after clamping to 0..1.
     *
     * @param t - Interpolation coordinate.
     * @returns x*x*(3-2*x), where x is t clamped to 0..1.
     */
    public static Smoothstep(t: number): number {
        const x = Scalar.Clamp(t, 0, 1);
        return x * x * (3 - 2 * x);
    }

    /**
     * Linearly interpolate or extrapolate between two scalars.
     *
     * @param a - Value at t = 0.
     * @param b - Value at t = 1.
     * @param t - Interpolation coordinate; it is not clamped.
     * @returns a + (b-a)*t.
     */
    public static Lerp(a: number, b: number, t: number): number {
        return a + (b - a) * t;
    }

    /**
     * Choose an integer from an inclusive interval using Math.random.
     *
     * @param min - Lower bound, rounded upward.
     * @param max - Upper bound, rounded downward.
     * @returns Pseudorandom integer. This helper is not cryptographically secure and does not validate reversed bounds.
     */
    public static GetRandomInt(min: number, max: number): number {
        min = Math.ceil(min);
        max = Math.floor(max);
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    /**
     * Format a non-negative integer as uppercase hexadecimal with a minimum width of two.
     *
     * @param i - Expected non-negative integer; the implementation does not enforce that precondition.
     * @returns Hexadecimal text, with a leading zero for values at most 15.
     */
    public static ToHex(i: number): string {
        const str = i.toString(16);
        if (i <= 15) {
            return ("0" + str).toUpperCase();
        }
        return str.toUpperCase();
    }
}

/**
 * Mutable endpoints with a lazily computed difference.
 *
 * @typeParam T - Endpoint and difference value type.
 * @remarks
 * Setting an endpoint invalidates the cached difference. Subclasses determine missing-maximum semantics and whether
 * endpoint ordering is meaningful.
 */
export abstract class AbstractRange<T> {
    /**
     * Stored lower endpoint.
     */
    protected _min: T;
    /**
     * Stored optional upper endpoint.
     */
    protected _max?: T;
    /**
     * Cached difference; endpoint setters invalidate it.
     */
    protected _d?: T;

    /**
     * Store endpoint references without sorting or copying them.
     *
     * @param min - Lower endpoint.
     * @param max - Optional upper endpoint.
     */
    public constructor(min: T, max?: T) {
        this._min = min;
        this._max = max;
    }

    /**
     * Lower endpoint. Assigning it invalidates the cached difference.
     */
    public get min(): T {
        return this._min;
    }

    /**
     * Lower endpoint. Assigning it invalidates the cached difference.
     */
    public set min(m: T) {
        this._min = m;
        this._d = undefined;
    }
    /**
     * Optional upper endpoint. Assigning it invalidates the cached difference.
     */
    public get max(): T | undefined {
        return this._max;
    }

    /**
     * Optional upper endpoint. Assigning it invalidates the cached difference.
     */
    public set max(m: T | undefined) {
        this._max = m;
        this._d = undefined;
    }

    /**
     * Difference computed by the subclass and cached until an endpoint setter invalidates it.
     */
    public get delta(): T {
        if (this._d === undefined) {
            this._d = this.computeDelta(this._min, this._max);
        }
        return this._d;
    }
    /**
     * Implement the endpoint-difference policy.
     *
     * @param a - Lower endpoint.
     * @param b - Optional upper endpoint.
     * @returns Difference under the subclass missing-endpoint convention.
     */
    protected abstract computeDelta(a: T, b?: T): T;
}

/**
 * A mutable numeric interval with an optional upper bound.
 *
 * @remarks
 * A missing maximum is treated as unbounded for delta and clamp. Reversed bounds are not rejected. Instances do not
 * represent physical units; use QuantityRange for quantity endpoints.
 *
 * @example
 * ```ts
 * const range = new Range(0, 10);
 * range.clamp(12); // 10
 * range.delta; // 10
 * ```
 */
export class Range extends AbstractRange<number> {
    /**
     * Create a closed interval with both endpoints equal to zero.
     *
     * @returns A fresh Range(0, 0).
     */
    public static Zero(): Range {
        return new Range(0, 0);
    }
    /**
     * Create an interval spanning negative to positive infinity.
     *
     * @returns A fresh unbounded numeric range.
     */
    public static Max(): Range {
        return new Range(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
    }
    /**
     * Compute max minus min, or positive infinity for a missing maximum.
     *
     * @param a - Lower endpoint.
     * @param b - Optional upper endpoint.
     * @returns Numeric difference.
     */
    protected computeDelta(a: number, b?: number): number {
        return b !== undefined ? b - a : Number.POSITIVE_INFINITY;
    }

    /**
     * Create an interval without validating bound ordering.
     *
     * @param min - Lower bound.
     * @param max - Upper bound, or undefined for an open upper end.
     */
    public constructor(min: number, max?: number) {
        super(min, max);
    }

    /**
     * Expand this interval to include supplied endpoint values.
     *
     * @remarks
     * This mutates the receiver and invalidates its cached difference. Only a supplied upper endpoint can update max;
     * an omitted maximum does not automatically turn an existing finite range into an unbounded one.
     *
     * @param min - Lower candidate or another Range whose endpoints are read.
     * @param max - Optional upper candidate for numeric input.
     */
    public unionInPlace(min: number | Range, max?: number) {
        this._d = undefined;
        if (min instanceof Range) {
            this.unionInPlace(min.min, min.max);
            return;
        }
        this._min = Math.min(this._min, min);
        if (max !== undefined) {
            this._max = Math.max(this._max ?? max, max);
        }
    }

    /**
     * Clamp a scalar to this interval without changing its endpoints.
     *
     * @param n - Scalar to clamp.
     * @returns Scalar bounded by min and max, using positive infinity for an absent maximum.
     */
    public clamp(n: number): number {
        return Scalar.Clamp(n, this._min, this._max ?? Number.POSITIVE_INFINITY);
    }

    /**
     * Copy the numeric endpoints into an independent range.
     *
     * @returns A new Range; subsequent endpoint assignments are independent.
     */
    public clone(): Range {
        return new Range(this._min, this._max);
    }
}
