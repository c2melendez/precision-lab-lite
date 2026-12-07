import {describe,expect,it} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {parseExpression} from "../src/engine/parsing";
import {evaluate} from "../src/engine/algebriteClient";
import {detectIntervalEquationIntent} from "../src/engine/parsing/constrainedEquationIntent";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
import {solveMixedRealEquation,solveMixedRealSystem,solveMixedRealInterval} from "../src/engine/stepEngine/mixedRealEquation";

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
  it("keeps finite decimal logarithms precise when rendering a numeric root",()=>{
    expect(Number(evaluate("float(log(2.5))"))).toBeCloseTo(Math.log(2.5),14);
    expect(Number(evaluate("float(sqrt(2.5))"))).toBeCloseTo(Math.sqrt(2.5),14);
    expect(Number(evaluate("float(abs(-2.5))"))).toBeCloseTo(2.5,14);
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


const systems=[
 {id:"EC-M-15",inputs:["\\ln x+\\ln y=\\ln 6","x+y=5"],expected:[[2,3],[3,2]],residual:(x:number,y:number)=>[Math.log(x)+Math.log(y)-Math.log(6),x+y-5],domain:(x:number,y:number)=>x>0&&y>0,approx:false},
 {id:"EC-M-16",inputs:["e^{x}e^{y}=e^{5}","x-y=1"],expected:[[3,2]],residual:(x:number,y:number)=>[x+y-5,x-y-1],domain:(x:number,y:number)=>true,approx:false},
 {id:"EC-M-17",inputs:["\\sqrt{x}+\\sqrt{y}=5","x-y=5"],expected:[[9,4]],residual:(x:number,y:number)=>[Math.sqrt(x)+Math.sqrt(y)-5,x-y-5],domain:(x:number,y:number)=>x>=0&&y>=0,approx:false},
 {id:"EC-M-18",inputs:["y=e^{x}","y=x+2"],expected:[[-1.84140566043696,0.15859433956304],[1.14619322062058,3.14619322062058]],residual:(x:number,y:number)=>[y-Math.exp(x),y-x-2],domain:(x:number,y:number)=>y>0,approx:true},
];
describe("LER mixed real systems",()=>{
 for(const c of systems)it(c.id+": complete source-anchored real pairs",()=>{
   const row=source.split("\n").find(l=>l.includes("| "+c.id+" |"));
   for(const input of c.inputs)expect(row).toContain(input);
   const parsed=c.inputs.map(input=>parseExpression(input,"RAD"));
   expect(parsed.every(p=>p.isEquation)).toBe(true);
   const result=solveMixedRealSystem(parsed.map(p=>p.algebrite),["x","y"]);
   expect(result).not.toBeNull();
   expect(result!.approximate).toBe(c.approx);
   const pairs=result!.pairs.map(pair=>pair.map(Number)).sort((a,b)=>a[0]-b[0]);
   expect(pairs).toHaveLength(c.expected.length);
   pairs.forEach(([x,y],i)=>{
      expect(c.domain(x,y)).toBe(true);
      expect(Math.max(...c.residual(x,y).map(Math.abs))).toBeLessThan(1e-9);
      if(c.approx)expect(Math.max(Math.abs(x-c.expected[i][0]),Math.abs(y-c.expected[i][1]))).toBeLessThan(1e-8);
      else expect([x,y]).toEqual(c.expected[i]);
   });
 });
 it("rejects unsupported shapes and proves impossible positive/radical systems",()=>{
   const run=(a:string,b:string)=>solveMixedRealSystem([a,b].map(v=>parseExpression(v,"RAD").algebrite),["x","y"]);
   expect(run("\\ln x+\\ln y=\\ln 6","x+y=1")?.pairs).toEqual([]);
   expect(run("\\sqrt{x}+\\sqrt{y}=2","x-y=5")?.pairs).toEqual([]);
   expect(run("y=e^{x}","y=x")?.pairs).toEqual([]);
   expect(run("x^2+y^2=4","x+y=1")).toBeNull();
 });
});


// Frozen EC-R: principal square roots, odd real roots, rational powers,
// exact cardinality, and rejection of extraneous roots after squaring.
const radicalEquations=[
 {id:"EC-R-01",input:"\\sqrt{x}=3",expected:[9],domain:(x:number)=>x>=0,residual:(x:number)=>Math.sqrt(x)-3},
 {id:"EC-R-02",input:"\\sqrt[3]{x+1}=2",expected:[7],domain:(x:number)=>true,residual:(x:number)=>Math.cbrt(x+1)-2},
 {id:"EC-R-03",input:"\\sqrt{x+1}=x-1",expected:[3],domain:(x:number)=>x>=1,residual:(x:number)=>Math.sqrt(x+1)-(x-1)},
 {id:"EC-R-04",input:"\\sqrt{x^{2}-4}=\\sqrt{3x}",expected:[4],domain:(x:number)=>x>=2,residual:(x:number)=>Math.sqrt(x*x-4)-Math.sqrt(3*x)},
 {id:"EC-R-05",input:"\\sqrt{x+5}-\\sqrt{x}=1",expected:[4],domain:(x:number)=>x>=0,residual:(x:number)=>Math.sqrt(x+5)-Math.sqrt(x)-1},
 {id:"EC-R-06",input:"\\sqrt{2x+3}+\\sqrt{x-2}=4",expected:[3],domain:(x:number)=>x>=2,residual:(x:number)=>Math.sqrt(2*x+3)+Math.sqrt(x-2)-4},
 {id:"EC-R-07",input:"\\sqrt[3]{x}=x",expected:[-1,0,1],domain:(x:number)=>true,residual:(x:number)=>Math.cbrt(x)-x},
 {id:"EC-R-08",input:"\\sqrt{x}+\\sqrt[3]{x}=2",expected:[1],domain:(x:number)=>x>=0,residual:(x:number)=>Math.sqrt(x)+Math.cbrt(x)-2},
 {id:"EC-R-09",input:"x^{2/3}=4",expected:[-8,8],domain:(x:number)=>true,residual:(x:number)=>Math.cbrt(x)**2-4},
 {id:"EC-R-10",input:"\\left\\lvert\\sqrt{x}-2\\right\\rvert=1",expected:[1,9],domain:(x:number)=>x>=0,residual:(x:number)=>Math.abs(Math.sqrt(x)-2)-1}
];
describe("LER radical equations EC-R, exact source domain and complete real roots",()=>{
 for(const c of radicalEquations)it(c.id+": exact roots, original domain, residual and cardinality",()=>{
   const r=run(c.id,c.input);
   expect(r.truth).toBeUndefined();
   expect(r.approximate).toBeUndefined();
   expect(r.solutionsAlgebrite).toHaveLength(c.expected.length);
   const roots=r.solutionsAlgebrite.map(s=>{
     const matches=c.expected.filter(x=>evaluate("simplify(("+s+")-("+x+"))").trim()==="0");
     expect(matches,"native root "+s).toHaveLength(1);
     const x=matches[0];
     expect(c.domain(x)).toBe(true);
     expect(Math.abs(c.residual(x))).toBeLessThan(1e-9);
     return x;
   }).sort((a,b)=>a-b);
   expect(roots).toEqual(c.expected);
 });
 it("EC-R-11: negative target outside principal square root range",()=>{
   const r=run("EC-R-11","\\sqrt{x}=-2");
   expect(r.truth).toBe("contradiction");
   expect(r.solutionsAlgebrite).toEqual([]);
 });
});

describe("radical structural controls",()=>{
 const r=(left:string,right:string)=>solveMixedRealEquation(left,right,"x");
 it("generalizes rather than memorizing frozen rows",()=>{
   expect(r("((x+2)^(1/(3)))","3")?.solutionsAlgebrite).toEqual(["25"]);
   expect(r("9","x^(2/3)")?.solutionsAlgebrite).toEqual(["-27","27"]);
   expect(r("sqrt(x^2-12)","sqrt(4*x)")?.solutionsAlgebrite).toEqual(["6"]);
   expect(r("abs(sqrt(x)-3)","2")?.solutionsAlgebrite).toEqual(["1","25"]);
   expect(r("sqrt(x)+((x)^(1/(3)))","12")?.solutionsAlgebrite).toEqual(["64"]);
 });
 it("does not conflate real odd roots with complex polynomial equations",()=>{
   expect(r("x^2","-1")).toBeNull();
   expect(r("x^(2/3)","-1")?.truth).toBe("contradiction");
   expect(r("abs(sqrt(x)-3)","-1")?.truth).toBe("contradiction");
 });
});


// EC-T unconstrained part. Interval-specific rows are deliberately not
// reduced to unbounded equations: their endpoint semantics need a separate
// native interval contract.
describe("LER EC-T scalar mixed trigonometric/exponential equations",()=>{
 it("EC-T-06: unique real fixed point of cos",()=>{
   const r=run("EC-T-06","x=\\cos x");
   expect(r.approximate).toBe(true);
   expect(r.solutionsAlgebrite).toHaveLength(1);
   const x=Number(r.solutionsAlgebrite[0]);
   expect(Math.abs(x-0.739085133)).toBeLessThan(1e-8);
   expect(Math.abs(x-Math.cos(x))).toBeLessThan(1e-10);
   expect(Math.abs(x)).toBeLessThanOrEqual(1);
 });
 for(const c of [
   {id:"EC-T-07",input:"e^{x}-e^{-x}=2",roots:["log(1+sqrt(2))"],refs:[Math.log(1+Math.sqrt(2))],residual:(x:number)=>Math.exp(x)-Math.exp(-x)-2},
   {id:"EC-T-08",input:"\\ln(\\cosh x)=\\ln 2",roots:["-log(2+sqrt(3))","log(2+sqrt(3))"],refs:[-Math.log(2+Math.sqrt(3)),Math.log(2+Math.sqrt(3))],residual:(x:number)=>Math.log(Math.cosh(x))-Math.log(2)},
   {id:"EC-T-11",input:"\\arctan\\left(e^{x}\\right)=\\frac{\\pi}{4}",roots:["0"],refs:[0],residual:(x:number)=>Math.atan(Math.exp(x))-Math.PI/4}
 ])it(c.id+": exact complete real roots",()=>{
   const r=run(c.id,c.input);
   expect(r.approximate).toBeUndefined();
   expect(r.solutionsAlgebrite).toHaveLength(c.roots.length);
   const matched=r.solutionsAlgebrite.map(x=>{
     const indices=c.roots.map((b,i)=>evaluate("simplify(("+x+")-("+b+"))").trim()==="0"?i:-1).filter(i=>i>=0);
     expect(indices,"native root "+x).toHaveLength(1);
     expect(Math.abs(c.residual(c.refs[indices[0]]))).toBeLessThan(1e-10);
     return indices[0];
   });
   expect([...new Set(matched)].sort()).toEqual(c.roots.map((_,i)=>i));
 });
 it("EC-T-09: global hyperbolic identity",()=>{
   const r=run("EC-T-09","e^{x}=\\cosh x+\\sinh x");
   expect(r.truth).toBe("identity");
   expect(r.positiveDomainIdentity).not.toBe(true);
   expect(r.solutionsAlgebrite).toEqual([]);
 });
});


describe("LER EC-T explicit interval contracts",()=>{
 const cases=[
 {id:"EC-T-01",input:"\\ln(\\sin x)=0,\\quad x\\in(0,\\pi)",expected:["pi/2"]},
 {id:"EC-T-02",input:"e^{\\sin x}=1,\\quad x\\in[0,2\\pi]",expected:["0","pi","2*pi"]},
 {id:"EC-T-03",input:"\\sqrt{\\sin x}=\\frac{1}{2},\\quad x\\in[0,\\pi]",expected:["arcsin(1/4)","pi-arcsin(1/4)"]},
 {id:"EC-T-04",input:"\\ln(\\tan x)=0,\\quad x\\in\\left(0,\\frac{\\pi}{2}\\right)",expected:["pi/4"]},
 {id:"EC-T-05",input:"4^{\\sin^{2}x}+4^{\\cos^{2}x}=5,\\quad x\\in[0,2\\pi)",expected:["0","pi/2","pi","3*pi/2"]},
 {id:"EC-T-10",input:"\\sin\\left(\\ln x\\right)=0,\\quad x\\in\\left[1,e^{2\\pi}\\right]",expected:["1","exp(pi)","exp(2*pi)"]},
 {id:"EC-T-12",input:"\\sqrt{\\cos x}=\\cos x,\\quad x\\in[0,2\\pi)",expected:["0","pi/2","3*pi/2"]},
 ];
 const solve=(input:string)=>{
   const i=detectIntervalEquationIntent(input);expect(i).not.toBeNull();
   const p=parseExpression(i!.equationLatex,"RAD");
   expect(p.isEquation).toBe(true);expect(p.freeVariables).toEqual(["x"]);
   return solveMixedRealInterval(p.leftAlgebrite,p.rightAlgebrite,"x",i!);
 };
 for(const c of cases)it(c.id+": frozen literal interval and complete exact root set",()=>{
   expect(source.split("\n").find(l=>l.includes("| "+c.id+" |"))).toContain(c.input);
   const r=solve(c.input);expect(r).not.toBeNull();
   expect(r!.solutionsAlgebrite).toHaveLength(c.expected.length);
   const equal=(a:string,b:string)=>evaluate("simplify(("+a+")-("+b+"))").replace(/\s/g,"")==="0";
   expect(r!.solutionsAlgebrite.every((a,i)=>equal(a,c.expected[i]))).toBe(true);
 });
 it("preserves open/closed endpoints and period shifts",()=>{
   const r=solve("e^{\\sin x}=1, x\\in(0,2\\pi)");
   expect(r?.solutionsAlgebrite).toEqual(["pi"]);
   const s=solve("e^{\\sin x}=1, x\\in[-\\pi,0]");
   expect(s?.solutionsAlgebrite).toHaveLength(2);
   expect(detectIntervalEquationIntent("e^x=1,x\\in[foo,2\\pi]")).toBeNull();
 });
});


// IN-L/E: source-derived complete interval sets with open/closed boundaries.
// This diagnostic uses an independent small textual interval decoder for the
// solver's documented resultText contract; it does not evaluate the input
// inequality with Algebrite as its own oracle.
import {solveInequality,solveBoundedInequality} from "../src/engine/inequality";
import {detectIntervalInequalityIntent} from "../src/engine/parsing/constrainedEquationIntent";
type InSegment = [number,number,boolean,boolean];
const interval=(a:number,b:number,l=false,h=false):InSegment=>[a,b,l,h];
const INF=Infinity;
function negativeRoot(base:number):number {
  let lo=-1,hi=0;
  for(let i=0;i<80;i++){
    const m=(lo+hi)/2;
    if(base**m-m*m>0)hi=m;else lo=m;
  }
  return (lo+hi)/2;
}
const inCases:{id:string,input:string,expected:InSegment[]}[]=[
 {id:"IN-L-01",input:"\\ln x>1",expected:[interval(Math.E,INF)]},
 {id:"IN-L-02",input:"\\log_{1/2}x>2",expected:[interval(0,1/4)]},
 {id:"IN-L-03",input:"\\ln(x-1)\\le 0",expected:[interval(1,2,false,true)]},
 {id:"IN-L-04",input:"\\log_{2}x+\\log_{2}(x-1)<1",expected:[interval(1,2)]},
 {id:"IN-L-05",input:"(\\ln x)^{2}-\\ln x-2<0",expected:[interval(Math.exp(-1),Math.exp(2))]},
 {id:"IN-L-06",input:"\\ln\\left(x^{2}-4\\right)\\ge 0",expected:[interval(-INF,-Math.sqrt(5),false,true),interval(Math.sqrt(5),INF,true,false)]},
 {id:"IN-L-07",input:"\\lvert\\ln x\\rvert<1",expected:[interval(Math.exp(-1),Math.E)]},
 {id:"IN-L-08",input:"x\\ln x<0",expected:[interval(0,1)]},
 {id:"IN-L-09",input:"\\frac{\\ln x}{x}>0",expected:[interval(1,INF)]},
 {id:"IN-E-01",input:"e^{x}>2",expected:[interval(Math.log(2),INF)]},
 {id:"IN-E-02",input:"2^{x}\\le 8",expected:[interval(-INF,3,false,true)]},
 {id:"IN-E-03",input:"\\left(\\frac{1}{2}\\right)^{x}<\\frac{1}{4}",expected:[interval(2,INF)]},
 {id:"IN-E-04",input:"e^{2x}-3e^{x}+2<0",expected:[interval(0,Math.log(2))]},
 {id:"IN-E-05",input:"4^{x}-2^{x+1}-8>0",expected:[interval(2,INF)]},
 {id:"IN-E-06",input:"e^{-x^{2}}>\\frac{1}{e}",expected:[interval(-1,1)]},
 {id:"IN-E-07",input:"xe^{x}<0",expected:[interval(-INF,0)]},
 {id:"IN-E-08",input:"e^{x}\\ge x+1",expected:[interval(-INF,INF)]},
 {id:"IN-E-09",input:"e^{x}>x^{2}",expected:[interval(negativeRoot(Math.E),INF)]},
 {id:"IN-E-10",input:"2^{x}>x^{2}",expected:[interval(negativeRoot(2),2),interval(4,INF)]},
];
function inEndpoint(raw:string):number {
  const s=raw.trim().replace(/\s/g,"").replace(/^-\((.*)\)$/,"-$1");
  if(/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s))return Number(s);
  const pi=/^([+-]?)(\d+\*)?pi(?:\/([1-9]\d*))?$/.exec(s);
  if(pi)return (pi[1]==="-"?-1:1)*(pi[2]?Number(pi[2].slice(0,-1)):1)*Math.PI/Number(pi[3]??1);
  if(s==="log(2+sqrt(3))"||s==="ln(2+sqrt(3))")return Math.log(2+Math.sqrt(3));
  if(s==="-log(2+sqrt(3))"||s==="-ln(2+sqrt(3))")return -Math.log(2+Math.sqrt(3));
  const qpi=/^\(([+-]?\d+)\*pi\)\/([1-9]\d*)$/.exec(s);if(qpi)return Number(qpi[1])*Math.PI/Number(qpi[2]);
  const ang=/^(?:(\d+)\*?)?(pi)?([+-])?asin\(1\/4\)$/.exec(s);if(ang)return (ang[2]?Number(ang[1]??1)*Math.PI:0)+(ang[3]==="-"?-1:1)*Math.asin(1/4);
  const shifted=/^\((.+)\)([+-])(\d+)\*pi$/.exec(s);if(shifted)return inEndpoint(shifted[1])+(shifted[2]==="-"?-1:1)*Number(shifted[3])*Math.PI;
  if(s==="e")return Math.E;
  if(s==="e^(-1)"||s==="e^-1"||s==="1/e")return Math.exp(-1);
  if(s==="e^2"||s==="e^(2)")return Math.exp(2);
  const m=/^([+-]?)(log|ln|exp|sqrt)\(([+-]?\d+)\)$/.exec(s);
  if(m){const fn=m[2]==="sqrt"?Math.sqrt:m[2]==="exp"?Math.exp:Math.log;return (m[1]==="-"?-1:1)*fn(Number(m[3]));}
  const q=/^([+-]?\d+)\/([1-9]\d*)$/.exec(s);
  if(q)return Number(q[1])/Number(q[2]);
  throw Error("Unrecognized result endpoint: "+raw);
}
function decodeInSet(result:string):InSegment[]{
  if(["todos los números reales","x ∈ ℝ","ℝ"].includes(result.trim()))return [interval(-INF,INF)];
  return result.split(/\s+o\s+/).map(part=>{
    const point=/^x\s*=\s*(.+)$/.exec(part);
    if(point){const x=inEndpoint(point[1]);return interval(x,x,true,true);}
    const chain=/^(.+?)\s*(<=|<)\s*x\s*(<=|<)\s*(.+)$/.exec(part);
    if(chain)return interval(inEndpoint(chain[1]),inEndpoint(chain[4]),chain[2]==="<=",chain[3]==="<=");
    const ray=/^x\s*(<=|>=|<|>)\s*(.+)$/.exec(part);
    if(ray)return ray[1].startsWith("<")?interval(-INF,inEndpoint(ray[2]),false,ray[1]==="<="):interval(inEndpoint(ray[2]),INF,ray[1]===">=",false);
    throw Error("Unrecognized result interval: "+part);
  }).sort((a,b)=>a[0]-b[0]);
}
describe("LER IN-L/E complete inequality sets",()=>{
 for(const c of inCases)it(c.id+": native interval components and boundaries",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   expect(source.split("\n").find(l=>l.includes("| "+c.id+" |"))).toContain(c.input);
   const p=parseExpression(c.input,"RAD");
   expect(p.isInequality).toBe(true);
   expect(p.freeVariables).toEqual(["x"]);
   const r=solveInequality(p.algebrite,p.inequalityOperator!,"x");
   const actual=decodeInSet(r.resultText);
   expect(actual,r.resultText).toHaveLength(c.expected.length);
   for(let i=0;i<actual.length;i++){
     const a=actual[i],b=c.expected[i];
     expect(a.slice(2),r.resultText).toEqual(b.slice(2));
     for(let j=0;j<2;j++){
       if(!Number.isFinite(b[j] as number))expect(a[j]).toBe(b[j]);
       else expect(Math.abs((a[j] as number)-(b[j] as number)),r.resultText).toBeLessThan(1e-8);
     }
   }
 });
});


