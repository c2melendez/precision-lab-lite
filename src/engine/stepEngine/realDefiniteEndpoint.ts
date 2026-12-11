import { realLimitKey } from "../realExpressionKey";
import { simpsonIntegral } from "../numericFallback";
import { ErrorCode, type AppError } from "../../types";
import type { CalculusResult } from "./calculus";

/** Closed real-domain families with analytic endpoint limits. Unsupported
 * infinite intervals never reach the CAS or Simpson. No principal values.
 * Values evaluated in floating point are explicitly NUMERIC_FALLBACK. */
export function realDefiniteEndpoint(
  source:string, v:string, lower:number, upper:number,
): CalculusResult|null {
  if(!/^[A-Za-z]$/.test(v)||/^[eEiIzZ]$/.test(v))return null;
  const key=realLimitKey(source);
  if(!key)return null;
  const same=(...forms:string[])=>forms.some(form=>realLimitKey(form.replace(/@/g,v))===key);
  const low=Math.min(lower,upper), high=Math.max(lower,upper);
  const direction=upper>=lower?1:-1;
  const domain=(ok:boolean,message="La integral sale del dominio real de su integrando.")=>{
    if(!ok)throw {code:ErrorCode.DOMAIN_ERROR,message} as AppError;
  };
  const result=(value:number,reason:string,exactLatex?:string):CalculusResult=>{
    domain(Number.isFinite(value),"La integral no tiene un valor finito representable.");
    const text=exactLatex??String(value===0?0:value);
    return {resultLatex:text,confidence:exactLatex===undefined?"NUMERIC_FALLBACK":"SYMBOLIC",steps:[
      {id:"original",latex:source,explanation:"Integral definida; se comprueban los extremos del dominio."},
      {id:"result",latex:text,explanation:exactLatex===undefined?reason+" Valor evaluado numéricamente.":reason},
    ]};
  };
  const {PI,LN2,exp,log,sqrt,atan,sin,cos,asin}=Math;
  // Distinguish divergent real improper integrals from unsupported
  // algorithms. The two tails must converge separately; no principal value.
  const diverges=(reason:string):never=>{
    throw {code:ErrorCode.DOMAIN_ERROR,message:"La integral impropia diverge: "+reason} as AppError;
  };
  const signedInfinity=(sgn:number)=>direction*sgn>0?"+∞":"−∞";
  if(same("1/@","@^(-1)")){
    if(low<0&&high>0)diverges("polo en cero; los límites laterales no convergen por separado (no se usa valor principal).");
    if((low===0&&high>0)||(high===Infinity&&low>0))diverges("el límite es "+signedInfinity(1)+" por la primitiva ln|x|.");
    if((high===0&&low<0)||(low===-Infinity&&high<0))diverges("el límite es "+signedInfinity(-1)+" por la primitiva ln|x|.");
  }
  if(same("ln(@)/@")&&low===0&&high>0&&Number.isFinite(high))
    diverges("el límite es "+signedInfinity(-1)+"; la primitiva (ln x)²/2 es ilimitada en cero.");
  if(same("exp(@)","e^@")&&high===Infinity&&low<high)
    diverges("el límite es "+signedInfinity(1)+"; la primitiva exponencial crece sin cota.");
  if(same("sin(@)")&&low<high&&(!Number.isFinite(low)||!Number.isFinite(high)))
    diverges("no converge: la primitiva coseno oscila sin límite.");
  if(same("@/(1+@^2)","@/(@^2+1)")){
    if(low===-Infinity&&high===Infinity)
      diverges("ambas colas logarítmicas divergen por separado (no se usa valor principal).");
    if(high===Infinity&&Number.isFinite(low))diverges("el límite es "+signedInfinity(1)+"; la primitiva ln(1+x²)/2 crece sin cota.");
    if(low===-Infinity&&Number.isFinite(high))diverges("el límite es "+signedInfinity(-1)+"; la primitiva ln(1+x²)/2 crece sin cota.");
  }
  if(Number.isFinite(low)&&Number.isFinite(high)&&same("(1/cos(@))^2","1/cos(@)^2","cos(@)^(-2)")){
    const tolerance=4*Number.EPSILON*Math.max(1,Math.abs(low),Math.abs(high));
    if(Math.ceil((low-tolerance-PI/2)/PI)<=Math.floor((high+tolerance-PI/2)/PI))
      diverges("polo trigonométrico de sec² en el intervalo; no se aplica Barrow a través de la singularidad.");
  }
  if(Number.isFinite(low)&&Number.isFinite(high)){
    let F:((t:number)=>number)|null=null;
    if(same("arctan(sqrt(@))","atan(sqrt(@))")){
      domain(low>=0);F=t=>(1+t)*atan(sqrt(t))-sqrt(t);
    }else if(same("sin(ln(@))")){
      domain(low>=0);F=t=>t===0?0:t*(sin(log(t))-cos(log(t)))/2;
    }else if(same("sqrt(@*(1-@))","sqrt((1-@)*@)")){
      domain(low>=0&&high<=1);F=t=>{const u=2*t-1;return (u*sqrt(Math.max(0,1-u*u))+asin(u))/8;};
    }else if(same("1/sqrt(@*(1-@))","1/sqrt((1-@)*@)")){
      domain(low>=0&&high<=1);F=t=>asin(2*t-1);
    }else if(same("acoth(@)","arcoth(@)")){
      domain(low>=1||high<=-1);
      const xlog=(t:number)=>t===0?0:t*log(Math.abs(t));
      F=t=>(xlog(t+1)-xlog(t-1))/2;
    }
    if(F)return result(F(upper)-F(lower),"Diferencia de primitivas con límites laterales finitos.");
    if(low>=-1&&high<=1){
      if(same("arctan(@)/@","atan(@)/@"))
        return result(simpsonIntegral(t=>t===0?1:atan(t)/t,lower,upper,2048),"Singularidad removible en cero: se usa el límite 1 antes de Simpson.");
      if(same("sin(@)/@"))
        return result(simpsonIntegral(t=>t===0?1:sin(t)/t,lower,upper,2048),"Singularidad removible en cero: se usa el límite 1 antes de Simpson.");
    }
    return null;
  }
  if(low===-Infinity&&high===Infinity&&same("exp(-@^2/2)","exp(-(@^2)/2)","e^(-@^2/2)","e^(-(@^2)/2)"))
    return result(direction*sqrt(2*PI),"Integral gaussiana en toda la recta, absolutamente convergente.");
  if(high!==Infinity||!Number.isFinite(low))return null;
  if (same("1/(1+@^2)", "1/(@^2+1)")) {
    const exact = low === 0 ? (direction < 0 ? "-" : "") + String.raw`\frac{\pi}{2}` : undefined;
    return result(direction * Math.atan2(1, low), "La primitiva arctan(x) tiende a π/2 en +infinito.", exact);
  }
  if (same("(1/cosh(@))^2", "1/cosh(@)^2", "cosh(@)^(-2)")) {
    const exact = low === 0 ? String(direction) : undefined;
    // Use the decreasing exponential on the positive tail to avoid
    // overflowing exp(2 * low) while the integral is still representable.
    const tail = low > 0 ? exp(LN2 - 2 * low) / (1 + exp(-2 * low)) : 2 / (1 + exp(2 * low));
    return result(direction * tail, "La primitiva tanh(x) tiende a 1 en +infinito.", exact);
  }
  if(same("exp(-@)","e^(-@)"))
    return result(direction*exp(-low),"La primitiva -e^(-x) tiende a cero en +infinito.");
  if(same("@^2*exp(-@)","exp(-@)*@^2","@^2*e^(-@)","e^(-@)*@^2"))
    return result(direction*exp(-low)*(low*low+2*low+2),"Dos integraciones por partes; el término polinomial por la exponencial tiende a cero.");
  if(same("@*exp(-@^2)","exp(-@^2)*@","@*e^(-@^2)","e^(-@^2)*@"))
    return result(direction*exp(-low*low)/2,"Sustitución u=x²; la primitiva exponencial tiende a cero.");
  if(same("exp(-@)*sin(@)","sin(@)*exp(-@)","e^(-@)*sin(@)","sin(@)*e^(-@)"))
    return result(direction*exp(-low)*(sin(low)+cos(low))/2,"Primitiva de e^(-x) sin(x) y límite exponencial nulo.");
  if(same("1/@^2","1/(@*@)","@^(-2)","(1/@)^2")){
    domain(low>0,"La integral impropia diverge por un polo en cero.");
    return result(direction/low,"La primitiva -1/x tiende a cero; p=2>1.");
  }
  if(same("1/sqrt(@)","1/@^(1/2)","@^(-1/2)")){
    domain(false,"La integral impropia diverge: la primitiva 2√x crece sin cota.");
  }
  if(same("1/(sqrt(@)*(1+@))","1/((1+@)*sqrt(@))","1/(@^(1/2)*(1+@))","1/((1+@)*@^(1/2))")){
    domain(low>=0);
    return result(direction*(low===0?PI:2*atan(1/sqrt(low))),"Sustitución t=√x; 2 arctan(t) tiene límite π.");
  }
  if(low!==0)return null;
  if(same("exp(-@^2)","e^(-@^2)"))
    return result(direction*sqrt(PI)/2,"Simetría y evaluación polar de la integral gaussiana.");
  if(same("sqrt(@)*exp(-@)","exp(-@)*sqrt(@)","sqrt(@)*e^(-@)","e^(-@)*sqrt(@)","@^(1/2)*exp(-@)","@^(1/2)*e^(-@)"))
    return result(direction*sqrt(PI)/2,"Γ(3/2)=Γ(1/2)/2 por integración por partes; convergencia en ambos extremos.");
  if(same("ln(@)/(1+@^2)","ln(@)/(@^2+1)"))
    return result(0,"La integral es absolutamente convergente; x=1/t cambia su signo.");
  if(same("@/(exp(@)-1)","@/(e^@-1)"))
    return result(direction*PI*PI/6,"Expansión geométrica positiva; por convergencia monótona resulta ζ(2).");
  if(same("@^2/(exp(@)-1)","@^2/(e^@-1)")){
    let sum=0;for(let k=1;k<=4096;k++)sum+=1/(k*k*k);
    return result(direction*2*sum,"Serie positiva 2ζ(3); cola de la suma acotada por 1/4096².");
  }
  if(same("@/(exp(@)+1)","@/(e^@+1)","@/(1+exp(@))","@/(1+e^@)"))
    return result(direction*PI*PI/12,"Diferencia de las integrales geométricas para e^x-1 y e^(2x)-1.");
  if(same("(exp(-@)-exp(-2*@))/@","(e^(-@)-e^(-2*@))/@","(e^(-@)-e^(-@*2))/@"))
    return result(direction*LN2,"Identidad de Frullani mediante integración positiva de e^(-tx) para 1≤t≤2.");
  if(same("exp(-@)*ln(@)","ln(@)*exp(-@)","e^(-@)*ln(@)","ln(@)*e^(-@)")){
    const n=256;let h=0;for(let k=1;k<=n;k++)h+=1/k;
    const gamma=h-log(n)-1/(2*n)+1/(12*n*n);
    return result(-direction*gamma,"Γ'(1)=-γ; aproximación de Euler-Maclaurin con resto menor que 1/(120·256^4).");
  }
  if(same("sin(@)/@"))
    return result(direction*PI/2,"Integral de Dirichlet: convergencia por Dirichlet y límite de Abel de arctan(1/a).");
  if(same("sin(@)^2/@^2","(sin(@)/@)^2"))
    return result(direction*PI/2,"Integración por partes y reducción a Dirichlet; convergencia absoluta.");
  return null;
}
