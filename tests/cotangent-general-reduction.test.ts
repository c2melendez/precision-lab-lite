import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
const num=(r:string)=>Function('pi','arctan','sqrt','return '+r)(Math.PI,Math.atan,Math.sqrt) as number;
describe('cot(x)=c for exact nonzero c on [0, 2pi)',()=>{
  it.each([
    ['cot(x)=-1',['3/4*pi','7/4*pi'],-1],
    ['cot(x)=sqrt(3)',['1/6*pi','7/6*pi'],Math.sqrt(3)],
    ['cot(x)=-sqrt(3)',['5/6*pi','11/6*pi'],-Math.sqrt(3)],
    ['cot(x)=1/sqrt(3)',['1/3*pi','4/3*pi'],1/Math.sqrt(3)],
    ['cot(x)=2',['arctan(1/2)','pi+arctan(1/2)'],2],
    ['2=cot(x)',['arctan(1/2)','pi+arctan(1/2)'],2],
    ['cot(x)=-2',['pi-arctan(1/2)','2*pi-arctan(1/2)'],-2],
    ['cot(x)=3/4',['arctan(4/3)','pi+arctan(4/3)'],0.75],
  ] as const)('%s',(expr,roots,target)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots){
      const x=num(r);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(2*Math.PI);
      expect(Math.cos(x)/Math.sin(x)).toBeCloseTo(target,9);
    }
  },30000);
  it('keeps the frozen cot(x)=1 and cot(x)=0 helpers',()=>{
    expect(solve('cot(x)=1').solutionsAlgebrite).toEqual(['1/4*pi','5/4*pi']);
    expect(solve('cot(x)=0').solutionsAlgebrite).toEqual(['pi/2','3*pi/2']);
  },30000);
});

describe('parenthesized rational cotangent literal', () => {
  it.each([
    ['cot(x)=(5)/7',5/7],
    ['cot(x)=(-5)/7',-5/7],
    ['cot(x)=5/(-7)',-5/7],
    ['cot(x)=((12)/(3))',4],
    ['cot(x)=(0)/3',0],
    ['cot(x)=((1)/(1))',1],
    ['cot(x)=(2)/(-3)',-2/3],
    ['(-2)/(3)=cot(x)',-2/3],
  ] as const)('%s', (expr,target) => {
    const result = solve(expr);
    const expected = Math.atan2(1,target);
    const roots = result.solutionsAlgebrite.map(num);
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(expected,12);
    expect(roots[1]).toBeCloseTo(expected + Math.PI,12);
    for (const root of roots) {
      expect(root).toBeGreaterThanOrEqual(0);
      expect(root).toBeLessThan(2 * Math.PI);
      expect(Math.cos(root)/Math.sin(root)).toBeCloseTo(target,9);
    }
  }, 30000);
});
