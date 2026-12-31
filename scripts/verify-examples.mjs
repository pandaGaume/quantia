/** Execute the documented application examples against the built public entry points. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const source = await readFile(new URL("examples/usage.ts", root), "utf8");
const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText
    .replaceAll('"../src"', '"../../dist/index.js"')
    .replaceAll('"../src/projections"', '"../../dist/projections.js"');
const destination = new URL(".cache/examples/usage.mjs", root);
await mkdir(new URL(".cache/examples/", root), { recursive: true });
await writeFile(destination, output);
const examples = await import(destination.href);
assert.equal(examples.spectralExample(), 0.25);
const normalized = examples.normalizedInputs();
assert.equal(normalized.metres, 149597870700);
assert.equal(normalized.radians, Math.PI / 2);
assert.ok(Math.abs(normalized.kelvin - 293.15) < 1e-10);
assert.ok(Math.abs(examples.temperatureExample() - 10) < 1e-10);
assert.equal(examples.mutableRangeExample(), 2000);
assert.deepEqual(examples.projectionExample(), { unit: "unit:M", quantityKind: "quantitykind:Length" });
assert.throws(() => new examples.NonNegativeLength(-1), RangeError);
console.log("Documented examples passed:", fileURLToPath(destination));
