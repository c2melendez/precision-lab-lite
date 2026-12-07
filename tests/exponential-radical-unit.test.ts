import {expect,it} from "vitest";
import {solveAlgebra} from "../src/engine/stepEngine/algebra";
it("solves the principal exponential radical",()=>{
 const result=solveAlgebra("sqrt(e^x-1)","1","x");
 expect(result.solutionsAlgebrite).toEqual(["log(2)"]);
});

it("keeps the zero-target principal radical root exact",()=>{
 const result=solveAlgebra("sqrt(e^x-1)","0","x");
 expect(result.solutionsAlgebrite).toEqual(["0"]);
});

it("solves an affine exponent without dropping the principal-root condition",()=>{
 const result=solveAlgebra("sqrt(e^(x+1)-1)","1","x");
 expect(result.solutionsAlgebrite).toEqual(["log(2)-1"]);
});

it("does not treat a non-integer target as this bounded exact family",()=>{
 expect(()=>solveAlgebra("sqrt(e^x-1)","1/2","x")).toThrow(/No se encontró/);
});