it("LER inequality route does not treat an unrecognized function as a known reduction",()=>{
  expect(solveInequality("(x^2)-(4)","<","x").resultText).toBe("-2 < x < 2");
  const p=parseExpression(String.raw`\log_{1/2}x>2`,"RAD");
  expect(p.isInequality).toBe(true);
  expect(p.freeVariables).toEqual(["x"]);
});


// IN-R/M/T: real branches, excluded poles, isolated points and explicitly
// bounded periodic sets. Preserve the literal input, even if unsupported;
// the test must not strip an interval or supply missing solver logic.
const angleA=Math.asin(1/4),hyperBound=Math.log(2+Math.sqrt(3));
const inRmtCases:{id:string,input:string,expected:InSegment[]}[]=[
 {id:"IN-R-01",input:"\\sqrt{x-2}<3",expected:[interval(2,11,true,false)]},
 {id:"IN-R-02",input:"\\sqrt[3]{x}<2",expected:[interval(-INF,8)]},
 {id:"IN-R-03",input:"\\frac{1}{\\sqrt{x}}<\\frac{1}{2}",expected:[interval(4,INF)]},
 {id:"IN-R-04",input:"\\sqrt{x^{2}-1}\\ge 2",expected:[interval(-INF,-Math.sqrt(5),false,true),interval(Math.sqrt(5),INF,true,false)]},
 {id:"IN-R-05",input:"\\sqrt{x+1}>x-1",expected:[interval(-1,3,true,false)]},
 {id:"IN-R-06",input:"\\sqrt{4-x^{2}}>x",expected:[interval(-2,Math.sqrt(2),true,false)]},
 {id:"IN-R-07",input:"\\sqrt{x^{2}+1}<x+1",expected:[interval(0,INF)]},
 {id:"IN-R-08",input:"\\sqrt{x}+\\sqrt{x+3}<3",expected:[interval(0,1,true,false)]},
 {id:"IN-R-09",input:"x^{2/3}>1",expected:[interval(-INF,-1),interval(1,INF)]},
 {id:"IN-M-01",input:"\\left(x^{2}-4\\right)\\ln x>0",expected:[interval(0,1),interval(2,INF)]},
 {id:"IN-M-02",input:"\\frac{\\ln x}{x^{2}-1}>0",expected:[interval(0,1),interval(1,INF)]},
 {id:"IN-M-03",input:"\\frac{e^{x}-1}{x^{2}-1}\\ge 0",expected:[interval(-1,0,false,true),interval(1,INF)]},
 {id:"IN-M-04",input:"\\sqrt{x}\\,(x-1)(x-3)\\le 0",expected:[interval(0,0,true,true),interval(1,3,true,true)]},
 {id:"IN-M-05",input:"\\left(x^{2}-1\\right)e^{x}<0",expected:[interval(-1,1)]},
 {id:"IN-M-06",input:"\\frac{e^{x}-1}{x}>0",expected:[interval(-INF,0),interval(0,INF)]},
 {id:"IN-M-07",input:"x\\ln x-x+1\\ge 0",expected:[interval(0,INF)]},
 {id:"IN-M-08",input:"\\ln x<\\sqrt{x}",expected:[interval(0,INF)]},
 {id:"IN-M-09",input:"\\sqrt{x}\\,\\ln x<0",expected:[interval(0,1)]},
 {id:"IN-T-01",input:"\\ln(\\sin x)<0,\\quad x\\in(0,\\pi)",expected:[interval(0,Math.PI/2),interval(Math.PI/2,Math.PI)]},
 {id:"IN-T-02",input:"e^{\\cos x}>1,\\quad x\\in[0,2\\pi]",expected:[interval(0,Math.PI/2,true,false),interval(3*Math.PI/2,2*Math.PI,false,true)]},
 {id:"IN-T-03",input:"\\sqrt{\\cos x}\\ge\\frac{\\sqrt{2}}{2},\\quad x\\in[-\\pi,\\pi]",expected:[interval(-Math.PI/3,Math.PI/3,true,true)]},
 {id:"IN-T-04",input:"e^{x}\\sin x>0,\\quad x\\in(0,2\\pi)",expected:[interval(0,Math.PI)]},
 {id:"IN-T-05",input:"\\sqrt{\\lvert\\sin x\\rvert}<\\frac{1}{2},\\quad x\\in[0,2\\pi)",expected:[interval(0,angleA,true,false),interval(Math.PI-angleA,Math.PI+angleA),interval(2*Math.PI-angleA,2*Math.PI)]},
 {id:"IN-T-06",input:"\\ln(\\cosh x)<\\ln 2",expected:[interval(-hyperBound,hyperBound)]},
 {id:"IN-T-07",input:"\\arctan\\left(e^{x}\\right)>\\frac{\\pi}{4}",expected:[interval(0,INF)]},
];
describe("LER IN-R/M/T real interval and domain witnesses",()=>{
 for(const c of inRmtCases)it(c.id+": original literal, complete real set and boundary membership",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   expect(source.split("\n").find(l=>l.includes("| "+c.id+" |"))).toContain(c.input);
   const intent=detectIntervalInequalityIntent(c.input);
   const p=parseExpression(intent?intent.equationLatex:c.input,"RAD");
   expect(p.isInequality).toBe(true);
   expect(p.freeVariables).toEqual(["x"]);
   const r=intent?solveBoundedInequality(p.algebrite,p.inequalityOperator!,"x",intent):solveInequality(p.algebrite,p.inequalityOperator!,"x");
   expect(r).not.toBeNull();
   if(!r)throw Error("Bounded inequality unsupported");
   const actual=decodeInSet(r.resultText);
   expect(actual,r.resultText).toHaveLength(c.expected.length);
   for(let i=0;i<actual.length;i++){
     const a=actual[i],b=c.expected[i];
     expect(a.slice(2),r.resultText).toEqual(b.slice(2));
     for(let j=0;j<2;j++){
       if(!Number.isFinite(b[j] as number))expect(a[j]).toBe(b[j]);
       else expect(Math.abs((a[j] as number)-(b[j] as number)),r.resultText).toBeLessThan(1e-8);
     }
   }
 });
});


