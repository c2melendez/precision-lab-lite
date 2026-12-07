import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcIndefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const ln=Math.log,e=Math.exp,sqrt=Math.sqrt,atan=Math.atan,asin=Math.asin,asinh=Math.asinh;
type Row=[string,string,string,(x:number)=>number,number[][]];
// The independent oracle is an analytic primitive transcribed from the frozen
// answer, evaluated with Math rather than the product CAS. Compare differences
// on each connected real component: arbitrary integration constants cancel.
// Numerical witnesses are diagnostic, not a proof of symbolic identity.
const positive=[[0.25,0.7,2,4]],all=[[-2,-0.5,0.5,2]],unit=[[-0.8,-0.25,0.25,0.7]];
const rows:Row[]=[
 ["IT-L-01","\\int\\ln x\\,dx","x\\ln x-x+C",x=>x*ln(x)-x,positive],
 ["IT-L-02","\\int\\frac{dx}{x}","\\ln\\lvert x\\rvert+C",x=>ln(Math.abs(x)),[[-4,-2,-0.5],...positive]],
 ["IT-L-03","\\int(\\ln x)^{2}\\,dx","x(\\ln x)^{2}-2x\\ln x+2x+C",x=>x*ln(x)**2-2*x*ln(x)+2*x,positive],
 ["IT-L-04","\\int x\\ln x\\,dx","\\frac{x^{2}}{2}\\ln x-\\frac{x^{2}}{4}+C",x=>x*x*ln(x)/2-x*x/4,positive],
 ["IT-L-05","\\int x^{2}\\ln x\\,dx","\\frac{x^{3}}{3}\\ln x-\\frac{x^{3}}{9}+C",x=>x**3*ln(x)/3-x**3/9,positive],
 ["IT-L-06","\\int\\frac{\\ln x}{x}\\,dx","\\frac{1}{2}(\\ln x)^{2}+C",x=>ln(x)**2/2,positive],
 ["IT-L-07","\\int\\frac{dx}{x\\ln x}","\\ln\\lvert\\ln x\\rvert+C",x=>ln(Math.abs(ln(x))),[[0.1,0.3,0.8],[1.2,2,4]]],
 ["IT-L-08","\\int\\frac{\\ln x}{x^{2}}\\,dx","-\\frac{\\ln x+1}{x}+C",x=>-(ln(x)+1)/x,positive],
 ["IT-L-09","\\int\\log_{2}x\\,dx","\\frac{x(\\ln x-1)}{\\ln 2}+C",x=>x*(ln(x)-1)/ln(2),positive],
 ["IT-L-10","\\int\\ln\\left(x^{2}+1\\right)dx","x\\ln\\left(x^{2}+1\\right)-2x+2\\arctan x+C",x=>x*ln(x*x+1)-2*x+2*atan(x),all],
 ["IT-L-12","\\int\\frac{dx}{x(1+\\ln x)}","\\ln\\lvert 1+\\ln x\\rvert+C",x=>ln(Math.abs(1+ln(x))),[[0.05,0.15,0.3],[0.5,1,3]]],
 ["IT-E-01","\\int e^{x}\\,dx","e^{x}+C",x=>e(x),all],
 ["IT-E-03","\\int e^{2x+1}\\,dx","\\frac{e^{2x+1}}{2}+C",x=>e(2*x+1)/2,all],
 ["IT-E-04","\\int xe^{x}\\,dx","(x-1)e^{x}+C",x=>(x-1)*e(x),all],
 ["IT-E-05","\\int x^{2}e^{x}\\,dx","\\left(x^{2}-2x+2\\right)e^{x}+C",x=>(x*x-2*x+2)*e(x),all],
 ["IT-E-06","\\int x^{3}e^{-x}\\,dx","-e^{-x}\\left(x^{3}+3x^{2}+6x+6\\right)+C",x=>-e(-x)*(x**3+3*x*x+6*x+6),all],
 ["IT-E-07","\\int xe^{x^{2}}\\,dx","\\frac{e^{x^{2}}}{2}+C",x=>e(x*x)/2,all],
 ["IT-E-08","\\int\\frac{e^{x}}{1+e^{x}}\\,dx","\\ln\\left(1+e^{x}\\right)+C",x=>ln(1+e(x)),all],
 ["IT-E-09","\\int\\frac{dx}{1+e^{x}}","x-\\ln\\left(1+e^{x}\\right)+C",x=>x-ln(1+e(x)),all],
 ["IT-E-10","\\int\\frac{dx}{e^{x}+e^{-x}}","\\arctan\\left(e^{x}\\right)+C",x=>atan(e(x)),all],
 ["IT-E-11","\\int\\frac{e^{2x}}{e^{x}+1}\\,dx","e^{x}-\\ln\\left(e^{x}+1\\right)+C",x=>e(x)-ln(e(x)+1),all],
 ["IT-E-12","\\int\\frac{e^{x}}{\\sqrt{e^{x}-1}}\\,dx","2\\sqrt{e^{x}-1}+C",x=>2*sqrt(e(x)-1),positive],
 ["IT-E-13","\\int e^{e^{x}}e^{x}\\,dx","e^{e^{x}}+C",x=>e(e(x)),[[-1,0,0.5,1]]],
 ["IT-E-14","\\int e^{\\sqrt{x}}\\,dx","2\\left(\\sqrt{x}-1\\right)e^{\\sqrt{x}}+C",x=>2*(sqrt(x)-1)*e(sqrt(x)),positive],
 ["IT-R-01","\\int\\sqrt{x}\\,dx","\\frac{2}{3}x^{3/2}+C",x=>2*x**1.5/3,positive],
 ["IT-R-02","\\int\\frac{dx}{\\sqrt{x}}","2\\sqrt{x}+C",x=>2*sqrt(x),positive],
 ["IT-R-03","\\int\\sqrt[3]{x}\\,dx","\\frac{3}{4}x^{4/3}+C",x=>3*Math.cbrt(x)**4/4,[[-8,-2,-0.25],...positive]],
 ["IT-R-04","\\int x\\sqrt{x+1}\\,dx","\\frac{2}{5}(x+1)^{5/2}-\\frac{2}{3}(x+1)^{3/2}+C",x=>2*(x+1)**2.5/5-2*(x+1)**1.5/3,[[-0.75,-0.25,1,3]]],
 ["IT-R-05","\\int\\frac{x}{\\sqrt{x+1}}\\,dx","\\frac{2}{3}(x+1)^{3/2}-2\\sqrt{x+1}+C",x=>2*(x+1)**1.5/3-2*sqrt(x+1),[[-0.75,-0.25,1,3]]],
 ["IT-R-06","\\int\\frac{dx}{\\sqrt{x}+1}","2\\sqrt{x}-2\\ln\\left(\\sqrt{x}+1\\right)+C",x=>2*sqrt(x)-2*ln(sqrt(x)+1),positive],
 ["IT-R-07","\\int\\frac{dx}{\\sqrt{x}\\,(1+x)}","2\\arctan\\sqrt{x}+C",x=>2*atan(sqrt(x)),positive],
 ["IT-R-08","\\int\\frac{dx}{x+\\sqrt{x}}","2\\ln\\left(\\sqrt{x}+1\\right)+C",x=>2*ln(sqrt(x)+1),positive],
 ["IT-R-09","\\int\\frac{x}{\\sqrt{x^{2}+1}}\\,dx","\\sqrt{x^{2}+1}+C",x=>sqrt(x*x+1),all],
 ["IT-R-10","\\int\\sqrt{1-x^{2}}\\,dx","\\frac{1}{2}\\left(x\\sqrt{1-x^{2}}+\\arcsin x\\right)+C",x=>(x*sqrt(1-x*x)+asin(x))/2,unit],
 ["IT-R-11","\\int\\sqrt{x^{2}+1}\\,dx","\\frac{1}{2}\\left(x\\sqrt{x^{2}+1}+\\operatorname{arsinh}x\\right)+C",x=>(x*sqrt(x*x+1)+asinh(x))/2,all],
 ["IT-R-13","\\int\\frac{dx}{\\sqrt{x^{2}-2x+5}}","\\operatorname{arsinh}\\frac{x-1}{2}+C",x=>asinh((x-1)/2),all],
 ["IT-R-14","\\int\\frac{dx}{\\sqrt{-x^{2}+2x+3}}","\\arcsin\\frac{x-1}{2}+C",x=>asin((x-1)/2),[[-0.7,0,1,2.7]]],
 ["IT-R-15","\\int\\sqrt{\\frac{1-x}{1+x}}\\,dx","\\arcsin x+\\sqrt{1-x^{2}}+C",x=>asin(x)+sqrt(1-x*x),unit],
];
describe("LER integral families original literal and independent primitive differences",()=>{
  for(const [id,literal,expected,oracle,components] of rows)it(id+": real component primitive difference",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const row=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(row).toHaveLength(1);
    expect(row[0].split("\x60")[1]).toBe(literal);
    expect(row[0].split("\x60")[3]).toBe(expected);
    const parsed=parseExpression(literal,"RAD").algebrite;
    const call=parseCalculusOperator(parsed);
    expect(call?.name).toBe("integral");
    if(!call)throw Error("Integral literal not recognized");
    expect(call.args[1]).toBe("x");
    const result=calcIndefiniteIntegral(call.args[0],"x");
    expect(result.confidence).toBe("SYMBOLIC");
    expect(result.resultLatex).toMatch(/\+\s*C\s*$/);
    const primitive=result.resultLatex.replace(/\+\s*C\s*$/,"").trim();
    const native=parseExpression(primitive,"RAD").algebrite.replace(/\blog\(/g,"ln(");
    const actual=compileNumeric(native,"x");
    for(const points of components){
      const ref=actual(points[0]);expect(Number.isFinite(ref),primitive).toBe(true);
      for(const point of points.slice(1)){
        const observed=actual(point)-ref,wanted=oracle(point)-oracle(points[0]);
        expect(Number.isFinite(observed),primitive).toBe(true);
        expect(Math.abs(observed-wanted),JSON.stringify({id,point,primitive,native,observed,wanted})).toBeLessThanOrEqual(1e-7*Math.max(1,Math.abs(wanted)));
      }
    }
  });
});

