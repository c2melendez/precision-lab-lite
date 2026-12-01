import {describe,expect,it} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {parseExpression} from "../src/engine/parsing";
import {evaluate} from "../src/engine/algebriteClient";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveCompoundAffineLogs} from "../src/engine/stepEngine/compoundAffineLogs";
const source=gunzipSync(readFileSync(join(process.cwd(),"qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz"))).toString("utf8");
describe("LER compound logarithms with original real domain",()=>{
  const cases=[
    {id:"EC-L-04",input:"\\ln x+\\ln(x-2)=\\ln 3",expected:"3",reference:3,domain:2,residual:(x:number)=>Math.log(x)+Math.log(x-2)-Math.log(3)},
    {id:"EC-L-05",input:"\\log_{2}x+\\log_{2}(x-3)=2",expected:"4",reference:4,domain:3,residual:(x:number)=>Math.log2(x)+Math.log2(x-3)-2},
    {id:"EC-L-08",input:"\\ln(x+1)-\\ln x=1",expected:"1/(exp(1)-1)",reference:1/(Math.E-1),domain:0,residual:(x:number)=>Math.log(x+1)-Math.log(x)-1},
  ];
  for(const c of cases)it(c.id+": exact unique real root, original domain and independent residual",()=>{
    expect(source.split("\n").find(l=>l.includes("| "+c.id+" |"))).toContain(c.input);
    const parsed=parseExpression(c.input,"RAD");
    expect(parsed.isEquation).toBe(true);
    expect(parsed.freeVariables).toEqual(["x"]);
    const result=solveAlgebra(parsed.leftAlgebrite,parsed.rightAlgebrite,"x");
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toHaveLength(1);
    const root=result.solutionsAlgebrite[0];
    expect(evaluate("simplify(("+root+")-("+c.expected+"))").trim()).toBe("0");
    const x=Number(evaluate("float("+root+")").trim().replace(/\.\.\.$/,""));
    expect(x).toBeGreaterThan(c.domain);
    expect(Math.abs(x-c.reference)).toBeLessThan(1e-5);
    expect(Math.abs(c.residual(x))).toBeLessThan(1e-5);
    expect(result.steps.some(s=>s.id==="log-domain")).toBe(true);
  });
  it("rejects invalid bases, unequal bases, unsupported factors and impossible ratios",()=>{
    for(const [a,b] of [
      ["log(x)/log(2)+log(x-3)/log(3)","2"],
      ["log(x^2)+log(x-2)","1"],
      ["ln(x+1)-ln(x)","-1"],
      ["ln(x)-ln(x)","0"],
    ]) expect(solveCompoundAffineLogs(a,b,"x")).toBeNull();
  });
});
