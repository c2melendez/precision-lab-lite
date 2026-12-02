import {describe,expect,it} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {parseExpression} from "../src/engine/parsing";
import {evaluate} from "../src/engine/algebriteClient";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveMixedRealEquation} from "../src/engine/stepEngine/mixedRealEquation";

const raw=gunzipSync(readFileSync(join(process.cwd(),"qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz")));
const source=raw.toString("utf8");
function run(id:string,input:string){
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  expect(source.split("\n").find(l=>l.includes("| "+id+" |"))).toContain(input);
  const p=parseExpression(input,"RAD");
  expect(p.isEquation).toBe(true);
  expect(p.freeVariables).toEqual(["x"]);
  return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x");
}
// Independent root sets: zero products with original domain, log inversion,
// positive exponential substitution, and unique negative root (monotonicity).
// Numeric residuals supplement, not replace, exactness and cardinality.
const rows=[
  {id:"EC-M-01", input:"\\left(x^{2}-4\\right)\\ln x=0", exact:["1","2"], refs:[1,2], residual:(x:number)=>(x*x-4)*Math.log(x), domain:(x:number)=>x>0},
  {id:"EC-M-02", input:"x\\sqrt{x-1}=0", exact:["1"], refs:[1], residual:(x:number)=>x*Math.sqrt(x-1), domain:(x:number)=>x>=1},
  {id:"EC-M-03", input:"e^{x}\\left(x^{2}-3x+2\\right)=0", exact:["1","2"], refs:[1,2], residual:(x:number)=>Math.exp(x)*(x*x-3*x+2), domain:(x:number)=>true},
  {id:"EC-M-04", input:"\\left(x^{2}-1\\right)\\ln x=0", exact:["1"], refs:[1], residual:(x:number)=>(x*x-1)*Math.log(x), domain:(x:number)=>x>0},
  {id:"EC-M-05", input:"\\sqrt{x}\\,(x-4)\\ln x=0", exact:["1","4"], refs:[1,4], residual:(x:number)=>Math.sqrt(x)*(x-4)*Math.log(x), domain:(x:number)=>x>0},
  {id:"EC-M-06", input:"\\ln\\left(x^{4}-5x^{2}+5\\right)=0", exact:["-2","-1","1","2"], refs:[-2,-1,1,2], residual:(x:number)=>Math.log(x**4-5*x*x+5), domain:(x:number)=>x**4-5*x*x+5>0},
  {id:"EC-M-07", input:"\\ln\\left(x^{2}-1\\right)=\\ln 3", exact:["-2","2"], refs:[-2,2], residual:(x:number)=>Math.log(x*x-1)-Math.log(3), domain:(x:number)=>x*x-1>0},
  {id:"EC-M-08", input:"\\ln\\lvert x\\rvert=1", exact:["-e","e"], refs:[-Math.E,Math.E], residual:(x:number)=>Math.log(Math.abs(x))-1, domain:(x:number)=>x!==0},
  {id:"EC-M-09", input:"e^{2x}-e^{x}-2=0", exact:["log(2)"], refs:[Math.log(2)], residual:(x:number)=>Math.exp(2*x)-Math.exp(x)-2, domain:(x:number)=>true},
  {id:"EC-M-10", input:"2^{\\sqrt{x}}=16", exact:["16"], refs:[16], residual:(x:number)=>2**Math.sqrt(x)-16, domain:(x:number)=>x>=0},
  {id:"EC-M-11", input:"\\sqrt{e^{x}-1}=1", exact:["log(2)"], refs:[Math.log(2)], residual:(x:number)=>Math.sqrt(Math.exp(x)-1)-1, domain:(x:number)=>x>=0},
  {id:"EC-M-14", input:"x^{2}=e^{x}", exact:null, refs:[-0.703467422], residual:(x:number)=>x*x-Math.exp(x), domain:(x:number)=>true},
];
describe("LER mixed real equations, scalar source EC-M",()=>{
  for(const c of rows)it(c.id+": frozen source, complete real roots and original domain/residual",()=>{
    const result=run(c.id,c.input);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toHaveLength(c.refs.length);
    if(c.exact===null)expect(result.approximate).toBe(true);
    else expect(result.approximate).toBeUndefined();
    const actual=result.solutionsAlgebrite.map(root=>{
      if(c.exact!==null)expect(c.exact.some(e=>evaluate("simplify(("+root+")-("+e+"))").trim()==="0")).toBe(true);
      // Read the returned numeric literal directly; the CAS float printer
      // rounds exact constants and decimal roots to six places.
      // Independent JS evaluation of the small exact grammar in this fixture.
      const rawRoot=root.replace(/\s+/g,"");
      const constants:Record<string,number>={"e":Math.E,"-e":-Math.E,"exp(1)":Math.E,"-exp(1)":-Math.E,"log(2)":Math.log(2),"ln(2)":Math.log(2)};
      const x=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(rawRoot)?Number(rawRoot):constants[rawRoot];
      expect(x, "native root: "+root).toBeDefined();
      expect(Number.isFinite(x)).toBe(true);
      expect(c.domain(x)).toBe(true);
      expect(Math.abs(c.residual(x))).toBeLessThan(1e-6);
      return x;
    }).sort((a,b)=>a-b);
    actual.forEach((x,i)=>expect(Math.abs(x-c.refs[i])).toBeLessThan(1e-7));
  });
  it("EC-M-12: inverse log identity only on x>0",()=>{
    const result=run("EC-M-12","e^{\\ln x}=x");
    expect(result.truth).toBe("identity");
    expect(result.positiveDomainIdentity).toBe(true);
    expect(result.solutionsAlgebrite).toHaveLength(0);
    expect(result.approximate).toBeUndefined();
  });
  it("EC-M-13: no real root; sqrt(x)-ln(x) has positive minimum at x=4",()=>{
    expect(2-Math.log(4)).toBeGreaterThan(0);
    const result=run("EC-M-13","\\sqrt{x}=\\ln x");
    expect(result.truth).toBe("contradiction");
    expect(result.solutionsAlgebrite).toHaveLength(0);
  });
});

describe("mixed real structure controls",()=>{
  it("keeps domain exclusions and handles reversed equations with changed coefficients",()=>{
    expect(solveMixedRealEquation("0","(x^2-9)*log(x)","x")?.solutionsAlgebrite).toEqual(["1","3"]);
    expect(solveMixedRealEquation("0","x*sqrt(x-2)","x")?.solutionsAlgebrite).toEqual(["2"]);
    expect(solveMixedRealEquation("log(x^2-1)","log(8)","x")?.solutionsAlgebrite).toEqual(["-3","3"]);
    expect(solveMixedRealEquation("3^(sqrt(x))","27","x")?.solutionsAlgebrite).toEqual(["9"]);
  });
  it("returns null rather than a partial set or taking over unrelated equations",()=>{
    expect(solveMixedRealEquation("(x^2-2)*log(x)","0","x")).toBeNull();
    expect(solveMixedRealEquation("x^2","4","x")).toBeNull();
    expect(solveMixedRealEquation("log(x)+sqrt(x)","2","x")).toBeNull();
    expect(solveMixedRealEquation("x+1*log(x)","0","x")).toBeNull();
    expect(solveMixedRealEquation("x-1*sqrt(x)","0","x")).toBeNull();
  });
});
