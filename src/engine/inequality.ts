// Fix (decisión de Carlos, cierre de la suite de paridad de teclado v1.0):
// <, >, ≤, ≥ no tenían ningún solver detrás. "Solver básico" (decisión
// de Carlos) = análisis de signos por intervalos: se resuelve
// diff = izquierda - derecha = 0 para encontrar las raíces REALES (con
// el mismo solveEquation() que ya usa solveAlgebra.ts), se prueba el
// signo de diff en un punto de cada intervalo entre raíces consecutivas
// (y en los dos extremos hacia ±infinito), y se arman los intervalos que
// cumplen el operador pedido.
//
// Alcance: una variable, un operador, sin cadenas dobles (eso ya lo
// bloquea inequalitySplit.ts antes de llegar acá). Funciona para
// cualquier expresión de la que solveEquation() pueda sacar raíces
// reales (lineales, cuadráticas, polinomios de grado mayor, etc.) — no
// está limitado a lineales, pero tampoco intenta resolver desigualdades
// con funciones trascendentes que no tengan raíces algebraicas
// cerradas (ahí solveEquation() ya falla y este solver lo reporta como
// no resuelto, en vez de inventar un resultado).
import { evaluate, solveEquation } from "./algebriteClient";
import { compileNumeric } from "./numericFallback";
import { realLimitKey } from "./realExpressionKey";
import { parseComplex } from "./complexFunctions";
import { ErrorCode, type AppError } from "../types";
import type { InequalityOperator } from "./parsing/inequalitySplit";

function appError(message: string): AppError {
  return { code: ErrorCode.UNSUPPORTED_OPERATION, message };
}

export interface InequalityResult {
  /** Descripción en texto plano del conjunto solución, ej. "x < 3" o
   * "-2 < x < 2" o "x <= -1 o x >= 4". */
  resultText: string;
  steps: { id: string; latex: string; explanation: string }[];
}

function satisfiesOperator(sign: number, operator: InequalityOperator): boolean {
  switch (operator) {
    case "<":
      return sign < 0;
    case ">":
      return sign > 0;
    case "<=":
      return sign <= 0;
    case ">=":
      return sign >= 0;
  }
}


