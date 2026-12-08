import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDefiniteIntegral} from "../src/engine/stepEngine/calculus";
import type {DefiniteIntegralAssumptions} from "../src/engine/stepEngine/conditionalDefiniteIntegral";
import {ErrorCode} from "../src/engine/algebriteClient";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
type Row=[string,string,string,DefiniteIntegralAssumptions,string,string];
const rows:Row[]=[
 ["ID-E-06","d05a1d9f20d4acb0b1ebdbf00c1df1cf03317f21371d72b28b2ee9992a34968e","\\ n\\in\\mathbb{N}",{naturalParameters:["n"]},"n!","n\\in\\mathbb{N}"],
 ["ID-E-07","4a7501c282e11d922aa30598f073b2b3dffdd9f587a551c8edeecd4b34dce94b","\\ s>0",{positiveParameters:["s"]},"\\Gamma(s)","s>0"],
 ["ID-M-14","32a8a579d9c30a80c3bd6ce4a1fdc25eb06a0d8d1fd054a2c22fb7d91b425105","\\ a>0",{positiveParameters:["a"],realParameters:["b"]},"\\frac{a}{a^{2}+b^{2}}","a>0,\\ b\\in\\mathbb{R}"],
 ["ID-R-14","0a76c06a1dbf8443512d6ebf7d36a0474a9811f81f4b4306791e343bbbad0200","",{realParameters:["p"]},"\\begin{cases}\\frac{1}{p-1}&\\text{si }p>1\\\\\\text{diverge}&\\text{si }p\\le 1\\end{cases}","p\\in\\mathbb{R}"],
 ["ID-R-15","1cadac0d5e54e1c2564a6013816c2ec9f8b6cb1faea505d9deb8ae31100c37c6","",{realParameters:["p"]},"\\begin{cases}\\frac{1}{1-p}&\\text{si }p<1\\\\\\text{diverge}&\\text{si }p\\ge 1\\end{cases}","p\\in\\mathbb{R}"],
];

describe("LER parametric definite integrals: native exact conditional result",()=>{
  for(const [id,sha,condition,assumptions,expected,domain] of rows)it(id+": original source and complete conditional result",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(found).toHaveLength(1);
    expect(createHash("sha256").update(found[0]).digest("hex")).toBe(sha);
    const literal=found[0].split("\x60")[1];
    // Do not silently remove a condition: assert its exact source identity
    // and pass the reviewed assumption to the calculation API explicitly.
    const suffix=condition?","+condition:"";
    if(condition)expect(literal.endsWith(suffix)).toBe(true);
    const expression=condition?literal.slice(0,-suffix.length):literal;
    expect(expression+suffix).toBe(literal);
    expect(expression.replaceAll("\\,", "")).not.toContain(",");
    expect(expression).toMatch(/^\\int_/);
    const parsed=parseExpression(expression,"RAD").algebrite;
    const call=parseCalculusOperator(parsed);
    expect(call?.name).toBe("defintegral");
    expect(call?.args[3]).toBe("x");
    const result=calcDefiniteIntegral(parsed,"x",123,456,assumptions);
    expect(result.confidence).toBe("SYMBOLIC");
    expect(result.resultLatex).toBe(expected);
    expect(result.steps.find(s=>s.id==="parameter-domain")?.latex).toBe(domain);
    expect(()=>calcDefiniteIntegral(parsed,"x",123,456)).toThrow();
    if(id==="ID-M-14")expect(()=>calcDefiniteIntegral(parsed,"x",123,456,{positiveParameters:["a"]})).toThrow();
    if(id==="ID-R-14"||id==="ID-R-15"){
      expect(found[0]).toContain("diverge si");
      expect(result.resultLatex).toContain("\\text{diverge}");
    }else{
      expect(found[0].split("\x60")[3].replace(/[{}\s]/g,"")).toBe(expected.replace(/[{}\s]/g,""));
    }
  });
});
describe("parametric integral controls outside the frozen source",()=>{
  it("retains variable names, orientation and domain",()=>{
    const result=calcDefiniteIntegral("t^k*exp(-t)","t",Infinity,0,{naturalParameters:["k"]});
    expect(result.resultLatex).toBe("-k!");
    expect(calcDefiniteIntegral("1/t^q","t",1,Infinity,{realParameters:["q"]}).resultLatex)
      .toBe("\\begin{cases}\\frac{1}{q-1}&\\text{si }q>1\\\\\\text{diverge}&\\text{si }q\\le 1\\end{cases}");
  });
  it("does not transfer convergence from a different interval, condition or integrand",()=>{
    for(const [expr,lo,hi] of [["t^k*exp(t)",0,Infinity],["t^k*exp(-t)",1,Infinity],["1/t^q",2,Infinity]] as const){
      let failure:unknown;
      try{calcDefiniteIntegral(expr,"t",lo,hi,{naturalParameters:["k"],realParameters:["q"]});}catch(e){failure=e;}
      expect(failure).toMatchObject({code:ErrorCode.UNSUPPORTED_OPERATION});
    }
  });
});
