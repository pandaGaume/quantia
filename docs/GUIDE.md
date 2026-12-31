# Using Quantia

Quantia associates a scalar with a concrete physical quantity and an explicit unit. It helps validate conversions at application boundaries. It does not select a coordinate frame, propagate uncertainty, compute chemical composition or implement general dimensional algebra.

## Choose a quantity and a unit

```ts
import { Length, Timespan } from "@spacexr/quantia";

const orbitRadius = new Length(1, Length.Units.Au);
const metres = orbitRadius.getValue(Length.Units.m); // 149597870700
const interval = new Timespan(1, Timespan.Units.Day);
const seconds = interval.getValue(Timespan.Units.s); // 86400
```

The constructor has no automatic SI default. A reference unit defines the conversion table, not the meaning of a number passed without metadata. A unitless instance can store a finite scalar, but cannot participate in conversion or arithmetic. In particular, angle reference factors are based on degrees; explicitly request radians before calling Math.sin or Math.cos.

## Know what mutates

| Operation                   | Changes the receiver?                     | Result                                                                                   |
| --------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| getValue()                  | No                                        | Raw number in the current unit, even if unitless                                         |
| getValue(target)            | No                                        | Converted number                                                                         |
| clone(target)               | No                                        | Independent instance, optionally converted                                               |
| add(other), subtract(other) | No                                        | New instance in the left operand unit                                                    |
| tryConvert(target)          | Yes, on success                           | Boolean; failure preserves value and unit                                                |
| value = candidate           | Yes, after validation                     | Same unit, new numeric value                                                             |
| unit = target               | Yes, if an existing unit can be converted | Throws on failed conversion; does nothing for a unitless receiver or an undefined target |
| tryParse(text)              | Yes, on success                           | Boolean; failure preserves value and unit                                                |

Built-in Unit records and their tables are frozen. Quantities remain mutable. The legacy _value field bypasses validation if written directly; use the value accessor. Copying a quantity with the constructor preserves its unit and ignores the supplied unit argument. Use clone(target) when conversion is intended.

## Keys, symbols and semantic kinds are different

For Length, the key Km resolves the unit whose display symbol is km. The key Au has display symbol AU. Keys are case-sensitive. A parse operation expects a key:

```ts
const length = new Length(0, Length.Units.m);
length.tryParse("12 Km"); // true
length.tryParse("12 km"); // false; the instance is unchanged
```

The tag { quantity: "Length", unit: "Km" } is plain JSON metadata. resolveUnit returns the corresponding singleton or undefined. Unknown names, display symbols and object-prototype properties are not treated as units. Sampling-rate metadata on IUnitTag is descriptive and does not validate a signal automatically.

QuantityKind provides semantic metadata for projections. For example, Current has kind ElectricCurrent. Conversion compatibility is stricter: it uses the concrete quantity owner, not a matching kind string or a matching UCUM code. Luminosity and Power remain distinct conversion owners even though both expose kind Power. Torque and Energy cannot be interconverted. Custom Unit construction does not register a new unit.

## Amount of substance

Use `new AmountOfSubstance(0.25, AmountOfSubstance.Units.mol)` for a species inventory of 0.25 mol. The corresponding tag is `{ quantity: "AmountOfSubstance", unit: "mol" }`. Computing a mass from an inventory requires the species' molar mass. Quantia keeps `AmountOfSubstance`, `MolarMass` and `Mass` separate.

## Absolute temperature and temperature intervals

```ts
import { Temperature, TemperatureDelta } from "@spacexr/quantia";

const room = new Temperature(20, Temperature.Units.c);
const cooler = new Temperature(10, Temperature.Units.c);
const intervalKelvin = room.difference(cooler); // 10 K, not 283.15 K
const warmer = room.addDelta(new TemperatureDelta(18, TemperatureDelta.Units.f));
warmer.getValue(Temperature.Units.c); // approximately 30
```

An absolute Celsius temperature converts to kelvin with an offset. A Celsius interval has the same scale as a kelvin interval and has no offset. Absolute values below zero kelvin are rejected when units are available. Negative intervals are valid. Generic add and subtract deliberately refuse absolute Temperature operands; use the explicit operations above.

The absolute-zero rule belongs to Temperature.validateValue. Quantity.validateValue knows only the generic finite-value rule. Temperature also overrides the arithmetic policy rather than making the base class branch on a specific subclass.

## Arithmetic and ranges

