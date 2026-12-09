import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {evaluate,ErrorCode} from "../src/engine/algebriteClient";
import {calcLimit,calcDerivative} from "../src/engine/stepEngine/calculus";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveInequality} from "../src/engine/inequality";
import {compileNumeric} from "../src/engine/numericFallback";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const hashes=[
 "e9be6a5263b29ef8638423f7d4ea156b4a4c7ad2df52535f307c7d29b884769f",
 "5fac6da5c70a459e811678fbf170eabe6db2cba283be8716ed4ba01e3335d2d4",
 "e1eebdb77fe622a487c4e10ee081b74d0b06d9329769499ce143a35b19c03755",
 "4809ea1f1f23303c148c843dbde37b0f7f6142da4c452844166ae46072e067e1",
 "bc9190d2686d8d1b48153f80c4b6ab9500e5984f7ea26a2b95a6a9628e65e90f",
 "11557c370e9e46a5a017c85d98f9b05b01380f9670a66f5256a3bc56d101bddc",
 "83ba700ef46102c0010f50fa82df094230cb10ece54e2a4951b62c535522c3df",
 "18809505ee9e93eea370a0acf6a23535817bbecac43fa72dd7df68bcca0fcd76",
 "57841a9b036453fffd808f0e1fe2bc2f1005d6e7366c07c1e5f0505c30f629b3",
 "faf0dcbef50dfc0ebd64c36229707b6592fb4e9a8778d3eaff66bd39f66a5e1c",
 "0edc790b82ae4b17142b037bbee685958d644fa31ebecd8239568771c6c61903",
 "adc04abd4c35fd140c635cb1dc1bcd78463146414303f8c19da16a0aa780d207",
 "93f67ffa331716953a1e0ca04d4218f8f5f65e699b8443043f0fb30a6edd14ca",
 "0a13d72fd28cc2d71caf611428f87a35e06acbff9f272d92c23c137938f7c5dd",
];
const scope={postMessage:vi.fn(),onmessage:undefined as any};
beforeAll(async()=>{vi.stubGlobal("self",scope);await import("../src/workers/compute.worker");});
afterAll(()=>vi.unstubAllGlobals());
function row(n:number){
 const id="CL-"+String(n).padStart(2,"0");
 expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
 const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
 expect(found).toHaveLength(1);
 expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hashes[n-9]);
 return found[0];
}
function literal(n:number){return row(n).split("\x60")[1];}
function failure(f:()=>unknown){try{f();}catch(e){return e;}throw Error("Expected rejection, not success");}
function parsed(n:number){return parseExpression(literal(n),"RAD");}
function eq(n:number){const p=parsed(n);expect(p.isEquation).toBe(true);return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,"x");}
describe("LER real-domain residual controls",()=>{
 it("CL-09: incompatible one-sided exponential limits",()=>{
  const p=parsed(9),call=parseCalculusOperator(p.algebrite);
  expect(call?.name).toBe("limit");expect(call?.args[1]).toBe("x");
  expect(failure(()=>calcLimit(p.algebrite,"x","0",0))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/no existe/i)});
  expect(calcLimit(p.algebrite,"x","0",0,"left").resultLatex).toBe("0");
  expect(calcLimit(p.algebrite,"x","0",0,"right").resultLatex).toBe("+\\infty");
 });
 it("CL-10: unbounded phase does not converge",()=>{
  const p=parsed(10);expect(parseCalculusOperator(p.algebrite)?.name).toBe("limit");
  expect(failure(()=>calcLimit(p.algebrite,"x","oo",Infinity))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION,message:expect.stringMatching(/oscilación/i)});
 });
 it("CL-11: reciprocal logarithm of absolute value tends to zero",()=>{
  const p=parsed(11);expect(parseCalculusOperator(p.algebrite)?.name).toBe("limit");
  for(const dir of ["both","left","right"] as const)expect(calcLimit(p.algebrite,"x","0",0,dir).resultLatex).toBe("0");
 });
 it("CL-12: absolute value has no derivative at zero",()=>{
  const source=row(12);expect(source).toContain("en \x60x=0\x60");
  const p=parsed(12);expect(parseCalculusOperator(p.algebrite)?.name).toMatch(/^(d|derivative)$/);
  expect(failure(()=>calcDerivative(p.algebrite,"x",1,"0"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(/no existe/i)});
 });
 it("CL-13: negative logarithm target has one positive root",()=>{
  expect(row(13)).toContain("con \x60x\x60 real");
  const r=eq(13);expect(r.solutionsAlgebrite).toHaveLength(1);
  const x=compileNumeric(r.solutionsAlgebrite[0],"__none__")(0);
  expect(x).toBeGreaterThan(0);expect(x).toBeCloseTo(Math.exp(-5),12);expect(Math.log(x)).toBeCloseTo(-5,10);
 });
 for(const n of [14,15])it("CL-"+n+": original common real domain is empty",()=>{
  const r=eq(n);expect(r.truth).toBe("contradiction");expect(r.solutionsAlgebrite).toEqual([]);
  expect(r.steps.some(s=>s.id==="empty-real-domain")).toBe(true);
 });
 it("CL-16: variable logarithmic base excludes one as well as nonpositive inputs",()=>{
  const p=parsed(16),r=eq(16);
  expect(r.truth).toBe("identity");expect(r.nonunitPositiveDomainIdentity).toBe(true);
  expect(r.steps.some(s=>s.latex==="(0,1)\\cup(1,\\infty)")).toBe(true);
  scope.postMessage.mockClear();
  scope.onmessage!({data:{type:"solveAlgebra",leftAlgebrite:p.leftAlgebrite,rightAlgebrite:p.rightAlgebrite,variable:"x",requestId:"CL16"}});
  const response=scope.postMessage.mock.calls.at(-1)?.[0];
  expect(response?.requestId).toBe("CL16");expect(response?.success).toBe(true);
  expect(response?.resultLatex).toBe("x\\in(0,1)\\cup(1,\\infty)");
 });
 for(const n of [17,18])it("CL-"+n+": inverse hyperbolic real domain rejection",()=>{
  expect(failure(()=>evaluate(parsed(n).algebrite))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
 });
 it("CL-19: derivative at excluded real arcsec point",()=>{
  const text=literal(19);
  const suffix="\\right\\rvert_{x=1/2}";
  expect(text.startsWith("\\left.")).toBe(true);expect(text.endsWith(suffix)).toBe(true);
  const operator=text.slice("\\left.".length,-suffix.length);
  expect("\\left."+operator+suffix).toBe(text);
  const p=parseExpression(operator,"RAD");
  expect(parseCalculusOperator(p.algebrite)?.name).toMatch(/^(d|derivative)$/);
  expect(failure(()=>calcDerivative(p.algebrite,"x",1,"1/2"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
 });
 for(const n of [20,21,22])it("CL-"+n+": proven empty real inequality",()=>{
  const p=parsed(n);expect(p.isInequality).toBe(true);expect(p.inequalityOperator).toBeDefined();
  const r=solveInequality(p.algebrite,p.inequalityOperator!,"x");expect(r.resultText).toBe("∅");
  expect(r.steps.some(s=>s.latex==="\\varnothing")).toBe(true);
 });
 it("near-matches preserve legitimate endpoints, orientations and domains",()=>{
  const root=solveAlgebra("sqrt(t-2)+sqrt(2-t)","0","t");
  expect(root.solutionsAlgebrite).toEqual(["2"]);
  expect(root.steps.some(s=>s.id==="singleton-real-domain")).toBe(true);
  expect(solveAlgebra("sqrt(t-2)+sqrt(2-t)","1","t").truth).toBe("contradiction");
  const empty=solveAlgebra("ln(t-2)+ln(2-t)","0","t");expect(empty.truth).toBe("contradiction");
  expect(solveAlgebra("ln(t)/ln(t)","2","t").truth).toBe("contradiction");
  expect(solveAlgebra("sqrt(2-t)+sqrt(t-3)","1","t").truth).toBe("contradiction");
  expect(calcLimit("e^(2/t)","t","0",0,"left").resultLatex).toBe("0");
  expect(calcLimit("e^(2/t)","t","0",0,"right").resultLatex).toBe("+\\infty");
  const sinc=calcLimit("sin(t)/t","t","0",0);
  // The legacy limit path returns a six-place numerical approximation.
  // Require a finite numerical value and preserve the actual confidence.
  expect(sinc.resultLatex).toMatch(/^1(?:\.0+)?$/);
  expect(Number(sinc.resultLatex)).toBe(1);
  expect(["SYMBOLIC","NUMERIC_FALLBACK"]).toContain(sinc.confidence);
  expect(calcDerivative("abs(t)","t",1,"2").resultLatex).toBe("1");
  expect(calcDerivative("abs(t)","t",1,"-2").resultLatex).toBe("-1");
  expect(calcDerivative("abs(t)","t",1,"0.000000000001").resultLatex).toBe("1");
  expect(failure(()=>calcDerivative("abs(t)","t",1,"0"))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
  for(const x of [-2,0,3])expect(compileNumeric("sgn(t)","t")(x)).toBe(Math.sign(x));
 });
});
