module.exports = {
 root: true, env: { es2022: true, node: true }, parser: "@typescript-eslint/parser",
 parserOptions: { ecmaVersion: "latest", sourceType: "module", project: "./tsconfig.json" },
 plugins: ["@typescript-eslint"],
 extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended", "prettier"],
 rules: { "@typescript-eslint/consistent-type-imports": "error" },
};
