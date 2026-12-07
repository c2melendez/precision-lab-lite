import {evaluate} from "../algebriteClient";
import type {Step} from "../../types";
type Result={steps:Step[];solutionsAlgebrite:string[];truth?:"contradiction";approximate?:boolean};
function unwrap(s:string):string{
  s=s.replace(/\s+/g,"").replace(/\^\(([+-]?\d+|[A-Za-z][A-Za-z0-9_]*)\)/g,"^$1");
  while(s.startsWith("(")&&s.endsWith(")")){
    let depth=0,whole=true;
    for(let i=0;i<s.length;i++){if(s[i]==="(")depth++;else if(s[i]===")")depth--;if(depth===0&&i<s.length-1){whole=false;break;}}
    if(!whole||depth!==0)break;s=s.slice(1,-1);
  }
  return s;
}
function exact(s:string):string{return evaluate("simplify("+s+")");}
function bracket(f:(x:number)=>number,a:number,b:number):number{
  let fa=f(a),fb=f(b);
  if(!Number.isFinite(fa)||!Number.isFinite(fb)||Math.sign(fa)===Math.sign(fb))throw Error("Invalid exponential root bracket");
  for(let i=0;i<100;i++){const m=a+(b-a)/2,fm=f(m);if(fm===0||m===a||m===b)return m;if(Math.sign(fm)===Math.sign(fa)){a=m;fa=fm;}else b=m;}
  return a+(b-a)/2;
}
function parsePowerExponent(expression:string,v:string):{k:number;c:number}|null{
  const m=new RegExp("^([+-]?\\d{0,3})\\*?"+v+"([+-]\\d{1,3})?$").exec(expression);
  if(!m)return null;
  const k=m[1]===""||m[1]==="+"?1:m[1]==="-"?-1:Number(m[1]);
  if(!k)return null;
  return {k,c:Number(m[2]||"0")};
}
/** Bounded real exponential families, never a general complex solver.
 * Inversion and positive substitutions are exact; numerical roots are labeled.
 */