// LM-L/E/R: derive expected values independently by Taylor coefficients,
// rationalization and asymptotic growth. Keep source literal incl. direction.
// Two exponential rows with free parameter assumptions are not in this batch.
import {calcLimit} from "../src/engine/stepEngine/calculus";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
type LMDir="both"|"left"|"right";
type LMRow=[string,string,LMDir,number|"DNE"];
const lmLER:LMRow[]=[
 ["LM-L-01","0","both",1],["LM-L-02","0","both",3],["LM-L-03","1","both",1],
 ["LM-L-04","0","both",1/2],["LM-L-05","0","right",-Infinity],["LM-L-06","0","both",-Infinity],
 ["LM-L-07","oo","both",0],["LM-L-08","oo","both",0],["LM-L-09","oo","both",2],
 ["LM-L-10","0","right",0],["LM-L-11","oo","both",0],["LM-L-12","1","both",1/2],
 ["LM-L-13","0","right",-1/2],["LM-L-14","oo","both",1],["LM-L-15","-oo","both",1],
 ["LM-E-01","0","both",1],["LM-E-03","0","both",2/3],["LM-E-04","0","both",1/2],
 ["LM-E-06","-oo","both",0],["LM-E-07","oo","both",0],["LM-E-08","oo","both",Infinity],
 ["LM-E-09","oo","both",0],["LM-E-10","oo","both",0],["LM-E-11","oo","both",1],
 ["LM-E-12","oo","both",1/2],["LM-E-13","0","right",0],["LM-E-14","0","left",Infinity],
 ["LM-E-15","0","both","DNE"],["LM-E-16","0","both",0],["LM-E-17","0","both",0],
 ["LM-R-01","0","both",1/2],["LM-R-02","0","both",1/3],["LM-R-03","4","both",1/4],
 ["LM-R-04","8","both",1/12],["LM-R-05","0","both",1],["LM-R-06","0","both",-1/8],
 ["LM-R-07","oo","both",1/2],["LM-R-08","oo","both",0],["LM-R-09","oo","both",1/2],
 ["LM-R-10","oo","both",1/3],["LM-R-11","oo","both",1],["LM-R-12","-oo","both",-1],
 ["LM-R-13","-oo","both",-2],["LM-R-14","0","right",0],["LM-R-15","0","both","DNE"]
];
function lmReadValue(latex:string):number {
 const v=latex.replace(/\s|\\left|\\right/g,"");
 if(v==="\\infty"||v==="+\\infty")return Infinity;
 if(v==="-\\infty")return -Infinity;
 const frac=/^([+-]?)\\(?:d?frac)\{([+-]?\d+)\}\{([1-9]\d*)\}$/.exec(v);
 if(frac)return (frac[1]==="-"?-1:1)*Number(frac[2])/Number(frac[3]);
 const plain=/^([+-]?\d+)\/([1-9]\d*)$/.exec(v);
 if(plain)return Number(plain[1])/Number(plain[2]);
 if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v))return Number(v);
 throw Error("Unrecognized limit result: "+latex);
}
describe("LER LM-L/E/R literal limits",()=>{
 for(const [id,point,direction,expected] of lmLER)it(id+": frozen literal limit and independent value",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   const row=source.split("\n").find(l=>l.includes("| "+id+" |"));
   expect(row).toBeDefined();
   const literal=row!.split("\x60")[1];
   expect(literal.startsWith("\\lim_")).toBe(true);
   const call=parseCalculusOperator(parseExpression(literal,"RAD").algebrite);
   expect(call?.name).toBe("limit");
   if(!call)throw Error("Literal limit not parsed");
   expect(call.args[1]).toBe("x");
   expect(call.args[2]).toBe(point);
   expect(call.args[3]??"0").toBe(direction==="right"?"1":direction==="left"?"-1":"0");
   const n=point==="oo"?Infinity:point==="-oo"?-Infinity:Number(point);
   const compute=()=>calcLimit(call.args[0],"x",point,n,direction);
   if(expected==="DNE"){
      let caught:unknown;
      try{compute();}catch(err){caught=err;}
      expect(caught).toMatchObject({message:expect.stringMatching(/no existe.*laterales/i)});
      return;
   }
   const result=compute();
   const actual=lmReadValue(result.resultLatex);
   if(!Number.isFinite(expected))expect(actual).toBe(expected);
   else if(result.confidence==="NUMERIC_FALLBACK"){
     // Numerical witness only, not symbolic certification.
     expect(Math.abs(actual-expected),result.resultLatex).toBeLessThan(1e-6);
   }else expect(actual,result.resultLatex).toBe(expected);
 });
 it("LM side controls: unequal lateral values cannot become a bilateral limit",()=>{
   expect(lmReadValue(calcLimit("abs(x)/x","x","0",0,"left").resultLatex)).toBe(-1);
   expect(lmReadValue(calcLimit("abs(x)/x","x","0",0,"right").resultLatex)).toBe(1);
 });
});


