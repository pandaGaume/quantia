# Maintaining API documentation

The source of truth is the TypeScript API comment next to each declaration. Comments use TSDoc-compatible JSDoc blocks so editor tooltips, TypeScript declaration files and TypeDoc can present the same contract.

## Generate documentation

Run npm ci, then npm run docs. Open docs/api/index.html for the generated HTML reference. Run npm run docs:json to emit docs/api.json for downstream tooling. Generated output is ignored by Git; sources, guides and configuration are versioned.

npm run docs:examples executes the checked-in examples against the built package. Run npm run build first when invoking that command alone.

npm run check includes example execution and TypeDoc generation. Missing public documentation, unresolved links and other TypeDoc warnings fail the check. TypeDoc reads the actual public entry points, including the optional projections entry. Internal implementation classes and private members are omitted.

## Comment conventions

- Start with a short description of what the declaration means to its caller.
- Use @remarks for unit conventions, mutation, approximation, missing metadata and other non-obvious behaviour.
- Use @param name - description for each input. Explain its unit and whether it is copied, mutated or optional.
- Use @typeParam for generic contracts and @returns for results, including undefined and boolean failure semantics.
- Use @throws for each meaningful exception category. Do not claim a method throws if it catches the error and returns false.
- Use @example with a fenced TypeScript block for representative calls. Use explicit units in examples.
- Use @link only when the declaration can be resolved by the documentation engine. Prefer prose over dangling references to external application types.
- Describe the implemented behaviour, including limitations. Do not turn a proposed feature or an inherited comment into a guarantee.
- Keep implementation comments for why a conversion formula or registry choice exists. Do not narrate assignments that are already obvious from the code.

The guides explain cross-cutting workflows; the catalogue lists unit keys and reference factors; the API reference describes individual contracts. Add or update the guide and catalogue when a unit vocabulary or convention changes. Keep source examples in examples/usage.ts so they are typechecked, linted and executable by the documentation verification command.

TypeDoc is the configured reference engine. Standard TSDoc tags are used for portability, but identical output from every other JSDoc engine is not promised. TypeScript types remain in TypeScript syntax instead of being duplicated in comment annotations.

## Validation hooks

Quantity provides generic validateValue and assertArithmetic hooks. Concrete quantity classes own domain restrictions. The generic class must not depend on Temperature or another physical specialization. Document constructor-time hook execution so future subclasses do not read fields before initialization.

## Reference

The strict validation configuration follows the official [TypeDoc validation options](https://typedoc.org/documents/Options.Validation.html). The generated JSON model is TypeDoc's interchange format, not a promise of a stable Quantia runtime API.
