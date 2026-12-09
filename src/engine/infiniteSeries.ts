import { realLimitKey } from "./realExpressionKey";
import { ErrorCode, type AppError } from "../types";

export interface InfiniteSeriesResult {value:string; reason:string}

/** Complete, bounded real/complex analytic families only. Never enumerate
 * an infinite range or dispatch an unknown infinite sum to the CAS. */
export function infiniteSeries(source:string):InfiniteSeriesResult|null {
  const expr=source.replace(/\s+/g,"");
  if(!expr.startsWith("sum(")||!expr.endsWith(")"))return null;
  const args=/^sum\((.+),([^,]+),([^,]+),([^,]+)\)$/.exec(expr);
  if(!args)return null;
  const [,body,index,lower,upper]=args;
  const upperKey=realLimitKey(upper);
  if(upperKey!=="oo"&&upperKey!=="neg(oo)")return null;
  const unsupported=():never=>{throw {code:ErrorCode.UNSUPPORTED_OPERATION,
    message:"Serie infinita fuera de las familias analíticas verificadas."} as AppError;};
  if(upperKey!=="oo"||source.length>400||!/^[a-z]$/.test(index)||/^[eiz]$/.test(index))return unsupported();
  const start=realLimitKey(lower),key=realLimitKey(body);
  if(start===null||key===null)return unsupported();
  const k=index;
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f)===key);
  const result=(value:string,reason:string):InfiniteSeriesResult=>({value,reason});
  const positiveStart=/^[1-9]\d{0,3}$/.test(start);
  if(positiveStart&&same("1/"+k,k+"^(-1)"))
    throw {code:ErrorCode.DOMAIN_ERROR,message:"La serie armónica diverge a +∞ por comparación integral."} as AppError;
  if(positiveStart&&same("1/("+k+"*("+k+"+1))","1/(("+k+"+1)*"+k+")"))
    return result(start==="1"?"1":"1/"+start,"Serie telescópica: 1/[n(n+1)]=1/n−1/(n+1).");
  // Geometric and first moment; integer denominator 2..100, no iteration.
  for(let q=2;q<=100;q++){
    if((start==="0"||start==="1")&&same("1/"+q+"^"+k,"(1/"+q+")^"+k,q+"^(-"+k+")")){
      const numerator=start==="0"?q:1;
      return result(q===2&&start==="1"?"1":q===2&&start==="0"?"2":numerator+"/"+(q-1),
        "Serie geométrica con razón 1/"+q+" de módulo menor que uno.");
    }
    if((start==="0"||start==="1")&&same(k+"/"+q+"^"+k,k+"*(1/"+q+")^"+k,k+"*"+q+"^(-"+k+")"))
      return result(q===2?"2":q+"/"+((q-1)*(q-1)),"Derivada de la serie geométrica en |r|<1: suma de nr^n = r/(1−r)².");
  }
  if(start==="1"&&same("(-1)^("+k+"+1)/"+k,"(-1)^("+k+"-1)/"+k))
    return result("log(2)","Serie alternante de ln(1+x) en x=1; convergencia por Leibniz.");
  if(start==="1"&&same("1/"+k+"^2",k+"^(-2)"))
    return result("pi^2/6","Identidad de Basilea para la serie p=2, absolutamente convergente.");
  if(start==="0"){
    // The exponential power series converges for every finite argument;
    // a single free symbol is allowed, but the summation index may not
    // also act as the parameter. Never infer this for a changed factorial.
    const symbols=[...new Set(body.match(/[A-Za-z][A-Za-z0-9]*/g)??[])];
    for(const x of symbols.filter(s=>/^[a-z]$/.test(s)&&s!==k&&!/^[eiz]$/.test(s))){
      if(same(x+"^"+k+"/factorial("+k+")"))
        return result("exp("+x+")","Serie de Taylor de la exponencial; el cociente absoluto tiende a cero para todo argumento finito.");
    }
  }
  return unsupported();
}
