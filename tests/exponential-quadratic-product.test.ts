import {describe,expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";

describe("positive exponential quadratic products",()=>{
  it("solves the quadratic factor because e^x is never zero",()=>{
    const result=solveAlgebra("e^(x)*(x^(2)-3*x+2)","0","x");
    expect(result.solutionsAlgebrite).toEqual(["1","2"]);
  });
});
