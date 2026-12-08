import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";

const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const {PI,E,LN2,log,sqrt,exp}=Math;
type Row=[string,string,string,number];
const rows:Row[]=[
 ["ID-L-01","\\int_{1}^{e}\\ln x\\,dx","1",1],
 ["ID-L-02","\\int_{1}^{e}\\frac{dx}{x}","1",1],
 ["ID-L-03","\\int_{0}^{1}\\ln(1+x)\\,dx","2\\ln 2-1\\approx 0.386294361",2*LN2-1],
 ["ID-L-04","\\int_{1}^{e}(\\ln x)^{2}\\,dx","e-2\\approx 0.718281828",E-2],
 ["ID-L-05","\\int_{1}^{2}\\frac{\\ln x}{x}\\,dx","\\frac{1}{2}(\\ln 2)^{2}\\approx 0.240226507",LN2**2/2],
 ["ID-L-06","\\int_{0}^{1}\\ln x\\,dx","-1",-1],
 ["ID-L-07","\\int_{0}^{1}x\\ln x\\,dx","-\\frac{1}{4}",-1/4],
 ["ID-L-08","\\int_{0}^{1}(\\ln x)^{2}\\,dx","2",2],
 ["ID-L-09","\\int_{0}^{1}\\frac{\\ln(1+x)}{x}\\,dx","\\frac{\\pi^{2}}{12}",PI**2/12],
 ["ID-L-10","\\int_{0}^{1}\\frac{\\ln x}{1-x}\\,dx","-\\frac{\\pi^{2}}{6}",-(PI**2)/6],
 ["ID-L-11","\\int_{0}^{1}\\frac{x-1}{\\ln x}\\,dx","\\ln 2\\approx 0.693147181",LN2],
 ["ID-L-13","\\int_{2}^{10}\\frac{dx}{\\ln x}","\\operatorname{li}(10)-\\operatorname{li}(2)\\approx 5.120435725",5.12043572466981],
 ["ID-E-01","\\int_{0}^{1}e^{x}\\,dx","e-1\\approx 1.718281828",E-1],
 ["ID-E-02","\\int_{0}^{1}xe^{x}\\,dx","1",1],
 ["ID-E-03","\\int_{0}^{1}x^{2}e^{x}\\,dx","e-2",E-2],
 ["ID-E-11","\\int_{-1}^{1}e^{-\\lvert x\\rvert}\\,dx","2\\left(1-e^{-1}\\right)\\approx 1.264241118",2*(1-exp(-1))],
 ["ID-E-17","\\int_{0}^{1}x^{-x}\\,dx","\\approx 1.291285997",Array.from({length:32},(_,i)=>(i+1)**(-(i+1))).reduce((a,b)=>a+b,0)],
 ["ID-E-18","\\int_{0}^{1}x^{x}\\,dx","\\approx 0.783430511",Array.from({length:32},(_,i)=>(-1)**i*(i+1)**(-(i+1))).reduce((a,b)=>a+b,0)],
 ["ID-R-01","\\int_{0}^{4}\\sqrt{x}\\,dx","\\frac{16}{3}",16/3],
 ["ID-R-02","\\int_{0}^{8}\\sqrt[3]{x}\\,dx","12",12],
 ["ID-R-03","\\int_{-8}^{8}\\sqrt[3]{x}\\,dx","0",0],
 ["ID-R-04","\\int_{0}^{1}\\frac{dx}{\\sqrt{x}}","2",2],
 ["ID-R-05","\\int_{0}^{1}\\frac{dx}{\\sqrt{1-x}}","2",2],
 ["ID-R-06","\\int_{-1}^{1}\\frac{dx}{\\sqrt[3]{x^{2}}}","6",6],
 ["ID-R-07","\\int_{0}^{1}\\sqrt{1-x^{2}}\\,dx","\\frac{\\pi}{4}",PI/4],
 ["ID-R-08","\\int_{0}^{2}x\\sqrt{4-x^{2}}\\,dx","\\frac{8}{3}",8/3],
 ["ID-R-09","\\int_{0}^{3}\\frac{x}{\\sqrt{x+1}}\\,dx","\\frac{8}{3}",8/3],
 ["ID-R-10","\\int_{0}^{4}\\frac{dx}{1+\\sqrt{x}}","4-2\\ln 3\\approx 1.802775423",4-2*log(3)],
 ["ID-R-11","\\int_{0}^{1}\\sqrt{1+x^{2}}\\,dx","\\frac{\\sqrt{2}+\\ln\\left(1+\\sqrt{2}\\right)}{2}\\approx 1.147793575",(sqrt(2)+log(1+sqrt(2)))/2],
];
describe("LER finite interval definite integral diagnostics including improper cases",()=>{
  for(const [id,literal,answer,expected] of rows)it(id+": literal bounds and independent value",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(found).toHaveLength(1);
    expect(found[0].split("\x60")[1]).toBe(literal);
    expect(found[0].split("\x60")[3]).toBe(answer);
    if(["ID-L-06","ID-L-07","ID-L-08","ID-R-04","ID-R-05","ID-R-06"].includes(id))expect(found[0]).toContain("impropia");
    const parsed=parseExpression(literal,"RAD").algebrite;
    const call=parseCalculusOperator(parsed);
    expect(call?.name).toBe("defintegral");
    if(!call)throw Error("Definite integral literal not recognized");
    expect(call.args[3]).toBe("x");
    // Deliberately pass sentinel bounds: the real native operator must
    // resolve its own literal bounds rather than consume these arguments.
    const result=calcDefiniteIntegral(parsed,"x",123,456);
    const value=result.resultLatex.trim();
    expect(value, id).not.toBe("");
    const numeric=Number(value);
    let actual = numeric;
    if (!Number.isFinite(numeric)) {
      const expression = parseExpression(value, "RAD");
      expect(expression.freeVariables, id).toEqual([]);
      actual = compileNumeric(expression.algebrite.replace(/\blog\(/g, "ln("), "x")(0);
    }
    expect(Number.isFinite(actual),value).toBe(true);
    // Existing numeric display is rounded to six decimal places. The
    // diagnostic does not establish an exact symbolic or acceptance claim.
    expect(Math.abs(actual-expected),JSON.stringify({id,parsed,value,actual,expected,confidence:result.confidence})).toBeLessThanOrEqual(2e-6*Math.max(1,Math.abs(expected)));
  });
});