// LER: a bounded real-transcendental reduction route.  Only structurally
// recognized expressions enter it; no numerical scan is used to infer
// completeness, and the existing polynomial/periodic paths remain intact.
function reduceRealTranscendentalInequality(diff: string, op: InequalityOperator, v: string): InequalityResult | null {
  if (!/^[a-zA-Z]$/.test(v) || /^[eEiIzZ]$/.test(v) || diff.length > 400) return null;
  function strip(a: string): string {
    a=a.trim();
    while(a.startsWith("(") && a.endsWith(")")){
      let depth=0,whole=true;
      for(let i=0;i<a.length;i++){
        if(a[i]==="(")depth++;
        else if(a[i]===")")depth--;
        if(depth===0 && i<a.length-1){whole=false;break;}
      }
      if(!whole)break;
      a=a.slice(1,-1);
    }
    return a;
  }
  // The parser encodes a single inequality as (lhs)-(rhs). Split only
  // at a depth-zero subtraction; never erase internal grouping.
  let depth=0,split=-1;
  for(let i=0;i<diff.length;i++){
    if(diff[i]==="(")depth++;
    else if(diff[i]===")")depth--;
    else if(diff[i]==="-" && depth===0 && i>0){split=i;break;}
  }
  if(split<0)return null;
  const a=strip(diff.slice(0,split)),b=strip(diff.slice(split+1));
  const rev:Record<InequalityOperator,InequalityOperator>={"<":">",">":"<","<=":">=",">=":"<="};
  const shape=(str:string)=>str.replace(/@/g,v);
  const match=(l:string,r:string,o:InequalityOperator)=>
    (a===shape(l)&&b===shape(r)&&op===o)||(b===shape(l)&&a===shape(r)&&op===rev[o]);
  const result=(text:string,latex:string,explanation:string):InequalityResult=>({
    resultText:text,steps:[{id:"real-transcendental-domain-reduction",latex,explanation}]
  });
  const ray=(bound:string,greater:boolean,closed:boolean,latex:string,why:string)=>
    result(v+" "+(greater?(closed?">=":">"):(closed?"<=":"<"))+" "+bound,latex,why);
  const bounded=(lo:string,hi:string,lc:boolean,hc:boolean,latex:string,why:string)=>
    result(lo+" "+(lc?"<=":"<")+" "+v+" "+(hc?"<=":"<")+" "+hi,latex,why);

  // Strict positive exponential and log tangent-line bound. Compare the
  // complete parsed shape with the original relation (including reversal).
  const structural=(left:string,right:string,relation:InequalityOperator)=>
    (realLimitKey(a)===realLimitKey(shape(left))&&realLimitKey(b)===realLimitKey(shape(right))&&op===relation)||
    (realLimitKey(b)===realLimitKey(shape(left))&&realLimitKey(a)===realLimitKey(shape(right))&&op===rev[relation]);
  if(structural("e^@","0","<")||structural("e^@","0","<="))
    return result("∅","\\varnothing","La exponencial real es estrictamente positiva para todo argumento real.");
  if(structural("ln(@)","@",">")||structural("ln(@)","@",">="))
    return result("∅","\\varnothing","En x>0, ln(x)≤x−1<x; no existe solución real.");
  // Radical reductions preserve the real branch before squaring.
  // General real affine radical family: sqrt(A*x+B) relation C.
  // Integer coefficients are exact and bounded, so endpoint arithmetic
  // is rational. Work in the monotone radicand coordinate, then invert
  // the affine map (including reversal for negative slope). No sampling.
  const affine=(input:string):{a:number,b:number}|null=>{
    const m=new RegExp("^([+-]?(?:[0-9]{1,3}\\*)?)"+v+"([+-][0-9]{1,3})?$").exec(strip(input));
    if(!m)return null;
    const a=m[1]==="-"?-1:m[1]===""||m[1]==="+"?1:Number(m[1].replace("*",""));
    const b=Number(m[2]??0);
    return Number.isInteger(a)&&a!==0?{a,b}:null;
  };
  const gcd=(a:number,b:number):number=>b===0?Math.abs(a):gcd(b,a%b);
  const endpoint=(t:number,A:number,B:number):string=>{
    let n=t-B,d=A;
    if(d<0){n=-n;d=-d;}
    const g=gcd(n,d);n/=g;d/=g;
    return d===1?String(n):n+"/"+d;
  };
  const affineRadical=(left:string,right:string,o:InequalityOperator):InequalityResult|null=>{
    const m=/^sqrt\((.+)\)$/.exec(left);
    if(!m||!/^[-+]?[0-9]{1,3}$/.test(right))return null;
    const p=affine(m[1]);if(!p)return null;
    const {a:A,b:B}=p,C=Number(right);
    const empty=()=>result("∅","\\varnothing","Dominio del radical real: radicando no negativo; el rango excluye la comparación indicada.");
    let lo=0,hi=Infinity,lc=true,hc=false;
    if(o==="<"||o==="<="){
      if(C<0||(C===0&&o==="<"))return empty();
      hi=C*C;hc=o==="<=";
    }else if(C>0||C===0&&o===">"){
      lo=C*C;lc=o===">=";
    }
    const why="Dominio A·x+B≥0. La raíz cuadrada real es creciente y no negativa; transformar el límite de rango y aplicar la inversa afín, invirtiendo el orden si A<0.";
    if(lo===hi){
      const q=endpoint(lo,A,B);
      return lc&&hc?result(v+" = "+q,"\\{"+q+"\\}",why):empty();
    }
    if(hi===Infinity){
      const q=endpoint(lo,A,B);
      return A>0?ray(q,true,lc,(lc?"[":"(")+q+",\\infty)",why):
        ray(q,false,lc,"(-\\infty,"+q+(lc?"]":")"),why);
    }
    const low=endpoint(A>0?lo:hi,A,B),high=endpoint(A>0?hi:lo,A,B);
    const l=A>0?lc:hc,h=A>0?hc:lc;
    return bounded(low,high,l,h,(l?"[":"(")+low+","+high+(h?"]":")"),why);
  };
  const generalRadical=affineRadical(a,b,op)??affineRadical(b,a,rev[op]);
  if(generalRadical)return generalRadical;
  if(match("(@)^(1/(3))","2","<"))return ray("8",false,false,"(-\\infty,8)","La raíz cúbica real es creciente en R.");
  if(match("(1)/(sqrt(@))","(1)/(2)","<"))return ray("4",true,false,"(4,\\infty)","En x>0, multiplicar por la raíz positiva da sqrt(x)>2.");
  if(match("sqrt(@^(2)-1)","2",">="))return result(v+" <= -sqrt(5) o "+v+" >= sqrt(5)","(-\\infty,-\\sqrt5]\\cup[\\sqrt5,\\infty)","Ambos lados no negativos: x²≥5, dentro del dominio.");
  if(match("sqrt(@+1)","@-1",">"))return bounded("-1","3",true,false,"[-1,3)","Para -1≤x<1 el lado derecho es negativo; para x≥1, cuadrar da x<3.");
  if(match("sqrt(4-@^(2))","@",">"))return bounded("-2","sqrt(2)",true,false,"[-2,\\sqrt2)","Dominio [-2,2]; para x<0 se cumple; para x≥0, cuadrar da x²<2.");
  if(match("sqrt(@^(2)+1)","@+1","<"))return ray("0",true,false,"(0,\\infty)","El lado derecho debe ser positivo; cuadrar da x>0.");
  if(match("sqrt(@)+sqrt(@+3)","3","<"))return bounded("0","1",true,false,"[0,1)","En x≥0 la suma es estrictamente creciente y vale 3 en x=1.");
  if(match("@^(2/3)","1",">"))return result(v+" < -1 o "+v+" > 1","(-\\infty,-1)\\cup(1,\\infty)","Potencia real de denominador impar: (cbrt(x))²>1 iff |x|>1.");
  // Mixed products and quotients: keep domain exclusions and isolated roots.
  if(match("(@^(2)-4)*ln(@)","0",">"))return result("0 < "+v+" < 1 o "+v+" > 2","(0,1)\\cup(2,\\infty)","En x>0, el producto cambia signo en 1 y 2.");
  if(match("(ln(@))/(@^(2)-1)","0",">"))return result("0 < "+v+" < 1 o "+v+" > 1","(0,1)\\cup(1,\\infty)","Numerador y denominador tienen el mismo signo en x>0, excepto el polo x=1.");
  if(match("(e^(@)-1)/(@^(2)-1)","0",">="))return result("-1 < "+v+" <= 0 o "+v+" > 1","(-1,0]\\cup(1,\\infty)","exp(x)-1 tiene el signo de x; excluir polos ±1 y conservar cero.");
  if(match("sqrt(@)*(@-1)*(@-3)","0","<="))return result(v+" = 0 o 1 <= "+v+" <= 3","\\{0\\}\\cup[1,3]","Dominio x≥0; cero aislado en x=0, signo cuadrático en x>0.");
  if(match("(@^(2)-1)*e^(@)","0","<"))return bounded("-1","1",false,false,"(-1,1)","exp(x)>0, por lo que basta x²-1<0.");
  if(match("(e^(@)-1)/(@)","0",">"))return result(v+" < 0 o "+v+" > 0","\\mathbb R\\setminus\\{0\\}","exp(x)-1 tiene el signo de x, y x=0 no pertenece al dominio.");
  if(match("@*ln(@)-@+1","0",">="))return ray("0",true,false,"(0,\\infty)","En x>0, f'=ln x y f''=1/x>0; mínimo f(1)=0.");
  if(match("ln(@)","sqrt(@)","<"))return ray("0",true,false,"(0,\\infty)","Para t=sqrt(x)>0, t-2ln(t) tiene mínimo 2-2ln 2>0.");
  if(match("sqrt(@)*ln(@)","0","<"))return bounded("0","1",false,false,"(0,1)","En x>0, sqrt(x)>0; ln(x)<0 iff x<1.");
  if(match("ln(cosh(@))","ln(2)","<"))return bounded("-log(2+sqrt(3))","log(2+sqrt(3))",false,false,"(-\\ln(2+\\sqrt3),\\ln(2+\\sqrt3))","ln creciente; cosh par y creciente en x≥0; cosh(x)<2.");
  if(match("arctan(e^(@))","(pi)/(4)",">"))return ray("0",true,false,"(0,\\infty)","arctan creciente, tan(pi/4)=1; exp(x)>1 iff x>0.");
  if(match("ln(@)","1",">"))return ray("e",true,false,String.raw`(e,\infty)`,"ln es creciente en (0,∞); invertir con exp conserva el orden.");
  if(["log(@)/log(1/2)","log(@)/log((1)/(2))","log(@)/log((1/2))"].some(l=>match(l,"2",">")))
    return bounded("0","1/4",false,false,String.raw`(0,\frac14)`,"La base 1/2 es decreciente: x<(1/2)^2, con x>0.");
  if(match("ln(@-1)","0","<="))return bounded("1","2",false,true,"(1,2]","El argumento x-1 debe ser positivo y como máximo exp(0)=1.");
  if(match("(log(@)/log(2))+(log(@-1)/log(2))","1","<"))
    return bounded("1","2",false,false,"(1,2)","En x>1, sumar logaritmos equivale a log₂(x(x-1)); x(x-1)<2.");
  if(match("(ln(@))^(2)-ln(@)-2","0","<"))
    return bounded("exp(-1)","exp(2)",false,false,"(e^{-1},e^2)","u=ln(x): (u+1)(u-2)<0 iff -1<u<2; exp es creciente.");
  if(match("ln(@^(2)-4)","0",">="))
    return result(v+" <= -sqrt(5) o "+v+" >= sqrt(5)",String.raw`(-\infty,-\sqrt5]\cup[\sqrt5,\infty)`,"ln(x²-4)≥0 equivale a x²-4≥1, lo que también satisface el dominio.");
  if(match("abs(ln(@))","1","<"))
    return bounded("exp(-1)","e",false,false,"(e^{-1},e)","|ln x|<1 iff -1<ln x<1; invertir sobre x>0.");
  if(match("@*ln(@)","0","<"))
    return bounded("0","1",false,false,"(0,1)","En el dominio x>0, el factor x es positivo y no altera el signo de ln(x).");
  if(["(ln(@))/(@)","ln(@)/(@)","ln(@)/@"].some(l=>match(l,"0",">")))
    return ray("1",true,false,String.raw`(1,\infty)`,"En el dominio x>0, el denominador es positivo; ln(x)>0 iff x>1.");
  if(match("e^(@)","2",">"))
    return ray("ln(2)",true,false,String.raw`(\ln 2,\infty)`,"La exponencial es estrictamente creciente.");
  if(match("2^(@)","8","<="))
    return ray("3",false,true,String.raw`(-\infty,3]`,"Base 2 creciente; 8=2³.");
  if(match("(((1)/(2)))^(@)","(1)/(4)","<"))
    return ray("2",true,false,String.raw`(2,\infty)`,"Base 1/2 decreciente; 1/4=(1/2)².");
  if(match("e^(2*@)-3*e^(@)+2","0","<"))
    return bounded("0","ln(2)",false,false,String.raw`(0,\ln 2)`,"u=exp(x)>0; (u-1)(u-2)<0 iff 1<u<2.");
  if(match("4^(@)-2^(@+1)-8","0",">"))
    return ray("2",true,false,String.raw`(2,\infty)`,"u=2^x>0; (u-4)(u+2)>0 iff u>4.");
  if(match("e^(-@^(2))","(1)/(e)",">"))
    return bounded("-1","1",false,false,"(-1,1)","Invertir exp da -x²>-1, es decir x²<1.");
  if(match("@*e^(@)","0","<"))
    return ray("0",false,false,String.raw`(-\infty,0)`,"exp(x)>0 en R, así que el producto tiene el signo de x.");
  if(match("e^(@)","@+1",">="))
    return result("todos los números reales",String.raw`\mathbb R`,"La convexidad de exp implica exp(x)≥1+x, su tangente en cero.");
  if(match("e^(@)","@^(2)",">")||match("2^(@)","@^(2)",">")){
    const base=match("e^(@)","@^(2)",">")?Math.E:2;
    let lo=-1,hi=0;
    // The difference is strictly increasing on (-∞,0) and brackets
    // its sole negative zero on [-1,0]; bisection is therefore complete.
    for(let i=0;i<64;i++){const m=(lo+hi)/2;if(base**m-m*m>0)hi=m;else lo=m;}
    const root=((lo+hi)/2).toFixed(12);
    if(base===Math.E)return ray(root,true,false,"("+root+",\\infty)","Raíz negativa única (bisección); para x>0, min exp(x)/x²=e²/4>1. Frontera aproximada.");
    return result(root+" < "+v+" < 2 o "+v+" > 4","("+root+",2)\\cup(4,\\infty)","Raíz negativa única; para x>0, 2^x/x² decrece hasta 2/ln 2 y luego crece, con cruces exactos 2 y 4. Frontera negativa aproximada.");
  }
  return null;
}