describe("LER limit families: independent asymptotic controls",()=>{
  const variants:[string,string,string,LMDir,number][]=[
    ["ln(x)/x^3","x","oo","both",0],
    ["ln(t)/t^17","t","oo","both",0],
    ["x^7*ln(x)","x","0","right",0],
    ["t^2*ln(t)","t","0","right",0],
    ["e^x/x^7","x","oo","both",Infinity],
    ["exp(3*t)/t^17","t","oo","both",Infinity],
    ["e^(-2/x^4)","x","0","both",0],
    ["exp(-7/t^6)/t^3","t","0","both",0],
    ["e^(-3/x^2)/x^11","x","0","left",0],
    ["exp(-5/t^3)","t","0","right",0],
    ["e^(-5/x^3)","x","0","left",Infinity],
    ["e^(-2/x)","x","0","left",Infinity],
  ];
  for(const [expr,v,point,direction,expected] of variants)it("symbolic family: "+expr+" "+direction,()=>{
    const result=calcLimit(expr,v,point,point==="oo"?Infinity:0,direction);
    expect(result.confidence).toBe("SYMBOLIC");
    expect(lmReadValue(result.resultLatex)).toBe(expected);
  });
  it("odd exponent gives different lateral limits, not zero",()=>{
    let caught:unknown;
    try{calcLimit("exp(-5/x^3)","x","0",0,"both");}catch(err){caught=err;}
    expect(caught).toMatchObject({message:expect.stringMatching(/no existe.*laterales/i)});
  });
});


