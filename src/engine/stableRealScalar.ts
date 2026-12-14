import {realLimitKey} from "./realExpressionKey";
import type {ResultConfidence} from "../types";

interface StableScalar {
  resultLatex:string;
  decimalApprox:string;
  confidence:ResultConfidence;
  reason:string;
}

function scientificLatex(decimal:string):string {
  const m=/^(-?\d+(?:\.\d+)?)e([+-]?\d+)$/.exec(decimal);
  return m?m[1]+"\\times10^{"+Number(m[2])+"}":decimal;
}

function numerical(value:number,reason:string,retainedLatex?:string):StableScalar|null {
  if(!Number.isFinite(value))return null;
  const decimalApprox=String(value);
  return {resultLatex:retainedLatex??scientificLatex(decimalApprox),decimalApprox,confidence:"NUMERIC_FALLBACK",reason};
}

function exact(resultLatex:string,decimalApprox:string,reason:string):StableScalar {
  return {resultLatex,decimalApprox,confidence:"SYMBOLIC",reason};
}

function exponentialDisplay(n:number):string {
  // Decompose by decimal exponent; never form an overflowing exp(n).
  const exponent=Math.floor(n/Math.LN10);
  let mantissa=Math.exp(n-exponent*Math.LN10);
  let decade=exponent;
  if(mantissa>=10){mantissa/=10;decade++;}
  if(mantissa<1){mantissa*=10;decade--;}
  return mantissa.toPrecision(14)+"e"+decade;
}

/** Only complete scalar expression trees enter this bounded route.
 * No generalized simplification, infinite iteration, or variable substitution.
 * Existing parser/size limits and all nonmatching CAS paths remain intact. */
export function tryStableRealScalar(source:string):StableScalar|null {
  const key=realLimitKey(source);
  if(key===null)return null;
  const match=(r:RegExp)=>key.match(r);
  const smallPower=(n:number)=>n>=8&&n<=150;
  const boundedInt=(s:string)=>/^\d{1,5}$/.test(s)&&Number(s)<=10000;
  let m:RegExpMatchArray|null;

  m=match(/^\^\(e,(\d{3,5})\)$/);
  if(m&&boundedInt(m[1])&&Number(m[1])>=700){
    const n=Number(m[1]);
    return exact("e^{"+n+"}",exponentialDisplay(n),"Se conserva la exponencial exacta y se calcula mantisa/exponente decimal sin desbordamiento.");
  }
  m=match(/^\^\(2,(\d{3,4})\)$/);
  if(m&&Number(m[1])>=256&&Number(m[1])<=4096){
    const n=Number(m[1]),digits=(2n**BigInt(n)).toString();
    const prefix=digits.slice(0,15);
    const scientific=prefix[0]+"."+prefix.slice(1)+"e"+(digits.length-1);
    return exact(digits,scientific,"Potencia entera exacta por BigInt, sin convertir el entero a IEEE-754.");
  }
  m=match(/^\/\(\^\(e,(\d{1,5})\),\^\(e,(\d{1,5})\)\)$/);
  if(m&&boundedInt(m[1])&&boundedInt(m[2])&&Math.max(Number(m[1]),Number(m[2]))>=700){
    const d=Number(m[1])-Number(m[2]);
    return exact(d===0?"1":d===1?"e":"e^{"+d+"}",Math.abs(d)<700?String(Math.exp(d)):exponentialDisplay(d),"Se restan los exponentes antes de evaluar; el denominador exponencial es positivo.");
  }
  m=match(/^ln\(\^\(2,(\d{3,5})\)\)$/);
  if(m&&boundedInt(m[1])&&Number(m[1])>=128){
    const n=Number(m[1]);
    return exact(n+"\\ln(2)",String(n*Math.LN2),"Logaritmo de una potencia de base positiva: se multiplica el exponente por ln(2), sin expandir el entero.");
  }
  m=match(/^sqrt\(\^\(10,neg\((\d{3,4})\)\)\)$/)??match(/^\^\(\^\(10,neg\((\d{3,4})\)\),\/\(1,2\)\)$/);
  if(m&&Number(m[1])>=200&&Number(m[1])<=10000&&Number(m[1])%2===0){
    const half=Number(m[1])/2;
    return exact("10^{-"+half+"}","1e-"+half,"Raíz principal de una potencia positiva: se divide el exponente par por dos sin subdesbordamiento.");
  }

  m=match(/^ln\(\+\(1,\^\(10,neg\((\d{1,3})\)\)\)\)$/);
  if(m&&smallPower(Number(m[1])))return numerical(Math.log1p(10**(-Number(m[1]))),"Se evalúa log1p del incremento positivo, sin redondear primero 1+h a uno.");
  m=match(/^-\(\^\(e,\^\(10,neg\((\d{1,3})\)\)\),1\)$/);
  if(m&&smallPower(Number(m[1])))return numerical(Math.expm1(10**(-Number(m[1]))),"Se usa expm1 para conservar la diferencia exponencial pequeña.");
  m=match(/^-\(sqrt\(\+\(\^\(10,(\d{1,3})\),1\)\),\^\(10,(\d{1,3})\)\)$/)
    ??match(/^-\(\^\(\+\(\^\(10,(\d{1,3})\),1\),\/\(1,2\)\),\^\(10,(\d{1,3})\)\)$/);
  if(m&&smallPower(Number(m[2]))&&Number(m[1])===2*Number(m[2])){
    const x=10**Number(m[2]);
    return numerical(1/(Math.hypot(x,1)+x),"Racionalización exacta: la diferencia es 1/(sqrt(x²+1)+x), sin restar números casi iguales.");
  }
  m=match(/^\/\(-\(1,cos\(\^\(10,neg\((\d{1,3})\)\)\)\),\^\(10,neg\((\d{1,3})\)\)\)$/);
  if(m&&smallPower(Number(m[1]))&&Number(m[2])===2*Number(m[1])){
    const half=10**(-Number(m[1]))/2;
    return numerical(0.5*(Math.sin(half)/half)**2,"Identidad de ángulo mitad: (1−cos h)/h²=½(sin(h/2)/(h/2))².");
  }
  m=match(/^\^\(\+\(1,\^\(10,neg\((\d{1,3})\)\)\),\^\(10,(\d{1,3})\)\)$/);
  if(m&&smallPower(Number(m[1]))&&m[1]===m[2]){
    const h=10**(-Number(m[1]));
    return numerical(Math.exp(Math.log1p(h)/h),"Potencia de base positiva calculada mediante exp(log1p(h)/h); no se construye ni itera el exponente enorme.");
  }
  m=match(/^sin\(\^\(10,(\d{2,3})\)\)$/);
  if(m&&Number(m[1])>=16&&Number(m[1])<=100){
    const integer=10n**BigInt(m[1]),value=Number(integer);
    // A rounded phase can change the result completely. Do not use the
    // fast path unless IEEE-754 represents the original integer exactly.
    if(Number.isFinite(value)&&BigInt(value)===integer){
      const latex=String.raw`\sin\left(10^{${m[1]}}\right)`;
      return numerical(Math.sin(value),"Se conserva el seno exacto. La reducción trigonométrica numérica usa un argumento entero exactamente representable.",latex);
    }
  }
  m=match(/^tan\(-\(\/\(pi,2\),\^\(10,neg\((\d{1,3})\)\)\)\)$/);
  if(m&&smallPower(Number(m[1]))){
    const h=10**(-Number(m[1]));
    return numerical(1/Math.tan(h),"Identidad cotangente: tan(π/2−h)=1/tan(h) con h>0; no se resta h del π/2 redondeado.");
  }
  return null;
}
