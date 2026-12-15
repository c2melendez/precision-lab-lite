import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
const num=(r:string,k=0)=>Function('pi','k','return '+r)(Math.PI,k) as number;
const {sin,cos,tan,sqrt,PI}=Math;
// Brute-force oracle: sign changes / zeros of the residual on a fine grid of [0, 2pi).
const bruteCount=(f:(x:number)=>number)=>{let c=0;const N=200000;for(let i=0;i<N;i++){const x=2*PI*i/N;if(Math.abs(f(x))<1e-9)c++;else{const y=2*PI*(i+1)/N;if(i+1<N&&f(x)*f(y)<0)c++;}}return c;};
describe('linear argument substitution u=a*x+b',()=>{
  it.each([
    ['sin(2*x)=1/2',['1/12*pi','5/12*pi','13/12*pi','17/12*pi'],(x:number)=>sin(2*x)-0.5],
    ['cos(2*x)=0',['1/4*pi','3/4*pi','5/4*pi','7/4*pi'],(x:number)=>cos(2*x)],
    ['2*cos(2*x)=1',['1/6*pi','5/6*pi','7/6*pi','11/6*pi'],(x:number)=>2*cos(2*x)-1],
    ['sin(2*x)=sqrt(3)/2',['1/6*pi','1/3*pi','7/6*pi','4/3*pi'],(x:number)=>sin(2*x)-sqrt(3)/2],
    ['cos(x/2)=1/2',['2/3*pi'],(x:number)=>cos(x/2)-0.5],
    ['sin(-2*x)=1/2',['7/12*pi','11/12*pi','19/12*pi','23/12*pi'],(x:number)=>sin(-2*x)-0.5],
  ] as const)('%s',(expr,roots,residual)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots){const x=num(r);expect(x).toBeGreaterThanOrEqual(0);expect(x).toBeLessThan(2*PI);expect(residual(x)).toBeCloseTo(0,9);}
    expect(roots.length).toBe(bruteCount(residual));
  },60000);
  it('tangent families map to (theta(k)-b)/a',()=>{
    const [root]=solve('tan(2*x)=1').solutionsAlgebrite;
    for(const k of [-1,0,1,3]) expect(tan(2*num(root,k))).toBeCloseTo(1,9);
  },60000);
  it('out-of-range value stays a contradiction',()=>{
    expect(solve('sin(2*x)=2').truth).toBe('contradiction');
  },60000);
  it('variable outside the trig argument still declines',()=>{
    expect(()=>solve('x*sin(2*x)=1')).toThrow();
  },60000);
});