// Source-backed nonparametric LM-M/T batch. Parameter-dependent rows,
// variable-order radicals and multivariate limits retain separate obligations.
const lmMT:LMRow[]=[
 ["LM-M-01","oo","both",Math.E],["LM-M-02","0","both",Math.E],
 ["LM-M-06","oo","both",1],["LM-M-07","0","right",1],
 ["LM-M-08","0","right",1],["LM-M-09","oo","both",1],
 ["LM-M-17","0","both","DNE"],["LM-M-18","0","both",Infinity],
 ["LM-T-01","0","both",1],["LM-T-02","0","both",-1/2],
 ["LM-T-03","0","both",3/2],["LM-T-05","0","both",1],
 ["LM-T-07","0","both",1],["LM-T-16","oo","both",0],
 ["LM-T-17","oo","both",0],["LM-T-20","0","both","DNE"],
];
function lmMTValue(latex:string):number {
 const v=latex.replace(/\s|\\left|\\right/g,"");
 if(v==="e"||v==="\\mathrm{e}")return Math.E;
 return lmReadValue(latex);
}
describe("LER LM-M/T nonparametric literal limits",()=>{
 for(const [id,point,direction,expected] of lmMT)it(id+": source literal and independent limit",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   const row=source.split("\n").find(l=>l.includes("| "+id+" |"));
   expect(row).toBeDefined();
   const literal=row!.split("\x60")[1];
   const call=parseCalculusOperator(parseExpression(literal,"RAD").algebrite);
   expect(call?.name).toBe("limit");
   if(!call)throw Error("Literal limit not parsed");
   expect(call.args[1]).toBe("x");
   expect(call.args[2]).toBe(point);
   expect(call.args[3]??"0").toBe(direction==="right"?"1":"0");
   const compute=()=>calcLimit(call.args[0],"x",point,point==="oo"?Infinity:0,direction);
   if(expected==="DNE"){
      let caught:unknown;
      try{compute();}catch(err){caught=err;}
      expect(caught).toMatchObject({message:expect.stringMatching(id==="LM-T-20"?/no existe.*oscilaci/i:/no existe.*laterales/i)});
      return;
   }
   const result=compute();
   expect(result.confidence).toBe("SYMBOLIC");
   expect(lmMTValue(result.resultLatex)).toBe(expected);
 });
 it("mixed limits use derived coefficients and variable names, not row constants",()=>{
   expect(calcLimit("(1+3/t)^t","t","oo",Infinity,"both").resultLatex).toBe("e^{3}");
   expect(calcLimit("(1+5*t)^(1/t)","t","0",0,"both").resultLatex).toBe("e^{5}");
   expect(calcLimit("(1+7/t^3)^t","t","oo",Infinity,"both").resultLatex).toBe("1");
   expect(lmReadValue(calcLimit("ln(cos(3*t))/t^2","t","0",0,"both").resultLatex)).toBe(-9/2);
   expect(lmReadValue(calcLimit("exp(-4*t)*cos(t)","t","oo",Infinity,"both").resultLatex)).toBe(0);
 });
});


