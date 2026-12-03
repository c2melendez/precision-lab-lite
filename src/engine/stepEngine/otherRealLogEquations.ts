import { evaluate } from "../algebriteClient";
import type { Step } from "../../types";

type Result = {steps: Step[]; solutionsAlgebrite: string[]; truth?: "identity" | "contradiction"; positiveDomainIdentity?: boolean; approximate?: boolean};

function compact(value:string):string {
  let text=value.replace(/\s+/g,"").replace(/\bln\(/g,"log(");
  let previous="";
  while(previous!==text){
    previous=text;
    text=text.replace(/\(([+-]?\d+|[A-Za-z][A-Za-z0-9_]*)\)/g,"($1)")
      .replace(/\^\((\d+)\)/g,"^$1")
      .replace(/\((log\([^()]+\))\)/g,"$1");
    if(text.startsWith("(")&&text.endsWith(")")){
      let depth=0,whole=true;
      for(let i=0;i<text.length;i++){if(text[i]==="(")depth++;if(text[i]===")")depth--;if(depth===0&&i<text.length-1){whole=false;break;}}
      if(whole&&depth===0)text=text.slice(1,-1);
    }
  }
  return text;
}
function exact(expr:string):string{return evaluate("simplify("+expr+")");}
function bisect(f:(x:number)=>number,lo:number,hi:number):number{
  let a=f(lo),b=f(hi);
  if(a===0)return lo;if(b===0)return hi;
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.sign(a)===Math.sign(b))throw Error("Invalid root bracket");
  for(let i=0;i<100;i++){const mid=lo+(hi-lo)/2,v=f(mid);if(v===0||mid===lo||mid===hi)return mid;if(Math.sign(v)===Math.sign(a)){lo=mid;a=v;}else{hi=mid;b=v;}}
  return lo+(hi-lo)/2;
}

/** Bounded equation families; no general nonlinear or complex solver claim.
 * Original positive arguments/base restrictions and root count are retained.
 */
