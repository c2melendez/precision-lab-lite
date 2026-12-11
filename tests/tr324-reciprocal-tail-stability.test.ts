import { expect, it } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { calcDefiniteIntegral } from "../src/engine/stepEngine/calculus";

const integrand = parseExpression("sech(x)^2", "RAD").algebrite;

// High-precision values of 2/(1+exp(2x)), independently rounded to binary64.
it.each([
  [360, 4.0644616048485863057333e-313],
  [365, 1.8452627138244227737575e-317],
  [370, 8.3774797600960978789151e-322],
])("preserves a representable positive tail from %s", (point, expected) => {
  const result = calcDefiniteIntegral(integrand, "x", point, Infinity);
  const value = Number(result.resultLatex);
  expect(value).toBeGreaterThan(0);
  expect(value / expected).toBeCloseTo(1, 8);
  expect(result.confidence).toBe("NUMERIC_FALLBACK");
  expect(Number(calcDefiniteIntegral(integrand, "x", Infinity, point).resultLatex)).toBe(-value);
});

it("preserves the exact value at zero and the finite negative start", () => {
  expect(calcDefiniteIntegral(integrand, "x", 0, Infinity)).toMatchObject({
    resultLatex: "1", confidence: "SYMBOLIC",
  });
  const negative = Number(calcDefiniteIntegral(integrand, "x", -2, Infinity).resultLatex);
  expect(negative).toBeCloseTo(1 + Math.tanh(2), 13);
});
