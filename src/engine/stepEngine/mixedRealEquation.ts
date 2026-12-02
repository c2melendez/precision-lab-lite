import {evaluate} from "../algebriteClient";
import type {Step} from "../../types";
import {solveRealExponentialEquation} from "./realExponentialEquation";

type Result={steps:Step[];solutionsAlgebrite:string[];truth?:"contradiction"|"identity";approximate?:boolean};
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

// Recognize the parser's parenthesized real rational exponent without
// evaluating it in the complex principal-power CAS.
function rationalPower(s:string):{base:string,p:number,q:number}|null{
  s=unwrap(s);let depth=0;
  for(let i=0;i<s.length;i++){
    if(s[i]==="(")depth++;else if(s[i]===")")depth--;
    else if(s[i]==="^"&&depth===0){
      const exponent=unwrap(s.slice(i+1));
      const m=/^\(?([12])\)?\/\(?([23])\)?$/.exec(exponent);
      if(!m)return null;
      return {base:unwrap(s.slice(0,i)),p:Number(m[1]),q:Number(m[2])};
    }
  }
  return null;
}
function signedTerms(s:string):string[]{
  let depth=0,start=0;const terms:string[]=[];
  for(let i=0;i<s.length;i++){
    if(s[i]==="(")depth++;else if(s[i]===")")depth--;
    else if(depth===0&&i>start&&(s[i]==="+"||s[i]==="-")){terms.push(s.slice(start,i));start=i;}
  }
  terms.push(s.slice(start));return terms;
}
function solveBoundedRadicalEquation(l:string,r:string,v:string):Result|null{
  const done=(rs:number[],reason:string,domain:string):Result=>{
    const ordered=[...new Set(rs)].sort((a,b)=>a-b);
    return {solutionsAlgebrite:ordered.map(String),steps:[
      {id:"radical-real-domain",latex:domain,explanation:reason},
      {id:"solutions",latex:ordered.length?ordered.map(x=>v+"="+x).join(",\\quad "):"\\varnothing",
       explanation:"Conjunto completo de soluciones reales de la ecuación original."}],
      ...(ordered.length?{}:{truth:"contradiction" as const})};
  };
  const constant=(s:string)=>/^[+-]?\d{1,2}$/.test(s)?Number(s):null;
  const radical=(s:string)=>{
    const a=argument(s,"sqrt");if(a!==null)return {base:a,p:1,q:2};
    const b=argument(s,"cbrt");if(b!==null)return {base:b,p:1,q:3};
    return rationalPower(s);
  };
  for(const [a,b] of [[l,r],[r,l]]){
    const A=radical(a),B=radical(b),k=constant(b);
    if(A&&B&&A.p===1&&A.q===2&&B.p===1&&B.q===2){
      const P=poly(A.base,v),Q=poly(B.base,v);if(!P||!Q)continue;
      const D=Array.from({length:Math.max(P.length,Q.length)},(_,i)=>(P[i]??0)-(Q[i]??0));
      const rs=roots(D);if(rs===null)continue;
      return done(rs.filter(x=>value(P,x)>=0&&value(Q,x)>=0),
        "Las raíces cuadradas principales son inyectivas en radicandos no negativos. Se igualan los radicandos y se excluyen candidatos fuera del dominio común.",
        A.base+"\\ge0,\\quad "+B.base+"\\ge0");
    }
    if(A&&A.q===3&&A.p===1){
      const P=poly(A.base,v);if(!P)continue;
      if(k!==null){
        const D=[...P];D[0]-=k**3;const rs=roots(D);if(rs!==null)
          return done(rs,"La raíz cúbica real es biyectiva: elevar al cubo conserva exactamente las soluciones.",v+"\\in\\mathbb R");
      }
      if(b===v){
        const D=Array.from({length:Math.max(P.length,4)},(_,i)=>(P[i]??0)-(i===3?1:0));
        const rs=roots(D);if(rs!==null)return done(rs,
          "La raíz cúbica real es inversa del cubo; se resuelve P(x)=x³ sin descartar números negativos válidos.",v+"\\in\\mathbb R");
      }
    }
    if(A&&A.q===3&&A.p===2&&A.base===v&&k!==null){
      if(k<0)return done([],"El cuadrado de la raíz cúbica real nunca es negativo.",v+"\\in\\mathbb R");
      // The two real branches of (cbrt(x))²=k. Keep non-integer
      // targets on the existing symbolic path rather than inventing roots.
      const t=Math.sqrt(k);
      if(Number.isInteger(t))return done([-(t**3),t**3],
        "La potencia racional de denominador impar es (raíz cúbica real)². Se toman ambas raíces de u²=k y se eleva al cubo.",v+"\\in\\mathbb R");
    }
    if(k!==null){
      const terms=signedTerms(a);
      if(terms.length===2&&terms[1].startsWith("+")){
        const first=radical(unwrap(terms[0])),second=radical(unwrap(terms[1].slice(1)));
        if(first&&second&&first.base===v&&second.base===v&&first.p===1&&second.p===1&&
            ((first.q===2&&second.q===3)||(first.q===3&&second.q===2))){
          if(k<0)return done([],"En x≥0 ambas raíces son no negativas.",v+"\\ge0");
          for(let t=0;t<=Math.max(1,k);t++)if(t*t+t*t*t===k)
            return done([t**6],"Con t=x^(1/6)≥0, la ecuación se convierte en t³+t²=k, estrictamente creciente para t≥0. El candidato exacto es la única solución.",v+"\\ge0");
          // Completeness is proved, but this bounded exact path cannot
          // represent an arbitrary noninteger algebraic root.
          return null;
        }
      }
      const inside=argument(a,"abs");
      if(inside!==null){
        const terms=signedTerms(inside);
        if(terms.length===2){
          const A=radical(unwrap(terms[0])),shift=constant(terms[1]);
          if(A&&A.p===1&&A.q===2&&shift!==null){
            if(k<0)return done([],"El valor absoluto es no negativo.",A.base+"\\ge0");
            const P=poly(A.base,v);if(!P)continue;
            const targets=[-shift+k,-shift-k].filter(t=>t>=0),rs:number[]=[];
            let complete=true;
            for(const t of targets){const D=[...P];D[0]-=t*t;const candidates=roots(D);
              if(candidates===null){complete=false;break;}rs.push(...candidates);}
            if(complete)return done(rs,"El valor absoluto da dos ramas; se conservan solo objetivos no negativos para la raíz cuadrada principal y se invierte cada rama.",A.base+"\\ge0");
          }
        }
      }
    }
  }
  return null;
}

