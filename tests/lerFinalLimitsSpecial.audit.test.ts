import {describe,it,expect,beforeAll,afterAll,vi} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcRealPlaneLimit,calcPositiveIntegerLimit,calcIndefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";
import {ErrorCode} from "../src/engine/algebriteClient";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const hashes:Record<string,string>={
 "IT-S-01":"9f2d613200f38bfb71457333ab1f7545df2a464b15e17a7e94f4c6341399baf0",
 "IT-S-02":"3a975dbfd58481540088242951ace1f81238d085fec3185c103fb43e044e2b05",
 "IT-S-03":"c28c6c21da2ead8b916257f0c622091a7dacd1b8138bf6a32375eb94631ad2b5",
 "IT-S-04":"d653f495e084f30652f64be951393eb7c12ec8eccae5adefa65caca1f3f3de3b",
 "IT-S-05":"1bb2c757f4206503cce5577cbcc79de4f6ef5d701b50cac60acf5734a83f42ea",
 "IT-S-06":"0cc330023c5d3649c3310fbf6053284444916403df547f4dd40e5bdf984f4c80",
 "IT-S-07":"9d86451c1132575ee328754cb1f9139f9cafffcaf0c4e76aab2b59e872e27c14",
 "LM-M-12":"dc8d61c45901611aaf2ce9ace1be366dd36ed6d0f1af21fba5733d350d558240",
 "LM-M-13":"b1cbcf9bf543168d6ce645c4d6353220602d6545712fc25cc1e88407d5b214b3",
 "LM-V-01":"6af5151164b7a905e685f0b3f3b5f51450772b986455ab31194b1659efb7bb8e",
 "LM-V-02":"89868be49a7c39ecdf1d0de9e613631f3cf087295b954ddd50d065a922d8fdcd",
 "LM-V-03":"411b7a7811ad91353889104615020d19b45ac5ed80db244d34e1c49004017f59",
 "LM-V-04":"fce7bbe294e188d00d5ed2e70d00676937704578dbb1f090e17ff9d1668ff4d5",
 "LM-V-05":"d6e32cb5a065386a673925f50bdd4453713db221941de94a8649aacd3b926ceb",
 "LM-V-06":"320d805876187035ea48b8f3acd3fc85217665bfb30d83bd65b9b4ba5a2e1b43",
 "LM-V-07":"0960ce91b51e6e96a562e14aadb13ce89e3eb657ca50c59a79d1e1c0ae64bf4f",
 "LM-V-08":"13526ce76b8ff120cec865c317bfc3727072e89dd21bc4a2bc4620efa7c776db",
 "LM-V-09":"744d489e0b5e5034b868a56a812cd128c2e36f00c8e1229ea18aad20eae6164f",
};
function literal(id:string){
 expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
 const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
 expect(found).toHaveLength(1);expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hashes[id]);return found[0].split("\x60")[1];
}
function rejection(f:()=>unknown){try{f();}catch(e){return e;}throw Error("Expected rejection");}
describe("LER sequence and two-variable limits with analytic proofs",()=>{
 for(const [id,wanted] of [["LM-M-12","1"],["LM-M-13","\\frac{1}{e}"]])it(id+": original integer-index limit",()=>{
   const prefix="\\lim_{n\\to\\infty}",source=literal(id);
   expect(source.startsWith(prefix)).toBe(true);
   const expr=parseExpression(source.slice(prefix.length),"RAD").algebrite;
   const r=calcPositiveIntegerLimit(expr,"n","oo");expect(r.resultLatex).toBe(wanted);
   expect(r.steps.some(s=>s.id==="integer-domain")).toBe(true);
   let logFact=0;for(let n=1;n<=100000;n++)logFact+=Math.log(n);
   const n=100000,actual=id==="LM-M-12"?Math.exp(Math.log(n)/n):Math.exp(logFact/n-Math.log(n));
   expect(Math.abs(actual-(id==="LM-M-12"?1:Math.exp(-1)))).toBeLessThan(0.0002);
 });
 const rows:[string,string,(x:number,y:number)=>number][]=[
  ["LM-V-01","0",(x,y)=>x*x*y/(x*x+y*y)],
  ["LM-V-02","DNE",(x,y)=>x*y/(x*x+y*y)],
  ["LM-V-03","DNE",(x,y)=>(x*x-y*y)/(x*x+y*y)],
  ["LM-V-04","DNE",(x,y)=>x*y*y/(x*x+y**4)],
  ["LM-V-05","0",(x,y)=>(x**3+y**3)/(x*x+y*y)],
  ["LM-V-06","0",(x,y)=>Math.log1p(x*x*y*y)/(x*x+y*y)],
  ["LM-V-07","0",(x,y)=>(x*x+y*y)*Math.log(x*x+y*y)],
  ["LM-V-08","\\frac{1}{2}",(x,y)=>1/(Math.sqrt(1+x*x+y*y)+1)],
  ["LM-V-09","1",(x,y)=>Math.expm1(x+y)/(x+y)],
 ];
 for(const [id,wanted,oracle] of rows)it(id+": original domain, all-path proof or distinct counterpaths",()=>{
   const prefix="\\lim_{(x,y)\\to(0,0)}",source=literal(id);
   expect(source.startsWith(prefix)).toBe(true);
   const expr=parseExpression(source.slice(prefix.length),"RAD").algebrite;
   if(wanted==="DNE"){
     const e=rejection(()=>calcRealPlaneLimit(expr,["x","y"],[0,0]));
     expect(e).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/no existe/i)});
     for(const t of [0.1,-0.02,0.0003]){
       const [a,b]=id==="LM-V-02"?[oracle(t,0),oracle(t,t)]:id==="LM-V-03"?[oracle(t,0),oracle(0,t)]:[oracle(t,0),oracle(t*t,t)];
       expect(Math.abs(a-b)).toBeGreaterThan(0.49);
     }
     return;
   }
   const r=calcRealPlaneLimit(expr,["x","y"],[0,0]);
   expect(r.resultLatex).toBe(wanted);expect(r.confidence).toBe("SYMBOLIC");
   expect(r.steps.some(s=>s.id==="plane-proof")).toBe(true);
   expect(r.steps.some(s=>s.id==="plane-domain")).toBe(true);
   const value=wanted==="0"?0:wanted==="1"?1:0.5;
   for(const t of [1e-3,-1e-4,1e-5])for(const [x,y] of [[t,0],[0,t],[t,t],[t*t,t],[t,-t/2]]){
     expect(Math.abs(oracle(x,y)-value)).toBeLessThan(0.005);
   }
 });
 it("changed coordinates and operands are not silently accepted",()=>{
   expect(rejection(()=>calcRealPlaneLimit("a*b^2/(a^2+b^4)",["a","b"],[0,0]))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/no existe/i)});
   expect(calcRealPlaneLimit("a^2*b/(a^2+b^2)",["a","b"],[0,0]).resultLatex).toBe("0");
   expect(rejection(()=>calcRealPlaneLimit("a^2*b/(a^2+b^2)",["a","b"],[1,0]))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(rejection(()=>calcRealPlaneLimit("a^2*b/(a^2+b^2+1)",["a","b"],[0,0]))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(rejection(()=>calcPositiveIntegerLimit("factorial(n)^(1/n)/n^2","n","oo"))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
});
describe("LER special primitives and honest non-elementary outcomes",()=>{
 const rows:[string,string,string,(x:number)=>number,number[]][]=[
  ["IT-S-01","\\frac{\\sqrt{\\pi}}{2}\\operatorname{erf}(x) + C","x\\in\\mathbb{R}",x=>Math.exp(-x*x),[-1,-0.2,0,0.7]],
  ["IT-S-02","\\operatorname{Si}(x) + C","x\\ne0",x=>Math.sin(x)/x,[-1,-0.2,0.2,1]],
  ["IT-S-03","\\operatorname{Ei}(x) + C","x\\ne0",x=>Math.exp(x)/x,[-1,-0.2,0.2,1]],
  ["IT-S-04","\\operatorname{li}(x) + C","x>0,\\quad x\\ne1",x=>1/Math.log(x),[0.3,0.7,1.5,3]],
  ["IT-S-05","\\sqrt{\\frac{\\pi}{2}}\\,S\\left(\\sqrt{\\frac{2}{\\pi}}x\\right) + C","x\\in\\mathbb{R}",x=>Math.sin(x*x),[-1,-0.2,0,0.7]],
 ];
 // Independent convergent power series for the named functions on the
 // bounded probes; constants cancel under centered differentiation.
 const factorial=(n:number)=>{let f=1;for(let k=2;k<=n;k++)f*=k;return f;};
 function ei(x:number){let s=Math.log(Math.abs(x));for(let k=1;k<=30;k++)s+=x**k/(k*factorial(k));return s;}
 function primitive(id:string,x:number){
   let s=0;
   if(id==="IT-S-03")return ei(x);
   if(id==="IT-S-04")return ei(Math.log(x));
   for(let k=0;k<=20;k++){
     if(id==="IT-S-01")s+=(-1)**k*x**(2*k+1)/(factorial(k)*(2*k+1));
     else if(id==="IT-S-02")s+=(-1)**k*x**(2*k+1)/(factorial(2*k+1)*(2*k+1));
     else s+=(-1)**k*x**(4*k+3)/(factorial(2*k+1)*(4*k+3));
   }
   return s;
 }
 for(const [id,expected,domain,oracle,probes] of rows)it(id+": exact special-function primitive and independent derivative",()=>{
   const p=parseExpression(literal(id),"RAD").algebrite;
   expect(parseCalculusOperator(p)?.name).toBe("integral");
   const r=calcIndefiniteIntegral(p,"x");expect(r.resultLatex).toBe(expected);expect(r.confidence).toBe("SYMBOLIC");
   expect(r.steps.some(s=>s.id==="special-domain"&&s.latex===domain)).toBe(true);
   const operand=parseCalculusOperator(p)!.args[0].replace(/\blog\(/g,"ln(");
   const fn=compileNumeric(operand,"x");
   for(const x of probes){
     const h=1e-5,w=(primitive(id,x+h)-primitive(id,x-h))/(2*h);
     expect(Math.abs(fn(x)-oracle(x))).toBeLessThan(1e-9*Math.max(1,Math.abs(oracle(x))));
     expect(Math.abs(w-oracle(x))).toBeLessThan(2e-7*Math.max(1,Math.abs(oracle(x))));
   }
 });
 it("IT-S-06: [source-declared-non-elementary] original self power and real domain",()=>{
   const p=parseExpression(literal("IT-S-06"),"RAD").algebrite;
   expect(parseCalculusOperator(p)?.name).toBe("integral");
   expect(rejection(()=>calcIndefiniteIntegral(p,"x"))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/Sin forma cerrada elemental para x\^x en el dominio real continuo x>0; no se inventa una antiderivada/)});
   const fn=compileNumeric(parseCalculusOperator(p)!.args[0],"x");
   for(const x of [0.25,0.5,1,2,3])expect(fn(x)).toBeCloseTo(Math.exp(x*Math.log(x)),10);
   expect(rejection(()=>calcIndefiniteIntegral("t^t","t"))).toMatchObject({message:expect.stringContaining("t^t en el dominio real continuo t>0")});
 });
 it("IT-S-07: [source-declared-non-elementary] original binomial criterion and real domain",()=>{
   const p=parseExpression(literal("IT-S-07"),"RAD").algebrite;
   expect(parseCalculusOperator(p)?.name).toBe("integral");
   // Chebyshev criterion for x^m(a+b*x^n)^p: independently check
   // none of p, (m+1)/n, p+(m+1)/n is integral for m=0,n=3,p=1/2.
   const m=0,n=3,q=1/2;
   expect([q,(m+1)/n,q+(m+1)/n].every(x=>!Number.isInteger(x))).toBe(true);
   const fn=compileNumeric(parseCalculusOperator(p)!.args[0],"x");
   for(const x of [-1,-0.5,0,1,2])expect(fn(x)).toBeCloseTo(Math.sqrt(1+x**3),10);
   expect(Number.isFinite(fn(-2))).toBe(false);
   expect(rejection(()=>calcIndefiniteIntegral(p,"x"))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/Chebyshev.*p=1\/2.*1\/3.*5\/6.*Dominio real x≥-1.*primitiva en x>-1.*hipergeométrica/)});
   expect(rejection(()=>calcIndefiniteIntegral("sqrt(1+t^3)","t"))).toMatchObject({message:expect.stringContaining("Dominio real t≥-1")});
 });
 it("changed operand and variable, ordinary primitive still works",()=>{
   expect(calcIndefiniteIntegral("exp(-t^2)","t").resultLatex).toContain("erf}(t)");
   expect(calcIndefiniteIntegral("t","t").resultLatex).not.toContain("erf");
 });
});

