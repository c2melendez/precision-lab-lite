import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDerivative} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
function anchor(id:string,literal:string,expected:string){
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const rows=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(rows).toHaveLength(1);
  expect(rows[0].split("\x60")[1]).toBe(literal);
  expect(rows[0].split("\x60")[3]).toBe(expected);
}
function native(latex:string){
  return parseExpression(latex,"RAD").algebrite.replace(/\blog\(/g,"ln(");
}
function derivative(literal:string){
  const call=parseCalculusOperator(parseExpression(literal,"RAD").algebrite);
  expect(call?.name).toMatch(/^(d|derivative)$/);
  if(!call)throw Error("Derivative literal not recognized");
  expect(call.args[1]).toBe("x");
  expect(Number(call.args[2]??1)).toBe(1);
  const result=calcDerivative(call.args[0],"x",1);
  expect(result.confidence).toBe("SYMBOLIC");
  return native(result.resultLatex);
}
function compare(actual:number,wanted:number){
  expect(Number.isFinite(actual)).toBe(true);
  expect(Math.abs(actual-wanted)).toBeLessThanOrEqual(1e-8*Math.max(1,Math.abs(wanted)));
}
describe("LER residual derivative source-backed diagnostic",()=>{
  it("DV-L-02: parameterized logarithm derivative",()=>{
    const literal="\\frac{d}{dx}\\log_{a}x";
    anchor("DV-L-02",literal,"\\frac{1}{x\\ln a}");
    const symbolic=derivative(literal);
    expect(symbolic).toMatch(/\ba\b/);
    for(const a of [0.5,2,5]){
      const actual=compileNumeric(symbolic.replace(/\ba\b/g,"("+a+")"),"x");
      for(const x of [0.25,1,3])compare(actual(x),1/(x*Math.log(a)));
    }
  });
  it("DV-E-02: parameterized exponential derivative",()=>{
    const literal="\\frac{d}{dx}a^{x}";
    anchor("DV-E-02",literal,"a^{x}\\ln a");
    const symbolic=derivative(literal);
    expect(symbolic).toMatch(/\ba\b/);
    for(const a of [0.5,2,5]){
      const actual=compileNumeric(symbolic.replace(/\ba\b/g,"("+a+")"),"x");
      for(const x of [-2,0,1.5])compare(actual(x),a**x*Math.log(a));
    }
  });
  it("DV-R-02: cube-root derivative on both real components",()=>{
    const literal="\\frac{d}{dx}\\sqrt[3]{x}";
    anchor("DV-R-02",literal,"\\frac{1}{3x^{2/3}}");
    const actual=compileNumeric(derivative(literal),"x");
    for(const x of [-8,-1,0.125,1,8])compare(actual(x),1/(3*Math.cbrt(x)**2));
  });
  it("DV-R-06: squared cube-root derivative on both real components",()=>{
    const literal="\\frac{d}{dx}\\sqrt[3]{x^{2}}";
    anchor("DV-R-06",literal,"\\frac{2}{3\\sqrt[3]{x}}");
    const actual=compileNumeric(derivative(literal),"x");
    for(const x of [-8,-1,0.125,1,8])compare(actual(x),2/(3*Math.cbrt(x)));
  });
  it("DV-M-08: derivative at a real point (normalized engine channel)",()=>{
    anchor("DV-M-08","\\left.\\frac{d}{dx}x^{x}\\right\\rvert_{x=1}","1");
    const result=calcDerivative(parseExpression("x^x","RAD").algebrite,"x",1,"1");
    expect(result.confidence).toBe("SYMBOLIC");
    compare(compileNumeric(native(result.resultLatex),"x")(0),1);
    for(const point of ["0.5","2","3"]){
      const x=Number(point);
      const control=calcDerivative(parseExpression("x^x","RAD").algebrite,"x",1,point);
      compare(compileNumeric(native(control.resultLatex),"x")(0),x**x*(Math.log(x)+1));
    }
  });
  it("DV-T-13: derivative at a real point (normalized engine channel)",()=>{
    anchor("DV-T-13","\\left.\\frac{d}{dx}\\left(e^{x}\\sin x\\right)\\right\\rvert_{x=0}","1");
    for(const point of ["-1","0","2"]){
      const x=Number(point);
      const result=calcDerivative(parseExpression("e^x*sin(x)","RAD").algebrite,"x",1,point);
      expect(result.confidence).toBe("SYMBOLIC");
      compare(compileNumeric(native(result.resultLatex),"x")(0),Math.exp(x)*(Math.sin(x)+Math.cos(x)));
    }
  });
});

it("finite decimal derivative points retain exact reentrant mathematical values",()=>{
  for(const [point,x] of [["0.50",0.5],["-0.50",-0.5],["2.125",2.125],["-0.000",0],["+1.25",1.25]] as const){
    const result=calcDerivative(parseExpression("x^3","RAD").algebrite,"x",1,point);
    expect(result.confidence).toBe("SYMBOLIC");
    expect(result.resultLatex).not.toContain("...");
    compare(compileNumeric(native(result.resultLatex),"x")(0),3*x*x);
  }
});

