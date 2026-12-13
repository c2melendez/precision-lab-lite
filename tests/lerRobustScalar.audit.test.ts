import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {tryStableRealScalar} from "../src/engine/stableRealScalar";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const scope={postMessage:vi.fn(),onmessage:undefined as any};
beforeAll(async()=>{vi.stubGlobal("self",scope);await import("../src/workers/compute.worker");});
afterAll(()=>vi.unstubAllGlobals());
function send(expr:string,id:string){
 scope.postMessage.mockClear();
 scope.onmessage!({data:{type:"evaluate",expressionAlgebrite:expr,requestId:id}});
 const r=scope.postMessage.mock.calls.at(-1)?.[0];expect(r?.requestId).toBe(id);return r;
}
// Independent mpmath high-precision references, not derived from the
// production identities. For RN01/02/05 compare exponent/mantissa strings
// without coercing a huge/small value into an overflowing double.
type Row=[string,string,string,"SYMBOLIC"|"NUMERIC_FALLBACK",string?];
const rows:Row[]=[
 ["RN-01","ab58b45c709c5ea1270e7db41295db6619ee269fdce4d0dbe71a8fdbb447c16f","1.970071114017047e434","SYMBOLIC","e^{1000}"],
 ["RN-02","4cea0e8009bd033bddc4711f30fed2f51e61331c999baa2e5a761505cb6b649a","1.071508607186267e301","SYMBOLIC"],
 ["RN-03","b65bfb2100d047678414d950735d0b7a5cffd1cf457c6ccf2278728d1c5cc3a7","2.718281828459045","SYMBOLIC","e"],
 ["RN-04","0eff7c30e71880c2ba7fb7b1fe21b03dc01768cce8e28ec9dfcfe71b54044bfe","693.1471805599453","SYMBOLIC","1000\\ln(2)"],
 ["RN-05","32d1aaddee68adb4343039e7d9ce1a0416b6b6ecacce1df6a5ecb8ade1b70483","1e-200","SYMBOLIC","10^{-200}"],
 ["RN-06","e042fdfc636266b94c6af5f80bbbb4ba0b63c137fa1079e70bc4ebac2343499a","9.99999999999999999995e-21","NUMERIC_FALLBACK"],
 ["RN-07","8e00edd9260596c7d88fdba79fa898c0d0243976fa4f5f70aa73c7305609e38b","1.000000000000000000005e-20","NUMERIC_FALLBACK"],
 ["RN-08","b605a6f4cbce97550993ee696c3830baea81b06c0e9bc1a8b673e270b8e4701f","4.999999999999999875e-9","NUMERIC_FALLBACK"],
 ["RN-09","a385a56fd6371dff5a3e39f0d7e18c3c2cd246a34f657abcba4eb737c2ed0f29","0.499999999999999995833333","NUMERIC_FALLBACK"],
 ["RN-10","4aea28bc325d6770d79d55c73c46532fa66f5690597892824d135c5741a14ad1","2.718281828459045099446","NUMERIC_FALLBACK"],
 ["RN-11","3dcc08502594f4d2f7da7738dfc7028c31d81afc7a0a6a2764beec389b978ef8","-0.85220084976718880177","NUMERIC_FALLBACK",String.raw`\sin\left(10^{22}\right)`],
 ["RN-12","7a772786ad69b3c7abd85e4854d3d265a7fa3afe8820220b26a592eca42e47ba","9999999999.99999999996667","NUMERIC_FALLBACK"],
];
function parts(value:string):[number,number] {
 const [m,e]=value.toLowerCase().split("e");
 if(e!==undefined)return [Number(m),Number(e)];
 const x=Number(m);expect(Number.isFinite(x)).toBe(true);
 const p=x.toExponential(16).split("e");return [Number(p[0]),Number(p[1])];
}
function compare(actual:string,expected:string){
 // Relative error, never a fixed absolute tolerance that would accept 0
 // in the small-signal cases. Normalize the mantissa/exponent independently.
 function normalized(s:string):[number,number]{
  const [m,e]=parts(s);if(m===0)return [0,e];
  const k=Math.floor(Math.log10(Math.abs(m)));
  return [m/10**k,e+k];
 }
 const [a,ae]=normalized(actual),[b,be]=normalized(expected);
 expect(ae).toBe(be);expect(a).not.toBe(0);
 expect(Math.abs(a-b)/Math.abs(b)).toBeLessThan(5e-10);
}
describe("LER robust scalars: exact source, high precision and real Worker",()=>{
 for(const [id,hash,reference,confidence,exact] of rows)it(id+": preserve magnitude and result semantics",()=>{
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(found).toHaveLength(1);expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hash);
  const literal=found[0].split("\x60")[1],parsed=parseExpression(literal,"RAD").algebrite;
  const r=send(parsed,id);
  expect(r.success,parsed+" "+JSON.stringify(r)).toBe(true);
  expect(r.confidence).toBe(confidence);expect(typeof r.decimalApprox).toBe("string");
  compare(r.decimalApprox,reference);
  expect(r.steps[0]?.id).toBe("stable-scalar");
  if(exact)expect(r.resultLatex).toBe(exact);
  if(id==="RN-02"){
   const n=BigInt(r.resultLatex);expect(n.toString().length).toBe(302);
   // Reconstruct independently by 1000 exact doublings.
   let expected=1n;for(let k=0;k<1000;k++)expected+=expected;
   expect(n).toBe(expected);
  }
 });
 it("changed valid exponents and near-matches do not inherit a literal result",()=>{
   const shifted=tryStableRealScalar("ln(1+10^(-18))");expect(shifted).not.toBeNull();compare(shifted!.decimalApprox,"9.999999999999999995e-19");
   const t=tryStableRealScalar("tan(pi/2-10^(-12))");expect(t).not.toBeNull();compare(t!.decimalApprox,"1e12");
   expect(tryStableRealScalar("(1-cos(10^(-8)))/10^(-15)")).toBeNull();
   expect(tryStableRealScalar("sqrt(10^16+2)-10^8")).toBeNull();
   expect(tryStableRealScalar("(1+10^(-16))^(10^15)")).toBeNull();
   expect(tryStableRealScalar("sin(10^23)")).toBeNull();
   expect(tryStableRealScalar("tan(pi/2)")).toBeNull();
   expect(send("2+3","recovery").resultLatex).toBe("5");
 });
});
