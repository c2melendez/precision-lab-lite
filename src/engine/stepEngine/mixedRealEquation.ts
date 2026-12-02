import {evaluate} from "../algebriteClient";
import type {Step} from "../../types";
import {solveRealExponentialEquation} from "./realExponentialEquation";

type Result={steps:Step[];solutionsAlgebrite:string[];truth?:"contradiction";approximate?:boolean};
type Poly=number[];
function unwrap(s:string):string {
  s=s.replace(/\s+/g,"").replace(/\^(\(\d+\))/g,m=>"^"+m.slice(2,-1));
  while(s.startsWith("(")&&s.endsWith(")")){
    let depth=0,whole=true;
    for(let i=0;i<s.length;i++){if(s[i]==="(")depth++;else if(s[i]===")")depth--;if(depth===0&&i<s.length-1){whole=false;break;}}
    if(!whole||depth!==0)break;
    s=s.slice(1,-1);
  }
  return s;
}
function normalize(s:string):string{
  return unwrap(s.replace(/\bln\(/g,"log(").replace(/\bexp\(([A-Za-z][A-Za-z0-9_]*)\)/g,"e^$1")
    .replace(/\^\(([A-Za-z][A-Za-z0-9_]*)\)/g,"^$1"));
}
function trim(p:Poly):Poly{while(p.length>1&&p[p.length-1]===0)p.pop();return p;}
function poly(s:string,v:string):Poly|null{
  s=unwrap(s);
  const terms=s.match(/[+-]?[^+-]+/g);
  if(!terms||terms.join("")!==s)return null;
  const p=[0,0,0,0,0];
  const monomial=new RegExp("^([+-]?\\d{0,3})\\*?"+v+"(?:\\^([1-4]))?$");
  for(const term of terms){
    if(/^[+-]?\d{1,4}$/.test(term)){p[0]+=Number(term);continue;}
    const m=monomial.exec(term);if(!m)return null;
    const c=m[1]===""||m[1]==="+"?1:m[1]==="-"?-1:Number(m[1]);
    p[Number(m[2]??1)]+=c;
  }
  return trim(p);
}
function value(p:Poly,x:number):number{return p.reduceRight((a,b)=>a*x+b,0);}
// Bounded integer factorization. Return null rather than a partial root set
// if the residual polynomial can still have noninteger real roots.
function roots(p:Poly):number[]|null{
  p=trim([...p]);if(p.length===1)return p[0]===0?null:[];
  const lead=Math.abs(p[p.length-1]);
  const bound=Math.ceil(1+Math.max(...p.slice(0,-1).map(c=>Math.abs(c)/lead)));
  if(bound>128)return null;
  const result=new Set<number>();
  for(let n=-bound;n<=bound&&p.length>1;n++){
    while(p.length>1&&value(p,n)===0){
      result.add(n);const q=Array(p.length-1).fill(0);
      q[q.length-1]=p[p.length-1];
      for(let j=q.length-2;j>=0;j--)q[j]=p[j+1]+n*q[j+1];
      if(!q.every(Number.isSafeInteger))return null;
      p=trim(q);
    }
  }
  if(p.length===1|| (p.length===3&&p[1]*p[1]-4*p[0]*p[2]<0))return [...result].sort((a,b)=>a-b);
  return null;
}
function factors(s:string):string[]{
  const out:string[]=[];let depth=0,start=0;
  for(let i=0;i<s.length;i++){
    if(s[i]==="(")depth++;else if(s[i]===")")depth--;
    else if(depth===0&&i>0&&(s[i]==="+"||s[i]==="-"))return [s];
    else if(depth===0&&s[i]==="*"){out.push(s.slice(start,i));start=i+1;}
  }
  return [...out,s.slice(start)].map(unwrap);
}
function argument(s:string,fn:string):string|null{
  if(!s.startsWith(fn+"(")||!s.endsWith(")"))return null;
  const tail=s.slice(fn.length);
  let depth=0;for(let i=0;i<tail.length;i++){if(tail[i]==="(")depth++;else if(tail[i]===")")depth--;if(depth===0&&i<tail.length-1)return null;}
  return depth===0?unwrap(tail.slice(1,-1)):null;
}
function exact(s:string):string{return evaluate("simplify("+s+")");}

/** Mixed real equations: exact inversions and complete bounded factorization.
 * No numeric scan, no arbitrary symbolic fallback, no partial solution set. */
export function solveMixedRealEquation(left:string,right:string,v:string):Result|null{
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(v))return null;
  const l=normalize(left),r=normalize(right);
  const done=(rs:string[],rule:string,domain:string,approximate=false):Result=>({
    solutionsAlgebrite:rs,
    steps:[{id:"mixed-real-domain",latex:domain,explanation:rule},
      {id:"solutions",latex:rs.length?rs.map(x=>v+(approximate?"\\approx ":"=")+x).join(",\\quad "):"\\varnothing",explanation:"Conjunto solución completo en el dominio real indicado."}],
    ...(rs.length?{}:{truth:"contradiction" as const}),...(approximate?{approximate:true}:{})
  });
  for(const [a,b] of [[l,r],[r,l]]){
    if(b==="0"){
      const fs=factors(a);
      if(fs.length>1&&fs.some(f=>f.startsWith("log(")||f.startsWith("sqrt(")||f==="e^"+v)){
        const candidates=new Set<number>(),restrictions:Array<{p:Poly;strict:boolean;latex:string}>=[];
        let supported=true;
        for(const f of fs){
          if(f==="e^"+v)continue; // positive, never a zero
          const log=argument(f,"log"),sqrt=argument(f,"sqrt"),inner=log??sqrt;
          const p=poly(inner??f,v);if(!p){supported=false;break;}
          const q=[...p];
          if(inner!==null){restrictions.push({p,strict:log!==null,latex:inner+(log!==null?">0":"\\ge0")});if(log!==null)q[0]-=1;}
          const rs=roots(q);if(rs===null){supported=false;break;}
          for(const n of rs)candidates.add(n);
        }
        if(supported){
          const rs=[...candidates].filter(n=>restrictions.every(d=>d.strict?value(d.p,n)>0:value(d.p,n)>=0)).sort((x,y)=>x-y);
          return done(rs.map(String),"En el dominio común se aplica el producto nulo. La exponencial nunca es cero; log(P)=0 exige P=1 y sqrt(P)=0 exige P=0. Se descartan las raíces que violan el dominio original.",restrictions.map(d=>d.latex).join(",\\quad ")||v+"\\in\\mathbb R");
        }
      }
      // The existing positive substitution solver accepts explicit coefficients.
      const q=new RegExp("^e\\^\\(2\\*?"+v+"\\)([+-])e\\^"+v+"([+-]\\d{1,4})$").exec(a);
      if(q){const x=solveRealExponentialEquation("e^(2*"+v+")"+q[1]+"1*e^"+v+q[2],"0",v);if(x)return x;}
    }
    const arg=argument(a,"log");
    if(arg!==null){
      const p=poly(arg,v),other=argument(b,"log");
      const target=b==="0"?1:other!==null&&/^[1-9]\d{0,3}$/.test(other)?Number(other):null;
      if(p&&target!==null){const q=[...p];q[0]-=target;const rs=roots(q);if(rs!==null)return done(rs.map(String),"La inyectividad del logaritmo reduce la ecuación a P(x)=constante positiva. La factorización es completa.",arg+">0");}
      if(argument(arg,"abs")===v&&/^[+-]?\d{1,2}$/.test(b)&&Math.abs(Number(b))<=8){
        return done([exact("-exp("+b+")"),exact("exp("+b+")")],"Invertir el logaritmo da |x|=e^c>0 y dos raíces reales distintas.",v+"\\ne0");
      }
    }
    const power=/^([2-9]|[1-9]\d)\^(.+)$/.exec(a);
    if(power&&argument(unwrap(power[2]),"sqrt")===v&&/^[1-9]\d{0,5}$/.test(b)){
      const n=Number(power[1]),k=Number(b);
      for(let i=0;i<=20;i++)if(n**i===k)return done([String(i*i)],"La potencia positiva es inyectiva y la raíz cuadrada principal no es negativa. Invertir la potencia y elevar al cuadrado conserva equivalencia.",v+"\\ge0");
      return done([exact("(log("+b+")/log("+n+"))^2")],"Se invierte la potencia y se eleva al cuadrado el logaritmo no negativo.",v+"\\ge0");
    }
    const rad=argument(a,"sqrt");
    if(rad!==null){
      const exp=new RegExp("^e\\^"+v+"([+-]\\d{1,3})?$").exec(rad);
      if(exp&&/^[+-]?\d{1,3}$/.test(b)){
        const k=Number(b),c=Number(exp[1]??0);
        if(k<0||k*k-c<=0)return done([],"La raíz principal es no negativa y la exponencial es estrictamente positiva.",rad+"\\ge0");
        return done([exact("log("+(k*k-c)+")")],"Para k≥0 se eleva al cuadrado y se invierte la exponencial positiva; la solución conserva el radicando no negativo.",rad+"\\ge0");
      }
      if(rad===v&&b==="log("+v+")"){
        return done([],"En x>0, sqrt(x)-ln(x) decrece hasta x=4 y luego crece. Su mínimo 2-ln(4) es positivo.",v+">0");
      }
    }
    if(a===v+"^2"&&b==="e^"+v){
      const f=(x:number)=>x*x-Math.exp(x);let lo=-1,hi=0;
      for(let i=0;i<100;i++){const m=(lo+hi)/2;if(m===lo||m===hi)break;if(f(m)>0)lo=m;else hi=m;}
      return done([((lo+hi)/2).toPrecision(15)],"En x≤0, x²-e^x es estrictamente decreciente y cambia de signo entre -1 y 0. En x>0, x-2ln(x) tiene mínimo 2-2ln(2)>0; no hay raíz positiva.",v+"\\in\\mathbb R",true);
    }
  }
  return null;
}
