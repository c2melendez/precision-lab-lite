import {realLimitKey} from "./realExpressionKey";
import {ErrorCode,type AppError} from "../types";
export interface TaylorPolynomialResult {
  valueAlgebrite:string;
  center:number;
  order:number;
  reason:string;
}
function gcd(a:bigint,b:bigint):bigint {
  a=a<0n?-a:a;b=b<0n?-b:b;
  while(b){const r=a%b;a=b;b=r;}return a||1n;
}
/** Exact finite Taylor polynomials for the three reviewed analytic families
 * at zero. The polynomial is not claimed to equal the function globally. */
export function taylorPolynomial(source:string,v:string,center:number,order:number):TaylorPolynomialResult {
  const unsupported=(why:string):never=>{throw {code:ErrorCode.UNSUPPORTED_OPERATION,message:why} as AppError;};
  if(!/^[a-z]$/.test(v)||/^[ei]$/.test(v)||center!==0||!Number.isInteger(order)||order<0||order>12)
    return unsupported("Taylor: centro, variable u orden fuera del alcance exacto (centro 0, orden 0..12).");
  const key=realLimitKey(source);
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f)===key);
  const family=same("exp("+v+")")?"exp":
    same("ln(1+"+v+")","ln("+v+"+1)")?"log":
    same("sqrt(1+"+v+")","sqrt("+v+"+1)","(1+"+v+")^(1/2)","("+v+"+1)^(1/2)")?"sqrt":null;
  if(family===null)return unsupported("Función de Taylor fuera de las familias verificadas.");
  let num=1n,den=1n;
  const terms:string[]=[];
  const add=(n:number,p:bigint,q:bigint)=>{
    if(p===0n)return;
    const sign=p<0n?"-":terms.length?"+":"",mag=p<0n?-p:p;
    const power=n===0?"":n===1?v:v+"^"+n;
    const numerator=n===0?String(mag):mag===1n?power:String(mag)+"*"+power;
    terms.push(sign+numerator+(q===1n?"":"/"+q));
  };
  if(family!=="log")add(0,num,den);
  for(let n=1;n<=order;n++){
    if(family==="exp")den*=BigInt(n);
    else if(family==="log"){num=n%2?1n:-1n;den=BigInt(n);}
    else {num*=BigInt(3-2*n);den*=BigInt(2*n);}
    const d=gcd(num,den);num/=d;den/=d;
    add(n,num,den);
  }
  return {valueAlgebrite:terms.join("")||"0",center,order,reason:family==="exp"?
    "Coeficientes 1/n! a partir de las derivadas de exp en cero.":
    family==="log"?"Coeficientes alternantes (-1)^(n+1)/n; se conserva solo el polinomio de grado solicitado.":
    "Coeficientes binomiales (1/2 elige n), por recurrencia racional exacta."};
}
