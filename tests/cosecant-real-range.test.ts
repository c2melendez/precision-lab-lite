import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
describe('real cosecant range',()=>{
  it('reports no real solution when |c|<1, including reversed and decimal targets',()=>{
    for (const expr of ['csc(x)=0','csc(x)=1/3','-1/2=csc(x)','csc(x)=0.5']) {
      const p=parseExpression(expr,'RAD');
      const result=solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');
      expect(result.truth,expr).toBe('contradiction');
      expect(result.solutionsAlgebrite).toHaveLength(0);
      expect(result.steps.some(s=>s.id==='trigonometric-reciprocal-sine-domain')).toBe(true);
    }
  });
  it('reads repeating decimal targets for both reciprocal functions',()=>{
    for (const expr of ['csc(x)=1/3','sec(x)=1/3','sec(x)=-2/3']) {
      const p=parseExpression(expr,'RAD');
      const result=solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');
      expect(result.truth,expr).toBe('contradiction');
      expect(result.solutionsAlgebrite).toHaveLength(0);
    }
  });
  it('keeps the solvable csc(x)=2 route unchanged',()=>{
    const p=parseExpression('csc(x)=2','RAD');
    const result=solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(['1/6*pi','5/6*pi']);
  });
});
