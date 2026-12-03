import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
describe('natural logarithm of LaTex absolute values',()=>{
  it('keeps the absolute value as the argument of ln',()=>{
    const parsed=parseExpression('\\ln\\lvert x\\rvert=1','RAD');
    expect(parsed.freeVariables).toEqual(['x']);
    expect(parsed.leftAlgebrite).toBe('ln(abs(x))');
    const result=solveAlgebra(parsed.leftAlgebrite,parsed.rightAlgebrite,'x');
    expect(result.solutionsAlgebrite).toEqual(['-(e)','e']);
  });
});
