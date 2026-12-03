import {describe,expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";

describe("exponential equations with a principal root",()=>{
  it("solves 2^sqrt(x)=16 in the nonnegative domain",()=>{
    expect(solveAlgebra("2^(sqrt(x))","16","x").solutionsAlgebrite).toEqual(["16"]);
  });
});
