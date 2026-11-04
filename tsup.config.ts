import { defineConfig } from "tsup";
export default defineConfig({
    entry: ["src/index.ts", "src/quantities.ts", "src/projections.ts"],
    format: ["esm"],
    target: "es2022",
    dts: true,
    sourcemap: true,
    splitting: true,
    clean: true,
});
