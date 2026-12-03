import {describe,it,expect} from "vitest";
import {solveInequality} from "../src/engine/inequality";
import {parseExpression} from "../src/engine/parsing";
import type {InequalityOperator} from "../src/engine/parsing/inequalitySplit";

describe("general affine radical domain and interval family",()=>{
 const cases:[string,InequalityOperator,string,string][]=[
  ["(sqrt(x-2))-(3)","<","x","2 <= x < 11"],
  ["(sqrt(x-5))-(4)","<","x","5 <= x < 21"],
  ["(sqrt(2*x+3))-(5)","<=","x","-3/2 <= x <= 11"],
  ["(sqrt(-2*x+3))-(3)",">","x","x < -3"],
  ["(sqrt(-2*x+3))-(3)","<=","x","-3 <= x <= 3/2"],
  ["(sqrt(3*t-1))-(0)","<=","t","t = 1/3"],
  ["(sqrt(3*t-1))-(0)","<","t","∅"],
  ["(sqrt(x+4))-(-1)",">","x","x >= -4"],
  ["(sqrt(x+4))-(-1)","<=","x","∅"],
  ["(4)-(sqrt(x-5))",">","x","5 <= x < 21"],
  ["(sqrt(-x+1))-(0)",">=","x","x <= 1"],
  ["(sqrt(x))-(0)",">","x","x > 0"],
 ];
 for(const [diff,op,v,expected] of cases)it(diff+op,()=>{
   const r=solveInequality(diff,op,v);
   expect(r.resultText).toBe(expected);
   expect(r.steps[0].id).toBe("real-transcendental-domain-reduction");
 });
 it("original literal and unseen literal preserve closed domain",()=>{
   for(const [literal,expected] of [["\\sqrt{x-2}<3","2 <= x < 11"],["\\sqrt{x-5}<4","5 <= x < 21"]]){
     const p=parseExpression(literal,"RAD");
     expect(p.isInequality).toBe(true);
     expect(solveInequality(p.algebrite,p.inequalityOperator!,"x").resultText).toBe(expected);
   }
 });
 it("nonaffine input keeps existing solver and domain logic",()=>{
   const r=solveInequality("(sqrt(x^(2)-1))-(2)",">=","x");
   expect(r.resultText).toBe("x <= -sqrt(5) o x >= sqrt(5)");
 });
});