describe("LER reciprocal power poles: symbolic sign and parity",()=>{
 for(const [expr,side,want] of [
   ["3/t^4","both",Infinity],["3/t^3","right",Infinity],
   ["3/t^3","left",-Infinity],["-2/t^4","both",-Infinity],
   ["-2/t^5","right",-Infinity],["-2/t^5","left",Infinity],
 ] as [string,LMDir,number][])it(expr+" "+side,()=>{
   const result=calcLimit(expr,"t","0",0,side);
   expect(result.confidence).toBe("SYMBOLIC");
   expect(lmReadValue(result.resultLatex)).toBe(want);
 });
 it("odd pole has no two-sided limit",()=>{
   let caught:unknown;
   try{calcLimit("7/t^9","t","0",0,"both");}catch(err){caught=err;}
   expect(caught).toMatchObject({message:expect.stringMatching(/no existe.*laterales/i)});
 });
 it("a non-pole is not made infinite",()=>{
   expect(lmReadValue(calcLimit("3/t^4","t","1",1,"both").resultLatex)).toBe(3);
 });
});


// Next frozen nonparametric limit batch. The exact literal is parsed from
// the immutable source. Analytic constants are not obtained from the engine.
const lmMT2:[string,string,LMDir,number][]=[
 ["LM-M-04","oo","both",Math.exp(2)],["LM-M-05","oo","both",Math.exp(2)],
 ["LM-M-14","oo","both",1],
 ["LM-T-04","0","both",1/2],["LM-T-06","0","both",1],
 ["LM-T-08","0","both",Math.exp(-1/2)],["LM-T-09","0","both",Math.exp(-1/6)],
 ["LM-T-10","oo","both",Math.exp(-1/2)],["LM-T-11","pi/4","both",Math.exp(-1)],
 ["LM-T-12","pi/2","both",1],["LM-T-13","0","right",1],
 ["LM-T-14","0","both",1/2],["LM-T-15","pi/2","left",0],
 ["LM-T-18","oo","both",Math.PI/2],["LM-T-19","oo","both",Math.log(2)]
];
function lmMTExactValue(latex:string):number {
 const v=latex.replace(/\s|\\left|\\right/g,"");
 if(v==="e")return Math.E;
 const power=/^e\^\{(-?\d+)\}$/.exec(v);
 if(power)return Math.exp(Number(power[1]));
 const frac=/^e\^\{(-?)\\frac\{(\d+)\}\{(\d+)\}\}$/.exec(v);
 if(frac)return Math.exp((frac[1]==="-"?-1:1)*Number(frac[2])/Number(frac[3]));
 if(v==="\\frac{\\pi}{2}")return Math.PI/2;
 if(v==="\\ln2"||v==="\\ln(2)"||v==="\\log(2)")return Math.log(2);
 return lmReadValue(v);
}
describe("LER LM-M/T second literal batch",()=>{
 for(const [id,point,direction,expected] of lmMT2)it(id+": frozen source exact symbolic limit",()=>{
   expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
   const row=source.split("\n").find(l=>l.includes("| "+id+" |"));
   expect(row).toBeDefined();
   const literal=row!.split("\x60")[1];
   const call=parseCalculusOperator(parseExpression(literal,"RAD").algebrite);
   expect(call?.name).toBe("limit");
   if(!call)throw Error("Literal limit not parsed");
   expect(call.args[1]).toBe("x");
   expect(call.args[2].replace(/[()\s]/g,"")).toBe(point);
   expect(call.args[3]??"0").toBe(direction==="right"?"1":direction==="left"?"-1":"0");
   const n=point==="oo"?Infinity:point==="pi/4"?Math.PI/4:point==="pi/2"?Math.PI/2:0;
   const result=calcLimit(call.args[0],"x",call.args[2],n,direction);
   expect(result.confidence).toBe("SYMBOLIC");
   expect(lmMTExactValue(result.resultLatex)).toBe(expected);
 });
 it("derived power coefficients and dominance controls",()=>{
   expect(calcLimit("((t+2)/(t-3))^t","t","oo",Infinity,"both").resultLatex).toBe("e^{5}");
   expect(calcLimit("((t^3+4)/(t^3-2))^(t^3)","t","oo",Infinity,"both").resultLatex).toBe("e^{6}");
   expect(calcLimit("(2^t+7^t)/(2^t-7^t)","t","oo",Infinity,"both").resultLatex).toBe("-1");
   expect(calcLimit("(exp(3*t)-exp(3*sin(t)))/(t-sin(t))","t","0",0,"both").resultLatex).toBe("3");
 });
});


