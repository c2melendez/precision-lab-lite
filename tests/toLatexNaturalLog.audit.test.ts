import { describe, expect, it } from "vitest";
import { evaluate, toDecimalApprox, toLatex } from "../src/engine/algebriteClient";

import { parseExpression } from "../src/engine/parsing";

describe("natural logarithm LaTeX reentry", () => {
  it("prints the exact inverse-hyperbolic logarithm with a LaTeX operator", () => {
    const latex = toLatex("ln(1+sqrt(2))");
    expect(latex).toContain("\\ln");
    expect(latex).not.toContain("\\\\ln");
    expect(latex).not.toMatch(/^ln/);
  });
});


describe("LER EV-L-11 numeric coefficient and natural-log reentry", () => {
  it.each([2, 50, 128])("keeps %i times ln(10) distinct from a base-ten logarithm", coefficient => {
    const raw = evaluate(parseExpression("\\ln(10^{" + coefficient + "})", "RAD").algebrite);
    const latex = toLatex(raw);
    expect(latex).toContain("\\ln");
    expect(latex).not.toContain("log(");
    const reentered = evaluate(parseExpression(latex, "RAD").algebrite);
    const numeric = Number(toDecimalApprox(reentered));
    expect(Number.isFinite(numeric)).toBe(true);
    expect(Math.abs(numeric - coefficient * Math.LN10)).toBeLessThanOrEqual(1e-6);
  });
  it("keeps the declared public base-ten syntax distinct", () => {
    const common = evaluate(parseExpression("\\log(10)", "RAD").algebrite);
    expect(common.trim()).toBe("1");
  });
});
