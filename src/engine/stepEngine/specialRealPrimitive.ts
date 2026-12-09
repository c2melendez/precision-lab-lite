import {realLimitKey} from "../realExpressionKey";
import {ErrorCode,type AppError} from "../../types";
import type {CalculusResult} from "./calculus";

/** Exact named special-function primitives, not numeric fallback and not
 * fake elementary CAS expressions. Each result carries its real domain. */
export function specialRealPrimitive(source:string,v:string):CalculusResult|null {
  if(!/^[a-z]$/.test(v)||/^[eiz]$/.test(v))return null;
  const key=realLimitKey(source);if(key===null)return null;
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f.replace(/@/g,v))===key);
  const done=(value:string,domain:string,reason:string):CalculusResult=>{
    const resultLatex=value+" + C";
    return {resultLatex,confidence:"SYMBOLIC",steps:[
      {id:"original",latex:"\\int "+source+"\\,d"+v,explanation:"Integrando original."},
      {id:"special-domain",latex:domain,explanation:"Primitiva válida en cada componente conexa del dominio real."},
      {id:"special-primitive",latex:resultLatex,explanation:reason}
    ]};
  };
  const all=v+"\\in\\mathbb{R}";
  if(same("exp(-@^2)"))
    return done("\\frac{\\sqrt{\\pi}}{2}\\operatorname{erf}("+v+")",all,"Por definición, erf'(x)=2 exp(−x²)/sqrt(π). La primitiva es una función especial, no elemental.");
  if(same("sin(@)/@"))
    return done("\\operatorname{Si}("+v+")",v+"\\ne0","Si'(x)=sin(x)/x. La singularidad en cero es removible, pero el integrando original excluye cero.");
  if(same("exp(@)/@"))
    return done("\\operatorname{Ei}("+v+")",v+"\\ne0","Ei'(x)=exp(x)/x en ambos componentes reales; no se integra atravesando el polo.");
  if(same("1/ln(@)"))
    return done("\\operatorname{li}("+v+")",v+">0,\\quad "+v+"\\ne1","li'(x)=1/ln(x) para x>0, x≠1; no se afirma una integral definida a través de x=1.");
  if(same("sin(@^2)"))
    return done("\\sqrt{\\frac{\\pi}{2}}\\,S\\left(\\sqrt{\\frac{2}{\\pi}}"+v+"\\right)",all,"Fresnel normalizada S(z)=∫₀ᶻ sin(πt²/2)dt; la regla de la cadena recupera sin(x²).");
  if(same("@^@"))
    throw {code:ErrorCode.UNSUPPORTED_OPERATION,message:`Sin forma cerrada elemental para ${v}^${v} en el dominio real continuo ${v}>0; no se inventa una antiderivada.`} as AppError;
  if(same("sqrt(1+@^3)","(1+@^3)^(1/2)"))
    throw {code:ErrorCode.UNSUPPORTED_OPERATION,message:`Integral binomial no elemental por el criterio de Chebyshev: p=1/2, (m+1)/n=1/3, suma=5/6 no son enteros. Dominio real ${v}≥-1; primitiva en ${v}>-1, con extensión continua al extremo. Admite representación hipergeométrica; no se inventa una primitiva elemental.`} as AppError;
  return null;
}