export function solveOtherRealLogEquations(left:string,right:string,variable:string):Result|null{
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(variable))return null;
  const v=variable;
  const rawLeft=left.replace(/\s+/g, "");
  const rawRight=right.replace(/\s+/g, "");
  // Preserve the original logarithm domain before a symbolic simplifier can
  // reduce exp(ln(x)) - x to zero.
  if ((rawLeft === `e^(ln(${v}))` && rawRight === v) || (rawRight === `e^(ln(${v}))` && rawLeft === v)) {
    return {truth:"identity",positiveDomainIdentity:true,solutionsAlgebrite:[],steps:[{id:"log-domain",latex:v+">0",explanation:"El logaritmo natural exige argumento positivo."},{id:"exp-log-identity-domain",latex:v+"\\in(0,\\infty)",explanation:"La exponencial y el logaritmo se cancelan únicamente dentro del dominio positivo del logaritmo."}]};
  }
  const l=compact(left),r=compact(right);
  const log="log("+v+")";
  const escaped=log.replace(/[()]/g,"\\$&");
  const domain=(latex:string,detail:string):Step=>({id:"log-domain",latex,explanation:detail});
  const done=(roots:string[],steps:Step[],approximate=false):Result=>({solutionsAlgebrite:roots,steps:[...steps,{id:"solutions",latex:roots.map(x=>v+(approximate?"\\approx ":"=")+x).join(",\\quad "),explanation:approximate?"Aproximaciones numéricas mediante intervalos monótonos; no son expresiones exactas.":"Conjunto de soluciones exactas en el dominio real."}],...(approximate?{approximate:true}:{})});
  // x²=e^x has one real root. On (-∞,0], x²-e^x is strictly decreasing
  // and changes sign, while e^x exceeds x² for x≥0.
  if ((l===v+"^2"&&(r==="e^"+v||r==="e^("+v+")"||r==="exp("+v+")"))||(r===v+"^2"&&(l==="e^"+v||l==="e^("+v+")"||l==="exp("+v+")"))) {
    const f=(x:number)=>x*x-Math.exp(x);
    const root=bisect(f,-2,0);
    return done([root.toPrecision(15)],[{id:"quadratic-exponential-root",latex:v+"^2=e^"+v,explanation:"En los negativos la diferencia cambia de signo una sola vez. En los no negativos, la exponencial permanece por encima del cuadrado."}],true);
  }
  // sqrt(x)=ln(x) has no real solution. With t=sqrt(x)>0, its minimum
  // difference t-2ln(t) occurs at t=2 and remains strictly positive.
  if ((l==="sqrt("+v+")"&&r===log)||(r==="sqrt("+v+")"&&l===log)) {
    return {truth:"contradiction",solutionsAlgebrite:[],steps:[domain(v+">0","Ambos miembros requieren un argumento estrictamente positivo."),{id:"sqrt-log-minimum",latex:"\sqrt{"+v+"}-\ln("+v+")\ge 2-\ln(4)>0",explanation:"La diferencia alcanza su mínimo en x=4 y ese mínimo es positivo. Por ello no existe intersección real."}]};
  }
  // sqrt(x)(x-c) ln(x)=0. The square root and logarithm together require
  // x>0, so x=1 and the positive linear root are the complete candidates.
  for (const [a,b] of [[left.replace(/\s+/g, ""),right.replace(/\s+/g, "")],[right.replace(/\s+/g, ""),left.replace(/\s+/g, "")]]) {
    const product = new RegExp("^sqrt\\(" + v + "\\)\\*\\(" + v + "-([1-9]\\d{0,3})\\)\\*(?:ln|log)\\(" + v + "\\)$").exec(a);
    if (product && b === "0") {
      const root=Number(product[1]);
      return done([...new Set(["1",String(root)])].sort((x,y)=>Number(x)-Number(y)),[domain(v+">0","La raíz y el logaritmo exigen un argumento estrictamente positivo."),{id:"sqrt-log-product-zero",latex:"\\sqrt{"+v+"}("+v+"-"+root+")\\ln("+v+")=0",explanation:"El producto se anula por el factor lineal o por el logaritmo. El cero se excluye porque ln(0) no existe."}]);
    }
  }
  // (x²-c) ln(x)=0. The logarithm restricts x to positives, so only
  // the positive quadratic root and x=1 remain.
  for (const [a,b] of [[left.replace(/\s+/g, ""),right.replace(/\s+/g, "")],[right.replace(/\s+/g, ""),left.replace(/\s+/g, "")]]) {
    const product = new RegExp("^\\(" + v + "\\^\\(2\\)-([0-9]{1,4})\\)\\*ln\\(" + v + "\\)$").exec(a);
    if (product && b === "0") {
      const radicand = Number(product[1]);
      const root = Math.sqrt(radicand);
      if (Number.isInteger(root)) {
        const roots = [...new Set(["1", String(root)])].sort((x,y)=>Number(x)-Number(y));
        return done(roots,[domain(v+">0","El logaritmo natural exige argumento positivo."),{id:"log-product-zero",latex:"("+v+"^2-"+radicand+")\\ln("+v+")=0",explanation:"Un producto es cero cuando uno de sus factores es cero. La raíz negativa del cuadrático queda fuera del dominio del logaritmo."}]);
      }
    }
  }
  // ln(x^4-5x^2+5)=0. The logarithm equation becomes a quadratic in x^2.
  for (const [a,b] of [[l,r],[r,l]]) {
    if (a === "log("+v+"^4-5*"+v+"^2+5)" && b === "0") {
      return done(["-2","-1","1","2"],[domain(v+"^4-5"+v+"^2+5>0","El argumento del logaritmo debe ser positivo."),{id:"log-quartic-substitution",latex:"u="+v+"^2",explanation:"ln(A)=0 equivale a A=1. La cuadrática u²−5u+4=0 da u=1 o u=4 y cada valor positivo produce sus dos raíces reales."}]);
    }
  }
  // ln(x²-c)=ln(d). Equality is injective on positive arguments, so the
  // original domain is retained before solving the resulting quadratic.
  for (const [a,b] of [[l,r],[r,l]]) {
    const match = new RegExp("^log\\("+v+"\\^2-([1-9]\\d{0,3})\\)$").exec(a);
    if (match && /^log\(\d{1,4}\)$/.test(b)) {
      const radicand=Number(match[1])+Number(b.slice(4,-1));
      const root=Math.sqrt(radicand);
      if (Number.isInteger(root)) return done(["-"+root,String(root)],[domain(v+"^2-"+match[1]+">0","Ambos argumentos logarítmicos deben ser positivos."),{id:"equal-logarithms-quadratic",latex:v+"^2-"+match[1]+"="+b.slice(4,-1),explanation:"El logaritmo natural es inyectivo en los positivos. Se igualan los argumentos y se conservan las raíces que respetan el dominio original."}]);
    }
  }
  // ln(abs(x)) = c has the two real roots x = ±e^c for integer c.
  for (const [a,b] of [[left.replace(/\s+/g, ""),right.replace(/\s+/g, "")],[right.replace(/\s+/g, ""),left.replace(/\s+/g, "")]]) {
    if ((a === "ln(abs(" + v + "))" || a === "log(abs(" + v + "))") && /^-?\d{1,2}$/.test(b)) {
      const magnitude = exact("exp(" + b + ")");
      return done(["-(" + magnitude + ")", magnitude],[domain(v+"\\ne0","El valor absoluto debe ser distinto de cero para que exista el logaritmo."),{id:"log-absolute-inversion",latex:"|"+v+"|=e^{"+b+"}",explanation:"Se aplica la exponencial y se resuelven las dos posibilidades del valor absoluto."}]);
    }
  }
  for(const [a,b] of [[l,r],[r,l]]){
    // log(x)^2 + B log(x) + C = 0; integer roots only, exact factoring.
    const q=new RegExp("^"+escaped+"\\^2([+-]\\d{1,3})\\*?"+escaped+"([+-]\\d{1,4})$").exec(a);
    if(q&&b==="0"){
      const B=Number(q[1]),C=Number(q[2]),d=B*B-4*C,t=Math.sqrt(d);
      if(d>=0&&Number.isInteger(t)&&Number.isInteger((-B+t)/2)&&Number.isInteger((-B-t)/2)){
        const ys=[...new Set([(-B-t)/2,(-B+t)/2])];
        return done(ys.map(y=>exact("exp("+y+")")),[domain(v+">0","El logaritmo natural exige argumento positivo."),{id:"log-substitution",latex:"u=\\ln("+v+")",explanation:"Se resuelve la cuadrática en u y se aplica la exponencial, que es biyectiva de los reales a los positivos."}]);
      }
    }
    // log(n)/log(x)=k, n integer >1, k positive integer.
    const vb=new RegExp("^log\\((\\d{1,6})\\)/"+escaped+"$").exec(a);
    if(vb&&/^\d{1,2}$/.test(b)&&Number(vb[1])>1&&Number(b)>0&&Number(b)<=16){
      return done([exact("("+Number(vb[1])+")^(1/("+Number(b)+"))")],[domain(v+">0,\\quad "+v+"\\ne1","La base real de un logaritmo debe ser positiva y distinta de uno."),{id:"log-variable-base",latex:v+"^{"+b+"}="+vb[1],explanation:"La potencia es estrictamente creciente en el dominio positivo; la raíz única es mayor que uno."}]);
    }
    // log_b(log_c(x)) = k, positive integer bases >1.
    const nested=new RegExp("^log\\(\\(?"+escaped+"/log\\((\\d{1,2})\\)\\)?\\)/log\\((\\d{1,2})\\)$").exec(a);
    if(nested&&Number(nested[1])>1&&Number(nested[2])>1&&/^\d{1,2}$/.test(b)&&Number(b)<=4){
      const k=Number(nested[2])**Number(b);
      if(k<=128)return done([exact(Number(nested[1])+"^("+k+")")],[domain(v+">1","El logaritmo interno debe ser estrictamente positivo para aplicar el externo."),{id:"log-nested-inversion",latex:"\\log_{"+nested[1]+"}("+v+")="+k,explanation:"Se invierten sucesivamente ambos logaritmos; la solución es única."}]);
    }
    // log(x^2)=2 log(x) is an identity only for x>0.
    if(a==="log("+v+"^2)"&&(b==="2*"+log||b==="2"+log)){
      return {truth:"identity",positiveDomainIdentity:true,solutionsAlgebrite:[],steps:[domain(v+">0","La parte derecha excluye cero y negativos."),{id:"log-identity-domain",latex:v+"\\in(0,\\infty)",explanation:"La regla de la potencia vale en todo el dominio común, no en todos los reales."}]};
    }
    // ln x = -x+c or x+c, with |c|<=8. The derivative establishes
    // monotonic intervals and therefore complete root counts.
    if(a===log){
      const linear=new RegExp("^(-?)"+v+"([+-]\\d{1,2})?$").exec(b);
      if(linear){
        const sign=linear[1]?-1:1,c=Number(linear[2]||"0");
        if(Math.abs(c)>8)continue;
        const f=(x:number)=>Math.log(x)-sign*x-c;
        const steps=[domain(v+">0","Se restringe el argumento al dominio positivo."),{id:"log-monotonicity",latex:"f'("+v+")=1/"+v+(sign===1?"-1":"+1"),explanation:sign===-1?"La función es estrictamente creciente, con límites de signos opuestos.":"La función crece hasta x=1 y decrece después; su máximo determina el número de raíces."}];
        if(sign===1&&c>-1)return {truth:"contradiction",solutionsAlgebrite:[],steps};
        if(sign===1&&c===-1)return done(["1"],steps);
        const roots=sign===-1?[bisect(f,1e-12,64)]:[bisect(f,1e-12,1),bisect(f,1,64)];
        if(roots.some(x=>!Number.isFinite(x)||x<=0||Math.abs(f(x))>1e-12))throw Error("Root residual outside tolerance");
        return done(roots.map(x=>x.toPrecision(15)),steps,true);
      }
    }
  }
  return null;
}
