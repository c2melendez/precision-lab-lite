import { realLimitKey } from "../realExpressionKey";
import { ErrorCode, type AppError } from "../../types";
import type { CalculusResult } from "./calculus";

/** Explicit real assumptions; absence is not evidence of positivity or integrality. */
export interface DefiniteIntegralAssumptions {
  readonly positiveParameters?: readonly string[];
  readonly naturalParameters?: readonly string[];
  readonly realParameters?: readonly string[];
}

/** Exact closed families. Unrestricted real p is reported as a piecewise
 * result, including its divergent branch. No numerical principal values,
 * silent assumption, arbitrary Gamma evaluation or unbounded expansion. */
export function conditionalDefiniteIntegral(
  source:string,v:string,lower:number,upper:number,
  assumptions?:DefiniteIntegralAssumptions,
):CalculusResult|null {
  if(!/^[a-z]$/.test(v)||/^[eiz]$/.test(v))return null;
  const key=realLimitKey(source);
  if(!key)return null;
  const names=[...new Set(source.match(/[A-Za-z][A-Za-z0-9]*/g)??[])]
    .filter(s=>/^[a-z]$/.test(s)&&!/^[eiz]$/.test(s)&&s!==v);
  if(names.length<1||names.length>2)return null;
  const low=Math.min(lower,upper),high=Math.max(lower,upper);
  const sign=upper>=lower?"":"-";
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f)===key);
  const require=(condition:boolean|undefined,description:string)=>{
    if(!condition)throw {code:ErrorCode.UNSUPPORTED_OPERATION,
      message:"Se requiere la condición explícita "+description+" para esta integral paramétrica."} as AppError;
  };
  const result=(value:string,condition:string,reason:string):CalculusResult=>({
    resultLatex:value,confidence:"SYMBOLIC",steps:[
      {id:"original",latex:source,explanation:"Integral definida paramétrica; se mantienen sus extremos."},
      {id:"parameter-domain",latex:condition,explanation:"Condiciones reales de convergencia; no se omiten las ramas divergentes."},
      {id:"result",latex:value,explanation:reason},
    ],
  });
  const real=(p:string)=>assumptions?.realParameters?.includes(p)||
    assumptions?.positiveParameters?.includes(p)||assumptions?.naturalParameters?.includes(p);
  for(const p of names){
    if(low===0&&high===Infinity){
      const exp="e^(-"+v+")",power=v+"^"+p,shift=v+"^("+p+"-1)";
      if(same(power+"*"+exp,exp+"*"+power)){
        require(assumptions?.naturalParameters?.includes(p),p+"∈ℕ");
        return result(sign+p+"!",p+"\\in\\mathbb{N}","Integración por partes: I_n=n I_(n−1), I_0=1; por inducción I_n=n!.");
      }
      if(same(shift+"*"+exp,exp+"*"+shift)){
        require(assumptions?.positiveParameters?.includes(p),p+">0");
        return result(sign+"\\Gamma("+p+")",p+">0","Definición integral de Gamma; el extremo cero converge para s>0 y la exponencial domina al infinito.");
      }
      for(const q of names){
        if(q===p)continue;
        const cos="cos("+q+"*"+v+")",cosOther="cos("+v+"*"+q+")";
        const exponent=["e^(-("+p+"*"+v+"))","e^(-"+p+"*"+v+")","e^(-("+v+"*"+p+"))","e^(-"+v+"*"+p+")"];
        if(exponent.some(e=>same(e+"*"+cos,cos+"*"+e,e+"*"+cosOther,cosOther+"*"+e))){
          require(assumptions?.positiveParameters?.includes(p),p+">0");
          require(real(q),q+"∈ℝ");
          const cond=p+">0,\\ "+q+"\\in\\mathbb{R}";
          return result(sign+"\\frac{"+p+"}{"+p+"^{2}+"+q+"^{2}}",cond,
            "La primitiva exponencial-trigonométrica tiende a cero al infinito por a>0; se resta su valor en cero.");
        }
      }
    }
    if((low===1&&high===Infinity||low===0&&high===1)&&same("1/"+v+"^"+p,v+"^(-"+p+")")){
      require(real(p),p+"∈ℝ");
      const atInfinity=high===Infinity;
      const condition=atInfinity?p+">1":p+"<1";
      const divergent=atInfinity?p+"\\le 1":p+"\\ge 1";
      const denominator=atInfinity?p+"-1":"1-"+p;
      const finite=sign+"\\frac{1}{"+denominator+"}";
      return result("\\begin{cases}"+finite+"&\\text{si }"+condition+"\\\\\\text{diverge}&\\text{si }"+divergent+"\\end{cases}",
        p+"\\in\\mathbb{R}",atInfinity?
        "La primitiva t^(1−p)/(1−p) tiene límite finito al infinito exactamente si p>1; p=1 produce crecimiento logarítmico.":
        "La primitiva t^(1−p)/(1−p) tiene límite finito en cero exactamente si p<1; p=1 produce divergencia logarítmica.");
    }
  }
  return null;
}