describe("named inverse hyperbolic operators preserve explicit argument scope",()=>{
 for(const [fn,arg] of [["asinh","x"],["acosh","t"],["atanh","z"]])it(fn+" named operator",()=>{
   const bare=parseExpression("\\operatorname{"+fn+"} "+arg+"-1","RAD");
   const parenthesized=parseExpression("\\operatorname{"+fn+"}("+arg+")-1","RAD");
   const canonical=parseExpression("\\"+fn+"("+arg+")-1","RAD");
   expect(bare.algebrite).toBe(canonical.algebrite);
   expect(parenthesized.algebrite).toBe(canonical.algebrite);
   expect(bare.freeVariables).toEqual([arg]);
 });
 it("a named inverse function without an argument is not a product",()=>{
   expect(()=>parseExpression("\\operatorname{asinh}","RAD")).toThrow();
 });
});

it("inverse hyperbolic alias preserves operator boundary even with no source whitespace",()=>{
 const direct=parseExpression("\\operatorname{arsinh}x-\\ln x","RAD");
 const canonical=parseExpression("\\asinh(x)-\\ln(x)","RAD");
 expect(direct.algebrite).toBe(canonical.algebrite);
 expect(direct.freeVariables).toEqual(["x"]);
});

it("preserves TR324 LM-HI-05 canonical logarithm formatting across LER",()=>{
 expect(calcLimit("asinh(t)-log(t)","t","oo",Infinity,"both").resultLatex).toBe("\\ln 2");
});
