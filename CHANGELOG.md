# Changelog

## Unreleased

- Added SolidAngle, Irradiance, Radiance, SpectralIrradiance, SpectralRadiance, NormalizedRadiance and ExtinctionCoefficient with registered unit tags and UCUM metadata.

## 0.3.0

- Added `AmountOfSubstance` and registered the mole (`mol`) as its SI unit.

## 0.2.0

- New quantities: TorqueConstant, BackEmfConstant, RotationalViscousFriction, Concentration (amount of substance), ConcentrationRate and ReactiveEnergy.
- Frequency: `permin`, for a rate that counts no revolution.

## 0.1.1

- Same code as 0.1.0, published again by mistake. Its changelog says that 0.1.0 had been withdrawn: that is wrong, 0.1.0 is on npm and is the first version.

## 0.1.0

- First npm publication, as `@spacexr/quantia`, under the Apache License 2.0. NOTICE keeps the attribution to spikypanda.
- Independent copy of the spikypanda quantity, unit, range and projection modules, with attribution.
- Checked conversions, nominal quantity types, strict parsing and zero handling.
- Separate temperature differences and explicit projection registration.
- Original regression tests plus new boundary and type tests. No consumer changes.

### API documentation

- Detailed TSDoc contracts, examples and unit comments across the public API.
- Usage, unit-catalogue and documentation-authoring guides, with strict TypeDoc validation.
- Generic validation and arithmetic hooks; Temperature owns its thermodynamic constraints.