describe("LER special primitives through the real Worker message handler",()=>{
 const scope={postMessage:vi.fn(),onmessage:undefined as any};
 beforeAll(async()=>{
   vi.stubGlobal("self",scope);
   await import("../src/workers/compute.worker");
 });
 afterAll(()=>vi.unstubAllGlobals());
 function send(type:string,expressionAlgebrite:string,requestId:string){
   scope.postMessage.mockClear();
   scope.onmessage!({data:{type,expressionAlgebrite,variable:"x",requestId}});
   expect(scope.postMessage).toHaveBeenCalledTimes(1);
   const response=scope.postMessage.mock.calls[0][0];
   expect(response.requestId).toBe(requestId);
   return response;
 }
 const rows:[string,string,string][]=[
  ["IT-S-01","\\frac{\\sqrt{\\pi}}{2}\\operatorname{erf}(x) + C","x\\in\\mathbb{R}"],
  ["IT-S-02","\\operatorname{Si}(x) + C","x\\ne0"],
  ["IT-S-03","\\operatorname{Ei}(x) + C","x\\ne0"],
  ["IT-S-04","\\operatorname{li}(x) + C","x>0,\\quad x\\ne1"],
  ["IT-S-05","\\sqrt{\\frac{\\pi}{2}}\\,S\\left(\\sqrt{\\frac{2}{\\pi}}x\\right) + C","x\\in\\mathbb{R}"],
 ];
 for(const [id,expected,domain] of rows)it(id+": [worker-channel] exact source response and domain",()=>{
   const p=parseExpression(literal(id),"RAD").algebrite;
   expect(parseCalculusOperator(p)?.name).toBe("integral");
   for(const route of ["indefiniteIntegral","evaluate"]){
     const response=send(route,p,route+"-"+id);
     expect(response).toMatchObject({success:true,resultLatex:expected,confidence:"SYMBOLIC",hasDetailedSteps:true});
     expect(response.steps).toEqual(expect.arrayContaining([expect.objectContaining({id:"special-domain",latex:domain})]));
   }
 });
 for(const [id,diagnostic] of [
   ["IT-S-06","Sin forma cerrada elemental para x^x en el dominio real continuo x>0"],
   ["IT-S-07","Dominio real x≥-1; primitiva en x>-1"],
 ] as const)it(id+": [worker-channel] [source-declared-non-elementary] diagnostic without false result",()=>{
   const p=parseExpression(literal(id),"RAD").algebrite;
   expect(parseCalculusOperator(p)?.name).toBe("integral");
   for(const route of ["indefiniteIntegral","evaluate"]){
     const response=send(route,p,route+"-"+id);
     expect(response).toMatchObject({success:false,errorCode:ErrorCode.UNSUPPORTED_OPERATION,resultLatex:null,steps:[],hasDetailedSteps:false});
     expect(response.errorMessage).toContain(diagnostic);
     expect(response.errorMessage).toMatch(/no se inventa una/);
     expect(send("evaluate","2+3","recovery-"+route+"-"+id)).toMatchObject({success:true,resultLatex:"5"});
   }
 });
 it("ordinary integral and alternate variable retain native semantics",()=>{
   const p=parseExpression(String.raw`\int t\,dt`,"RAD").algebrite;
   const ordinary=send("evaluate",p,"ordinary");
   expect(ordinary.success).toBe(true);
   expect(ordinary.resultLatex).not.toMatch(/erf|Si|Ei|Fresnel/);
   expect(ordinary.steps.some((s:any)=>s.id==="special-domain")).toBe(false);
   const other=send("evaluate","integral((exp(-t^2)),t)","alternate");
   expect(other).toMatchObject({success:true,resultLatex:String.raw`\frac{\sqrt{\pi}}{2}\operatorname{erf}(t) + C`,hasDetailedSteps:true});
   expect(other.steps).toEqual(expect.arrayContaining([expect.objectContaining({id:"special-domain",latex:String.raw`t\in\mathbb{R}`})]));
 });

});
