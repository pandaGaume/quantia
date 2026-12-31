# Unit catalogue

Keys are case-sensitive identifiers in each class Units table. Symbols are display labels. For linear units the factor is relative to the reference scale of that quantity; it is not always SI (Angle uses degrees). Absolute temperatures use the converter instead of the numeric factor alone. Values below are copied from the implementation, not independently certified physical constants.

Each scalar constructor requires an explicit unit for conversion and arithmetic. A listed reference scale is not an implicit constructor default.

## Timespan

| Key  | Display symbol | Factor         | UCUM metadata |
| ---- | -------------- | -------------- | ------------- |
| ys   | ys             | 1e-24          | ys            |
| zs   | zs             | 1e-21          | zs            |
| as   | as             | 1e-18          | as            |
| fs   | fs             | 1e-15          | fs            |
| ps   | ps             | 1e-12          | ps            |
| ns   | ns             | 1e-9           | ns            |
| tick | tk             | 1e-7           | 100.ns        |
| mis  | µs             | 1e-6           | us            |
| ms   | ms             | 1e-3           | ms            |
| s    | s              | 1              | s             |
| Min  | m              | 60             | min           |
| Hour | h              | 3600           | h             |
| Day  | d              | 86400          | d             |
| Week | w              | 86400 * 7      | wk            |
| Yr   | y              | 86400 * 365.25 | a_j           |
| Cy   | c              | 86400 * 36525  | 100.a_j       |

## Temperature

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| k   | K              | 1      | K             |
| c   | °C             | 1      | Cel           |
| f   | °F             | 1      | [degF]        |

## Mass

| Key   | Display symbol | Factor           | UCUM metadata |
| ----- | -------------- | ---------------- | ------------- |
| u     | u              | 1.6605390666e-27 | u             |
| pm    | pm             | 2.176434e-8      | undefined     |
| mug   | µg             | 1e-9             | ug            |
| mg    | mg             | 1e-6             | mg            |
| g     | g              | 1e-3             | g             |
| pound | lb             | 0.45359237       | [lb_av]       |
| kg    | kg             | 1                | kg            |
| T     | t              | 1000             | t             |
| Sm    | M☉             | 1.98855e30       | undefined     |

## Power

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| watt  | W              | 1      | W             |
| kwatt | kW             | 1e3    | kW            |
| Mwatt | MW             | 1e6    | MW            |

## Voltage

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| volt  | V              | 1      | V             |
| mvolt | mV             | 1e-3   | mV            |
| kvolt | kV             | 1e3    | kV            |

## Current

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| amp  | A              | 1      | A             |
| mamp | mA             | 1e-3   | mA            |

## Luminosity

| Key  | Display symbol | Factor   | UCUM metadata |
| ---- | -------------- | -------- | ------------- |
| watt | W              | 1        | W             |
| Lsun | L☉             | 3.846e26 | undefined     |

## Volume

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| m3  | m³             | 1      | m3            |
| L   | L              | 1e-3   | L             |
| mL  | mL             | 1e-6   | mL            |
| cm3 | cm³            | 1e-6   | cm3           |

## Area

| Key | Display symbol | Factor     | UCUM metadata |
| --- | -------------- | ---------- | ------------- |
| m2  | m²             | 1          | m2            |
| cm2 | cm²            | 1e-4       | cm2           |
| mm2 | mm²            | 1e-6       | mm2           |
| km2 | km²            | 1e6        | km2           |
| in2 | in²            | 0.00064516 | [sin_i]       |
| ft2 | ft²            | 0.09290304 | [sft_i]       |
| ha  | ha             | 1e4        | har           |

## VolumetricFlow

| Key    | Display symbol | Factor              | UCUM metadata |
| ------ | -------------- | ------------------- | ------------- |
| m3ps   | m³/s           | 1                   | m3/s          |
| m3pmin | m³/min         | 1 / 60              | m3/min        |
| Lps    | L/s            | 1e-3                | L/s           |
| Lpmin  | L/min          | 1e-3 / 60           | L/min         |
| mLpmin | mL/min         | 1e-6 / 60           | mL/min        |
| m3ph   | m³/h           | 1 / 3600            | m3/h          |
| cfm    | cfm            | 0.02831684659 / 60  | [cft_i]/min   |
| gpm    | gpm            | 3.785411784e-3 / 60 | [gal_us]/min  |

## Angle

| Key | Display symbol | Factor      | UCUM metadata |
| --- | -------------- | ----------- | ------------- |
| d   | °              | 1           | deg           |
| r   | rad            | Angle.RA2DE | rad           |

## Length

