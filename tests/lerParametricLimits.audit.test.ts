import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcLimit} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";

type Values=Record<string,number>;
type Row=[string,string,string,string,string,string[],Values[],string];
const rows:Row[]=[
  [
    "LM-E-02",
    "\\lim_{x\\to 0}\\frac{a^{x}-1}{x},\\ a>0",
    "\\ln a",
    "x",
    "0",
    [
      "a"
    ],
    [
      {
        "a": 0.25
      },
      {
        "a": 1
      },
      {
        "a": 2
      },
      {
        "a": 5
      }
    ],
    "logA"
  ],
  [
    "LM-E-05",
    "\\lim_{x\\to 0}\\frac{a^{x}-b^{x}}{x},\\ a,b>0",
    "\\ln a-\\ln b",
    "x",
    "0",
    [
      "a",
      "b"
    ],
    [
      {
        "a": 0.5,
        "b": 4
      },
      {
        "a": 4,
        "b": 0.5
      },
      {
        "a": 3,
        "b": 3
      },
      {
        "a": 2,
        "b": 1
      }
    ],
    "logRatio"
  ],
  [
    "LM-M-03",
    "\\lim_{x\\to\\infty}\\left(1+\\frac{a}{x}\\right)^{x}",
    "e^{a}",
    "x",
    "oo",
    [
      "a"
    ],
    [
      {
        "a": -2
      },
      {
        "a": 0
      },
      {
        "a": 0.5
      },
      {
        "a": 3
      }
    ],
    "expA"
  ],
  [
    "LM-M-10",
    "\\lim_{x\\to 0}\\left(\\frac{a^{x}+b^{x}}{2}\\right)^{1/x},\\ a,b>0",
    "\\sqrt{ab}",
    "x",
    "0",
    [
      "a",
      "b"
    ],
    [
      {
        "a": 0.25,
        "b": 4
      },
      {
        "a": 2,
        "b": 8
      },
      {
        "a": 3,
        "b": 3
      },
      {
        "a": 8,
        "b": 2
      }
    ],
    "geomean"
  ],
  [
    "LM-M-11",
    "\\lim_{x\\to\\infty}\\left(\\frac{a^{1/x}+b^{1/x}}{2}\\right)^{x},\\ a,b>0",
    "\\sqrt{ab}",
    "x",
    "oo",
    [
      "a",
      "b"
    ],
    [
      {
        "a": 0.25,
        "b": 4
      },
      {
        "a": 2,
        "b": 8
      },
      {
        "a": 3,
        "b": 3
      },
      {
        "a": 8,
        "b": 2
      }
    ],
    "geomean"
  ],
  [
    "LM-M-15",
    "\\lim_{h\\to 0}\\frac{\\ln(x+h)-\\ln x}{h},\\ x>0",
    "\\frac{1}{x}",
    "h",
    "0",
    [
      "x"
    ],
    [
      {
        "x": 0.25
      },
      {
        "x": 1
      },
      {
        "x": 2
      },
      {
        "x": 5
      }
    ],
    "reciprocal"
  ],
  [
    "LM-M-16",
    "\\lim_{h\\to 0}\\frac{\\sqrt{x+h}-\\sqrt{x}}{h},\\ x>0",
    "\\frac{1}{2\\sqrt{x}}",
    "h",
    "0",
    [
      "x"
    ],
    [
      {
        "x": 0.25
      },
      {
        "x": 1
      },
      {
        "x": 2
      },
      {
        "x": 9
      }
    ],
    "sqrtDerivative"
  ]
];
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const oracle:Record<string,(v:Values)=>number>={
  logA:v=>Math.log(v.a),
  logRatio:v=>Math.log(v.a)-Math.log(v.b),
  expA:v=>Math.exp(v.a),
  geomean:v=>Math.sqrt(v.a*v.b),
  reciprocal:v=>1/v.x,
  sqrtDerivative:v=>1/(2*Math.sqrt(v.x)),
};

// Candidate diagnostics, not adjudication. The engine does not have an
// assumption argument in the UI channel; the engine receives explicit positive
// parameters extracted from the exact source suffix, not inferred from probes.
// Independent values probe the symbolic result under the printed domain.
// A constant, a numerical fallback, a missing free parameter or a residual
// limit variable cannot stand in for a symbolic result.
describe("LER parametric limits: source-anchored symbolic diagnostics",()=>{
  for(const [id,literal,answer,variable,point,parameters,probes,kind] of rows){
    it(id+": symbolic parameter dependence and independent in-domain probes",()=>{
      expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
      const lines=raw.toString("utf8").split(/\r?\n/).filter(line=>line.startsWith("| "+id+" |"));
      expect(lines).toHaveLength(1);
      const fields=lines[0].split("\x60");
      expect(fields[1]).toBe(literal);
      expect(fields[3]).toBe(answer);
      const body=literal.split(",\\ ")[0];
      const call=parseCalculusOperator(parseExpression(body,"RAD").algebrite);
      expect(call?.name).toBe("limit");
      if(!call)throw Error("Native limit operator not recognized");
      expect(call.args[1]).toBe(variable);
      expect(call.args[2]).toBe(point);
      expect(call.args[3]??"0").toBe("0");
      const suffix=literal.slice(body.length);
      const declared=suffix.match(/^,\\ ([a-z](?:,[a-z])*)>0$/)?.[1].split(",")??[];
      expect(declared).toEqual(kind==="expA"?[]:parameters);
      const pointNumber=point==="oo"?Infinity:0;
      if(declared.length){
        expect(()=>calcLimit(call.args[0],variable,point,pointNumber,"both")).toThrow();
        expect(()=>calcLimit(call.args[0],variable,point,pointNumber,"both",{positiveParameters:declared.slice(1)})).toThrow();
      }
      const result=calcLimit(call.args[0],variable,point,pointNumber,"both",{positiveParameters:declared});
      if(declared.length)expect(result.steps.some(s=>s.id==="parameter-domain"&&declared.every(p=>s.latex.includes(p+">0")))).toBe(true);
      expect(result.confidence).toBe("SYMBOLIC");
      const native=parseExpression(result.resultLatex,"RAD").algebrite.replace(/\blog\(/g,"ln(");
      const token=(symbol:string)=>new RegExp("(^|[^A-Za-z0-9_])"+symbol+"(?![A-Za-z0-9_])","g");
      expect(native).not.toMatch(token(variable));
      for(const p of parameters)expect(native).toMatch(token(p));
      for(const probe of probes){
        let specialized=native;
        for(const p of parameters)specialized=specialized.replace(token(p),(_,prefix)=>prefix+"("+probe[p]+")");
        const actual=compileNumeric(specialized,"q")(0),wanted=oracle[kind](probe);
        expect(Number.isFinite(actual),specialized).toBe(true);
        expect(Math.abs(actual-wanted),JSON.stringify({id,probe,native,actual,wanted})).toBeLessThanOrEqual(1e-7*Math.max(1,Math.abs(wanted)));
      }
    });
  }
});