export function solveRealExponentialEquation(left:string,right:string,v:string):Result|null{
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(v))return null;
  const norm=(s:string)=>{
    s=unwrap(s).replace(/\bexp\(([^()]+)\)/g,"e^($1)");
    s=s.replace(/\^\(([+-]?\d+|[A-Za-z][A-Za-z0-9_]*)\)/g,"^$1");
    // Strip redundant parentheses around a power, not around a sum.
    let prev="";while(prev!==s){prev=s;s=s.replace(/\(((?:e|[1-9]\d*)\^[A-Za-z][A-Za-z0-9_]*)\)/g,"$1");}
    return unwrap(s);
  };
  const l=norm(left),r=norm(right),p="(?:e|[2-9]|[1-9][0-9])";
  const done=(roots:string[],rule:string,latex:string,approximate=false):Result=>({solutionsAlgebrite:roots,steps:[{id:"exp-real-domain",latex,explanation:rule},{id:"solutions",latex:roots.length?roots.map(x=>v+(approximate?"\\approx ":"=")+x).join(",\\quad "):"\\varnothing",explanation:roots.length?"Conjunto solución en el dominio real indicado.":"No existe solución real."}],...(roots.length?{}:{truth:"contradiction" as const}),...(approximate?{approximate:true}:{})});
  // e^(kx+c) is strictly positive, so an exponential times a monic
  // quadratic is zero exactly when the quadratic factor is zero.
  for (const [a,b] of [[l,r],[r,l]]) {
    if (b !== "0") continue;
    const exponent = "(?:\\([+-]?\\d*\\*?" + v + "(?:[+-]\\d{1,3})?\\)|[+-]?\\d*\\*?" + v + "(?:[+-]\\d{1,3})?)";
    const product = new RegExp("^e\\^" + exponent + "\\*\\(" + v + "\\^2([+-]\\d{1,3})\\*?" + v + "([+-]\\d{1,4})\\)$").exec(a);
    if (!product) continue;
    const coefficient = Number(product[1]);
    const constant = Number(product[2]);
    const discriminant = coefficient * coefficient - 4 * constant;
    const square = Math.sqrt(discriminant);
    if (discriminant < 0) return done([],"La exponencial es positiva y el discriminante negativo impide raíces reales del factor cuadrático.","e^{kx+c}>0");
    if (Number.isInteger(square) && Number.isInteger((-coefficient - square) / 2) && Number.isInteger((-coefficient + square) / 2)) {
      const roots = [...new Set([(-coefficient - square) / 2, (-coefficient + square) / 2])].sort((x,y)=>x-y).map(String);
      return done(roots,"La exponencial nunca es cero, por lo que se resuelve únicamente el factor cuadrático.","e^{kx+c}>0");
    }
  }
  // sqrt(e^(kx+c)-d)=t with t>=0. Squaring is valid only after
  // preserving the principal-root constraint, then exponential inversion stays exact.
  for (const [a,b] of [[l,r],[r,l]]) {
    const radical = new RegExp("^sqrt\\(e\\^(?:\\(([^()]+)\\)|([+-]?\\d*\\*?"+v+"))([+-]\\d{1,4})?\\)$").exec(a);
    if (!radical || !/^[0-9]{1,4}$/.test(b)) continue;
    const target = Number(b);
    const exponent = parsePowerExponent(radical[1] ?? radical[2], v);
    const offset = Number(radical[3] || "0");
    if (!exponent || target < 0 || !Number.isSafeInteger(target)) continue;
    const value = target * target - offset;
    if (value <= 0) return done([],"La raíz principal exige un radicando no negativo y el valor exponencial resultante debe ser positivo.","e^{kx+c}>0");
    // The squared equation has one exponential value, so its real inverse is unique.
    const logarithm = value === 1 ? "0" : "log(" + value + ")";
    const solution = exponent.k === 1 ? (exponent.c === 0 ? logarithm : logarithm + "-" + exponent.c) : "(" + logarithm + "-(" + exponent.c + "))/(" + exponent.k + ")";
    return done([solution],"Se conserva la raíz principal, se eleva al cuadrado y se invierte la exponencial positiva.","\\sqrt{e^{kx+c}-d}=" + target);
  }
  // b^sqrt(x)=t with b,t>0. The principal root requires x≥0 and
  // determines a single nonnegative solution after logarithmic inversion.
  for (const [a,b] of [[l,r],[r,l]]) {
    const rootPower = new RegExp("^([2-9]|[1-9][0-9]{1,3})\\^(?:sqrt\\(" + v + "\\)|\\(sqrt\\(" + v + "\\)\\))$").exec(a);
    if (!rootPower || !/^[1-9]\d{0,5}$/.test(b)) continue;
    const base = Number(rootPower[1]);
    const target = Number(b);
    const exponent = Math.log(target) / Math.log(base);
    if (exponent < 0) return done([],"La raíz principal es no negativa, por lo que una potencia de base mayor que uno no puede producir un objetivo menor que uno.",v+"≥0");
    const solution = exact("(log(" + target + ")/log(" + base + "))^2");
    return done([solution],"Se aplica logaritmo y se eleva al cuadrado la raíz principal no negativa.","\sqrt{"+v+"}=\log_"+base+"("+target+")");
  }
  const parsePower=(s:string)=>{
    const m=new RegExp("^("+p+")\\^(?:\\(([^()]+)\\)|([^()]+))$").exec(s);
    if(!m)return null;
    const e=m[2]??m[3],a=new RegExp("^([+-]?\\d{0,3})\\*?"+v+"([+-]\\d{1,3})?$").exec(e);
    if(!a)return null;
    const k=a[1]===""||a[1]==="+"?1:a[1]==="-"?-1:Number(a[1]),c=Number(a[2]||"0");
    if(!k)return null;
    return {base:m[1],k,c,log:m[1]==="e"?"1":"log("+m[1]+")"};
  };
  for(const [a,b] of [[l,r],[r,l]]){
    const A=parsePower(a);
    if(A&&/^[+-]?\d{1,6}$/.test(b)){
      const target=Number(b);
      if(target<=0)return done([],"Una potencia de base positiva es estrictamente positiva para todo exponente real.",a+">0");
      return done([exact("(log("+target+")/("+A.log+")-("+A.c+"))/("+A.k+")")],"La potencia de base mayor que uno es biyectiva hacia los positivos; se aplica logaritmo y se despeja la ecuación lineal.","\\ln("+a+")=\\ln("+target+")");
    }
    const B=parsePower(b);
    if(A&&B&&A.base!==B.base&&A.k===B.k&&A.k!==0){
      return done([exact("(("+B.c+")*("+B.log+")-("+A.c+")*("+A.log+"))/("+A.k+"*(("+A.log+")-("+B.log+")))")],"Se igualan los logaritmos; los coeficientes distintos garantizan una raíz real única.","\\ln("+a+")=\\ln("+b+")");
    }
    if(b==="0"){
      // e^(2x)+B*e^x+C=0 or b^(2x)+B*b^x+C=0.
      const q=new RegExp("^("+p+")\\^\\(2\\*?"+v+"\\)([+-](?:\\d{1,3})?)\\*?\\1\\^"+v+"([+-]\\d{1,4})$").exec(a);
      // Integer square base, e.g. 4^x and 2^x.
      const q2=new RegExp("^(\\d{1,4})\\^"+v+"([+-]\\d{1,3})\\*?(\\d{1,2})\\^"+v+"([+-]\\d{1,4})$").exec(a);
      let base:string|undefined,coef=0,c=0;
      if(q){
        base=q[1];
        coef=q[2]==="+"?1:q[2]==="-"?-1:Number(q[2]);
        c=Number(q[3]);
      }
      else if(q2&&Number(q2[3])>1&&Number(q2[1])===Number(q2[3])**2){base=q2[3];coef=Number(q2[2]);c=Number(q2[4]);}
      if(base){const d=coef*coef-4*c,t=Math.sqrt(d);
        if(d<0)return done([],"El discriminante negativo excluye raíces reales en la sustitución positiva.","u="+base+"^"+v+">0");
        if(Number.isInteger(t)&&Number.isInteger((-coef-t)/2)&&Number.isInteger((-coef+t)/2)){
          const ys=[...new Set([(-coef-t)/2,(-coef+t)/2])].filter(y=>y>0);
          return done(ys.map(y=>exact("log("+y+")/"+(base==="e"?"1":"log("+base+")"))),"La sustitución u=b^x es positiva; se conservan solamente las raíces positivas de la cuadrática y se invierte la potencia.","u="+base+"^"+v+">0");
        }
      }
    }
    const reciprocal=new RegExp("^("+p+")\\^"+v+"\\+\\1\\^\\(?-"+v+"\\)?$").exec(a);
    if(reciprocal&&/^\d{1,4}$/.test(b)){
      const c=Number(b),base=reciprocal[1],lg=base==="e"?"1":"log("+base+")";
      if(c<2)return done([],"Para u>0, u+1/u≥2.","u="+base+"^"+v+">0");
      if(c===2)return done(["0"],"La igualdad u+1/u=2 exige u=1.","u=1");
      return done([exact("-log(("+c+"+sqrt("+ (c*c-4)+"))/2)/("+lg+")"),exact("log(("+c+"+sqrt("+(c*c-4)+"))/2)/("+lg+")")],"Multiplicar por u>0 produce una cuadrática con dos raíces positivas recíprocas; se invierte cada una.","u="+base+"^"+v+">0");
    }
    // Positive Lambert W arguments and the exact branch point.
    if(a===v+"*e^"+v||a==="e^"+v+"*"+v){
      if(b.length<80 && b.includes("e") && /^[-+*/()^0-9e]+$/.test(b) && exact("("+b+")+1/exp(1)").trim()==="0")return done(["-1"],"La derivada e^x(1+x) cambia de signo en -1; el mínimo -1/e se alcanza allí como raíz doble.","f'("+v+")=e^"+v+"(1+"+v+")");
      if(/^\d{1,4}$/.test(b)&&Number(b)>0){const k=Number(b),f=(x:number)=>x*Math.exp(x)-k,x=bracket(f,0,Math.max(1,k));return done([x.toPrecision(15)],"Para un objetivo positivo, x>0 y x e^x es estrictamente creciente. La raíz única se aproxima por bisección.","f'("+v+")=e^"+v+"(1+"+v+")>0",true);}
    }
    if(a==="e^"+v){
      if(b===v+"+1")return done(["0"],"La desigualdad estricta e^x≥1+x tiene igualdad solo en 0, con raíz doble por la segunda derivada.","e^"+v+"\\ge1+"+v);
      const linear=new RegExp("^(\\d{1,2})\\*?"+v+"$").exec(b);
      if(linear){const k=Number(linear[1]);if(k>=1&&k<=2)return done([],"Para x≤0 el lado lineal no es positivo. Para x>0, e^x/x tiene mínimo e>2, por lo que no hay raíces reales.","\\min_{x>0}e^x/x=e");}
    }
    if(a==="2^"+v&&b===v+"^2"){
      const f=(x:number)=>2**x-x*x;
      // Negative side strictly increasing; positive side log(2)x-2log(x)
      // strictly convex, with known exact roots 2 and 4.
      const x=bracket(f,-1,0);
      return done([x.toPrecision(15),"2","4"],"En x<0, 2^x-x² crece estrictamente; hay una raíz negativa. En x>0, x ln2−2 ln x es estrictamente convexa y tiene las dos raíces exactas 2 y 4; no hay más raíces.","\\ln(2)"+v+"=2\\ln|"+v+"|",true);
    }
    if(a===v+"^"+v&&/^\d{1,6}$/.test(b)){
      const k=Number(b);if(k>1)for(let x=2;x<=10;x++)if(x**x===k)return done([String(x)],"En el dominio real positivo de la potencia de base variable, x^x≤1 para 0<x≤1 y es estrictamente creciente para x>1.",v+">0");
    }
  }
  return null;
}
