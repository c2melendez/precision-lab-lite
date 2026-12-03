import {describe,expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";

describe("logarithmic quadratic zero products",()=>{
  it("keeps only positive roots of the quadratic factor",()=>{
    expect(solveAlgebra("(x^(2)-4)*ln(x)","0","x").solutionsAlgebrite).toEqual(["1","2"]);
    expect(solveAlgebra("(x^(2)-1)*ln(x)","0","x").solutionsAlgebrite).toEqual(["1"]);
  });
});
