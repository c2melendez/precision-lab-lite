import {describe,expect,it} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {parseExpression} from "../src/engine/parsing";
import {evaluate} from "../src/engine/algebriteClient";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveRealExponentialEquation} from "../src/engine/stepEngine/realExponentialEquation";
const raw=gunzipSync(readFileSync(join(process.cwd(),"qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz")));
const source=raw.toString("utf8");
const rows=[
 ["EC-E-01","e^{x}=5",["log(5)"],[Math.log(5)],(x:number)=>Math.exp(x)-5],
 ["EC-E-02","2^{x}=32",["5"],[5],(x:number)=>2**x-32],
 ["EC-E-03","3^{2x-1}=27",["2"],[2],(x:number)=>3**(2*x-1)-27],
 ["EC-E-04","e^{2x}-5e^{x}+6=0",["log(2)","log(3)"],[Math.log(2),Math.log(3)],(x:number)=>Math.exp(2*x)-5*Math.exp(x)+6],
 ["EC-E-05","4^{x}-3\\cdot 2^{x}+2=0",["0","1"],[0,1],(x:number)=>4**x-3*2**x+2],
 ["EC-E-06","e^{x}+e^{-x}=4",["-log(2+sqrt(3))","log(2+sqrt(3))"],[-Math.log(2+Math.sqrt(3)),Math.log(2+Math.sqrt(3))],(x:number)=>Math.exp(x)+Math.exp(-x)-4],
 ["EC-E-07","2^{x}=3^{x-1}",["log(3)/(log(3)-log(2))"],[Math.log(3)/(Math.log(3)-Math.log(2))],(x:number)=>2**x-3**(x-1)],
 ["EC-E-08","e^{x}=-1",[],[],(x:number)=>Math.exp(x)+1],
 ["EC-E-09","xe^{x}=1",null,[0.567143290],(x:number)=>x*Math.exp(x)-1],
 ["EC-E-10","xe^{x}=2",null,[0.852605502],(x:number)=>x*Math.exp(x)-2],
 ["EC-E-11","xe^{x}=-\\frac{1}{e}",["-1"],[-1],(x:number)=>x*Math.exp(x)+1/Math.E],
 ["EC-E-12","e^{x}=x+1",["0"],[0],(x:number)=>Math.exp(x)-x-1],
 ["EC-E-13","e^{x}=2x",[],[],(x:number)=>Math.exp(x)-2*x],
 ["EC-E-14","2^{x}=x^{2}",null,[-0.766664696,2,4],(x:number)=>2**x-x*x],
 ["EC-E-15","x^{x}=27",["3"],[3],(x:number)=>x**x-27],
] as const;
describe("LER exponential equations: native real-root contracts",()=>{
 for(const [id,input,expected,refs,residual] of rows)it(id+": frozen source, complete real root set and independent residual",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   expect(source.split("\n").find(l=>l.includes("| "+id+" |"))).toContain(input);
   const parsed=parseExpression(input,"RAD");
   expect(parsed.isEquation).toBe(true);expect(parsed.freeVariables).toEqual(["x"]);
   const result=solveAlgebra(parsed.leftAlgebrite,parsed.rightAlgebrite,"x");
   expect(result.solutionsAlgebrite).toHaveLength(refs.length);
   expect(result.truth).toBe(refs.length?undefined:"contradiction");
   if(expected===null)expect(result.approximate).toBe(true);
   else if(expected.length)expect(result.approximate).toBeUndefined();
   const actual=result.solutionsAlgebrite.map(root=>{
     if(expected!==null)expect(expected.some(e=>evaluate("simplify(("+root+")-("+e+"))").trim()==="0")).toBe(true);
     const x=Number(evaluate("float("+root+")").trim().replace(/\.\.\.$/,""));
     expect(Number.isFinite(x)).toBe(true);expect(Math.abs(residual(x))).toBeLessThan(1e-4);return x;
   }).sort((a,b)=>a-b);
   actual.forEach((x,i)=>expect(Math.abs(x-refs[i])).toBeLessThan(1e-5));
   expect(result.steps.some(s=>s.id==="exp-real-domain")).toBe(true);
 });
 it("reserved numeric constants are excluded from free variables without losing genuine unknowns",()=>{
   expect(parseExpression("e^{x}=5","RAD").freeVariables).toEqual(["x"]);
   expect(parseExpression("pi*x+i+tau+phi","RAD").freeVariables).toEqual(["x"]);
   expect(parseExpression("e+pi","RAD").freeVariables).toEqual([]);
   expect(parseExpression("a*x=y","RAD").freeVariables).toEqual(["a","x","y"]);
 });
 it("branch point recognizes equivalent exact fractions without approximating the double root",()=>{
   expect(solveRealExponentialEquation("x*e^x","-(1)/(e)","x")?.solutionsAlgebrite).toEqual(["-1"]);
   expect(solveRealExponentialEquation("x*e^x","-2/e","x")).toBeNull();
 });
 it("does not intercept symbolic bases, non-affine exponents, or unrelated expressions",()=>{
   for(const [l,r] of [["a^x","5"],["2^(x^2)","4"],["x^2","9"],["x*e^x","-2"]])
      expect(solveRealExponentialEquation(l,r,"x")).toBeNull();
 });
});