| Key | Display symbol | Factor             | UCUM metadata |
| --- | -------------- | ------------------ | ------------- |
| ym  | ym             | 1e-24              | ym            |
| zm  | zm             | 1e-21              | zm            |
| am  | am             | 1e-18              | am            |
| fm  | fm             | 1e-15              | fm            |
| pm  | pm             | 1e-12              | pm            |
| nm  | nm             | 1e-9               | nm            |
| mim | µm             | 1e-6               | um            |
| mm  | mm             | 1e-3               | mm            |
| cm  | cm             | 1e-2               | cm            |
| in  | in             | 0.0254             | [in_i]        |
| dm  | dm             | 1e-1               | dm            |
| m   | m              | 1                  | m             |
| Mi  | mi             | 1609.344           | [mi_i]        |
| Nmi | Nmi            | 1852               | [nmi_i]       |
| Dam | dam            | 10                 | dam           |
| Hm  | hm             | 100                | hm            |
| Km  | km             | 1000               | km            |
| Sr  | R☉             | 6.957e8            | undefined     |
| Mm  | Mm             | 1e6                | Mm            |
| Ls  | Ls             | 299792458          | [c].s         |
| Gm  | Gm             | 1e9                | Gm            |
| Au  | AU             | 1.495978707e11     | AU            |
| Tm  | Tm             | 1e12               | Tm            |
| Pm  | Pm             | 1e15               | Pm            |
| Ly  | ly             | 9.4607304725808e15 | [ly]          |
| Pc  | pc             | 3.0857e16          | pc            |
| Em  | Em             | 1e18               | Em            |
| Zm  | Zm             | 1e21               | Zm            |
| Ym  | Ym             | 1e24               | Ym            |

## Speed

| Key  | Display symbol | Factor          | UCUM metadata |
| ---- | -------------- | --------------- | ------------- |
| mps  | m/s            | 1               | m/s           |
| mmps | mm/s           | 1e-3            | mm/s          |
| kph  | km/h           | 1000 / 3600     | km/h          |
| mph  | mph            | 1609.344 / 3600 | [mi_i]/h      |
| knot | kn             | 1852 / 3600     | [kn_i]        |

## Frequency

| Key     | Display symbol | Factor | UCUM metadata |
| ------- | -------------- | ------ | ------------- |
| Hz      | Hz             | 1      | Hz            |
| kHz     | kHz            | 1e3    | kHz           |
| MHz     | MHz            | 1e6    | MHz           |
| GHz     | GHz            | 1e9    | GHz           |
| rps     | rps            | 1      | {rev}/s       |
| rpm     | rpm            | 1 / 60 | {rev}/min     |
| permin  | 1/min          | 1 / 60 | /min          |
| unitsps | units/s        | 1      | {units}/s     |

## Acceleration

| Key  | Display symbol | Factor  | UCUM metadata |
| ---- | -------------- | ------- | ------------- |
| mps2 | m/s²           | 1       | m/s2          |
| g    | g              | 9.80665 | [g]           |

## Pressure

| Key  | Display symbol | Factor     | UCUM metadata |
| ---- | -------------- | ---------- | ------------- |
| Pa   | Pa             | 1          | Pa            |
| hPa  | hPa            | 1e2        | hPa           |
| kPa  | kPa            | 1e3        | kPa           |
| MPa  | MPa            | 1e6        | MPa           |
| bar  | bar            | 1e5        | bar           |
| mbar | mbar           | 1e2        | mbar          |
| atm  | atm            | 101325     | atm           |
| psi  | psi            | 6894.757   | [psi]         |
| torr | Torr           | 133.322368 | mm[Hg]        |

## Dimensionless

| Key     | Display symbol | Factor | UCUM metadata |
| ------- | -------------- | ------ | ------------- |
| none    | (none)         | 1      | 1             |
| ratio   | ratio          | 1      | 1             |
| percent | %              | 0.01   | %             |
| ppm     | ppm            | 1e-6   | [ppm]         |
| ppb     | ppb            | 1e-9   | [ppb]         |
| times   | ×              | 1      | 1             |

## AmountOfSubstance

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| mol | mol            | 1      | mol           |

## MolarMass

| Key    | Display symbol | Factor | UCUM metadata |
| ------ | -------------- | ------ | ------------- |
| kgpmol | kg/mol         | 1      | kg/mol        |
| gpmol  | g/mol          | 1e-3   | g/mol         |

## Density

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| kgpm3 | kg/m³          | 1      | kg/m3         |
| gpcm3 | g/cm³          | 1000   | g/cm3         |
| gpL   | g/L            | 1      | g/L           |

## MassFlow

| Key    | Display symbol | Factor    | UCUM metadata |
| ------ | -------------- | --------- | ------------- |
| kgps   | kg/s           | 1         | kg/s          |
| gps    | g/s            | 1e-3      | g/s           |
| gpmin  | g/min          | 1e-3 / 60 | g/min         |
| kgpmin | kg/min         | 1 / 60    | kg/min        |
| kgph   | kg/h           | 1 / 3600  | kg/h          |

