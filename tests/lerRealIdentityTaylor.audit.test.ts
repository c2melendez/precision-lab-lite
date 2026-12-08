import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {simplifyRealExpression,taylorPolynomial,type RealIdentityAssumptions,ErrorCode} from "../src/engine/algebriteClient";
import {compileNumeric} from "../src/engine/numericFallback";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
function row(id:string,hash:string){
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(found).toHaveLength(1);
  expect(createHash("sha256").update(found[0]).digest("hex")).toBe(hash);
  return found[0];
}
const real={real:["x"]},pos={positive:["x"]},nz={real:["x"],nonzero:["x"]},odd={real:["x"],realOddRoots:true},neg={nonpositive:["x"]};
const signed=[-3,-0.5,0,0.5,3],positive=[0.125,0.5,1,2,8];
type Row=[string,string,string,RealIdentityAssumptions,string,string[],number[],(x:number)=>number];
const rows:Row[]=[
 ["SP-01","0dc8def00d899bd22e7f621febc0c3fa09377df360972a4ebee035044fd91f73","",real,"x",["x∈ℝ"],signed,x=>Math.log(Math.exp(x))],
 ["SP-02","7db2ff6c470432aa7018604da969456e527060e1bfaf2bae9aae94268a7519ff",",\\ x>0",pos,"x",["x>0"],positive,x=>Math.exp(Math.log(x))],
 ["SP-03","2d610223abcece5dcf4adbcac100df6710224376af59a13e123e807663b74d5b","",real,"abs(x)",["x∈ℝ"],signed,x=>Math.sqrt(x*x)],
 ["SP-04","eb7e959e355e92c30cfa55558f8617bc07e53d87f53282069b2dc15708ba444f","",odd,"x",["x∈ℝ","raíz cúbica real"],signed,x=>Math.cbrt(x**3)],
 ["SP-05","fe14cceb2620899c331b7d907137381d2cf491f0632a669adbda92ae11d38dfe",",\\ x>0",pos,"log(x)/2",["x>0"],positive,x=>Math.log(Math.sqrt(x))],
 ["SP-06","48894bfe87ee6267477fc4f0e0acd6c467906e62efd9502840065552c6788569","",nz,"2*log(abs(x))",["x∈ℝ","x≠0"],signed.filter(x=>x!==0),x=>Math.log(x*x)],
 ["SP-08","e6777db2390c23cb81628f8208821c4d97b2637dc57f4bde877badca9ca98082",",\\ x>0",pos,"x^(2/3)",["x>0"],positive,x=>Math.sqrt(x)*Math.cbrt(x)/x**(1/6)],
 ["SP-09","a115b85242d30ec0b96a05f6511749bc32873724341fe025c94ec828dd7e7372","",real,"tanh(x)",["x∈ℝ"],signed,x=>(Math.exp(x)-Math.exp(-x))/(Math.exp(x)+Math.exp(-x))],
 ["SP-10","b337e77dea818144ad81db31b97b631ef29d5071fa0306dce7254f74ca8fa861","",real,"log(cosh(x))",["x∈ℝ"],signed,x=>Math.log((Math.exp(x)+Math.exp(-x))/2)],
 ["SP-11","cf1fc25477d1cb554e37ffca9c4a3ae3d90c18f2cdd22b8bbcb1f845a9037c87",",\\ x\\le 0",neg,"-x",["x≤0"],[-9,-1,-0.25,0],x=>Math.sqrt(-x)*Math.sqrt(-x)],
];
function rejection(f:()=>unknown){try{f();}catch(e){return e;}throw Error("Unsupported domain accepted");}
describe("LER real simplification — original literals and explicit assumptions",()=>{
 for(const [id,hash,suffix,assumptions,expected,conditions,probes,oracle] of rows)it(id+": domain-preserving exact identity",()=>{
   const literal=row(id,hash).split("\x60")[1];
   expect(literal.endsWith(suffix)).toBe(true);
   const source=suffix?literal.slice(0,-suffix.length):literal;
   expect(source+suffix).toBe(literal);
   const parsed=parseExpression(source,"RAD").algebrite;
   const r=simplifyRealExpression(parsed,assumptions);
   expect(r.valueAlgebrite,parsed).toBe(expected);
   expect(r.conditions).toEqual(conditions);
   expect(r.reason).toBeTruthy();
   expect(rejection(()=>simplifyRealExpression(parsed,{}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   const fn=compileNumeric(r.valueAlgebrite.replace(/\blog\(/g,"ln("),"x");
   for(const x of probes)expect(fn(x)).toBeCloseTo(oracle(x),10);
 });
 it("SP-07: reciprocal log bases retain all four restrictions",()=>{
   const literal=row("SP-07","6eb6edb485299c4349442c39003e0e312e3ec5fde2c69997c802f82fb0a57a0b").split("\x60")[1];
   const suffix=",\\ a,b>0,\\ a,b\\neq 1";
   expect(literal.endsWith(suffix)).toBe(true);
   const parsed=parseExpression(literal.slice(0,-suffix.length),"RAD").algebrite;
   const assumptions={positive:["a","b"],notOne:["a","b"]};
   const r=simplifyRealExpression(parsed,assumptions);
   expect(r.valueAlgebrite,parsed).toBe("1");
   expect(new Set(r.conditions)).toEqual(new Set(["a>0","b>0","a≠1","b≠1"]));
   for(const [a,b] of [[0.25,2],[4,0.5],[3,7],[0.75,0.25]])expect(Math.log(b)/Math.log(a)*Math.log(a)/Math.log(b)).toBeCloseTo(Number(r.valueAlgebrite),12);
   expect(rejection(()=>simplifyRealExpression(parsed,{positive:["a","b"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
 it("keeps negative-root, excluded zero, and contradictory assumptions separate",()=>{
   expect(simplifyRealExpression("sqrt(t^2)",{real:["t"]}).valueAlgebrite).toBe("abs(t)");
   expect(rejection(()=>simplifyRealExpression("(t^3)^(1/3)",{real:["t"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(rejection(()=>simplifyRealExpression("ln(t^2)",{real:["t"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
   expect(rejection(()=>simplifyRealExpression("exp(ln(t))",{positive:["t"],nonpositive:["t"]}))).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
   expect(rejection(()=>simplifyRealExpression("sqrt(t^2+1)",{real:["t"]}))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
});
const taylorRows:[string,string,number,string,(x:number)=>number,number][]=[
 ["SP-19","97d05c9e1f2afc35ee81fb5ed9e7eee853bd11564c21698ffb9c6ba126a3455b",4,"1+x+x^2/2+x^3/6+x^4/24",Math.exp,5],
 ["SP-20","c3a1a7decc729349c47f75a9314d9c2c9e7254bbb94300dd06a3a947baf91ba8",4,"x-x^2/2+x^3/3-x^4/4",x=>Math.log1p(x),5],
 ["SP-21","b465bab2daff0b928daf7b86c847a1e8a25cd00c725824bc3b3d9770448524fd",3,"1+x/2-x^2/8+x^3/16",x=>Math.sqrt(1+x),4],
];
describe("LER Taylor polynomials: exact coefficients and local remainder controls",()=>{
 for(const [id,hash,order,expected,oracle,remainderOrder] of taylorRows)it(id+": original function, center and order",()=>{
   const source=row(id,hash);
   expect(source).toContain("en \x600\x60, orden "+order);
   const literal=source.split("\x60")[1];
   const parsed=parseExpression(literal,"RAD").algebrite;
   const r=taylorPolynomial(parsed,"x",0,order);
   expect(r).toMatchObject({valueAlgebrite:expected,center:0,order});
   const p=compileNumeric(r.valueAlgebrite,"x");
   for(const x of [-0.2,-0.1,0,0.1,0.2])
     expect(Math.abs(p(x)-oracle(x))).toBeLessThanOrEqual(2*Math.abs(x)**remainderOrder+1e-14);
 });
 it("changed order and variable are respected; unproved functions and centers refuse",()=>{
   expect(taylorPolynomial("exp(t)","t",0,2).valueAlgebrite).toBe("1+t+t^2/2");
   expect(taylorPolynomial("ln(1+t)","t",0,0).valueAlgebrite).toBe("0");
   expect(taylorPolynomial("sqrt(1+t)","t",0,1).valueAlgebrite).toBe("1+t/2");
   for(const [expr,center,order] of [["sin(t)",0,4],["exp(t)",1,4],["exp(t)",0,13]] as const)
      expect(rejection(()=>taylorPolynomial(expr,"t",center,order))).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
 });
});
