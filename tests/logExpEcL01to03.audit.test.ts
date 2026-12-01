import { describe, expect, it } from "vitest";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { solveAlgebra } from "../src/engine/stepEngine/algebra";
import { solveAffineLogEquation } from "../src/engine/stepEngine/affineLogEquation";

const source = gunzipSync(readFileSync(join(process.cwd(), "qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz"))).toString("utf8");

describe("LER affine logarithmic equations", () => {
  const cases = [
    { id: "EC-L-01", input: "\\ln x=2", expected: "exp(2)", reference: Math.exp(2), residual: (x: number) => Math.log(x)-2, argument: (x: number) => x },
    { id: "EC-L-02", input: "\\log_{2}x=5", expected: "32", reference: 32, residual: (x: number) => Math.log2(x)-5, argument: (x: number) => x },
    { id: "EC-L-03", input: "\\log_{3}(x-1)=2", expected: "10", reference: 10, residual: (x: number) => Math.log(x-1)/Math.log(3)-2, argument: (x: number) => x-1 },
  ];
  for (const c of cases) {
    it(c.id + ": native solver, exact unique root and independent real-domain residual", () => {
      const row = source.split("\n").find(line => line.includes("| " + c.id + " |"));
      expect(row).toContain(c.input);
      const parsed = parseExpression(c.input, "RAD");
      expect(parsed.isEquation).toBe(true);
      expect(parsed.freeVariables).toEqual(["x"]);
      const result = solveAlgebra(parsed.leftAlgebrite, parsed.rightAlgebrite, "x");
      expect(result.truth).toBeUndefined();
      expect(result.solutionsAlgebrite).toHaveLength(1);
      const root = result.solutionsAlgebrite[0];
      expect(evaluate("simplify((" + root + ")-(" + c.expected + "))").trim()).toBe("0");
      const x = Number(evaluate("float(" + root + ")").trim().replace(/\.\.\.$/, ""));
      expect(Number.isFinite(x)).toBe(true);
      expect(c.argument(x)).toBeGreaterThan(0);
      expect(Math.abs(x-c.reference)).toBeLessThan(1e-5);
      expect(Math.abs(c.residual(x))).toBeLessThan(1e-5);
      expect(result.steps.some(step => step.id === "log-domain")).toBe(true);
    });
  }
  it("inverse operation also handles reversed sides and negative exponents", () => {
    const result = solveAffineLogEquation("-2", "(log(x+3)/log(2))", "x");
    expect(result?.solutionsAlgebrite).toEqual(["-11/4"]);
    const natural = solveAffineLogEquation("ln(x)", "2", "x");
    expect(natural?.solutionsAlgebrite).toHaveLength(1);
    expect(evaluate("simplify((" + natural?.solutionsAlgebrite[0] + ")-exp(2))").trim()).toBe("0");
  });
  it("does not intercept invalid bases, symbolic exponents, nested or composite arguments", () => {
    for (const [left, right] of [
      ["(log(x)/log(1))", "2"], ["(log(x)/log(-2))", "2"],
      ["log(x)", "y"], ["log(x)+log(x-1)", "2"],
      ["log(x^2)", "2"], ["log(x)/log(x+1)", "2"],
      ["log(x)", "99"], ["log(y)", "2"],
    ]) expect(solveAffineLogEquation(left, right, "x")).toBeNull();
  });
});
