import {expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
it("solves the principal exponential radical",()=>{
 const result=solveAlgebra("sqrt(e^x-1)","1","x");
 expect(result.solutionsAlgebrite).toEqual(["log(2)"]);
});
