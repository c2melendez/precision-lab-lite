import {describe,expect,it} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {parseExpression} from "../src/engine/parsing";
import {evaluate} from "../src/engine/algebriteClient";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveOtherRealLogEquations} from "../src/engine/stepEngine/otherRealLogEquations";
const source=gunzipSync(readFileSync(join(process.cwd(),"qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz"))).toString("utf8");
function run(id:string,input:string){
  expect(source.split("\n").find(l=>l.includes("| "+id+" |"))).toContain(input);
  const p=parseExpression(input,"RAD");
  expect(p.isEquation).toBe(true);
  expect(p.freeVariables).toEqual(["x"]);
  return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x");
}
describe("LER remaining logarithmic equation contracts",()=>{
  const cases=[
    {id:"EC-L-06",input:"(\\ln x)^{2}-3\\ln x+2=0",exact:["exp(1)","exp(2)"],refs:[Math.E,Math.E**2],residual:(x:number)=>Math.log(x)**2-3*Math.log(x)+2},
    {id:"EC-L-07",input:"\\log_{x}8=3",exact:["2"],refs:[2],residual:(x:number)=>Math.log(8)/Math.log(x)-3},
    {id:"EC-L-09",input:"\\log_{2}\\left(\\log_{3}x\\right)=1",exact:["9"],refs:[9],residual:(x:number)=>Math.log2(Math.log(x)/Math.log(3))-1},
  ];
  for(const c of cases)it(c.id+": exact complete real roots and original residual",()=>{
    const result=run(c.id,c.input);
    expect(result.truth).toBeUndefined();expect(result.approximate).toBeUndefined();
    expect(result.solutionsAlgebrite).toHaveLength(c.exact.length);
    const nums=result.solutionsAlgebrite.map(root=>{
      expect(c.exact.some(e=>evaluate("simplify(("+root+")-("+e+"))").trim()==="0")).toBe(true);
      const x=Number(evaluate("float("+root+")").trim().replace(/\.\.\.$/,""));
      expect(x).toBeGreaterThan(0);expect(Math.abs(c.residual(x))).toBeLessThan(1e-5);return x;
    }).sort((a,b)=>a-b);
    nums.forEach((x,i)=>expect(Math.abs(x-c.refs[i])).toBeLessThan(1e-5));
    expect(result.steps.some(x=>x.id==="log-domain")).toBe(true);
  });
  it("EC-L-10: power identity is restricted to strictly positive x",()=>{
    const result=run("EC-L-10","\\ln\\left(x^{2}\\right)=2\\ln x");
    expect(result.truth).toBe("identity");expect(result.positiveDomainIdentity).toBe(true);
    expect(result.steps.find(s=>s.id==="log-domain")?.latex).toBe("x>0");
    expect(Number.isNaN(Math.log(-1))).toBe(true);
  });
  for(const c of [
    {id:"EC-L-11",input:"\\ln x=-x",refs:[0.567143290],residual:(x:number)=>Math.log(x)+x},
    {id:"EC-L-12",input:"\\ln x=x-2",refs:[0.158594340,3.146193221],residual:(x:number)=>Math.log(x)-x+2},
  ])it(c.id+": approximate real roots with frozen reference, complete count and residual",()=>{
    const result=run(c.id,c.input);
    expect(result.approximate).toBe(true);expect(result.truth).toBeUndefined();
    const nums=result.solutionsAlgebrite.map(Number).sort((a,b)=>a-b);
    expect(nums).toHaveLength(c.refs.length);
    nums.forEach((x,i)=>{expect(x).toBeGreaterThan(0);expect(Math.abs(x-c.refs[i])).toBeLessThan(1e-9);expect(Math.abs(c.residual(x))).toBeLessThan(1e-12);});
    expect(result.steps.some(s=>s.id==="log-monotonicity")).toBe(true);
  });
  it("nested change of base is recursive and preserves its numeric meaning",()=>{
    const p=parseExpression("\\log_{2}\\left(\\log_{3}9\\right)","RAD");
    expect(p.algebrite).not.toMatch(/log\([^()]*,/);
    const actual=Number(evaluate("float("+p.algebrite+")").trim().replace(/\.\.\.$/,""));
    expect(actual).toBeCloseTo(1,9);
  });
  it("monotonic solver handles tangent and impossible targets without fabricating roots",()=>{
    expect(solveOtherRealLogEquations("log(x)","x-1","x")?.solutionsAlgebrite).toEqual(["1"]);
    expect(solveOtherRealLogEquations("log(x)","x","x")?.truth).toBe("contradiction");
    expect(solveOtherRealLogEquations("log(x)","2*x","x")).toBeNull();
    expect(solveOtherRealLogEquations("log(1)/log(x)","3","x")).toBeNull();
  });
});
