import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDerivative,calcLimit,conditionalRealDerivative} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";
import {ErrorCode} from "../src/engine/algebriteClient";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const hashes:Record<string,string>={
 "DV-E-11":"45670da8bba84eab9834dc0256befb0c1f68e926ae5536cc6ee38c914c167160",
 "DV-E-12":"ae48f2d8360233215c554896b14d554954bd816baf8e40aa47dca070ed3d8569",
 "DV-L-14":"c0956e38f1b743a9c6757463fcbf88eac0a8ebd39e6354a639d0b354f213c23f",
 "DV-M-11":"7662b382211f62486dfef8b02fe77cb0851f32da7d4b6e5d734fca1cd7cbe115",
 "DV-M-12":"c2feaf5c057770ae5fe1706123e99005af53fc01ffbfadc729419f7b93dc15ab",
 "DV-M-13":"07976d46ccdc844172511b1f40fc19487074ba316b8f9d43c3b825ad079716f3",
 "DV-M-14":"98ac2cab74e435874682ac0bb330c23fe2166588824796e4940b9d80e37a1c0c",
 "DV-M-15":"103fccfe19b00efb831e4b5449269aa267a99d377d83190b308c923f73f8cec8",
 "DV-R-09":"70c63decd24064a734a4b25c45d0e5d3a3b67e582ae3e22e76544e54a5931cb5",
 "DV-R-10":"853d2ede5081b3e277840f1af6484bd2ffec2c064e32105447385f0601fae355",
 "DV-R-11":"97d2ec3b962abde19f27a56a42f5a1e8d5e2cbc4c1f961c6a0e88a6ee5108fd8",
 "DV-R-12":"501c09af2504b88bc0a3b5147764449fd40121817b2eae3bfb543a9cc26a8726",
 "DV-R-13":"80c25758a50d61032dab37611c49e62bd9dbcd0c00b8d47ee1a602986d4b3de3"
};
function literal(id:string){
 expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
 const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
 expect(found).toHaveLength(1);expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hashes[id]);return found[0].split("\x60")[1];
}
function operand(id:string,prefix:string){
 const source=literal(id);expect(source.startsWith(prefix)).toBe(true);
 const body=source.slice(prefix.length);expect(prefix+body).toBe(source);
 return parseExpression(body,"RAD").algebrite;
}
function evalAt(source:string,variables:Record<string,number>){
 let expression=source.replace(/\blog\(/g,"ln(");
 for(const [k,v] of Object.entries(variables))expression=expression.replace(new RegExp("\\b"+k+"\\b","g"),"("+v+")");
 return compileNumeric(expression,"__none__")(0);
}
function compare(got:number,want:number){
 expect(Number.isFinite(got)).toBe(true);
 expect(Math.abs(got-want)).toBeLessThanOrEqual(1e-9*Math.max(1,Math.abs(want)));
}
function rejected(f:()=>unknown){try{f();}catch(e){return e;}throw Error("Expected refusal");}
function pointLiteral(id:string,point:string){
 const source=literal(id),prefix="\\left.",suffix="\\right\\rvert_{x="+point+"}";
 expect(source.startsWith(prefix)).toBe(true);expect(source.endsWith(suffix)).toBe(true);
 const body=source.slice(prefix.length,-suffix.length);expect(prefix+body+suffix).toBe(source);
 const parsed=parseExpression(body,"RAD").algebrite;
 expect(parseCalculusOperator(parsed)?.name).toMatch(/^(d|derivative)$/);
 return calcDerivative(parsed,"x",1,point);
}
describe("LER final derivative families, source-backed real contracts",()=>{
 it("DV-E-11: arbitrary positive integer symbolic order of exponential",()=>{
   const expr=operand("DV-E-11","\\frac{d^{n}}{dx^{n}}");
   const req={kind:"nth",expression:expr,variable:"x",orderParameter:"n"} as const;
   const r=conditionalRealDerivative(req,{real:["a","x"],positiveIntegers:["n"]});
   expect(r.valueAlgebrite).toBe("a^n*exp(a*x)");
   expect(r.conditions).toContain("n≥1");
   for(const a of [-2,0,0.5,3])for(const x of [-1,0,0.75])for(const n of [1,2,5,8]){
     // Recursive repeated differentiation of exp(ax) multiplies by a.
     let expected=Math.exp(a*x);for(let j=0;j<n;j++)expected*=a;
     compare(evalAt(r.valueAlgebrite,{a,x,n}),expected);
   }
   expect(rejected(()=>conditionalRealDerivative(req,{real:["a","x"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
 it("DV-E-12: symbolic order of natural logarithm preserves positive domain",()=>{
   const expr=operand("DV-E-12","\\frac{d^{n}}{dx^{n}}");
   const req={kind:"nth",expression:expr,variable:"x",orderParameter:"n"} as const;
   const r=conditionalRealDerivative(req,{real:["x"],positive:["x"],positiveIntegers:["n"]});
   expect(r.valueAlgebrite).toBe("(-1)^(n-1)*factorial(n-1)/x^n");
   expect(r.conditions).toContain("x>0");
   for(const x of [0.5,1,3])for(const n of [1,2,5,8]){
     let expected=1/x;for(let j=1;j<n;j++)expected*=(-j/x);
     compare(evalAt(r.valueAlgebrite,{x,n}),expected);
   }
   expect(rejected(()=>conditionalRealDerivative(req,{real:["x"],positiveIntegers:["n"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
 it("DV-L-14: derivative of original positive quadratic logarithm at x=1",()=>{
   const r=pointLiteral("DV-L-14","1");expect(r.confidence).toBe("SYMBOLIC");
   compare(evalAt(parseExpression(r.resultLatex,"RAD").algebrite,{}),1);
 });
 it("DV-M-11: implicit derivative with nonvanishing partial denominator",()=>{
   const text=literal("DV-M-11"),suffix=",\\ \\frac{dy}{dx}";
   expect(text.endsWith(suffix)).toBe(true);
   const equation=text.slice(0,-suffix.length);expect(equation+suffix).toBe(text);
   const p=parseExpression(equation,"RAD");expect(p.isEquation).toBe(true);
   const r=conditionalRealDerivative({kind:"implicit",left:p.leftAlgebrite,right:p.rightAlgebrite,independent:"x",dependent:"y"},{real:["x","y"]});
   expect(r.conditions.some(s=>s.endsWith("≠0"))).toBe(true);
   const F=(x:number,y:number)=>x*x+y*y-Math.exp(x*y);
   for(const [x,y] of [[0,1],[0,-1],[1,0],[-1,0]]){
     expect(F(x,y)).toBeCloseTo(0,12);
     const h=1e-5,fx=(F(x+h,y)-F(x-h,y))/(2*h),fy=(F(x,y+h)-F(x,y-h))/(2*h);
     expect(Math.abs(fy)).toBeGreaterThan(0.5);
     expect(evalAt(r.valueAlgebrite,{x,y})).toBeCloseTo(-fx/fy,7);
   }
 });
 for(const [id,v] of [["DV-M-12","x"],["DV-M-13","y"]] as const)it(id+": partial derivative of positive-base power",()=>{
   const expr=operand(id,"\\frac{\\partial}{\\partial "+v+"}");
   const req={kind:"partial",expression:expr,variables:[v]} as const;
   const r=conditionalRealDerivative(req,{real:["x","y"],positive:["x"]});
   expect(r.conditions).toContain("x>0");
   expect(r.valueAlgebrite).toBe(v==="x"?"y*x^(y-1)":"x^y*log(x)");
   for(const x of [0.5,1.5,3])for(const y of [-2,0,2.5]){
     const h=1e-5,w=v==="x"?((x+h)**y-(x-h)**y)/(2*h):(x**(y+h)-x**(y-h))/(2*h);
     expect(Math.abs(evalAt(r.valueAlgebrite,{x,y})-w)).toBeLessThan(2e-6*Math.max(1,Math.abs(w)));
   }
   expect(rejected(()=>conditionalRealDerivative(req,{real:["x","y"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
 it("DV-M-14: mixed partials commute on the full real exponential domain",()=>{
   const expr=operand("DV-M-14","\\frac{\\partial^{2}}{\\partial x\\,\\partial y}");
   for(const variables of [["x","y"],["y","x"]]){
     const r=conditionalRealDerivative({kind:"partial",expression:expr,variables},{real:["x","y"]});
     const F=(x:number,y:number)=>Math.exp(x*y);
     for(const [x,y] of [[-1,0.5],[0,0],[1,1],[2,-1]]){
       const h=1e-3,w=(F(x+h,y+h)-F(x+h,y-h)-F(x-h,y+h)+F(x-h,y-h))/(4*h*h);
       expect(Math.abs(evalAt(r.valueAlgebrite,{x,y})-w)).toBeLessThan(1e-5*Math.max(1,Math.abs(w)));
     }
   }
 });
 it("DV-M-15: incremental exponential quotient retains free parameter",()=>{
   const parsed=parseExpression(literal("DV-M-15"),"RAD").algebrite;
   const call=parseCalculusOperator(parsed);expect(call?.name).toBe("limit");expect(call?.args[1]).toBe("h");expect(call?.args[2]).toBe("0");
   const r=calcLimit(parsed,"h","0",0);expect(r.confidence).toBe("SYMBOLIC");
   const expr=parseExpression(r.resultLatex,"RAD").algebrite;
   for(const x of [-3,0,1,2])compare(evalAt(expr,{x}),Math.exp(x));
 });
 for(const id of ["DV-R-09","DV-R-10"])it(id+": absolute real derivative is signed, not a constant",()=>{
   const parsed=parseExpression(literal(id),"RAD").algebrite;
   expect(parseCalculusOperator(parsed)?.name).toMatch(/^(d|derivative)$/);
   const r=calcDerivative(parsed,"x",1);expect(r.confidence).toBe("SYMBOLIC");
   expect(r.steps.some(s=>s.id==="real-absolute-derivative-domain"&&s.latex==="x\\ne0")).toBe(true);
   const expr=parseExpression(r.resultLatex,"RAD").algebrite;
   for(const x of [-3,-0.5,0.5,3])compare(evalAt(expr,{x}),Math.sign(x));
   expect(rejected(()=>calcDerivative(parsed,"x",1,"0"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
 });
 it("DV-R-11: principal square root derivative at x=4",()=>{
   const r=pointLiteral("DV-R-11","4");expect(r.confidence).toBe("SYMBOLIC");
   compare(evalAt(parseExpression(r.resultLatex,"RAD").algebrite,{}),0.25);
 });
 it("DV-R-12: positive infinite slope, explicitly not a finite derivative",()=>{
   const r=pointLiteral("DV-R-12","0");
   expect(r.resultLatex).toBe("+\\infty");
   expect(r.steps.some(s=>s.id==="vertical-tangent"&&s.explanation.includes("no existe derivada real finita"))).toBe(true);
   for(const h of [-1e-9,1e-9])expect(Math.cbrt(h)/h).toBeGreaterThan(1e5);
 });
 it("DV-R-13: opposing infinite slopes are a cusp",()=>{
   expect(rejected(()=>pointLiteral("DV-R-13","0"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(/cúspide/i)});
   expect(Math.cbrt(1e-9)**2/1e-9).toBeGreaterThan(999);
   expect(Math.cbrt(-1e-9)**2/-1e-9).toBeLessThan(-999);
 });
 it("changed variables and orders; reject unsupported or incomplete conditions",()=>{
   const r=conditionalRealDerivative({kind:"nth",expression:"exp(b*t)",variable:"t",orderParameter:"m"},{real:["b","t"],positiveIntegers:["m"]});
   expect(r.valueAlgebrite).toBe("b^m*exp(b*t)");
   expect(rejected(()=>conditionalRealDerivative({kind:"nth",expression:"exp(b*t^2)",variable:"t",orderParameter:"m"},{real:["b","t"],positiveIntegers:["m"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(rejected(()=>conditionalRealDerivative({kind:"partial",expression:"exp(x*y)",variables:["x","x"]},{real:["x","y"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(calcDerivative("sqrt(t^2)","t",1,"-3").resultLatex).toBe("-1");
   expect(rejected(()=>calcDerivative("sqrt(t^2)","t",1,"0"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
   expect(calcDerivative("t^2","t",1,"0").resultLatex).toBe("0");
 });
});
