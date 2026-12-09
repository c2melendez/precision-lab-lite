import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {evaluate,toLatex,ErrorCode} from "../src/engine/algebriteClient";
import {compileNumeric} from "../src/engine/numericFallback";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const scope={postMessage:vi.fn(),onmessage:undefined as any};
beforeAll(async()=>{vi.stubGlobal("self",scope);await import("../src/workers/compute.worker");});
afterAll(()=>vi.unstubAllGlobals());
function send(input:string,id:string){
  scope.postMessage.mockClear();
  scope.onmessage!({data:{type:"evaluate",expressionAlgebrite:input,requestId:id}});
  const r=scope.postMessage.mock.calls.at(-1)?.[0];expect(r?.requestId).toBe(id);return r;
}
const rows:[string,string,string][]=[
 ["SP-12","b4c86cb4e5a1c73e0880627f57c9d0f2e301137212db9d7f35f419ff668b9025","1"],
 ["SP-13","a5dc289ee4f33c745294d2f4d52c268bf9a918b258247b08041c3f979abc1d0b","2"],
 ["SP-14","21a5a42655b07a25ed845586d8cf04d452bc5060e28f3fc8337ef30c48c7fb66","1"],
 ["SP-15","0098b44b7eaf984a4124965b23d5404c05e0c469af4679b2b07ea31cca21ccbe","log(2)"],
 ["SP-16","cb4dd02ac9c9d943372d39792f15f76c6a00cddee0f2f838232b161c6ba842e7","pi^2/6"],
 ["SP-17","fc954a76bb39c7da888fb094dbc0b7f3e94ac3cde98305d67e1da46f7cbf8d8d","diverge"],
 ["SP-18","aedcc89d1f98b90f8b5206d990f922a85db0584e262fdb7f370926a035fac572","exp(x)"],
];
describe("LER infinite series exact literal and actual worker",()=>{
 for(const [id,hash,expected] of rows)it(id+": original series and complete result",()=>{
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(found).toHaveLength(1);
  expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hash);
  const literal=found[0].split("\x60")[1];
  const parsed=parseExpression(literal,"RAD").algebrite;
  expect(parsed).toMatch(/^sum\(/);expect(parsed).toMatch(/,oo\)$/);
  const r=send(parsed,id);
  if(expected==="diverge"){
    expect(found[0]).toContain("diverge");
    expect(r.success).toBe(false);expect(r.resultLatex).toBeNull();expect(r.errorMessage).toMatch(/diverge/i);
    let failure:unknown;try{evaluate(parsed);}catch(e){failure=e;}
    expect(failure).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
    return;
  }
  expect(evaluate(parsed),parsed).toBe(expected);
  expect(r.success,JSON.stringify(r)).toBe(true);
  expect(r.confidence).toBe("SYMBOLIC");
  expect(r.resultLatex).toBe(toLatex(expected));
  expect(r.steps[0].explanation).toBeTruthy();
  // Independent partial sums: compare actual exact result to independently
  // accumulated mathematical sums, with explicit convergent tail bounds.
  if(id==="SP-18"){
    const actual=compileNumeric(evaluate(parsed),"x");
    for(const x of [-2,-0.5,0,1,2.5]){
      let term=1,total=1;for(let n=1;n<=30;n++){term*=x/n;total+=term;}
      expect(actual(x)).toBeCloseTo(total,10);
    }
  }else{
    const limit=id==="SP-15"||id==="SP-16"||id==="SP-14"?10000:80;
    let total=0;
    for(let k=1;k<=limit;k++){
      total+=id==="SP-12"?2**(-k):id==="SP-13"?k*2**(-k):id==="SP-14"?1/(k*(k+1)):id==="SP-15"?(-1)**(k+1)/k:1/k**2;
    }
    const value=compileNumeric(evaluate(parsed).replace(/\blog\(/g,"ln("),"x")(0);
    expect(Math.abs(value-total)).toBeLessThanOrEqual(1/(limit+1)+1e-8);
  }
 });
 it("preserves changed index, geometric ratio, and lower bound",()=>{
   expect(evaluate("sum(1/3^k,k,1,oo)")).toBe("1/2");
   expect(evaluate("sum(1/(k*(k+1)),k,3,oo)")).toBe("1/3");
   expect(evaluate("sum(t^k/factorial(k),k,0,oo)")).toBe("exp(t)");
 });
 it("rejects unknown or altered infinite families and still computes finite sums",()=>{
   for(const expr of ["sum(1/k^3,k,1,oo)","sum(2^k,k,1,oo)","sum(1/2^k,k,2,oo)","sum(t^k/factorial(k+1),k,0,oo)","sum(k^k/factorial(k),k,0,oo)"]){
     const r=send(expr,"reject-"+expr);expect(r.success).toBe(false);expect(r.errorMessage).toMatch(/serie infinita/i);
   }
   expect(send("sum(k,k,1,10)","finite").resultLatex).toBe("55");
   expect(send("2+3","recovery").resultLatex).toBe("5");
 });
});