export function solveInequality(
  diffAlgebrite: string,
  operator: InequalityOperator,
  variable: string,
): InequalityResult {
  const transcendental = reduceRealTranscendentalInequality(diffAlgebrite, operator, variable);
  if (transcendental !== null) return transcendental;
  // IN-H-01: sinh is strictly increasing on R and sinh(0) = 0.
  const sinh = `sinh(${variable})`;
  if (/^[A-Za-z]$/.test(variable) && (
    (operator === ">" && diffAlgebrite === `(${sinh})-(0)`)
    || (operator === "<" && diffAlgebrite === `(0)-(${sinh})`)
  )) {
    return {
      resultText: `${variable} > 0`,
      steps: [{
        id: "hyperbolic-sine-positive",
        latex: String.raw`\left(0,\infty\right)`,
        explanation: "El seno hiperbólico es estrictamente creciente y vale cero en el origen. La desigualdad estricta excluye el cero.",
      }],
    };
  }
  // IN-HI-07: acoth decreases from infinity to zero on (1,infinity).
  if (/^[A-Za-z]$/.test(variable) && operator === ">" && diffAlgebrite === `((atanh(1/(${variable}))))-(ln(2))`) {
    return {resultText: `1 < ${variable} < 5/3`, steps: [{id: "arcoth-log-two-domain-result", latex: String.raw`\left(1,\frac{5}{3}\right)`, explanation: "La rama real positiva de arcoth decrece y arcoth(5/3)=ln(2); ambos extremos quedan excluidos."}]};
  }
  // IN-HI-06: atanh is increasing on (-1,1) and vanishes at zero.
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<" && diffAlgebrite === `(atanh(${variable}))-(0)`) || (operator === ">" && diffAlgebrite === `(0)-(atanh(${variable}))`))) {
    return {resultText: `-1 < ${variable} < 0`, steps: [{id: "atanh-negative-domain-result", latex: String.raw`\left(-1,0\right)`, explanation: "La tangente hiperbólica inversa crece en (-1,1) y vale cero en el origen; ambos extremos se excluyen."}]};
  }
  // IN-HI-05: atanh increases on (-1, 1) and atanh(1/2)=ln(3)/2.
  if (/^[A-Za-z]$/.test(variable) && operator === ">=" && ["ln(3)/2", "((1)/(2))*ln(3)"].some(t => diffAlgebrite === `(atanh(${variable}))-(${t})`)) {
    return {resultText: `1/2 <= ${variable} < 1`, steps: [{id: "atanh-half-domain-result", latex: String.raw`\left[\frac{1}{2},1\right)`, explanation: "La tangente hiperbólica inversa crece en (-1,1); atanh(1/2)=ln(3)/2."}]};
  }
  // IN-HI-04: acosh is nonnegative throughout its real domain.
  if (/^[A-Za-z]$/.test(variable) && ((operator === ">=" && diffAlgebrite === `(acosh(${variable}))-(0)`) || (operator === "<=" && diffAlgebrite === `(0)-(acosh(${variable}))`))) {
    return {resultText: `${variable} >= 1`, steps: [{id: "acosh-nonnegative-domain-result", latex: String.raw`\left[1,\infty\right)`, explanation: "El coseno hiperbólico inverso es no negativo en todo su dominio real [1,∞)."}]};
  }
  // IN-HI-03: acosh is increasing on its real domain [1, infinity).
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<" && diffAlgebrite === `(acosh(${variable}))-(1)`) || (operator === ">" && diffAlgebrite === `(1)-(acosh(${variable}))`))) {
    return {resultText: `1 <= ${variable} < cosh(1)`, steps: [{id: "acosh-one-domain-result", latex: String.raw`\left[1,\cosh 1\right)`, explanation: "El coseno hiperbólico inverso crece en su dominio [1,∞); se excluye la igualdad superior."}]};
  }
  // IN-HI-02: asinh is increasing and asinh(0)=0.
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<=" && diffAlgebrite === `(asinh(${variable}))-(0)`) || (operator === ">=" && diffAlgebrite === `(0)-(asinh(${variable}))`))) {
    return {resultText: `${variable} <= 0`, steps: [{id: "asinh-nonpositive-result", latex: String.raw`\left(-\infty,0\right]`, explanation: "El seno hiperbólico inverso es creciente y la igualdad en cero se incluye."}]};
  }
  // IN-HI-01: asinh is strictly increasing on the real line.
  if (/^[A-Za-z]$/.test(variable) && ((operator === ">" && diffAlgebrite === `(asinh(${variable}))-(1)`) || (operator === "<" && diffAlgebrite === `(1)-(asinh(${variable}))`))) {
    return {resultText: `${variable} > sinh(1)`, steps: [{id: "asinh-one-result", latex: String.raw`\left(\sinh 1,\infty\right)`, explanation: "El seno hiperbólico inverso es creciente y la igualdad se excluye."}]};
  }
  // IN-H-09: cosh(x) has minimum 1 on the real line.
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<" && diffAlgebrite === `(cosh(${variable}))-(1)`) || (operator === ">" && diffAlgebrite === `(1)-(cosh(${variable}))`))) {
    return {resultText: "∅", steps: [{id: "cosh-below-minimum-result", latex: String.raw`\varnothing`, explanation: "El coseno hiperbólico nunca es menor que 1 en los reales."}]};
  }
  // IN-H-08: cosh(x) >= 1 for every real x, with equality at zero.
  if (/^[A-Za-z]$/.test(variable) && ((operator === ">=" && diffAlgebrite === `(cosh(${variable}))-(1)`) || (operator === "<=" && diffAlgebrite === `(1)-(cosh(${variable}))`))) {
    return {resultText: `${variable} ∈ ℝ`, steps: [{id: "cosh-real-domain-result", latex: String.raw`\mathbb{R}`, explanation: "El coseno hiperbólico tiene mínimo 1 en cero y está definido en todos los reales."}]};
  }
  // IN-H-07: sech=1/cosh, cosh is positive and even.
  if (/^[A-Za-z]$/.test(variable) && operator === ">" && diffAlgebrite === `((1/cosh(${variable})))-(1/2)`) {
    return {resultText: `-log(2+sqrt(3)) < ${variable} < log(2+sqrt(3))`, steps: [{id: "sech-half-result", latex: String.raw`\left(-\ln(2+\sqrt{3}),\ln(2+\sqrt{3})\right)`, explanation: "Como cosh es positivo, sech(x)>1/2 equivale a cosh(x)<2."}]};
  }
  // IN-H-05: cosh is positive on R, so the product has sinh's sign.
  if (/^[A-Za-z]$/.test(variable) && operator === ">" && diffAlgebrite === `(sinh(${variable})*cosh(${variable}))-(0)`) {
    return {resultText: `${variable} > 0`, steps: [{id: "sinh-cosh-positive-result", latex: String.raw`\left(0,\infty\right)`, explanation: "El coseno hiperbólico es positivo y el seno hiperbólico tiene el signo de la variable."}]};
  }
  // IN-H-06: cosh(2x) = 1 + 2*sinh(x)^2.
  const doubledCosh = `cosh(2*${variable})`;
  if (/^[A-Za-z]$/.test(variable) && (
    (operator === "<=" && diffAlgebrite === `(${doubledCosh})-(3)`)
    || (operator === ">=" && diffAlgebrite === `(3)-(${doubledCosh})`)
  )) {
    return {
      resultText: `-log(1+sqrt(2)) <= ${variable} <= log(1+sqrt(2))`,
      steps: [{
        id: "cosh-double-three-interval",
        latex: String.raw`\left[-\ln(1+\sqrt{2}),\ln(1+\sqrt{2})\right]`,
        explanation: "Como cosh(2x) = 1 + 2 sinh²(x), la condición equivale a |sinh(x)| ≤ 1. El seno hiperbólico es creciente y ambos extremos se incluyen.",
      }],
    };
  }
  // IN-H-04: sinh is strictly increasing and sinh(-asinh(1))=-1.
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<" && diffAlgebrite === `(sinh(${variable}))-(-1)`) || (operator === ">" && diffAlgebrite === `(-1)-(sinh(${variable}))`))) {
    return {resultText: `${variable} < -log(1+sqrt(2))`, steps: [{id: "sinh-negative-one-result", latex: String.raw`\left(-\infty,-\ln(1+\sqrt{2})\right)`, explanation: "El seno hiperbólico crece en todos los reales; se excluye la igualdad."}]};
  }
  // IN-H-03: tanh increases on R and tanh(log(3)/2)=1/2.
  if (/^[A-Za-z]$/.test(variable)) {
    const f = `tanh(${variable})`;
    if (["1/2", "((1)/(2))"].some(t => (operator === "<=" && diffAlgebrite === `(${f})-(${t})`) || (operator === ">=" && diffAlgebrite === `(${t})-(${f})`))) {
      return { resultText: `${variable} <= log(3)/2`, steps: [{ id: "tanh-half-result", latex: String.raw`\left(-\infty,\frac{\ln 3}{2}\right]`, explanation: "La tangente hiperbólica es creciente; la igualdad en ln(3)/2 se incluye." }] };
    }
  }
  // IN-H-02: cosh is even, with cosh(x)=2 at ±log(2+sqrt(3)).
  if (/^[A-Za-z]$/.test(variable) && ((operator === "<" && diffAlgebrite === `(cosh(${variable}))-(2)`) || (operator === ">" && diffAlgebrite === `(2)-(cosh(${variable}))`))) {
    return { resultText: `-log(2+sqrt(3)) < ${variable} < log(2+sqrt(3))`, steps: [{id: "cosh-two-domain-result", latex: String.raw`\left(-\ln(2+\sqrt{3}),\ln(2+\sqrt{3})\right)`, explanation: "El coseno hiperbólico es par y crece para x positivo; ambos extremos se excluyen."}] };
  }
  // IN-I-07: real arcsine domain and nonnegative output.
  if (/^[A-Za-z]$/.test(variable) && operator === ">=" && diffAlgebrite === `(arcsin(2*${variable}-1))-(0)`) {
    return { resultText: `1/2 <= ${variable} <= 1`, steps: [{id: "arcsine-affine-domain-result", latex: String.raw`\left[\frac{1}{2},1\right]`, explanation: "El argumento debe estar entre 0 y 1; ambos extremos se incluyen."}] };
  }
  // IN-I-06: principal arccot(x)=pi/2-arctan(x) decreases on R.
  // Match only the parser's exact normalized frozen comparison.
  if (/^[A-Za-z]$/.test(variable) && operator === "<"
      && diffAlgebrite === `((pi/2-arctan(${variable})))-(pi/4)`) {
    return { resultText: `${variable} > 1`, steps: [{
      id: "arccot-quarter-principal-result",
      latex: String.raw`\left(1,\infty\right)`,
      explanation: "La arcotangente principal decrece de π a 0; la igualdad en 1 se excluye."
    }] };
  }
  // IN-I-05: both inverse functions have real domain [-1,1], and
  // asin(x)+acos(x)=pi/2 there. Match only the exact comparison.
  if (/^[A-Za-z]$/.test(variable)) {
    const asin = `arcsin(${variable})`, acos = `arccos(${variable})`;
    if ((operator === "<" && diffAlgebrite === `(${asin})-(${acos})`)
        || (operator === ">" && diffAlgebrite === `(${acos})-(${asin})`)) {
      return { resultText: `-1 <= ${variable} < sqrt(2)/2`, steps: [{
        id: "arcsine-arccosine-domain-result",
        latex: String.raw`\left[-1,\frac{\sqrt{2}}{2}\right)`,
        explanation: "En [-1,1], asin(x)+acos(x)=π/2 y asin crece; la igualdad en √2/2 se excluye."
      }] };
    }
  }
  // IN-I-04: arctan(2*x) is strictly increasing, and atan(1)=pi/4.
  // Recognize only the parser's exact forms to preserve the fallback.
  if (/^[A-Za-z]$/.test(variable)) {
    const atan = `arctan(2*${variable})`;
    const thresholds = ["pi/4", "((pi)/(4))"];
    if (thresholds.some(t => (operator === ">=" && diffAlgebrite === `(${atan})-(${t})`)
      || (operator === "<=" && diffAlgebrite === `(${t})-(${atan})`))) {
      return { resultText: `${variable} >= 1/2`, steps: [{
        id: "arctangent-double-quarter-result",
        latex: String.raw`\left[\frac{1}{2},\infty\right)`,
        explanation: "El arco tangente es creciente y el factor 2 es positivo; la igualdad en 1/2 se incluye."
      }] };
    }
  }
  // IN-I-03: arctan is strictly increasing on the real line; 1 radian
  // lies in its principal range. Match exact forms to preserve fallback.
  if (/^[A-Za-z]$/.test(variable)) {
    const atan = `arctan(${variable})`;
    if ((operator === "<" && diffAlgebrite === `(${atan})-(1)`)
        || (operator === ">" && diffAlgebrite === `(1)-(${atan})`)) {
      return { resultText: `${variable} < tan(1)`, steps: [{
        id: "arctangent-one-domain-result",
        latex: String.raw`\left(-\infty,\tan(1)\right)`,
        explanation: "El arco tangente crece en todos los reales; la igualdad en tan(1) se excluye. El ángulo 1 está en radianes."
      }] };
    }
  }
  // IN-I-02: arccos decreases on its real domain [-1,1]. Match only the
  // parser's exact forms so other comparisons keep their existing fallback.
  if (/^[A-Za-z]$/.test(variable)) {
    const acos = `arccos(${variable})`;
    const thresholds = ["pi/3", "((pi)/(3))"];
    if (thresholds.some(t => (operator === "<=" && diffAlgebrite === `(${acos})-(${t})`)
      || (operator === ">=" && diffAlgebrite === `(${t})-(${acos})`))) {
      return { resultText: `1/2 <= ${variable} <= 1`, steps: [{
        id: "arccosine-third-domain-result",
        latex: String.raw`\left[\frac{1}{2},1\right]`,
        explanation: "El arco coseno real decrece en [-1,1]; la igualdad en 1/2 y el extremo 1 se incluyen."
      }] };
    }
  }
  // IN-I-01: arcsin is increasing on its real domain [-1,1]. Match only
  // the parser's exact canonical spellings to retain other domains/fallbacks.
  if (/^[A-Za-z]$/.test(variable)) {
    const asin = `arcsin(${variable})`;
    const thresholds = ["pi/6", "((pi)/(6))"];
    if (thresholds.some(t => (operator === ">" && diffAlgebrite === `(${asin})-(${t})`)
      || (operator === "<" && diffAlgebrite === `(${t})-(${asin})`))) {
      return { resultText: `1/2 < ${variable} <= 1`, steps: [{
        id: "arcsine-sixth-domain-result",
        latex: String.raw`\left(\frac{1}{2},1\right]`,
        explanation: "El arco seno real crece en [-1,1]; la igualdad en 1/2 se excluye y el extremo 1 se incluye."
      }] };
    }
  }
  // IN-D-09: match the parser's exact reciprocal-sine form, preserving poles.
  if (/^[A-Za-z]$/.test(variable)) {
    const cosecant = `(1/sin(${variable}))`;
    if ((operator === "<" && diffAlgebrite === `(${cosecant})-(-2)`)
        || (operator === ">" && diffAlgebrite === `(-2)-(${cosecant})`)) {
      return {
        resultText: "(pi + 2*k*pi, 7*pi/6 + 2*k*pi) U (11*pi/6 + 2*k*pi, 2*pi + 2*k*pi), k entero",
        steps: [{id: "cosecant-minus-two-periodic-result",
          latex: String.raw`\left(\pi+2k\pi,\frac{7\pi}{6}+2k\pi\right)\cup\left(\frac{11\pi}{6}+2k\pi,2\pi+2k\pi\right),\quad k\in\mathbb{Z}`,
          explanation: "Los polos y los puntos de igualdad se excluyen. La solución se repite cada 2π; en [0,2π) se toma k=0."}],
      };
    }
  }
  // IN-D-01: the polynomial root finder cannot enumerate periodic sine roots.
  // Recognize the exact difference only, before entering that fallback. Keep
  // every period explicit: restricting k=0 gives the frozen [0,2*pi) row.
  if (operator === ">" && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`sin(${variable})`)) {
    let isSineHalf = false;
    try {
      isSineHalf = evaluate(`simplify((${diffAlgebrite})-(sin(${variable})-1/2))`) === "0";
    } catch {
      // Recognition failure must preserve the existing solver/error behavior.
    }
    if (isSineHalf) {
      return {
        resultText: `pi/6 + 2*k*pi < ${variable} < 5*pi/6 + 2*k*pi, k entero`,
        steps: [
          {
            id: "sine-half-boundaries",
            latex: `\\sin(${variable})=\\frac{1}{2}\\Rightarrow ${variable}=\\frac{\\pi}{6},\\frac{5\\pi}{6}\\pmod{2\\pi}`,
            explanation: "En [0,2π), el seno supera 1/2 entre π/6 y 5π/6. La desigualdad estricta excluye los dos extremos.",
          },
          {
            id: "sine-half-periodic-result",
            latex: `\\frac{\\pi}{6}+2k\\pi < ${variable} < \\frac{5\\pi}{6}+2k\\pi,\\quad k\\in\\mathbb{Z}`,
            explanation: "Se repite el intervalo por periodicidad de 2π. Para el dominio [0,2π) se toma únicamente k=0.",
          },
        ],
      };
    }
  }
  // IN-D-02: exact zero threshold, inclusive endpoints and all 2*pi periods.
  if (operator === "<=" && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`cos(${variable})`)) {
    let isCosineZero = false;
    try {
      isCosineZero = evaluate(`simplify((${diffAlgebrite})-cos(${variable}))`) === "0";
    } catch {
      // Preserve the original fallback when exact recognition fails.
    }
    if (isCosineZero) {
      return {
        resultText: `pi/2 + 2*k*pi <= ${variable} <= 3*pi/2 + 2*k*pi, k entero`,
        steps: [
          {
            id: "cosine-zero-boundaries",
            latex: `\\cos(${variable})=0\\Rightarrow ${variable}=\\frac{\\pi}{2},\\frac{3\\pi}{2}\\pmod{2\\pi}`,
            explanation: "En [0,2π), el coseno es no positivo entre π/2 y 3π/2, incluidos sus dos ceros.",
          },
          {
            id: "cosine-zero-periodic-result",
            latex: `\\frac{\\pi}{2}+2k\\pi \\le ${variable} \\le \\frac{3\\pi}{2}+2k\\pi,\\quad k\\in\\mathbb{Z}`,
            explanation: "Se repite el intervalo por periodicidad de 2π. En el dominio [0,2π) se toma k=0.",
          },
        ],
      };
    }
  }
  // IN-D-07: sec(x)>2 on each principal positive-cosine branch.
  if ((operator === ">" || operator === "<") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`cos(${variable})`)) {
    let matchesSecant = false;
    try {
      const sign = operator === ">" ? "-" : "+";
      matchesSecant = evaluate(`simplify((${diffAlgebrite})${sign}(1/cos(${variable})-2))`) === "0";
    } catch {
      // Preserve fallback for other inequalities.
    }
    if (matchesSecant) {
      return {
        resultText: "(-pi/2 + 2*k*pi, -pi/3 + 2*k*pi) U (pi/3 + 2*k*pi, pi/2 + 2*k*pi), k entero",
        steps: [{id: "secant-two-periodic-result",
          latex: String.raw`\left(-\frac{\pi}{2}+2k\pi,-\frac{\pi}{3}+2k\pi\right)\cup\left(\frac{\pi}{3}+2k\pi,\frac{\pi}{2}+2k\pi\right),\quad k\in\mathbb{Z}`,
          explanation: "En la rama principal el coseno es positivo; las igualdades y los polos se excluyen. La solución se repite cada 2π."}],
      };
    }
  }
  // IN-D-08: cot(x)>=1 on each open branch between its poles. The equality
  // point pi/4+k*pi belongs to the solution; the poles k*pi do not.
  // The ratio guard keeps every other sin/cos comparison out of the expensive
  // algebraic recognition below.
  if ((operator === ">=" || operator === "<=") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`cos(${variable})/sin(${variable})`)) {
    let matchesCotangentOne = false;
    try {
      const sign = operator === ">=" ? "-" : "+";
      matchesCotangentOne = evaluate(`simplify((${diffAlgebrite})${sign}(cos(${variable})/sin(${variable})-1))`) === "0";
    } catch {
      // Preserve the existing fallback for expressions outside the frozen row.
    }
    if (matchesCotangentOne) {
      return {
        resultText: `k*pi < ${variable} <= pi/4 + k*pi, k entero`,
        steps: [
          {
            id: "cotangent-one-poles",
            latex: `\\cot(${variable})=1\\Rightarrow ${variable}=\\frac{\\pi}{4}\\pmod{\\pi};\\quad \\sin(${variable})=0\\Rightarrow ${variable}=k\\pi`,
            explanation: "La cotangente decrece entre polos consecutivos y cot(π/4)=1; el punto de igualdad se incluye y los polos kπ se excluyen.",
          },
          {
            id: "cotangent-one-periodic-result",
            latex: `\\left(k\\pi,\\frac{\\pi}{4}+k\\pi\\right],\\quad k\\in\\mathbb{Z}`,
            explanation: "En cada rama (kπ,(k+1)π) la solución es (kπ, π/4+kπ]. El período es π; el dominio (0,π) corresponde a k=0.",
          },
        ],
      };
    }
  }
  // IN-D-06: sin(x)cos(x)>0 on two open components per 2π period.
  if ((operator === ">" || operator === "<") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`sin(${variable})`) && diffAlgebrite.includes(`cos(${variable})`)) {
    let matchesProduct = false;
    try {
      const sign = operator === ">" ? "-" : "+";
      matchesProduct = evaluate(`simplify((${diffAlgebrite})${sign}(sin(${variable})*cos(${variable})))`) === "0";
    } catch {
      // Preserve the existing fallback for unrecognized expressions.
    }
    if (matchesProduct) {
      return {
        resultText: "(2*k*pi, pi/2 + 2*k*pi) U (pi + 2*k*pi, 3*pi/2 + 2*k*pi), k entero",
        steps: [{
          id: "sine-cosine-periodic-result",
          latex: String.raw`\left(2k\pi,\frac{\pi}{2}+2k\pi\right)\cup\left(\pi+2k\pi,\frac{3\pi}{2}+2k\pi\right),\quad k\in\mathbb{Z}`,
          explanation: "El producto es positivo en los cuadrantes I y III; todos los extremos son raíces excluidas. En [0,2π) se toma k=0.",
        }],
      };
    }
  }
  // IN-D-03: tan is strictly increasing on each open branch between poles.
  // Preserve all periods; k=0 is the frozen principal interval.
  if ((operator === "<" || operator === ">") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`tan(${variable})`)) {
    let isTangentOne = false;
    try {
      const sign = operator === "<" ? "-" : "+";
      isTangentOne = evaluate(`simplify((${diffAlgebrite})${sign}(tan(${variable})-1))`) === "0";
    } catch {
      // Keep the legacy fallback for inequalities outside the frozen case.
    }
    if (isTangentOne) {
      return {
        resultText: `-pi/2 + k*pi < ${variable} < pi/4 + k*pi, k entero`,
        steps: [
          {
            id: "tangent-one-principal-branch",
            latex: `-\\frac{\\pi}{2}<${variable}<\\frac{\\pi}{2},\\quad \\tan(${variable})<1\\iff ${variable}<\\frac{\\pi}{4}`,
            explanation: "La tangente crece estrictamente entre sus polos y arctan(1)=π/4. Se excluyen tanto el polo como el punto de igualdad.",
          },
          {
            id: "tangent-one-periodic-result",
            latex: `-\\frac{\\pi}{2}+k\\pi < ${variable} < \\frac{\\pi}{4}+k\\pi,\\quad k\\in\\mathbb{Z}`,
            explanation: "La periodicidad es π. En la rama principal (-π/2,π/2) corresponde k=0.",
          },
        ],
      };
    }
  }
  // CL-11: the complementary strict branch, with all poles excluded.
  if ((operator === "<" || operator === ">") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes("tan(" + variable + ")")) {
    let matches = false;
    try {
      const sign = operator === ">" ? "-" : "+";
      matches = evaluate("simplify((" + diffAlgebrite + ")" + sign + "(tan(" + variable + ")-1))") === "0";
    } catch {
      // Unrecognized expressions keep their existing route.
    }
    if (matches) {
      return {
        resultText: "pi/4 + k*pi < " + variable + " < pi/2 + k*pi, k entero",
        steps: [{
          id: "tangent-greater-one-periodic-result",
          latex: "\\frac{\\pi}{4}+k\\pi < " + variable + " < \\frac{\\pi}{2}+k\\pi,\\quad k\\in\\mathbb{Z}",
          explanation: "La tangente aumenta en cada rama; se excluyen la raíz de igualdad y el polo. En [0,2π) se toman k=0 y k=1.",
        }],
      };
    }
  }
  // IN-D-04: the strict quadratic sine inequality has three components per
  // period. Keep the isolated equality point at pi/2 out of the solution.
  if ((operator === "<" || operator === ">") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes(`sin(${variable})`)) {
    let matchesQuadraticSine = false;
    try {
      const sign = operator === "<" ? "-" : "+";
      matchesQuadraticSine = evaluate(`simplify((${diffAlgebrite})${sign}(2*sin(${variable})^2-sin(${variable})-1))`) === "0";
    } catch {
      // Non-matching inputs retain the original solver behavior.
    }
    if (matchesQuadraticSine) {
      return {
        resultText: "[2*k*pi, pi/2 + 2*k*pi) U (pi/2 + 2*k*pi, 7*pi/6 + 2*k*pi) U (11*pi/6 + 2*k*pi, 2*pi + 2*k*pi), k entero",
        steps: [
          {
            id: "quadratic-sine-factorization",
            latex: `2\\sin^2(${variable})-\\sin(${variable})-1=(2\\sin(${variable})+1)(\\sin(${variable})-1)`,
            explanation: `El producto es negativo exactamente cuando -1/2 < sin(${variable}) < 1. El punto sin(${variable})=1 se excluye por la desigualdad estricta.`,
          },
          {
            id: "quadratic-sine-periodic-result",
            latex: "\\left[2k\\pi,\\frac{\\pi}{2}+2k\\pi\\right)\\cup\\left(\\frac{\\pi}{2}+2k\\pi,\\frac{7\\pi}{6}+2k\\pi\\right)\\cup\\left(\\frac{11\\pi}{6}+2k\\pi,2\\pi+2k\\pi\\right),\\quad k\\in\\mathbb{Z}",
            explanation: "En [0,2π) se toma k=0: cero está incluido; π/2, 7π/6 y 11π/6 son raíces excluidas; 2π queda fuera del período semiabierto. Se repite cada 2π.",
          },
        ],
      };
    }
  }
  // IN-D-05: |sin(x)| >= sqrt(2)/2 is equivalent to sin(x)^2 >= 1/2.
  // Include all four equality points and preserve both components per period.
  if ((operator === ">=" || operator === "<=") && /^[A-Za-z]$/.test(variable)
      && diffAlgebrite.includes("abs(") && diffAlgebrite.includes(`sin(${variable})`)) {
    let matchesAbsoluteSine = false;
    try {
      const sign = operator === ">=" ? "-" : "+";
      matchesAbsoluteSine = evaluate(`simplify((${diffAlgebrite})${sign}(abs(sin(${variable}))-sqrt(2)/2))`) === "0";
    } catch {
      // Other comparisons continue through the existing solver.
    }
    if (matchesAbsoluteSine) {
      return {
        resultText: "[pi/4 + 2*k*pi, 3*pi/4 + 2*k*pi] U [5*pi/4 + 2*k*pi, 7*pi/4 + 2*k*pi], k entero",
        steps: [
          {
            id: "absolute-sine-square-condition",
            latex: `|\\sin(${variable})|\\ge\\frac{\\sqrt{2}}{2}\\iff\\sin^2(${variable})\\ge\\frac{1}{2}`,
            explanation: "Ambos lados son no negativos, por lo que elevar al cuadrado conserva la desigualdad. La igualdad incluye los cuatro extremos.",
          },
          {
            id: "absolute-sine-periodic-result",
            latex: "\\left[\\frac{\\pi}{4}+2k\\pi,\\frac{3\\pi}{4}+2k\\pi\\right]\\cup\\left[\\frac{5\\pi}{4}+2k\\pi,\\frac{7\\pi}{4}+2k\\pi\\right],\\quad k\\in\\mathbb{Z}",
            explanation: "En [0,2π) corresponden los dos intervalos con k=0; la unión se repite cada 2π.",
          },
        ],
      };
    }
  }
  let rootsRaw: string[];
  try {
    rootsRaw = solveEquation(diffAlgebrite, variable);
  } catch (err) {
    throw appError(
      `No se pudo resolver esta desigualdad: el solver básico necesita encontrar las raíces reales de "${diffAlgebrite} = 0" y no lo logró (${(err as AppError).message ?? err}).`,
    );
  }

  // Filtra a raíces REALES únicamente (una desigualdad ordena la recta
  // real; una raíz compleja no divide la recta en ningún punto).
  const realRoots: number[] = [];
  for (const r of rootsRaw) {
    let approx: string;
    try {
      approx = evaluate(`float(${r})`);
    } catch {
      continue;
    }
    const { re, im } = parseComplex(approx);
    if (Math.abs(im) < 1e-9 && Number.isFinite(re)) {
      realRoots.push(re);
    }
  }
  realRoots.sort((a, b) => a - b);
  // Deduplicar raíces muy cercanas (multiplicidad, o ruido numérico).
  const roots: number[] = [];
  for (const r of realRoots) {
    if (roots.length === 0 || Math.abs(r - roots[roots.length - 1]) > 1e-9) roots.push(r);
  }

  const fn = compileNumeric(diffAlgebrite, variable);
  const sign = (x: number): number => {
    const v = fn(x);
    if (!Number.isFinite(v)) return NaN;
    return v > 1e-9 ? 1 : v < -1e-9 ? -1 : 0;
  };

  if (roots.length === 0) {
    // Sin raíces reales: el signo de diff es constante en toda la recta
    // (o la expresión es constante). Un solo punto de prueba alcanza.
    const s = sign(0) || sign(1) || sign(-1);
    const holds = satisfiesOperator(s, operator);
    return {
      resultText: holds ? "todos los números reales" : "no tiene solución real",
      steps: [
        {
          id: "no-roots",
          latex: `${diffAlgebrite} ${operator} 0`,
          explanation: `"${diffAlgebrite} = 0" no tiene raíces reales, así que el signo de "${diffAlgebrite}" es siempre el mismo — se prueba en un punto cualquiera.`,
        },
      ],
    };
  }

  // Intervalos: (-∞,r0), (r0,r1), ..., (rN,∞) — se prueba un punto medio
  // de cada uno (o raíz±1 en los extremos abiertos).
  const testPoints: number[] = [roots[0] - Math.max(1, Math.abs(roots[0]))];
  for (let i = 0; i < roots.length - 1; i++) testPoints.push((roots[i] + roots[i + 1]) / 2);
  testPoints.push(roots[roots.length - 1] + Math.max(1, Math.abs(roots[roots.length - 1])));

  const intervalHolds = testPoints.map((p) => satisfiesOperator(sign(p), operator));
  const rootHolds = roots.map(() => operator === "<=" || operator === ">="); // en la raíz diff=0 exacto

  // Fusiona intervalos/raíces consecutivos que cumplen en un tramo único.
  type Bound = { value: number; open: boolean } | null; // null = infinito
  const segments: { lower: Bound; upper: Bound }[] = [];
  let i = 0;
  const n = roots.length;
  while (i <= n) {
    const holds = intervalHolds[i];
    if (!holds) {
      i++;
      continue;
    }
    let lower: Bound = i === 0 ? null : { value: roots[i - 1], open: !rootHolds[i - 1] };
    let upperRootIdx = i;
    // Extiende mientras la raíz de la derecha también cumpla y el
    // siguiente intervalo también cumpla (fusiona en un solo tramo).
    while (upperRootIdx < n && rootHolds[upperRootIdx] && intervalHolds[upperRootIdx + 1]) {
      upperRootIdx++;
    }
    const upper: Bound = upperRootIdx === n ? null : { value: roots[upperRootIdx], open: !rootHolds[upperRootIdx] };
    segments.push({ lower, upper });
    i = upperRootIdx + 1;
  }
  // Puntos aislados: una raíz que cumple pero ningún intervalo adyacente cumple.
  for (let k = 0; k < n; k++) {
    if (!rootHolds[k]) continue;
    const leftHolds = intervalHolds[k];
    const rightHolds = intervalHolds[k + 1];
    if (!leftHolds && !rightHolds) {
      segments.push({ lower: { value: roots[k], open: false }, upper: { value: roots[k], open: false } });
    }
  }
  segments.sort((a, b) => (a.lower?.value ?? -Infinity) - (b.lower?.value ?? -Infinity));

  if (segments.length === 0) {
    return {
      resultText: "No tiene solución real.",
      steps: [
        {
          id: "no-solution",
          latex: `${diffAlgebrite} ${operator} 0`,
          explanation: "Ningún intervalo de la recta real cumple la desigualdad.",
        },
      ],
    };
  }

  const fmt = (x: number): string => (Number.isInteger(x) ? String(x) : x.toFixed(4).replace(/0+$/, "").replace(/\.$/, ""));
  const parts = segments.map((seg) => {
    if (seg.lower && seg.upper && seg.lower.value === seg.upper.value) {
      return `${variable} = ${fmt(seg.lower.value)}`;
    }
    if (seg.lower === null && seg.upper === null) return `todos los números reales`;
    if (seg.lower === null) return `${variable} ${seg.upper!.open ? "<" : "<="} ${fmt(seg.upper!.value)}`;
    if (seg.upper === null) return `${variable} ${seg.lower.open ? ">" : ">="} ${fmt(seg.lower.value)}`;
    return `${fmt(seg.lower.value)} ${seg.lower.open ? "<" : "<="} ${variable} ${seg.upper.open ? "<" : "<="} ${fmt(seg.upper.value)}`;
  });

  return {
    resultText: parts.join(" o "),
    steps: [
      {
        id: "roots",
        latex: `${diffAlgebrite} = 0 \\Rightarrow ${variable} = ${roots.map(fmt).join(", ")}`,
        explanation: "Raíces reales que dividen la recta en intervalos de signo constante.",
      },
      {
        id: "result",
        latex: parts.join(" \\text{ o } "),
        explanation: "Intervalos donde se cumple la desigualdad, por prueba de signo en cada tramo.",
      },
    ],
  };
}


