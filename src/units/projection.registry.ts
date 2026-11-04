/**
 * Where projections are registered and looked up.
 *
 * A flat map keyed by id, deliberately. The registry's job is to make the
 * extension point real rather than intended: a projection written outside
 * this directory, in a plugin or an application, registers here and is
 * resolved by every consumer without a single edit to the core.
 */
import { resolveQuantityKind, resolveUnit, type IUnitTag, type Unit } from "../math.units";
import type { IUnitProjection } from "./projection.interfaces";

const REGISTRY = new Map<string, IUnitProjection<unknown>>();

/**
 * Register an external projection in this module-instance registry.
 *
 * @typeParam T - Output record produced by the projection.
 * @param projection - Projection whose id selects the registry slot.
 * @remarks
 * Registration is explicit. Registering the same id replaces the previous entry. All consumers of the same module
 * instance share this map; it is not a per-request registry. Importing Quantia registers nothing.
 * @example
 * ```ts
 * registerUnitProjection(qudtProjection);
 * ```
 */
export function registerUnitProjection<T>(projection: IUnitProjection<T>): void {
    REGISTRY.set(projection.id, projection as IUnitProjection<unknown>);
}

/**
 * Look up a registered projection by identifier.
 *
 * @typeParam T - Expected output shape, selected by the caller and not validated at runtime.
 * @param id - Identifier supplied when the projection was registered.
 * @returns Projection, or undefined when unregistered.
 */
export function getUnitProjection<T>(id: string): IUnitProjection<T> | undefined {
    return REGISTRY.get(id) as IUnitProjection<T> | undefined;
}

/**
 * List the explicitly registered projection identifiers.
 *
 * @returns A fresh array. An empty array is normal before registration.
 */
export function unitProjectionIds(): ReadonlyArray<string> {
    return [...REGISTRY.keys()];
}

/**
 * Project a serializable unit tag into an external metadata format.
 *
 * @typeParam T - Expected output shape, selected by the caller.
 * @param tag - Registered quantity name and unit-table key.
 * @param projectionId - Identifier of an explicitly registered projection.
 * @returns Projected metadata, or undefined if the tag, projection, quantity kind or target mapping is unavailable.
 * @remarks
 * Undefined means that no supported mapping was found. No approximate identifier is invented. The generic parameter is
 * a compile-time assertion by the caller, not runtime schema validation.
 * @example
 * ```ts
 * registerUnitProjection(qudtProjection);
 * const result = projectUnit<IQudtProjection>({ quantity: "Length", unit: "m" }, "qudt");
 * ```
 */
export function projectUnit<T>(tag: IUnitTag, projectionId: string): T | undefined {
    const projection = getUnitProjection<T>(projectionId);
    if (!projection) return undefined;
    const unit: Unit | undefined = resolveUnit(tag);
    if (!unit) return undefined;
    const kind = resolveQuantityKind(tag.quantity);
    return kind ? projection.project(unit, kind) : undefined;
}
