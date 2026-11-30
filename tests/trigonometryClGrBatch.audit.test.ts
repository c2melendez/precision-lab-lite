/** TR324: focused diagnostics, not acceptance of all channels. */
import { describe, it, expect } from "vitest";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { compileNumeric } from "../src/engine/numericFallback";
import { calcDefiniteIntegral } from "../src/engine/stepEngine/calculus";
import { solveAlgebra } from "../src/engine/stepEngine/algebra";
const source = gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/ejercicios_trigonometria.md.gz", import.meta.url))).toString();
function anchor(id: string, literal: string, expected: string) {
  const line = source.split("\n").find(s => s.startsWith("| " + id + " |"));
  expect(line).toContain(literal);
  expect(line).toContain(expected);
}
const poles: Array<[string,string,string,string,number,number]> = [["CL-01","\\int_{0}^{\\pi}\\sec^{2}x\\,dx","diverge","sec(x)^2",0,3.141592653589793],["CL-02","\\int_{0}^{\\pi/2}\\tan x\\,dx","diverge","tan(x)",0,1.5707963267948966],["CL-03","\\int_{-\\pi/2}^{\\pi/2}\\tan x\\,dx","diverge","tan(x)",-1.5707963267948966,1.5707963267948966]];
const equations: Array<[string,string,string,string]> = [["CL-06","\\cos x=\\frac{3}{2}","sin solución real","cos(x)=3/2"],["CL-07","\\sec x=\\frac{1}{2}","sin solución real","sec(x)=1/2"]];
const domains: Array<[string,string,string,string]> = [["CL-08","\\operatorname{arsech}(2)","fuera del dominio real","asech(2)"],["CL-09","\\operatorname{arcoth}\\left(\\frac{1}{2}\\right)","fuera del dominio real","acoth(1/2)"]];
// The frozen source records degree-form answers, but the native numeric API preserves
// inverse-trig results in radians: GRAD converts direct-trig *inputs* only.
const degrees: Array<[string,string,string,string,number,number]> = [["GR-05","\\arcsin\\left(\\frac{1}{2}\\right)","30^{\\circ}","asin(1/2)",30,Math.PI/6],["GR-06","\\arctan(1)","45^{\\circ}","atan(1)",45,Math.PI/4],["GR-07","\\operatorname{arccot}(-1)","135^{\\circ}","arccot(-1)",135,3*Math.PI/4],["GR-09","\\sinh(1)","1.175201194","sinh(1)",1.1752011936438014,1.1752011936438014]];
describe("TR324 CL/GR native diagnostic", () => {
  for (const [id,literal,expected,expr,a,b] of poles) {
    it(id+" divergent integral domain_error, never finite cancellation", () => {
      anchor(id,literal,expected);
      const operand = parseExpression(expr,"RAD").algebrite;
      expect(() => calcDefiniteIntegral(operand,"x",a,b)).toThrow(expect.objectContaining({code:"DOMAIN_ERROR"}));
    });
  }
  for (const [id,literal,expected,expr] of equations) {
    it(id+" no real solutions", () => {
      anchor(id,literal,expected);
      const p = parseExpression(expr,"RAD");
      expect(p.isEquation).toBe(true);
      const result=solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x");
      expect(result.solutionsAlgebrite).toHaveLength(0);
      expect(result.truth).toBe("contradiction");
    });
  }
  for (const [id,literal,expected,expr] of domains) {
    it(id+" real domain_error", () => {
      anchor(id,literal,expected);
      expect(() => evaluate(parseExpression(expr,"RAD").algebrite)).toThrow(expect.objectContaining({code:"DOMAIN_ERROR"}));
    });
  }
  for (const [id,literal,expected,expr,sourceDegrees,apiValue] of degrees) {
    it(id+" degree-source / native numeric-channel contract", () => {
      anchor(id,literal,expected);
      const numeric = compileNumeric(parseExpression(expr,"GRAD").algebrite,"__no_var__")(0);
      expect(Number.isFinite(numeric)).toBe(true);
      expect(numeric).toBeCloseTo(apiValue,9);
      if (id !== "GR-09") {
        expect(apiValue).toBeCloseTo(sourceDegrees * Math.PI / 180, 12);
        expect(compileNumeric(parseExpression(expr,"RAD").algebrite,"__no_var__")(0)).toBeCloseTo(apiValue,9);
      } else {
        expect(compileNumeric(parseExpression(expr,"RAD").algebrite,"__no_var__")(0)).toBeCloseTo(apiValue,9);
      }
    });
  }
});

// Positive/negative controls: no principal-value cancellation; no blanket rejection.
it("CL-01 reciprocal cosine power pole controls", () => {
  const sec2=parseExpression("sec(x)^2","RAD").algebrite;
  expect(() => calcDefiniteIntegral(sec2,"x",Math.PI,0)).toThrow(expect.objectContaining({code:"DOMAIN_ERROR"}));
  expect(() => calcDefiniteIntegral(sec2,"x",0,Math.PI/2)).toThrow(expect.objectContaining({code:"DOMAIN_ERROR"}));
  const finite=calcDefiniteIntegral(sec2,"x",0,Math.PI/4);
  expect(Number(finite.resultLatex)).toBeCloseTo(1,6);
});

it("real reciprocal range: reversed equality and negative constant", () => {
  for (const expr of ["1/2=sec(x)", "sec(x)=-1/2", "csc(x)=0"]) {
    const p = parseExpression(expr, "RAD");
    expect(p.isEquation).toBe(true);
    const result = solveAlgebra(p.leftAlgebrite, p.rightAlgebrite, "x");
    expect(result.truth).toBe("contradiction");
    expect(result.solutionsAlgebrite).toHaveLength(0);
  }
});
