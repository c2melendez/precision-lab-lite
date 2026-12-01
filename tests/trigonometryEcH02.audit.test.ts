import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { solveAlgebra } from "../src/engine/stepEngine/algebra";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_GZ = join(ROOT, "qa/certification/legacy_sources/ejercicios_trigonometria.md.gz");

describe("Trigonometry EC-H-02: cosh(x)=1 over the reals", () => {
  it("anchors the exact equation and root in the frozen three-column matrix", () => {
    const source = gunzipSync(readFileSync(SOURCE_GZ)).toString("utf8");
    const row = source.split(/\r?\n/).find((line) => /\|\s*EC-H-02\s*\|/.test(line));
    expect(row).toBeDefined();
    expect(row).toContain("\\cosh x=1");
    expect(row).toContain(String.fromCharCode(96) + "x=0" + String.fromCharCode(96));
  });

  it("EC-H-02: returns exactly the real root x=0 through the algebra equation solver", () => {
    const parsed = parseExpression("cosh(x)=1", "RAD");
    expect(parsed.isEquation).toBe(true);
    expect(parsed.freeVariables).toEqual(["x"]);

    const result = solveAlgebra(parsed.leftAlgebrite, parsed.rightAlgebrite, "x");
    expect(result.solutionsAlgebrite).toHaveLength(1);

    const root = result.solutionsAlgebrite[0];
    expect(evaluate("simplify(" + root + ")").replace(/\s+/g, "")).toBe("0");
    expect(evaluate("simplify(cosh(" + root + ")-1)").replace(/\s+/g, "")).toBe("0");
    const numericRoot = Number(evaluate("float(" + root + ")").trim().replace(/\.\.\.$/, ""));
    expect(Number.isFinite(numericRoot)).toBe(true);
    expect(Math.abs(Math.cosh(numericRoot) - 1)).toBeLessThan(1e-12);
  });
});
