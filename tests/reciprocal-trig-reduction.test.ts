import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
describe('sec/csc reduction to cos/sin for rational |c|>=1',()=>{
  it.each([
    ['sec(x)=1',['0','2*pi']],
    ['sec(x)=-1',['pi']],
    ['csc(x)=1',['1/2*pi']],
    ['csc(x)=-1',['3/2*pi']],
    ['sec(x)=2',['1/3*pi','5/3*pi']],
    ['2=sec(x)',['1/3*pi','5/3*pi']],
    ['csc(x)=-2',['7/6*pi','11/6*pi']],
    ['sec(x)=3',['arccos(1/3)','2*pi-arccos(1/3)']],
    ['sec(x)=3/2',['arccos(2/3)','2*pi-arccos(2/3)']],
  ])('%s',(expr,roots)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    const [num,den='1']=expr.replace(/sec\(x\)|csc\(x\)|=/g,'').split('/');
    const target=Number(num)/Number(den);
    const fn=expr.includes('sec')?Math.cos:Math.sin;
    for(const r of roots){
      const x=Function('pi','arccos','return '+r)(Math.PI,Math.acos);
      expect(1/fn(x)).toBeCloseTo(target,9);
    }
  },30000);
  it('keeps the existing specialized routes and contradictions',()=>{
    expect(solve('csc(x)=2').solutionsAlgebrite).toEqual(['1/6*pi','5/6*pi']);
    expect(solve('sec(x)=-2').solutionsAlgebrite).toEqual(['2/3*pi','4/3*pi']);
    expect(solve('sec(x)=1/2').truth).toBe('contradiction');
  },30000);
});

describe('sec/csc reduction with exact radical constants',()=>{
  it.each([
    ['sec(x)=sqrt(2)',['1/4*pi','7/4*pi'],Math.cos,Math.SQRT2],
    ['sec(x)=-sqrt(2)',['3/4*pi','5/4*pi'],Math.cos,-Math.SQRT2],
    ['csc(x)=sqrt(2)',['1/4*pi','3/4*pi'],Math.sin,Math.SQRT2],
    ['csc(x)=-sqrt(2)',['5/4*pi','7/4*pi'],Math.sin,-Math.SQRT2],
    ['sec(x)=2/sqrt(3)',['1/6*pi','11/6*pi'],Math.cos,2/Math.sqrt(3)],
    ['csc(x)=2*sqrt(3)/3',['1/3*pi','2/3*pi'],Math.sin,2*Math.sqrt(3)/3],
  ] as const)('%s',(expr,roots,fn,target)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots){
      const x=Function('pi','return '+r)(Math.PI);
      expect(1/fn(x)).toBeCloseTo(target,9);
    }
  },30000);
  it('keeps |c|<1 radical constants as contradictions',()=>{
    expect(solve('sec(x)=sqrt(2)/2').truth).toBe('contradiction');
  },30000);
});

describe('reciprocal trigonometric equations at the exact real boundary', () => {
  it.each([
    'sec(x)=sqrt(4)/2-1/10000000000000',
    '-sqrt(4)/2+1/10000000000000=csc(x)',
  ])('classifies %s as a contradiction', (expression) => {
    expect(solve(expression)).toMatchObject({
      truth: 'contradiction',
      solutionsAlgebrite: [],
    });
  });

  it.each([
    ['sec(x)=sqrt(4)/2', ['0', '2*pi']],
    ['csc(x)=-sqrt(9)/3', ['3/2*pi']],
    ['sec(x)=sqrt(4)/2+1/10000000000000', [
      'arccos(10000000000000/10000000000001)',
      '2*pi-arccos(10000000000000/10000000000001)',
    ]],
  ])('preserves the exact roots of %s', (expression, roots) => {
    expect(solve(expression).solutionsAlgebrite).toEqual(roots);
  });
});