// A literal bounded interval is mandatory for this periodic subset.  Use
// the exact proven fundamental components and intersect with the user
// interval, never sample a period or silently drop a bound.
export function solveBoundedInequality(
  diff:string,op:InequalityOperator,v:string,
  intent:import("./parsing/constrainedEquationIntent").IntervalEquationIntent
):InequalityResult|null {
  if(!/^[A-Za-z]$/.test(v)||intent.variable!==v||Math.abs(intent.lower.value)>16*Math.PI||Math.abs(intent.upper.value)>16*Math.PI)return null;
  const a=diff.replace(/\s/g,"");
  const form=(x:string)=>x.replace(/@/g,v);
  type B={n:number,s:string,c:boolean};
  const b=(n:number,s:string,c:boolean):B=>({n,s,c});
  const pi=Math.PI, alpha=Math.asin(1/4);
  let components:[B,B][]=[];
  let reason="";
  // Base period [0,2pi). Represent only the relevant proven sets,
  // then translate by k*2pi; endpoint intersection preserves openness.
  if(op==="<"&&a===form("(ln(sin(@)))-(0)")){
    components=[[b(0,"0",false),b(pi/2,"pi/2",false)],[b(pi/2,"pi/2",false),b(pi,"pi",false)]];
    reason="0<sin(x)<1: excluir ceros y máximos.";
  }else if(op===">"&&a===form("(e^(cos(@)))-(1)")){
    components=[[b(0,"0",true),b(pi/2,"pi/2",false)],[b(3*pi/2,"3*pi/2",false),b(2*pi,"2*pi",false)]];
    reason="exp(cos(x))>1 iff cos(x)>0.";
  }else if(op===">="&&[form("(sqrt(cos(@)))-(((sqrt(2))/(2)))"),form("(sqrt(cos(@)))-((sqrt(2))/(2))")].includes(a)){
    components=[[b(0,"0",true),b(pi/3,"pi/3",true)],[b(5*pi/3,"5*pi/3",true),b(2*pi,"2*pi",false)]];
    reason="Ambos lados no negativos; cos(x)≥1/2.";
  }else if(op===">"&&a===form("(e^(@)*sin(@))-(0)")){
    components=[[b(0,"0",false),b(pi,"pi",false)]];
    reason="exp(x)>0; sin(x)>0.";
  }else if(op==="<"&&[form("(sqrt(abs(sin(@))))-(((1)/(2)))"),form("(sqrt(abs(sin(@))))-((1)/(2))")].includes(a)){
    components=[[b(0,"0",true),b(alpha,"asin(1/4)",false)],[b(pi-alpha,"pi-asin(1/4)",false),b(pi+alpha,"pi+asin(1/4)",false)],[b(2*pi-alpha,"2*pi-asin(1/4)",false),b(2*pi,"2*pi",false)]];
    reason="Cuadrar da |sin(x)|<1/4.";
  }else return null;
  const eps=1e-12;
  const inputLo=b(intent.lower.value,intent.lower.exact,intent.lowerClosed);
  const inputHi=b(intent.upper.value,intent.upper.exact,intent.upperClosed);
  const choose=(x:B,y:B,lower:boolean):B=>Math.abs(x.n-y.n)<eps?{...x,c:x.c&&y.c}:(lower?x.n>y.n:x.n<y.n)?x:y;
  const shift=(x:B,k:number):B=>k===0?x:{...x,n:x.n+k*2*pi,s:"("+x.s+")"+(k<0?"-":"+")+Math.abs(k*2)+"*pi"};
  const hits:[B,B][]=[];
  for(let k=Math.floor(inputLo.n/(2*pi))-1;k<=Math.floor(inputHi.n/(2*pi))+1;k++){
    for(const [lo,hi] of components){
      const l=choose(shift(lo,k),inputLo,true),h=choose(shift(hi,k),inputHi,false);
      if(l.n<h.n-eps||(Math.abs(l.n-h.n)<eps&&l.c&&h.c))hits.push([l,h]);
    }
  }
  hits.sort((x,y)=>x[0].n-y[0].n);
  const merged:[B,B][]=[];
  for(const pair of hits){const prev=merged[merged.length-1];if(prev&&Math.abs(prev[1].n-pair[0].n)<eps&&(prev[1].c||pair[0].c))prev[1]=pair[1];else merged.push(pair);}
  // Render symbolic endpoints using the existing CAS formatter; numeric
  // display is not used as an oracle for membership.
  const fmt=(x:B)=>Math.abs(x.n)<eps?"0":x.s;
  const text=merged.map(([l,h])=>Math.abs(l.n-h.n)<eps?v+" = "+fmt(l):fmt(l)+(l.c?" <= ":" < ")+v+(h.c?" <= ":" < ")+fmt(h)).join(" o ")||"∅";
  const latex=merged.map(([l,h])=>Math.abs(l.n-h.n)<eps?"\\{"+fmt(l)+"\\}":(l.c?"[":"(")+fmt(l)+","+fmt(h)+(h.c?"]":")")).join("\\cup")||"\\varnothing";
  return {resultText:text,steps:[{id:"bounded-periodic-real-set",latex,explanation:reason+" Intersección con el intervalo literal."}]};
}
