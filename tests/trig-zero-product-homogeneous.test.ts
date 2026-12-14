import {describe,expect,it} from 'vitest';
import {parseExpression} from '../src/engine/parsing';
import {solveAlgebra} from '../src/engine/stepEngine/algebra';
const solve=(expr:string)=>{const p=parseExpression(expr,'RAD');return solveAlgebra(p.leftAlgebrite,p.rightAlgebrite,'x');};
const num=(r:string,k=0)=>Function('pi','k','return '+r)(Math.PI,k) as number;
const {sin,cos,tan,sqrt}=Math;
describe('zero-product rule for trig factors',()=>{
  it.each([
    ['sin(x)*cos(x)=0',['0','1/2*pi','pi','3/2*pi'],(x:number)=>sin(x)*cos(x)],
    ['sin(x)*(2*cos(x)-1)=0',['0','1/3*pi','pi','5/3*pi'],(x:number)=>sin(x)*(2*cos(x)-1)],
    ['(sin(x)-1)*(cos(x)+1)=0',['1/2*pi','pi'],(x:number)=>(sin(x)-1)*(cos(x)+1)],
    ['cos(x)*(2*sin(x)+1)=0',['1/2*pi','7/6*pi','3/2*pi','11/6*pi'],(x:number)=>cos(x)*(2*sin(x)+1)],
  ] as const)('%s',(expr,roots,residual)=>{
    const result=solve(expr);
    expect(result.truth).toBeUndefined();
    expect(result.solutionsAlgebrite).toEqual(roots);
    for(const r of roots) expect(residual(num(r))).toBeCloseTo(0,9);
  },60000);
  it('no factor can vanish -> contradiction',()=>{
    expect(solve('(sin(x)-2)*(cos(x)-3)=0').truth).toBe('contradiction');
  },60000);
  it.each(['tan(x)*cos(x)=0','tan(x)*sin(x)=0'])('%s mixes interval and k-families: declines instead of dropping roots',(expr)=>{
    expect(()=>solve(expr)).toThrow();
  },60000);
});
describe('a*sin(x)+b*cos(x)=0 via tan(x)',()=>{
  it.each([
    ['sin(x)=cos(x)','pi*(1/4+k)'],
    ['sin(x)=-cos(x)','pi*(-1/4+k)'],
    ['sqrt(3)*sin(x)=cos(x)','pi*(1/6+k)'],
  ] as const)('%s',(expr,root)=>{
    const [a,b]=expr==='sin(x)=cos(x)'?[1,-1]:expr==='sin(x)=-cos(x)'?[1,1]:[sqrt(3),-1];
    expect(solve(expr).solutionsAlgebrite).toEqual([root]);
    for(const k of [-2,0,1]){const x=num(root,k);expect(a*sin(x)+b*cos(x)).toBeCloseTo(0,9);expect(Math.abs(cos(x))).toBeGreaterThan(0.1);}
  },60000);
  it('non-homogeneous sin(x)+cos(x)=1 keeps its existing route',()=>{
    expect(solve('sin(x)+cos(x)=1').solutionsAlgebrite).toEqual(['0','1/2*pi']);
  },60000);
});
