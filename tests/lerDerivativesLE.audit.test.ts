import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDerivative} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const rows:[string,string,string,string,number,number[]][]=[
  [
    "DV-L-01",
    "\\frac{d}{dx}\\ln x",
    "ln(x)",
    "1/x",
    1,
    [
      0.5,
      2,
      4
    ]
  ],
  [
    "DV-L-03",
    "\\frac{d}{dx}\\ln\\left(x^{2}+1\\right)",
    "ln(x^2+1)",
    "2*x/(x^2+1)",
    1,
    [
      -2,
      0,
      3
    ]
  ],
  [
    "DV-L-04",
    "\\frac{d}{dx}\\ln\\lvert x\\rvert",
    "ln(abs(x))",
    "1/x",
    1,
    [
      -3,
      -0.5,
      2
    ]
  ],
  [
    "DV-L-05",
    "\\frac{d}{dx}\\ln(\\ln x)",
    "ln(ln(x))",
    "1/(x*ln(x))",
    1,
    [
      1.5,
      2,
      4
    ]
  ],
  [
    "DV-L-06",
    "\\frac{d}{dx}\\left(x\\ln x-x\\right)",
    "x*ln(x)-x",
    "ln(x)",
    1,
    [
      0.5,
      2,
      4
    ]
  ],
  [
    "DV-L-07",
    "\\frac{d}{dx}\\ln\\left(\\frac{1+x}{1-x}\\right)",
    "ln((1+x)/(1-x))",
    "2/(1-x^2)",
    1,
    [
      -0.5,
      0,
      0.7
    ]
  ],
  [
    "DV-L-08",
    "\\frac{d}{dx}\\log_{2}(3x+1)",
    "ln(3*x+1)/ln(2)",
    "3/((3*x+1)*ln(2))",
    1,
    [
      0,
      0.5,
      2
    ]
  ],
  [
    "DV-L-09",
    "\\frac{d}{dx}\\frac{\\ln x}{x}",
    "ln(x)/x",
    "(1-ln(x))/x^2",
    1,
    [
      0.5,
      2,
      4
    ]
  ],
  [
    "DV-L-10",
    "\\frac{d}{dx}\\ln\\left(x+\\sqrt{x^{2}+1}\\right)",
    "ln(x+sqrt(x^2+1))",
    "1/sqrt(x^2+1)",
    1,
    [
      -2,
      0,
      3
    ]
  ],
  [
    "DV-L-11",
    "\\frac{d}{dx}\\ln\\left(x+\\sqrt{x^{2}-1}\\right)",
    "ln(x+sqrt(x^2-1))",
    "1/sqrt(x^2-1)",
    1,
    [
      1.5,
      2,
      4
    ]
  ],
  [
    "DV-L-12",
    "\\frac{d^{2}}{dx^{2}}\\ln x",
    "ln(x)",
    "-1/x^2",
    2,
    [
      0.5,
      2,
      4
    ]
  ],
  [
    "DV-L-13",
    "\\frac{d^{2}}{dx^{2}}\\left(x\\ln x\\right)",
    "x*ln(x)",
    "1/x",
    2,
    [
      0.5,
      2,
      4
    ]
  ],
  [
    "DV-E-01",
    "\\frac{d}{dx}e^{x}",
    "exp(x)",
    "exp(x)",
    1,
    [
      -1,
      0,
      2
    ]
  ],
  [
    "DV-E-03",
    "\\frac{d}{dx}e^{x^{2}}",
    "exp(x^2)",
    "2*x*exp(x^2)",
    1,
    [
      -1,
      0,
      1.5
    ]
  ],
  [
    "DV-E-04",
    "\\frac{d}{dx}\\left(xe^{-x}\\right)",
    "x*exp(-x)",
    "(1-x)*exp(-x)",
    1,
    [
      -1,
      0,
      2
    ]
  ],
  [
    "DV-E-05",
    "\\frac{d}{dx}2^{x^{2}}",
    "2^(x^2)",
    "2*x*2^(x^2)*ln(2)",
    1,
    [
      -1,
      0,
      1.5
    ]
  ],
  [
    "DV-E-06",
    "\\frac{d}{dx}e^{e^{x}}",
    "exp(exp(x))",
    "exp(x)*exp(exp(x))",
    1,
    [
      -1,
      0,
      1
    ]
  ],
  [
    "DV-E-07",
    "\\frac{d}{dx}\\frac{e^{x}}{1+e^{x}}",
    "exp(x)/(1+exp(x))",
    "exp(x)/(1+exp(x))^2",
    1,
    [
      -2,
      0,
      2
    ]
  ],
  [
    "DV-E-08",
    "\\frac{d}{dx}e^{-x^{2}/2}",
    "exp(-x^2/2)",
    "-x*exp(-x^2/2)",
    1,
    [
      -2,
      0,
      2
    ]
  ],
  [
    "DV-E-09",
    "\\frac{d}{dx}\\ln\\left(e^{x}+e^{-x}\\right)",
    "ln(exp(x)+exp(-x))",
    "tanh(x)",
    1,
    [
      -2,
      0,
      2
    ]
  ],
  [
    "DV-E-10",
    "\\frac{d^{3}}{dx^{3}}\\left(x^{2}e^{x}\\right)",
    "x^2*exp(x)",
    "exp(x)*(x^2+6*x+6)",
    3,
    [
      -1,
      0,
      2
    ]
  ]
];
describe("LER logarithmic and exponential derivative observations",()=>{
 for(const [id,literal,_http,oracle,order,points] of rows)it(id+": exact frozen literal, symbolic derivative and independent analytic value checks",()=>{
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const row=raw.toString("utf8").split("\n").find(l=>l.includes("| "+id+" |"));
  expect(row?.split("\x60")[1]).toBe(literal);
  let parsed: string;
  try {parsed=parseExpression(literal,"RAD").algebrite;} catch(e){throw Error("literal parse "+id+": "+JSON.stringify(e));}
  const call=parseCalculusOperator(parsed);
  expect(call?.name).toMatch(/^(d|derivative)$/);
  if(!call)throw Error("Derivative literal not recognized");
  expect(call.args[1]).toBe("x");
  expect(Number(call.args[2]??1)).toBe(order);
  let result: ReturnType<typeof calcDerivative>;
  try {result=calcDerivative(call.args[0],"x",order);} catch(e){throw Error("derivative "+id+" "+call.args[0]+": "+JSON.stringify(e));}
  expect(result.confidence).toBe("SYMBOLIC");
  let parsedResult: string;
  try {parsedResult=parseExpression(result.resultLatex,"RAD").algebrite;} catch(e){throw Error("rendered derivative "+id+" "+result.resultLatex+": "+JSON.stringify(e));}
  // CAS-normalized log() is natural; the numeric evaluator's input-language
  // log() is common. Convert the native representation, not user literals.
  const actual=compileNumeric(parsedResult.replace(/\blog\(/g,"ln("),"x");
  const want=compileNumeric(oracle,"x");
  for(const point of points){const y=actual(point),v=want(point);expect(Number.isFinite(y)).toBe(true);expect(Math.abs(y-v),JSON.stringify({id,point,operand:call.args[0],latex:result.resultLatex,parsedResult,y,v})).toBeLessThanOrEqual(1e-8*Math.max(1,Math.abs(v)));}
 });
});

it("logarithm of explicit absolute bars retains its argument and natural base",()=>{
 for(const x of [-2,3]){
   const source=parseExpression("\\ln\\lvert x\\rvert","RAD").algebrite;
   const f=compileNumeric(source.replace(/\blog\(/g,"ln("),"x");
   expect(f(x)).toBeCloseTo(Math.log(Math.abs(x)),12);
 }
});

it("real log-absolute derivative applies on both components and rejects zero",()=>{
 const source=parseExpression("\\ln\\lvert t\\rvert","RAD").algebrite;
 expect(compileNumeric(parseExpression(calcDerivative(source,"t",1).resultLatex,"RAD").algebrite,"t")(-2)).toBe(-0.5);
 expect(compileNumeric(parseExpression(calcDerivative(source,"t",1).resultLatex,"RAD").algebrite,"t")(4)).toBe(0.25);
 expect(()=>calcDerivative(source,"t",1,"0")).toThrow();
});
