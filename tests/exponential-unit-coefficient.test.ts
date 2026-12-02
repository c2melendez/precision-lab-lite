import {describe,expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";

describe("exponential substitutions with unit coefficients",()=>{
  it("solves e^(2x)-e^x-2=0 without treating the omitted coefficient as zero",()=>{
    const result=solveAlgebra("e^(2*x)-e^x-2","0","x");
    expect(result.solutionsAlgebrite).toEqual(["log(2)"]);
    expect(result.approximate).toBeUndefined();
  });
});
