/** TR324: focused diagnostics, not acceptance of all channels. */
import { describe, it, expect } from "vitest";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { compileNumeric } from "../src/engine/numericFallback";
import { degreePresentation } from "../src/engine/degreePresentation";
import { calcDefiniteIntegral, calcLimit, calcDerivative } from "../src/engine/stepEngine/calculus";
import { solveInequality } from "../src/engine/inequality";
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


// Frozen CL cases: independent analytic expectations, not acceptance of UI.
describe("TR324 remaining boundary diagnostics", () => {
  it.each([
    ["CL-04", "\\lim_{x\\to 0}\\sin\\frac{1}{x}", "sin(1/x)", "0", 0],
    ["CL-05", "\\lim_{x\\to\\infty}\\sin x", "sin(x)", "oo", Infinity],
  ] as const)("%s reports nonexistence rather than a finite sample", (id,literal,expr,point,numeric) => {
    anchor(id,literal,"no existe");
    expect(() => calcLimit(expr,"x",point,numeric,"both"))
      .toThrow(expect.objectContaining({message: expect.stringMatching(/no existe/i)}));
  });

  it("oscillation controls: a squeezed sine and sinc still converge", () => {
    expect(Number(calcLimit("sin(x)/x","x","0",0,"both").resultLatex)).toBeCloseTo(1,8);
    // Independent subsequences establish two distinct accumulation values.
    for (const n of [10,100,1000]) {
      const a=2*Math.PI*n+Math.PI/2, b=2*Math.PI*n+3*Math.PI/2;
      expect(Math.sin(a)).toBeCloseTo(1,10);
      expect(Math.sin(b)).toBeCloseTo(-1,10);
      expect(Math.sin(1/(1/a))).toBeCloseTo(1,10);
      expect(Math.sin(1/(1/b))).toBeCloseTo(-1,10);
    }
  });

  it("CL-11 tangent inequality preserves the strict open periodic branch", () => {
    anchor("CL-11","\\tan x>1","las asíntotas quedan excluidas");
    const p=parseExpression("tan(x)>1","RAD");
    expect(p.isInequality).toBe(true);
    const result=solveInequality(p.algebrite,p.inequalityOperator!,"x");
    expect(result.resultText).toBe("pi/4 + k*pi < x < pi/2 + k*pi, k entero");
    for (const k of [0,1]) {
      expect(Math.tan(k*Math.PI+Math.PI/3)).toBeGreaterThan(1);
      expect(Math.tan(k*Math.PI+Math.PI/6)).toBeLessThan(1);
    }
  });

  it("CL-12 cotangent zero has two distinct roots in the source interval", () => {
    anchor("CL-12","\\cot x=0","\\frac{3\\pi}{2}");
    const p=parseExpression("cot(x)=0","RAD");
    expect(p.isEquation).toBe(true);
    const roots=solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x").solutionsAlgebrite;
    // Assert the exact symbolic pair before any approximate check. Algebrite
    // float() prints six decimals; use the native double-precision compiler
    // for numeric substitution without relaxing the original tolerance.
    expect([...roots].sort()).toEqual(["3*pi/2","pi/2"]);
    const numbers=roots.map(root=>compileNumeric(root,"__no_var__")(0)).sort((a,b)=>a-b);
    expect(numbers).toHaveLength(2);
    expect(numbers[0]).toBeCloseTo(Math.PI/2,9);
    expect(numbers[1]).toBeCloseTo(3*Math.PI/2,9);
    for (const value of numbers) {
      expect(Math.abs(Math.sin(value))).toBeCloseTo(1,9);
      expect(Math.cos(value)).toBeCloseTo(0,9);
    }
  });
});


it("CL-04/05 nonexistence holds on either approach without rejecting finite cosine", () => {
  for (const direction of ["left","right"] as const) {
    expect(() => calcLimit("sin(1/x)","x","0",0,direction))
      .toThrow(expect.objectContaining({message: expect.stringMatching(/no existe/i)}));
  }
  expect(() => calcLimit("cos(x)","x","-oo",-Infinity,"both"))
    .toThrow(expect.objectContaining({message: expect.stringMatching(/no existe/i)}));
  expect(Number(calcLimit("cos(x)","x","0",0,"both").resultLatex)).toBeCloseTo(1,8);
});

it("CL-11/12 reversed relations preserve the same mathematical solutions", () => {
  const inequality = parseExpression("1<tan(x)","RAD");
  expect(solveInequality(inequality.algebrite,inequality.inequalityOperator!,"x").resultText)
    .toBe("pi/4 + k*pi < x < pi/2 + k*pi, k entero");
  const equation = parseExpression("0=cot(x)","RAD");
  expect(solveAlgebra(equation.leftAlgebrite,equation.rightAlgebrite,"x").solutionsAlgebrite)
    .toEqual(["pi/2","3*pi/2"]);
});


it("GR-08 degree-mode equation returns the exact two roots in [0,360)", () => {
  anchor("GR-08","\\sin x=\\frac{1}{2}","150^{\\circ}");
  const p = parseExpression("sin(x)=1/2","GRAD");
  expect(p.isEquation).toBe(true);
  const roots = solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x").solutionsAlgebrite;
  const values = roots.map(root=>compileNumeric(root,"__no_var__")(0)).sort((a,b)=>a-b);
  expect(values).toHaveLength(2);
  expect(values[0]).toBeCloseTo(30,9);
  expect(values[1]).toBeCloseTo(150,9);
  for (const value of values) expect(Math.sin(value*Math.PI/180)).toBeCloseTo(0.5,12);
});

it("CL-10 evaluated real arcsec derivative rejects x=1/2", () => {
  anchor("CL-10","\\frac{d}{dx}\\operatorname{arcsec} x","fuera del dominio");
  const expression = parseExpression("arcsec(x)","RAD").algebrite;
  expect(calcDerivative(expression,"x",1,"2").resultLatex).toBeTruthy();
  for (const point of ["1/2","-1/2","1","-1","0"]) {
    expect(() => calcDerivative(expression,"x",1,point))
      .toThrow(expect.objectContaining({code:"DOMAIN_ERROR"}));
  }
  expect(calcDerivative("x^2","x",1,"3").resultLatex).toBe("6");
  expect(calcDerivative(expression,"x",1).confidence).toBe("SYMBOLIC");
});


describe("GR-05..07 degree presentation, distinct from native radians",()=>{
  for (const [id,literal,expected,expr,value] of degrees.filter(row=>row[0]!=="GR-09")) {
    it(id+" displays degrees from the parsed angle",()=>{
      anchor(id,literal,expected);
      const parsed=parseExpression(expr,"GRAD").algebrite;
      expect(degreePresentation(expr,parsed,true)).toBe(value+"°");
      expect(degreePresentation(expr,parsed,false)).toBeUndefined();
      expect(compileNumeric(parsed,"__no_var__")(0)).toBeCloseTo(value*Math.PI/180,12);
    });
  }
  it("does not mark hyperbolic functions, direct trig, sums or undefined angles",()=>{
    for(const expr of ["sinh(1)","sin(30)","asin(1/2)+1","asin(2)","pi/2-arctan(-1)"]){
      expect(degreePresentation(expr,parseExpression(expr,"GRAD").algebrite,true)).toBeUndefined();
    }
  });
});