export function solveMixedRealEquation(left:string,right:string,v:string):Result|null{
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(v))return null;
  const l=normalize(left),r=normalize(right);
  const radical=solveBoundedRadicalEquation(l,r,v);
  if(radical!==null)return radical;
  const done=(rs:string[],rule:string,domain:string,approximate=false):Result=>({
    solutionsAlgebrite:rs,
    steps:[{id:"mixed-real-domain",latex:domain,explanation:rule},
      {id:"solutions",latex:rs.length?rs.map(x=>v+(approximate?"\\approx ":"=")+x).join(",\\quad "):"\\varnothing",explanation:"Conjunto solución completo en el dominio real indicado."}],
    ...(rs.length?{}:{truth:"contradiction" as const}),...(approximate?{approximate:true}:{})
  });
  for(const [a,b] of [[l,r],[r,l]]){
    if(a===v&&b==="cos("+v+")"){
      const f=(t:number)=>t-Math.cos(t);
      const root=bisectMixed(f,-1,1);
      return done([root.toPrecision(15)],"Toda raíz pertenece a [-1,1] por el rango del coseno. Allí x−cos(x) es estrictamente creciente (1+sin(x)>0) y cambia de signo; existe una sola raíz.",v+"\\in[-1,1]",true);
    }
    const negativeExp=["e^(-"+v+")","e^(-1*"+v+")","exp(-"+v+")"];
    if(negativeExp.some(q=>a==="e^"+v+"-"+q)&&/^[+-]?\d{1,2}$/.test(b)){
      const k=Number(b);
      return done([exact("log(("+k+"+sqrt("+String(k*k+4)+"))/2)")],
        "Con u=e^x>0 se obtiene u²−ku−1=0. El producto de sus raíces es negativo, por lo que solo una es positiva y admite logaritmo.",v+"\\in\\mathbb R");
    }
    const logCosh=argument(a,"log"),targetLog=argument(b,"log");
    if(logCosh==="cosh("+v+")"&&targetLog!==null&&/^[1-9]\d?$/.test(targetLog)){
      const k=Number(targetLog);
      if(k===1)return done(["0"],"cosh(x)≥1 y la igualdad ocurre exclusivamente en cero.",v+"\\in\\mathbb R");
      const root=exact("log("+k+"+sqrt("+String(k*k-1)+"))");
      return done([exact("-("+root+")"),root],"Se igualan los argumentos positivos; cosh es par y estrictamente creciente para x≥0, dando dos ramas opuestas.",v+"\\in\\mathbb R");
    }
    if(a==="e^"+v&&(b==="cosh("+v+")+sinh("+v+")"||b==="sinh("+v+")+cosh("+v+")")){
      return {solutionsAlgebrite:[],truth:"identity",steps:[{id:"mixed-hyperbolic-identity",
        latex:"e^{"+v+"}=\\cosh("+v+")+\\sinh("+v+")",
        explanation:"Al sumar las definiciones (e^x+e^(-x))/2 y (e^x−e^(-x))/2 se obtiene e^x para todo x real."}]};
    }
    const tangentInverse=argument(a,"arctan")??argument(a,"atan");
    if(tangentInverse==="e^"+v&&exact("("+b+")-pi/4")==="0"){
      return done(["0"],"La arcotangente es inyectiva en los reales, tan(π/4)=1 y e^x=1 equivale a x=0.",v+"\\in\\mathbb R");
    }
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


type MixedSystemResult={pairs:string[][];approximate:boolean;steps:Step[]};
function combinedSides(s:string):[string,string]|null{
  s=s.replace(/\s+/g,"");
  if(!s.startsWith("("))return null;
  let depth=0;
  for(let i=0;i<s.length;i++){
    if(s[i]==="(")depth++;else if(s[i]===")")depth--;
    if(depth===0){
      if(s.slice(i+1,i+3)!=="-("||!s.endsWith(")"))return null;
      return [normalize(s.slice(1,i)),normalize(s.slice(i+2))];
    }
  }
  return null;
}
function bisectMixed(f:(x:number)=>number,a:number,b:number):number{
  let fa=f(a);
  for(let i=0;i<100;i++){
    const m=(a+b)/2,fm=f(m);
    if(m===a||m===b||fm===0)return m;
    if(Math.sign(fm)===Math.sign(fa)){a=m;fa=fm;}else b=m;
  }
  return (a+b)/2;
}
/** Real 2x2 mixed systems. Structural inversion and complete root counts,
 * never a general nonlinear search or a linear fallback masquerading as one. */
export function solveMixedRealSystem(equations:string[],variables:string[]):MixedSystemResult|null{
  if(equations.length!==2||variables.length!==2||new Set(variables).size!==2||
      !variables.every(v=>/^[A-Za-z]$/.test(v)))return null;
  const [x,y]=variables;
  const sides=equations.map(combinedSides);
  if(sides.some(s=>s===null))return null;
  const rows=sides as [string,string][];
  const orientations=(row:[string,string])=>[row,[row[1],row[0]] as [string,string]];
  const integer=(s:string)=>/^[+-]?\d{1,3}$/.test(s)?Number(s):null;
  const done=(pairs:string[][],rule:string,latex:string,approximate=false):MixedSystemResult=>({
    pairs,approximate,steps:[{id:"mixed-system-domain",latex,explanation:rule},
      {id:"mixed-system-solutions",latex:pairs.length?pairs.map(p=>"("+p.join(",")+")").join(",\\quad "):"\\varnothing",explanation:"Conjunto completo de pares reales en el dominio común."}]
  });
  for(const [first,second] of [[rows[0],rows[1]],[rows[1],rows[0]]]){
    for(const [a,b] of orientations(first))for(const [c,d] of orientations(second)){
      const sum=integer(d),logTarget=argument(b,"log");
      if((a==="log("+x+")+log("+y+")"||a==="log("+y+")+log("+x+")")&&
          (c===x+"+"+y||c===y+"+"+x)&&sum!==null&&logTarget!==null){
        const product=integer(logTarget);
        if(product===null)continue;
        if(product<=0||sum<=0)return done([],"Los dos argumentos logarítmicos son positivos; su suma y producto deben ser positivos.",x+">0,\\quad "+y+">0");
        const delta=sum*sum-4*product;
        if(delta<0)return done([],"El discriminante de la cuadrática de suma y producto es negativo.",x+">0,\\quad "+y+">0");
        const root=(sign:string)=>exact("("+sum+sign+"sqrt("+delta+"))/2");
        const u=root("-"),v=root("+");
        return done(delta===0?[[u,v]]:[[u,v],[v,u]],"La suma de logaritmos implica producto positivo; las dos raíces de la cuadrática dan todas las permutaciones compatibles.",x+">0,\\quad "+y+">0");
      }
      const diff=integer(d),difference=c===x+"-"+y?diff:c===y+"-"+x&&diff!==null?-diff:null;
      if(difference!==null&&(a==="e^"+x+"*e^"+y||a==="e^"+y+"*e^"+x)){
        const m=/^(?:e\^([+-]?\d{1,3})|exp\(([+-]?\d{1,3})\))$/.exec(b);
        if(m){
          const total=Number(m[1]??m[2]);
          return done([[exact("("+total+"+"+"("+difference+"))/2"),exact("("+total+"-("+difference+"))/2")]],"La exponencial es inyectiva y el producto de exponenciales se convierte en suma de exponentes. Se resuelve el sistema lineal resultante.",x+","+y+"\\in\\mathbb R");
        }
      }
      const radicalSum=integer(b);
      if(difference!==null&&radicalSum!==null&&(a==="sqrt("+x+")+sqrt("+y+")"||a==="sqrt("+y+")+sqrt("+x+")")){
        if(radicalSum<0||Math.abs(difference)>radicalSum*radicalSum)return done([],"Las raíces principales son no negativas; la diferencia de sus cuadrados no puede superar el cuadrado de la suma.",x+"\\ge0,\\quad "+y+"\\ge0");
        if(radicalSum===0)return done([["0","0"]],"Dos raíces principales no negativas suman cero únicamente si ambas son cero.",x+"\\ge0,\\quad "+y+"\\ge0");
        const u=exact("("+radicalSum+"+("+difference+")/"+radicalSum+")/2"),v=exact("("+radicalSum+"-("+difference+")/"+radicalSum+")/2");
        return done([[exact("("+u+")^2"),exact("("+v+")^2")]],"Con u=√x y v=√y, u+v=s y (u−v)s=d; ambos son no negativos y se elevan al cuadrado.",x+"\\ge0,\\quad "+y+"\\ge0");
      }
      for(const [independent,dependent] of [[x,y],[y,x]]){
        if(a!==dependent||b!=="e^"+independent||c!==dependent)continue;
        const m=new RegExp("^"+independent+"([+-]\\d{1,2})?$").exec(d);
        if(!m)continue;
        const k=Number(m[1]??0);
        if(Math.abs(k)>10)continue;
        if(k<1)return done([],"exp(t)−t alcanza su mínimo 1 en t=0.",independent+"\\in\\mathbb R");
        const order=(u:string,v:string)=>independent===x?[u,v]:[v,u];
        if(k===1)return done([order("0","1")],"El mínimo 1 de exp(t)−t se alcanza únicamente en cero.",independent+"\\in\\mathbb R");
        const f=(t:number)=>Math.exp(t)-t-k;
        const roots=[bisectMixed(f,-k,0),bisectMixed(f,0,16)];
        return done(roots.map(t=>order(t.toPrecision(15),(t+k).toPrecision(15))),"exp(t)−t−k decrece hasta 0 y crece después; sus dos intervalos monótonos tienen exactamente una raíz cada uno.",independent+"\\in\\mathbb R",true);
      }
    }
  }
  return null;
}


/** Exact finite roots for bounded mixed trig intervals. Only closed
 * structural reductions with a proof of periodic completeness are supported. */
export function solveMixedRealInterval(left:string,right:string,v:string,
  interval:import("../parsing/constrainedEquationIntent").IntervalEquationIntent):Result|null{
  if(v!==interval.variable||!/^[A-Za-z]$/.test(v))return null;
  const {lower,upper,lowerClosed,upperClosed}=interval;
  const l=normalize(left),r=normalize(right);
  type Candidate={s:string;n:number};
  let bases:Candidate[]|null=null,period=2*Math.PI,periodCoefficient=2,logMap=false,reason="";
  const pi=(n:number,d=1):Candidate=>({s:exact("("+n+"*pi)/"+d),n:n*Math.PI/d});
  const eq=(a:string,b:string)=>exact("("+a+")-("+b+")")==="0";
  const s="sin("+v+")",c="cos("+v+")",t="tan("+v+")";
  for(const [a,b] of [[l,r],[r,l]]){
    if(argument(a,"log")===s&&b==="0"){
      bases=[pi(1,2)];reason="ln(sin(x))=0 exige sin(x)=1, que satisface el dominio positivo.";
    }else if((a==="e^("+s+")"||a==="exp("+s+")")&&b==="1"){
      bases=[pi(0),pi(1)];reason="La exponencial es inyectiva; sin(x)=0.";
    }else if(argument(a,"sqrt")===s&&eq(b,"1/2")){
      const angle=Math.asin(1/4);
      bases=[{s:"arcsin(1/4)",n:angle},{s:"pi-arcsin(1/4)",n:Math.PI-angle}];
      reason="La raíz principal es no negativa y al cuadrar se obtiene sin(x)=1/4; se conservan ambas ramas.";
    }else if(argument(a,"log")===t&&b==="0"){
      bases=[pi(1,4)];period=Math.PI;periodCoefficient=1;reason="ln(tan(x))=0 exige tan(x)=1; las ramas se repiten cada π.";
    }else if(a.includes(s)&&a.includes(c)&&b==="5"&&
       eq(a,"4^("+s+"^2)+4^("+c+"^2)")){
      bases=[pi(0),pi(1,2),pi(1),pi(3,2)];
      reason="Con u=4^(sin²x), v=4^(cos²x), uv=4 y u+v=5; {u,v}={1,4}, por lo que sin²x∈{0,1}.";
    }else if(argument(a,"sin")==="log("+v+")"&&b==="0"){
      if(lower.value<=0)return null;
      bases=[pi(0),pi(1)];logMap=true;
      reason="Se usa u=ln(x) con x>0; sin(u)=0. Se enumeran los múltiplos de π y se invierte u.";
    }else if(argument(a,"sqrt")===c&&b===c){
      bases=[pi(0),pi(1,2),pi(3,2)];reason="La raíz principal impone cos(x)≥0. Al cuadrar, cos(x)∈{0,1}; ambas cumplen la original.";
    }
    if(bases!==null)break;
  }
  if(bases===null)return null;
  const lo=logMap?Math.log(lower.value):lower.value,hi=logMap?Math.log(upper.value):upper.value;
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||Math.max(Math.abs(lo),Math.abs(hi))>64*Math.PI)return null;
  const candidates:Candidate[]=[];
  for(const base of bases){
    const first=Math.floor((lo-base.n)/period)-1,last=Math.ceil((hi-base.n)/period)+1;
    if(last-first>140)return null;
    for(let k=first;k<=last;k++){
      const shift=periodCoefficient*k;
      const n=base.n+k*period,expr=shift===0?base.s:exact("("+base.s+")"+(shift<0?"-":"+")+Math.abs(shift)+"*pi");
      const root=logMap?{s:exact("exp("+expr+")"),n:Math.exp(n)}:{s:expr,n};
      const inside=(end:typeof lower,closed:boolean,side:number)=>{
        const difference=side*(root.n-end.value);
        if(Math.abs(difference)>1e-9*Math.max(1,Math.abs(end.value)))return difference>0;
        // Never infer endpoint inclusion from a rounded comparison.
        if(eq(root.s,end.exact))return closed;
        return null;
      };
      const low=inside(lower,lowerClosed,1),high=inside(upper,upperClosed,-1);
      if(low===null||high===null)return null;
      if(low&&high&&!candidates.some(x=>eq(x.s,root.s)))candidates.push(root);
    }
  }
  const rs=candidates.sort((a,b)=>a.n-b.n).map(x=>x.s);
  return {solutionsAlgebrite:rs,steps:[{id:"mixed-interval-proof",latex:v+"\\in"+
    (lowerClosed?"[":"(")+lower.exact+","+upper.exact+(upperClosed?"]":")"),
    explanation:reason+" Se enumeran todas las traslaciones periódicas dentro del intervalo y se respetan sus extremos abiertos/cerrados."}],
    ...(rs.length?{}:{truth:"contradiction" as const})};
}