Adding compatible quantities converts the right operand into the left operand unit. TypeScript nominal brands reject different physical subclasses, and runtime checks protect JavaScript callers. Results are new instances. No multiplication or division between different quantities is inferred.

Range stores unit-free numeric endpoints. A missing maximum means an infinite delta and upper clamping bound. Bounds are not reordered or validated. QuantityRange stores mutable quantity references, so it recomputes its difference each time. A QuantityRange with no maximum retains the extraction legacy of a zero delta, not an infinite physical interval. For absolute-temperature endpoints, call difference explicitly.

## Validation and failure handling

| Situation                                          | Behaviour                                   |
| -------------------------------------------------- | ------------------------------------------- |
| Non-finite scalar construction or value assignment | RangeError                                  |
| Wrong unit for a constructor                       | TypeError                                   |
| Missing or incompatible conversion units           | TypeError from getValue or Quantity.Convert |
| Non-finite conversion result                       | RangeError                                  |
| Failed tryConvert or tryParse                      | false, with no mutation                     |
| Unknown serializable unit tag                      | undefined from resolveUnit                  |
| Missing projection or unsupported mapping          | undefined from projectUnit                  |

equals compares exact numbers, with no tolerance. Unitless comparisons retain legacy raw-number behaviour; scientific code should require units before comparing. Scalar helpers retain their original permissive behaviour and are not physical-value validators.

## Extending validation

Override protected validateValue(value, unit) for domain constraints, and call super.validateValue first. The hook runs during base construction as well as value assignment. It must rely only on its arguments and initialized static metadata, not subclass instance fields. The strict parser validates through a temporary concrete instance before mutation.

Override protected assertArithmetic(other) to reject or constrain generic add/subtract. The base implementation checks class identity and explicit compatible units. These hooks can refine an existing quantity subclass; they do not register a new physical unit vocabulary. See examples/usage.ts for a non-negative Length specialization.

## Optional projections

```ts
import { registerUnitProjection, qudtProjection, projectUnit, type IQudtProjection } from "quantia/projections";

registerUnitProjection(qudtProjection);
const metadata = projectUnit<IQudtProjection>({ quantity: "Length", unit: "m" }, "qudt");
```

Importing the module registers nothing. Explicit registration affects consumers sharing the same module instance. Re-registering an identifier replaces it. The output type parameter is a caller assertion, not runtime schema validation. QUDT mappings are partial: a unit may be present without a mapped quantity kind. OM, OPC UA and Sparkplug files are retained design drafts and are not public implementations.

## Scientific kernels and GPU buffers

Validate and normalize input once, then pass numeric scalars or typed arrays to hot loops. Document one unit and one reference-frame convention per buffer. Do not allocate Quantity wrappers per pixel or per atmospheric sample. This is a usage recommendation, not a measured performance guarantee.

Timespan represents a duration, not a UTC, TT or TDB instant. Julian years and centuries are fixed durations. Planetary origins, coordinate axes, epochs, pressure conventions and observational uncertainty require separate application contracts. Inherited empirical astronomical constants are not certified reference data.

## Radiometry

Use `Radiance` for directional power per projected area and solid angle, and `Irradiance` for incident power per area. Each has a separate wavelength density. The [CIE spectral radiance definition](https://cie.co.at/eilvterm/17-21-052) uses the per-nanometer convention adopted here. The public example in examples/usage.ts converts 250 W/(m²·sr·µm) to 0.25 W/(m²·sr·nm). Both represent the same density. Integration over a matching interval of 0.01 µm or 10 nm gives 2.5 W/(m²·sr) for a flat spectrum.

For Tensor Tiles, the tag for the latter density is `{ quantity: "SpectralRadiance", unit: "Wm2srnm" }`. Carry the wavelength vector, response functions and choice of point sample or band average in the scientific profile. Frequency densities require a wavelength-dependent transformation. Quantia does not perform spectral integration or that transformation.

A solver can divide radiance by the corresponding nonzero incident irradiance and report `NormalizedRadiance` in reciprocal steradians. Preserve the reference irradiance and spectral convention if the result must be converted back to physical radiance. An unnormalized intensity, a ratio and a normalized radiance have different meanings.

Use `SolidAngle` for angular extent and `ExtinctionCoefficient` for attenuation per path length. In a homogeneous medium, 0.2 per kilometer over 500 meters gives optical depth 0.1. The optical depth and direct transmittance are dimensionless. The key `perMm` denotes inverse megameters. All seven classes permit finite signed values for residuals. Apply positivity and bounds where the physical model requires them.
