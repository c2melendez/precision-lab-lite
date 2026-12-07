import {describe,expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";

describe("principal square-root zero products",()=>{
  it("keeps the radicand domain for x*sqrt(x-a)=0",()=>{
    const result=solveAlgebra("x*sqrt(x-1)","0","x");
    expect(result.solutionsAlgebrite).toEqual(["1"]);
  });
});
