import {realLimitKey} from "./realExpressionKey";
import {ErrorCode,type AppError} from "../types";

/** No implicit global assumptions. These are supplied by a real-domain
 * caller; the general (possibly complex) CAS remains unchanged. */
export interface RealIdentityAssumptions {
  readonly real?:readonly string[];
  readonly positive?:readonly string[];
  readonly nonzero?:readonly string[];
  readonly notOne?:readonly string[];
  readonly nonpositive?:readonly string[];
  readonly realOddRoots?:boolean;
}
export interface RealIdentityResult {
  valueAlgebrite:string;
  conditions:readonly string[];
  reason:string;
}

export function simplifyRealIdentity(source:string,assumptions:RealIdentityAssumptions):RealIdentityResult {
  const key=realLimitKey(source);
  const unsupported=(why:string):never=>{
    throw {code:ErrorCode.UNSUPPORTED_OPERATION,message:why} as AppError;
  };
  if(key===null)return unsupported("Identidad real fuera de la gramática acotada.");
  const names=[...new Set(source.match(/[A-Za-z][A-Za-z0-9]*/g)??[])].filter(s=>/^[a-z]$/.test(s)&&!/^[ei]$/.test(s));
  if(names.length<1||names.length>2)return unsupported("Identidad real fuera del alcance soportado.");
  const includes=(set:readonly string[]|undefined,s:string)=>set?.includes(s)===true;
  const positive=(s:string)=>includes(assumptions.positive,s);
  const nonpositive=(s:string)=>includes(assumptions.nonpositive,s);
  const real=(s:string)=>includes(assumptions.real,s)||positive(s)||nonpositive(s);
  const nonzero=(s:string)=>includes(assumptions.nonzero,s)||positive(s);
  const notOne=(s:string)=>includes(assumptions.notOne,s);
  const require=(ok:boolean,condition:string)=>{
    if(!ok)unsupported("Se requiere la hipótesis explícita "+condition+".");
  };
  for(const s of names)if(positive(s)&&nonpositive(s))
    throw {code:ErrorCode.DOMAIN_ERROR,message:"Hipótesis reales incompatibles para "+s+"."} as AppError;
  const same=(...forms:string[])=>forms.some(form=>realLimitKey(form)===key);
  const result=(valueAlgebrite:string,conditions:string[],reason:string):RealIdentityResult=>({valueAlgebrite,conditions,reason});
  for(const x of names){
    const r=x+"∈ℝ",p=x+">0",nz=x+"≠0",np=x+"≤0";
    if(same("ln(exp("+x+"))","ln(e^"+x+")")){
      require(real(x),r);
      return result(x,[r],"El logaritmo real y la exponencial real son funciones inversas.");
    }
    if(same("exp(ln("+x+"))","e^ln("+x+")")){
      require(positive(x),p);
      return result(x,[p],"El logaritmo real se define solo para argumentos positivos.");
    }
    if(same("sqrt("+x+"^2)","("+x+"^2)^(1/2)")){
      require(real(x),r);
      return result("abs("+x+")",[r],"La raíz cuadrada principal siempre es no negativa.");
    }
    if(same("("+x+"^3)^(1/3)")){
      require(real(x),r);require(assumptions.realOddRoots===true,"convención de raíz impar real");
      return result(x,[r,"raíz cúbica real"],"La raíz cúbica real es inversa del cubo incluso en valores negativos; no es una potencia compleja principal.");
    }
    if(same("ln(sqrt("+x+"))","ln("+x+"^(1/2))")){
      require(positive(x),p);
      return result("log("+x+")/2",[p],"Potencia positiva dentro del logaritmo; conserva el dominio x>0.");
    }
    if(same("ln("+x+"^2)")){
      require(real(x),r);require(nonzero(x),nz);
      return result("2*log(abs("+x+"))",[r,nz],"El cuadrado de un real no nulo es el cuadrado de su valor absoluto.");
    }
    const sqrt=["sqrt("+x+")",x+"^(1/2)"];
    for(const s of sqrt){
      const cube=x+"^(1/3)",sixth=x+"^(1/6)";
      if(same("("+s+"*"+cube+")/"+sixth,"("+cube+"*"+s+")/"+sixth)){
        require(positive(x),p);
        return result(x+"^(2/3)",[p],"Para base positiva, se suman los exponentes 1/2+1/3−1/6; el denominador no es cero.");
      }
    }
    const plus="(e^"+x+"+e^(-"+x+"))",minus="(e^"+x+"-e^(-"+x+"))";
    if(same(minus+"/"+plus)){
      require(real(x),r);
      return result("tanh("+x+")",[r],"Definición de la tangente hiperbólica; el denominador es estrictamente positivo.");
    }
    if(same("ln("+plus+"/2)")){
      require(real(x),r);
      return result("log(cosh("+x+"))",[r],"Definición de coseno hiperbólico, cosh(x)≥1.");
    }
    if(same("sqrt(-"+x+")*sqrt(-"+x+")","(-"+x+")^(1/2)*(-"+x+")^(1/2)")){
      require(nonpositive(x),np);
      return result("-"+x,[np],"El radicando −x es no negativo y la raíz principal al cuadrado lo recupera.");
    }
    for(const y of names){
      if(x===y)continue;
      if(same("(ln("+y+")/ln("+x+"))*(ln("+x+")/ln("+y+"))")){
        require(positive(x)&&positive(y),p+", "+y+">0");
        require(notOne(x)&&notOne(y),x+"≠1, "+y+"≠1");
        return result("1",[p,y+">0",x+"≠1",y+"≠1"],"Cambio de base; ambos denominadores son distintos de cero.");
      }
    }
  }
  return unsupported("No se ha probado una identidad real para esta estructura completa.");
}
