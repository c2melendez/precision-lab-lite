import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcIndefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const {log:ln,exp:e,sqrt,atan,asin,sin,cos,acosh,abs}=Math;
const positive=[[0.25,0.7,2,4]],all=[[-2,-0.5,0.5,2]],unit=[[-0.8,-0.25,0.25,0.7]];
type Row=[string,string,string,(x:number)=>number,number[][],string?];
// The source expressions are anchored exactly. Independent primitives are
// evaluated on each connected real component; additive constants cancel.
const rows:Row[]=[
 ["IT-M-01","\\int\\sqrt{x}\\,\\ln x\\,dx","\\frac{2}{3}x^{3/2}\\ln x-\\frac{4}{9}x^{3/2}+C",x=>2*x**1.5*ln(x)/3-4*x**1.5/9,positive],
 ["IT-M-02","\\int\\frac{\\ln x}{\\sqrt{x}}\\,dx","2\\sqrt{x}\\ln x-4\\sqrt{x}+C",x=>2*sqrt(x)*ln(x)-4*sqrt(x),positive],
 ["IT-M-03","\\int\\ln\\left(\\sqrt{x}+1\\right)dx","\\left(x-1\\right)\\ln\\left(\\sqrt{x}+1\\right)-\\frac{x}{2}+\\sqrt{x}+C",x=>(x-1)*ln(sqrt(x)+1)-x/2+sqrt(x),positive],
 ["IT-M-04","\\int\\frac{x}{x^{2}+1}\\,dx","\\frac{1}{2}\\ln\\left(x^{2}+1\\right)+C",x=>ln(x*x+1)/2,all],
 ["IT-M-05","\\int\\frac{x^{3}}{x^{2}+1}\\,dx","\\frac{x^{2}}{2}-\\frac{1}{2}\\ln\\left(x^{2}+1\\right)+C",x=>x*x/2-ln(x*x+1)/2,all],
 ["IT-M-06","\\int\\frac{dx}{x^{2}-1}","\\frac{1}{2}\\ln\\left\\lvert\\frac{x-1}{x+1}\\right\\rvert+C",x=>ln(abs((x-1)/(x+1)))/2,[[-4,-2,-1.2],unit[0],[1.2,2,4]]],
 ["IT-M-07","\\int\\frac{dx}{x\\left(x^{2}+1\\right)}","\\ln\\lvert x\\rvert-\\frac{1}{2}\\ln\\left(x^{2}+1\\right)+C",x=>ln(abs(x))-ln(x*x+1)/2,[[-4,-2,-0.25],...positive]],
 ["IT-M-08","\\int\\frac{2x+3}{x^{2}+2x+5}\\,dx","\\ln\\left(x^{2}+2x+5\\right)+\\frac{1}{2}\\arctan\\frac{x+1}{2}+C",x=>ln(x*x+2*x+5)+atan((x+1)/2)/2,all],
 ["IT-M-09","\\int\\frac{x^{2}+1}{x^{4}+1}\\,dx","\\frac{1}{\\sqrt{2}}\\arctan\\frac{x^{2}-1}{\\sqrt{2}\\,x}+C",x=>atan((x*x-1)/(sqrt(2)*x))/sqrt(2),[[-4,-2,-0.25],...positive]],
 ["IT-M-10","\\int\\frac{dx}{1+\\sqrt{x}}","2\\sqrt{x}-2\\ln\\left(1+\\sqrt{x}\\right)+C",x=>2*sqrt(x)-2*ln(1+sqrt(x)),positive],
 ["IT-T-01","\\int e^{x}\\sin x\\,dx","\\frac{e^{x}(\\sin x-\\cos x)}{2}+C",x=>e(x)*(sin(x)-cos(x))/2,all],
 ["IT-T-02","\\int e^{x}\\cos x\\,dx","\\frac{e^{x}(\\sin x+\\cos x)}{2}+C",x=>e(x)*(sin(x)+cos(x))/2,all],
 ["IT-T-03","\\int\\sin(\\ln x)\\,dx","\\frac{x\\left(\\sin(\\ln x)-\\cos(\\ln x)\\right)}{2}+C",x=>x*(sin(ln(x))-cos(ln(x)))/2,positive],
 ["IT-T-04","\\int\\cos(\\ln x)\\,dx","\\frac{x\\left(\\sin(\\ln x)+\\cos(\\ln x)\\right)}{2}+C",x=>x*(sin(ln(x))+cos(ln(x)))/2,positive],
 ["IT-T-05","\\int\\frac{\\cos\\sqrt{x}}{\\sqrt{x}}\\,dx","2\\sin\\sqrt{x}+C",x=>2*sin(sqrt(x)),positive],
 ["IT-T-06","\\int\\tan x\\,\\ln(\\cos x)\\,dx","-\\frac{1}{2}\\left(\\ln(\\cos x)\\right)^{2}+C",x=>-(ln(cos(x))**2)/2,[unit[0],[5.5,6,6.7]]],
 ["IT-T-07","\\int\\frac{\\sin x}{\\sqrt{1+\\cos x}}\\,dx","-2\\sqrt{1+\\cos x}+C",x=>-2*sqrt(1+cos(x)),[[-2.5,-0.5,0.5,2.5],[3.5,4,5,6]]],
 ["IT-T-08","\\int\\arctan\\sqrt{x}\\,dx","(x+1)\\arctan\\sqrt{x}-\\sqrt{x}+C",x=>(x+1)*atan(sqrt(x))-sqrt(x),positive],
 ["IT-T-09","\\int\\frac{\\cos x}{1+\\sin^{2}x}\\,dx","\\arctan(\\sin x)+C",x=>atan(sin(x)),all],
 ["IT-T-10","\\int\\frac{\\arcsin x}{\\sqrt{1-x^{2}}}\\,dx","\\frac{1}{2}\\arcsin^{2}x+C",x=>asin(x)**2/2,unit],
 ["IT-T-11","\\int e^{x}\\cosh x\\,dx","\\frac{e^{2x}}{4}+\\frac{x}{2}+C",x=>e(2*x)/4+x/2,all],
 ["IT-T-12","\\int\\operatorname{arsech}x\\,dx,\\ 0<x<1","x\\operatorname{arsech}x+\\arcsin x+C",x=>x*acosh(1/x)+asin(x),[[0.1,0.25,0.5,0.9]],"\\int\\operatorname{arsech}x\\,dx"],
];
describe("LER mixed and trigonometric integral native diagnostics",()=>{
  for(const [id,literal,expected,oracle,components,body] of rows)it(id+": real primitive difference",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(found).toHaveLength(1);
    expect(found[0].split("\x60")[1]).toBe(literal);
    expect(found[0].split("\x60")[3]).toBe(expected);
    // IT-M-09 source explicitly notes the discontinuous representation
    // at zero. The oracle uses the two components independently.
    if(id==="IT-M-09")expect(found[0]).toContain("discontinuidad en \x60x=0\x60");
    const call=parseCalculusOperator(parseExpression(body??literal,"RAD").algebrite);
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
      for(const x of points.slice(1)){
        const observed=actual(x)-ref,wanted=oracle(x)-oracle(points[0]);
        expect(Number.isFinite(observed),primitive).toBe(true);
        expect(Math.abs(observed-wanted),JSON.stringify({id,x,primitive,observed,wanted})).toBeLessThanOrEqual(1e-7*Math.max(1,Math.abs(wanted)));
      }
    }
  });
});
