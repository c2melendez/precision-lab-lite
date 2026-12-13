import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
const num=(r:string,k=0)=>Function('pi','k','return '+r)(Math.PI,k) as number;
const sec=(x:number)=>1/Math.cos(x), cot=(x:number)=>Math.cos(x)/Math.sin(x);
describe('quadratic isolation of a single trig atom',()=>{
  it.each([
    ['sin(x)^2=1/4',['1/6*pi','5/6*pi','7/6*pi','11/6*pi'],(x:number)=>Math.sin(x)**2-0.25],
    ['2*sin(x)^2=1',['1/4*pi','3/4*pi','5/4*pi','7/4*pi'],(x:number)=>2*Math.sin(x)**2-1],
    ['cos(x)^2=3/4',['1/6*pi','5/6*pi','7/6*pi','11/6*pi'],(x:number)=>Math.cos(x)**2-0.75],
    ['sec(x)^2=4',['1/3*pi','2/3*pi','4/3*pi','5/3*pi'],(x:number)=>sec(x)**2-4],
    ['cot(x)^2=1',['1/4*pi','3/4*pi','5/4*pi','7/4*pi'],(x:number)=>cot(x)**2-1],
    ['2*sin(x)^2-sin(x)=0',['0','1/6*pi','5/6*pi','pi'],(x:number)=>2*Math.sin(x)**2-Math.sin(x)],
    ['2*cos(x)^2+cos(x)-1=0',['1/3*pi','pi','5/3*pi'],(x:number)=>2*Math.cos(x)**2+Math.cos(x)-1],
  ] as const)('%s',(expr,roots,residual)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots) expect(residual(num(r))).toBeCloseTo(0,9);
  },60000);
  it('tan(x)^2=3 keeps both general families',()=>{
    const roots=solve('tan(x)^2=3').solutionsAlgebrite;
    expect(roots).toEqual(['pi*(-1/3+k)','pi*(1/3+k)']);
    for(const r of roots) for(const k of [-1,0,2]) expect(Math.tan(num(r,k))**2).toBeCloseTo(3,9);
  },60000);
  it.each(['sin(x)^2=4','sin(x)^2+sin(x)+1=0','cos(x)^2+1=0'])('%s has no real solution',(expr)=>{
    expect(solve(expr).truth).toBe('contradiction');
  },60000);
});
describe('linear isolation now covers tan(x)',()=>{
  it.each([
    ['2*tan(x)=2','pi*(1/4+k)',1],
    ['3*tan(x)-3=0','pi*(1/4+k)',1],
    ['sqrt(3)*tan(x)=1','pi*(1/6+k)',1/Math.sqrt(3)],
  ] as const)('%s',(expr,root,target)=>{
    expect(solve(expr).solutionsAlgebrite).toEqual([root]);
    for(const k of [-1,0,3]) expect(Math.tan(num(root,k))).toBeCloseTo(target,9);
  },60000);
});
