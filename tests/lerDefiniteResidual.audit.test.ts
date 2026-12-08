import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";
import {ErrorCode} from "../src/engine/algebriteClient";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const {PI,E,LN2,log,sqrt,exp}=Math;
const sum=(n:number,f:(k:number)=>number)=>Array.from({length:n},(_,i)=>f(i)).reduce((a,b)=>a+b,0);
const factorial=(n:number)=>Array.from({length:n},(_,i)=>i+1).reduce((a,b)=>a*b,1);
// Independent convergent series and endpoint formulas. No native engine or
// production helper generates the oracle. Decimal-only evidence is REVIEW.
const gamma=sum(10000,k=>1/(k+1))-log(10000)-1/20000;
const catalan=sum(10000,k=>(-1)**k/(2*k+1)**2);
const gaussianUnit=sum(24,k=>(-1)**k/(factorial(k)*(2*k+1)));
const sineIntegralUnit=sum(16,k=>(-1)**k/(factorial(2*k+1)*(2*k+1)));
const ellipseHalf=PI/2*(1-sum(40,i=>{const n=i+1;let c=1;for(let k=1;k<=n;k++)c*= (2*k-1)/(2*k);return c*c*0.5**n/(2*n-1);}));
type Row=[string,number|"diverges"];
const rows:Row[]=[
 ["ID-E-04",1],["ID-E-05",2],["ID-E-08",sqrt(PI)/2],["ID-E-09",sqrt(2*PI)],["ID-E-10",1/2],
 ["ID-E-12",PI**2/6],["ID-E-13",2*sum(10000,k=>1/(k+1)**3)],["ID-E-14",PI**2/12],
 ["ID-E-15",LN2],["ID-E-16",-gamma],["ID-L-12",0],
 ["ID-M-01",2*exp(1.5)/9+4/9],["ID-M-02",PI/2-1],["ID-M-03",LN2/2],["ID-M-04",PI/2],
 ["ID-M-05",PI],["ID-M-06",(1+exp(PI))/2],["ID-M-07",E-1],["ID-M-08",-1/2],
 ["ID-M-09",PI*LN2/8],["ID-M-10",-PI*LN2/2],["ID-M-11",PI/2],["ID-M-12",PI/2],["ID-M-13",1/2],
 ["ID-M-15",catalan],["ID-M-16",gaussianUnit],["ID-M-17",sineIntegralUnit],["ID-M-18",ellipseHalf],
 ["ID-M-19",log(1+sqrt(2))-sqrt(2)+1],["ID-M-20",3*LN2-1.5*log(3)],
 ["ID-R-12",1],["ID-R-13","diverges"],["ID-R-16",PI/8],["ID-R-17",PI],
 ["ID-R-18",sqrt(PI)/2],["ID-R-19",4],["ID-R-20",2*sqrt(2)],["ID-R-21",4*sqrt(2)],
];

describe("LER residual scalar definite integrals: frozen literal channel and independent oracle",()=>{
  for(const [id,expected] of rows)it(id+": original definite integral and independent result",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(found).toHaveLength(1);
    const literal=found[0].split("\x60")[1];
    expect(literal).toMatch(/^\\int_/);
    if(expected==="diverges")expect(found[0]).toContain("| diverge");
    else expect(found[0].split("\x60")[3]).toBeTruthy();
    const parsed=parseExpression(literal,"RAD").algebrite;
    const call=parseCalculusOperator(parsed);
    expect(call?.name).toBe("defintegral");
    expect(call?.args[3]).toBe("x");
    if(expected==="diverges"){
      let failure:unknown;
      try{calcDefiniteIntegral(parsed,"x",123,456);}catch(error){failure=error;}
      expect(failure).toMatchObject({code:ErrorCode.DOMAIN_ERROR});
      return;
    }
    const result=calcDefiniteIntegral(parsed,"x",123,456);
    const value=result.resultLatex.trim();
    expect(value).not.toBe("");
    const direct=Number(value);
    const actual=Number.isFinite(direct)?direct:compileNumeric(parseExpression(value,"RAD").algebrite.replace(/\blog\(/g,"ln("),"q")(0);
    expect(Number.isFinite(actual),value).toBe(true);
    expect(Math.abs(actual-expected),JSON.stringify({id,parsed,value,actual,expected,confidence:result.confidence})).toBeLessThanOrEqual(2e-6*Math.max(1,Math.abs(expected)));
  });
});


describe("improper and endpoint rules: independent boundary and near-match controls",()=>{
  it("evaluates reversed tails and changed finite lower bounds",()=>{
    expect(Number(calcDefiniteIntegral("1/(t^2)","t",2,Infinity).resultLatex)).toBeCloseTo(0.5,12);
    expect(Number(calcDefiniteIntegral("exp(-t)","t",Infinity,1).resultLatex)).toBeCloseTo(-1/Math.E,12);
    expect(Number(calcDefiniteIntegral("1/sqrt(t*(1-t))","t",1,0).resultLatex)).toBeCloseTo(-Math.PI,12);
  });
  it("rejects domain crossings, divergent tails and unknown infinite shapes",()=>{
    const cases:[string,number,number,string][]=[
      ["1/(t^2)",-1,Infinity,ErrorCode.DOMAIN_ERROR],
      ["1/sqrt(t)",1,Infinity,ErrorCode.DOMAIN_ERROR],
      ["sqrt(t*(1-t))",-0.01,1,ErrorCode.DOMAIN_ERROR],
      ["acoth(t)",-2,2,ErrorCode.DOMAIN_ERROR],
      ["cos(t)",0,Infinity,ErrorCode.UNSUPPORTED_OPERATION],
      ["exp(t)",0,Infinity,ErrorCode.UNSUPPORTED_OPERATION],
      ["sin(t)/t^3",0,Infinity,ErrorCode.UNSUPPORTED_OPERATION],
    ];
    for(const [expr,lo,hi,code] of cases){
      let error:unknown;
      try{calcDefiniteIntegral(expr,"t",lo,hi);}catch(e){error=e;}
      expect(error,expr).toMatchObject({code});
    }
  });
});