// Four remaining source rows: preserve every printed condition in the anchor;
// use the mathematical body separately where the engine takes no assumption
// argument. Parameter values are in the domain of the source's primitive.
function sourcePrimitive(id:string,literal:string,expected:string,body:string,params:Record<string,number>,oracle:(x:number)=>number,points:number[]){
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const row=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(row).toHaveLength(1);
  expect(row[0].split("\x60")[1]).toBe(literal);
  expect(row[0].split("\x60")[3]).toBe(expected);
  const parsed=parseExpression(body,"RAD").algebrite;
  const call=parseCalculusOperator(parsed);
  expect(call?.name).toBe("integral");
  if(!call)throw Error("Integral literal not recognized");
  expect(call.args[1]).toBe("x");
  const result=calcIndefiniteIntegral(call.args[0],"x");
  expect(result.confidence).toBe("SYMBOLIC");
  expect(result.resultLatex).toMatch(/\+\s*C\s*$/);
  let native=parseExpression(result.resultLatex.replace(/\+\s*C\s*$/,"").trim(),"RAD").algebrite.replace(/\blog\(/g,"ln(");
  for(const [parameter,value] of Object.entries(params)){
    expect(native).toMatch(new RegExp("\\b"+parameter+"\\b"));
    native=native.replace(new RegExp("\\b"+parameter+"\\b","g"),"("+value+")");
  }
  const actual=compileNumeric(native,"x");
  const start=actual(points[0]);
  expect(Number.isFinite(start),native).toBe(true);
  for(const x of points.slice(1)){
    const observed=actual(x)-start,wanted=oracle(x)-oracle(points[0]);
    expect(Number.isFinite(observed),native).toBe(true);
    expect(Math.abs(observed-wanted),JSON.stringify({id,params,x,native,observed,wanted})).toBeLessThanOrEqual(1e-7*Math.max(1,Math.abs(wanted)));
  }
}
describe("LER conditional and parameterized integral diagnostics",()=>{
  it("IT-L-11: exponent parameter n excluding -1",()=>{
    const body="\\int x^{n}\\ln x\\,dx";
    for(const n of [-3,0,0.5,2,4]){
      sourcePrimitive("IT-L-11",body+",\\ n\\neq-1","\\frac{x^{n+1}}{n+1}\\left(\\ln x-\\frac{1}{n+1}\\right)+C",body,{n},x=>x**(n+1)/(n+1)*(ln(x)-1/(n+1)),positive[0]);
    }
  });
  it("IT-E-02: positive base a distinct from 1",()=>{
    const body="\\int a^{x}\\,dx";
    for(const a of [0.5,2,5]){
      sourcePrimitive("IT-E-02",body,"\\frac{a^{x}}{\\ln a}+C",body,{a},x=>a**x/ln(a),all[0]);
    }
  });
  it("IT-E-15: exponential sine with real parameters not simultaneously zero",()=>{
    const body="\\int e^{ax}\\sin(bx)\\,dx";
    for(const [a,b] of [[1,2],[-2,1],[0,3],[2,0],[0.5,-1.5]]){
      sourcePrimitive("IT-E-15",body,"\\frac{e^{ax}\\left(a\\sin bx-b\\cos bx\\right)}{a^{2}+b^{2}}+C",body,{a,b},x=>e(a*x)*(a*Math.sin(b*x)-b*Math.cos(b*x))/(a*a+b*b),all[0]);
    }
  });
  it("IT-R-12: positive real component x greater than 1",()=>{
    const body="\\int\\sqrt{x^{2}-1}\\,dx";
    sourcePrimitive("IT-R-12",body+",\\ x>1","\\frac{1}{2}\\left(x\\sqrt{x^{2}-1}-\\operatorname{arcosh}x\\right)+C",body,{},x=>(x*sqrt(x*x-1)-Math.acosh(x))/2,[1.1,1.5,2,4]);
  });
});

it("parameter families preserve conditions and renamed variables without changing generic powers",()=>{
  const primitive=calcIndefiniteIntegral("log(t)*t^m","t");
  expect(primitive.steps.at(-1)?.explanation).toContain("m real distinto de -1");
  const expression=parseExpression(primitive.resultLatex.replace(/\+\s*C\s*$/,""),"RAD").algebrite.replace(/\blog\(/g,"ln(").replace(/\bm\b/g,"(2)");
  const actual=compileNumeric(expression,"t");
  const expected=(t:number)=>t**3/3*(Math.log(t)-1/3);
  for(const t of [0.25,1.5,3])expect(Math.abs(actual(t)-expected(t))).toBeLessThanOrEqual(1e-7*Math.max(1,Math.abs(expected(t))));
  const wave=calcIndefiniteIntegral("sin(t*q)*exp(t*p)","t");
  expect(wave.steps.at(-1)?.explanation).toContain("p²+q²>0");
  const waveSource=parseExpression(wave.resultLatex.replace(/\+\s*C\s*$/,""),"RAD").algebrite.replace(/\blog\(/g,"ln(").replace(/\bp\b/g,"(2)").replace(/\bq\b/g,"(-1)");
  const value=compileNumeric(waveSource,"t");
  for(const t of [-1,0,1])expect(Math.abs(value(t)-Math.exp(2*t)*(2*Math.sin(-t)+Math.cos(-t))/5)).toBeLessThanOrEqual(1e-7);
});

