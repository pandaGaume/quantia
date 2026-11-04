# Quantia

Independent TypeScript physical quantities and units, initially copied from spikypanda. This repository now evolves independently, without a backward-compatibility promise. Spikypanda and all existing consumers remain unchanged.

## Status

Local foundation, not an npm release. The package is private until its npm name or scope is confirmed. No runtime dependencies. ESM and TypeScript declarations. The source license and attribution are preserved in LICENSE and NOTICE; no new license has been assigned.

## Documentation

Start with the [usage guide](docs/GUIDE.md), consult the [complete unit catalogue](docs/CATALOGUE.md), and see [documentation conventions](docs/DOCUMENTATION.md) when extending the API. Run `npm run docs` to generate the HTML reference at `docs/api/index.html`, or `npm run docs:json` for a TypeDoc JSON model. Public source comments use TSDoc-compatible JSDoc blocks.

## Usage

    import { Length, Temperature, TemperatureDelta, Quantity } from "quantia";
    const distance = new Length(1, Length.Units.Au);
    const metres = distance.getValue(Length.Units.m);
    const warm = new Temperature(20, Temperature.Units.c);
    const warmer = warm.addDelta(new TemperatureDelta(10, TemperatureDelta.Units.k));
    const differenceKelvin = warmer.difference(warm).value;

Quantities retain their original explicit unit. getValue(target) converts without modifying the quantity; tryConvert(target) converts in place and returns false on failure. clone(target) returns a separate instance. Quantities remain mutable, while built-in unit definitions and tables are frozen. Only registered built-in unit identities are convertible in this first extraction; custom-unit registration is not exposed yet. Absolute temperature values below zero kelvin are rejected. Pass explicit units at scientific API boundaries: a unitless quantity cannot be converted or used in arithmetic.

The catalog covers geometry, astronomy, time, thermal and material properties, mechanical and electrical quantities. Time spans are durations, not UTC, TT or TDB instants. Units do not identify a coordinate frame or origin. Existing empirical astronomical constants are inherited data, not independently certified ephemeris parameters.

## Deliberate changes

- Conversion checks the physical quantity owner and rejects mismatches. Count labels cannot be interconverted. No automatic general dimensional algebra is provided.
- Nominal subclass brands prevent adding different quantities in TypeScript. Runtime checks also protect JavaScript callers.
- ForParameter preserves zero. Parsing requires a finite number and a known unit key; failure leaves the quantity unchanged.
- Absolute temperature arithmetic uses difference() and addDelta(). TemperatureDelta has no Celsius offset. Generic add()/subtract() reject absolute temperatures.
- Numeric ranges handle zero correctly. Quantity ranges recompute deltas because endpoints are mutable. Use Temperature.difference() for absolute-temperature intervals.
- Tags use quantity names and unit map keys, not display symbols. Unknown tags are unresolved. Catalog lookup ignores prototype properties.

## Projections

Import projections from quantia/projections. Register qudtProjection explicitly with registerUnitProjection(qudtProjection). No import silently registers it. QUDT retains the source correspondence table; OPC UA, Sparkplug and OM files are preserved design drafts, not advertised implementations. The registry is module-local and shared within that imported module instance.

## Numerical kernels

Normalize once at the boundary, then use numbers or typed arrays with a documented unit and reference frame per buffer. Avoid creating quantity objects in per-pixel or per-sample GPU preparation loops. Performance claims require benchmarks in the consuming project.

## Development and future adoption

Run npm ci, npm run check and npm run pack:check. Install a packed archive into a separate project to check integration before publication. Npm publication and consumer migrations are separate operations. No existing import is replaced automatically.
