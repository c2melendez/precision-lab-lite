import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDefiniteIntegral} from "../src/engine/stepEngine/calculus";
import {ErrorCode} from "../src/engine/algebriteClient";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const rows:[string,string,RegExp][]=[
 ["CL-01","229ee76bb5e9c65ba6bb1277e66a44ec102c54f6b477e6363299d2e1c99fee79",/diverge.*valor principal/i],
 ["CL-02","dbd25db2bca7e5b2398ded8100fe1e59e3ad3729fab2aa863ff607d8cf15e70c",/diverge.*\+∞/i],
 ["CL-03","16de1d9ad6c0373d34d1126192cf6b9bb8f393055e158219a39e422193cd6342",/diverge.*\+∞/i],
 ["CL-04","ff905428177875ac065b3d5361dbf21cddae43e3f5d7e83e48410d5b33daef5f",/diverge.*−∞/i],
 ["CL-05","31fd266d0f3bd9d206a08d24682c414fb3993932ca4cb4e2d638a5386d41d07c",/diverge.*\+∞/i],
 ["CL-06","6e5cda688ca1173546a63907fc0bd2eaa03b4cb26f6bd07d515f1b70e02171a1",/diverge.*no converge/i],
 ["CL-07","803d69216b373d8df54733baa42e8f835be8bfd4b1a53b03d5c6d39f119e13c2",/diverge.*valor principal/i],
 ["CL-08","c142ac164d4941a74789df5c1bfc8a6f5de815c24237c04be9aece2ce73a6b54",/diverge.*polo trigonométrico/i],
];
function rejection(expr:string,v:string,lo:number,hi:number){
  try{calcDefiniteIntegral(expr,v,lo,hi);}catch(error){return error;}
  throw Error("A divergent integral produced a result");
}
describe("LER improper divergence: exact source and independent convergence criteria",()=>{
  for(const [id,sha,message] of rows)it(id+": original improper integral must reject with the correct reason",()=>{
    expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
    const found=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
    expect(found).toHaveLength(1);
    expect(createHash("sha256").update(found[0]).digest("hex")).toBe(sha);
    expect(found[0]).toMatch(/diverge/);
    const literal=found[0].split("\x60")[1];
    const parsed=parseExpression(literal,"RAD").algebrite;
    const call=parseCalculusOperator(parsed);
    expect(call?.name).toBe("defintegral");
    expect(call?.args[3]).toBe("x");
    expect(rejection(parsed,"x",123,456)).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(message)});
  });
  it("checks orientation and rejects separately divergent tails",()=>{
    expect(rejection("1/t","t",Infinity,2)).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(/−∞/)});
    expect(rejection("ln(t)/t","t",1,0)).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(/\+∞/)});
    expect(rejection("t/(1+t^2)","t",-Infinity,1)).toMatchObject({code:ErrorCode.DOMAIN_ERROR,message:expect.stringMatching(/−∞/)});
  });
  it("does not reject convergent near-matches or pole-free intervals",()=>{
    expect(Number(calcDefiniteIntegral("1/t^2","t",1,Infinity).resultLatex)).toBeCloseTo(1,10);
    expect(Number(calcDefiniteIntegral("exp(-t)","t",0,Infinity).resultLatex)).toBeCloseTo(1,10);
    expect(Number(calcDefiniteIntegral("sin(t)/t","t",0,Infinity).resultLatex)).toBeCloseTo(Math.PI/2,10);
    expect(Number(calcDefiniteIntegral("1/t","t",1,2).resultLatex)).toBeCloseTo(Math.LN2,5);
  });
});