## MassConcentration

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| kgpm3 | kg/m³          | 1      | kg/m3         |
| mgpm3 | mg/m³          | 1e-6   | mg/m3         |
| ugpm3 | µg/m³          | 1e-9   | ug/m3         |
| mgpL  | mg/L           | 1e-3   | mg/L          |
| ugpL  | µg/L           | 1e-6   | ug/L          |

## MassSpecificHeat

| Key    | Display symbol | Factor | UCUM metadata |
| ------ | -------------- | ------ | ------------- |
| JpkgK  | J/(kg·K)       | 1      | J/(kg.K)      |
| kJpkgK | kJ/(kg·K)      | 1e3    | kJ/(kg.K)     |

## ThermalConductivity

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| WpmK  | W/(m·K)        | 1      | W/(m.K)       |
| mWpmK | mW/(m·K)       | 1e-3   | mW/(m.K)      |

## DynamicViscosity

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| Pas  | Pa·s           | 1      | Pa.s          |
| cP   | cP             | 1e-3   | cP            |
| mPas | mPa·s          | 1e-3   | mPa.s         |
| uPas | µPa·s          | 1e-6   | uPa.s         |

## Force

| Key | Display symbol | Factor          | UCUM metadata |
| --- | -------------- | --------------- | ------------- |
| N   | N              | 1               | N             |
| mN  | mN             | 1e-3            | mN            |
| kN  | kN             | 1e3             | kN            |
| lbf | lbf            | 4.4482216152605 | [lbf_av]      |

## Stiffness

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| Npm  | N/m            | 1      | N/m           |
| kNpm | kN/m           | 1e3    | kN/m          |
| MNpm | MN/m           | 1e6    | MN/m          |

## Torque

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| Nm  | N·m            | 1      | N.m           |
| mNm | mN·m           | 1e-3   | mN.m          |
| kNm | kN·m           | 1e3    | kN.m          |

## Inductance

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| H   | H              | 1      | H             |
| mH  | mH             | 1e-3   | mH            |
| uH  | µH             | 1e-6   | uH            |

## MagneticFlux

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| Wb  | Wb             | 1      | Wb            |
| mWb | mWb            | 1e-3   | mWb           |

## Resistance

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| ohm  | Ω              | 1      | Ohm           |
| mohm | mΩ             | 1e-3   | mOhm          |
| kohm | kΩ             | 1e3    | kOhm          |

## ApparentPower

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| VA  | VA             | 1      | V.A           |
| kVA | kVA            | 1e3    | kV.A          |

## ReactivePower

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| var  | var            | 1      | V.A           |
| kvar | kvar           | 1e3    | kV.A          |

## Energy

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| J   | J              | 1      | J             |
| kJ  | kJ             | 1e3    | kJ            |
| Wh  | Wh             | 3600   | W.h           |
| kWh | kWh            | 3.6e6  | kW.h          |

## MomentOfInertia

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| kgm2 | kg·m²          | 1      | kg.m2         |
| gcm2 | g·cm²          | 1e-7   | g.cm2         |

## MassMoment

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| kgm | kg·m           | 1      | kg.m          |
| gmm | g·mm           | 1e-6   | g.mm          |

## AngularVelocity

| Key   | Display symbol | Factor             | UCUM metadata |
| ----- | -------------- | ------------------ | ------------- |
| radps | rad/s          | 1                  | rad/s         |
| degps | °/s            | Math.PI / 180      | deg/s         |
| rpm   | rpm            | (2 * Math.PI) / 60 | {rev}/min     |

## Level

| Key | Display symbol | Factor | UCUM metadata |
| --- | -------------- | ------ | ------------- |
| dB  | dB             | 1      | dB            |
| B   | B              | 10     | B             |

## Count

| Key     | Display symbol | Factor | UCUM metadata |
| ------- | -------------- | ------ | ------------- |
| persons | persons        | 1      | {person}      |
| samples | samples        | 1      | {samples}     |
| bins    | bins           | 1      | {bins}        |
| bands   | bands          | 1      | {bands}       |
| coeffs  | coeffs         | 1      | {coeffs}      |
| steps   | steps          | 1      | {steps}       |
| rows    | rows           | 1      | {rows}        |
| frames  | frames         | 1      | {frames}      |

## TorqueConstant

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| NmpA  | N·m/A          | 1      | N.m/A         |
| mNmpA | mN·m/A         | 1e-3   | mN.m/A        |

## BackEmfConstant

| Key     | Display symbol | Factor | UCUM metadata |
| ------- | -------------- | ------ | ------------- |
| Vsprad  | V·s/rad        | 1      | V.s/rad       |
| mVsprad | mV·s/rad       | 1e-3   | mV.s/rad      |

