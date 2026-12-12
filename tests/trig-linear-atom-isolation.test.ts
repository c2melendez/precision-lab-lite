import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
const num=(r:string)=>Function('pi','arctan','return '+r)(Math.PI,Math.atan) as number;
const sec=(x:number)=>1/Math.cos(x), csc=(x:number)=>1/Math.sin(x), cot=(x:number)=>Math.cos(x)/Math.sin(x);
describe('linear isolation of a single trig atom',()=>{
  it.each([
    ['2*sec(x)=4',['1/3*pi','5/3*pi'],(x:number)=>2*sec(x)-4],
    ['sec(x)-2=0',['1/3*pi','5/3*pi'],(x:number)=>sec(x)-2],
    ['2*csc(x)+4=0',['7/6*pi','11/6*pi'],(x:number)=>2*csc(x)+4],
    ['4=2*csc(x)',['1/6*pi','5/6*pi'],(x:number)=>4-2*csc(x)],
    ['csc(x)+sqrt(2)=0',['5/4*pi','7/4*pi'],(x:number)=>csc(x)+Math.SQRT2],
    ['sqrt(2)*sec(x)=2',['1/4*pi','7/4*pi'],(x:number)=>Math.SQRT2*sec(x)-2],
    ['3*cot(x)=3',['1/4*pi','5/4*pi'],(x:number)=>3*cot(x)-3],
    ['cot(x)+1=0',['3/4*pi','7/4*pi'],(x:number)=>cot(x)+1],
    ['2*cot(x)=1',['arctan(2)','pi+arctan(2)'],(x:number)=>2*cot(x)-1],
    ['2*cos(x)-sqrt(3)=0',['1/6*pi','11/6*pi'],(x:number)=>2*Math.cos(x)-Math.sqrt(3)],
    ['2*sin(x)-sqrt(2)=0',['1/4*pi','3/4*pi'],(x:number)=>2*Math.sin(x)-Math.SQRT2],
  ] as const)('%s',(expr,roots,residual)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots) expect(residual(num(r))).toBeCloseTo(0,9);
  },30000);
  it('keeps out-of-range reciprocal values as contradictions',()=>{
    expect(solve('2*sec(x)=1').truth).toBe('contradiction');
  },30000);
  it('does not touch non-linear combinations',()=>{
    expect(()=>solve('sec(x)+cos(x)=2')).toThrow();
  },30000);
});
