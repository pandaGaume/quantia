import { expect, it } from "vitest";
import { unitProjectionIds } from "../src/projections";
it("does not register projections as an import side effect", () => {
    expect(unitProjectionIds()).toEqual([]);
});