## RotationalViscousFriction

| Key      | Display symbol | Factor | UCUM metadata |
| -------- | -------------- | ------ | ------------- |
| Nmsprad  | N·m·s/rad      | 1      | N.m.s/rad     |
| mNmsprad | mN·m·s/rad     | 1e-3   | mN.m.s/rad    |

## Concentration

| Key      | Display symbol | Factor | UCUM metadata |
| -------- | -------------- | ------ | ------------- |
| fraction | mol/mol        | 1      | mol/mol       |
| percent  | %              | 1e-2   | %             |
| ppm      | ppm            | 1e-6   | [ppm]         |
| ppb      | ppb            | 1e-9   | [ppb]         |

## ConcentrationRate

| Key     | Display symbol | Factor      | UCUM metadata |
| ------- | -------------- | ----------- | ------------- |
| ppmps   | ppm/s          | 1e-6        | [ppm]/s       |
| ppmpmin | ppm/min        | 1e-6 / 60   | [ppm]/min     |
| ppmph   | ppm/h          | 1e-6 / 3600 | [ppm]/h       |

## ReactiveEnergy

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| vars  | var·s          | 1      | V.A.s         |
| varh  | varh           | 3600   | V.A.h         |
| kvarh | kvarh          | 3600e3 | kV.A.h        |

## TemperatureDelta

| Key | Display symbol | Factor | UCUM metadata  |
| --- | -------------- | ------ | -------------- |
| k   | K              | 1      | K              |
| c   | Δ°C            | 1      | K              |
| f   | Δ°F            | 5 / 9  | (not supplied) |

## SolidAngle

| Key  | Display symbol | Factor   | UCUM metadata |
| ---- | -------------- | -------- | ------------- |
| sr   | sr             | 1        | sr            |
| msr  | msr            | 1e-3     | msr           |
| deg2 | deg²           | (π/180)² | deg2          |

## Irradiance

| Key  | Display symbol | Factor | UCUM metadata |
| ---- | -------------- | ------ | ------------- |
| Wm2  | W/m²           | 1      | W/m2          |
| mWm2 | mW/m²          | 1e-3   | mW/m2         |

## Radiance

| Key    | Display symbol | Factor | UCUM metadata |
| ------ | -------------- | ------ | ------------- |
| Wm2sr  | W/(m²·sr)      | 1      | W/(m2.sr)     |
| mWm2sr | mW/(m²·sr)     | 1e-3   | mW/(m2.sr)    |

## NormalizedRadiance

| Key    | Display symbol | Factor | UCUM metadata |
| ------ | -------------- | ------ | ------------- |
| perSr  | sr⁻¹           | 1      | 1/sr          |
| perMsr | msr⁻¹          | 1e3    | 1/msr         |

## ExtinctionCoefficient

| Key   | Display symbol | Factor | UCUM metadata |
| ----- | -------------- | ------ | ------------- |
| perM  | m⁻¹            | 1      | 1/m           |
| perKm | km⁻¹           | 1e-3   | 1/km          |
| perMm | Mm⁻¹           | 1e-6   | 1/Mm          |

## SpectralRadiance

| Key      | Display symbol | Factor | UCUM metadata |
| -------- | -------------- | ------ | ------------- |
| Wm2srnm  | W/(m²·sr·nm)   | 1      | W/(m2.sr.nm)  |
| Wm2srum  | W/(m²·sr·µm)   | 1e-3   | W/(m2.sr.um)  |
| mWm2srnm | mW/(m²·sr·nm)  | 1e-3   | mW/(m2.sr.nm) |
| Wm2srm   | W/(m²·sr·m)    | 1e-9   | W/(m2.sr.m)   |

## SpectralIrradiance

| Key    | Display symbol | Factor | UCUM metadata |
| ------ | -------------- | ------ | ------------- |
| Wm2nm  | W/(m²·nm)      | 1      | W/(m2.nm)     |
| Wm2um  | W/(m²·µm)      | 1e-3   | W/(m2.um)     |
| mWm2nm | mW/(m²·nm)     | 1e-3   | mW/(m2.nm)    |
| Wm2m   | W/(m²·m)       | 1e-9   | W/(m2.m)      |

## Important distinctions

- Temperature uses an affine converter. TemperatureDelta uses linear interval factors.
- Frequency rpm measures revolutions per minute as a cycle rate; AngularVelocity rpm measures radians per second after applying 2*pi.
- Count labels are not interconvertible.
- Equal UCUM metadata or semantic kinds do not imply compatible conversion owners.
- Pressure does not encode gauge versus absolute pressure; Length does not encode a coordinate frame.
- Empirical astronomical constants retain their initial extraction values and precision.
