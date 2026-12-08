import {realLimitKey} from "../realExpressionKey";
import {ErrorCode,type AppError} from "../../types";

export type ConditionalDerivativeRequest =
  | {kind:"nth";expression:string;variable:string;orderParameter:string}
  | {kind:"partial";expression:string;variables:readonly string[]}
  | {kind:"implicit";left:string;right:string;independent:string;dependent:string};
export interface DerivativeAssumptions {
  real:readonly string[];
  positive?:readonly string[];
  positiveIntegers?:readonly string[];
}
export interface ConditionalDerivativeResult {
  valueAlgebrite:string;
  conditions:readonly string[];
  reason:string;
}
function refuse(reason:string):never {
  throw {code:ErrorCode.UNSUPPORTED_OPERATION,message:reason} as AppError;
}
const letter=(s:string)=>/^[a-z]$/.test(s)&&!/[ei]/.test(s);
const match=(source:string,...forms:string[])=>{
  const key=realLimitKey(source);
  return key!==null&&forms.some(form=>realLimitKey(form)===key);
};
const symbols=(s:string)=>[...new Set(s.match(/[A-Za-z][A-Za-z0-9]*/g)??[])].filter(letter);

/** Internal exact real-domain route. Explicit symbolic-order and partial/
 * implicit operations are not a promise of arbitrary differentiation or
 * automatic parsing of assumptions from the UI. */
export function conditionalRealDerivative(request:ConditionalDerivativeRequest, assumptions:DerivativeAssumptions):ConditionalDerivativeResult {
  const real=(v:string)=>assumptions.real.includes(v)||assumptions.positive?.includes(v)===true;
  const positive=(v:string)=>assumptions.positive?.includes(v)===true;
  const require=(ok:boolean,condition:string)=>{if(!ok)refuse("Se requiere la hipótesis explícita "+condition+".");};
  const done=(valueAlgebrite:string,conditions:string[],reason:string)=>({valueAlgebrite,conditions,reason});
  if(request.kind==="nth"){
    const {expression,variable:v,orderParameter:n}=request;
    require(letter(v)&&letter(n)&&v!==n,"variables y orden simbólico distintos");
    require(assumptions.positiveIntegers?.includes(n)===true,n+"∈ℕ, "+n+"≥1");
    require(real(v),v+"∈ℝ");
    if(match(expression,"ln("+v+")")){
      require(positive(v),v+">0");
      return done("(-1)^("+n+"-1)*factorial("+n+"-1)/"+v+"^"+n,[v+">0",n+"∈ℕ",n+"≥1"],"Inducción: derivar x^(-n) multiplica por −n y reduce el exponente en uno.");
    }
    for(const a of symbols(expression).filter(s=>s!==v&&s!==n)){
      if(match(expression,"exp("+a+"*"+v+")","exp("+v+"*"+a+")")){
        require(real(a),a+"∈ℝ");
        return done(a+"^"+n+"*exp("+a+"*"+v+")",[v+"∈ℝ",a+"∈ℝ",n+"∈ℕ",n+"≥1"],"Cada diferenciación de la exponencial lineal multiplica por el parámetro constante a.");
      }
    }
  } else if(request.kind==="partial"){
    const {expression,variables}=request;
    require(variables.length>=1&&variables.length<=2&&variables.every(letter),"una o dos variables de derivación válidas");
    for(const x of symbols(expression))for(const y of symbols(expression)){
      if(x===y)continue;
      if(match(expression,x+"^"+y)&&variables.length===1){
        require(positive(x)&&real(y),x+">0, "+y+"∈ℝ");
        if(variables[0]===x)return done(y+"*"+x+"^("+y+"-1)",[x+">0",y+"∈ℝ"],"Mantener el exponente constante y aplicar la regla de la potencia real positiva.");
        if(variables[0]===y)return done(x+"^"+y+"*log("+x+")",[x+">0",y+"∈ℝ"],"Mantener la base positiva constante; x^y=exp(y ln x).");
      }
      if(match(expression,"exp("+x+"*"+y+")","exp("+y+"*"+x+")")&&variables.length===2&&variables[0]!==variables[1]&&variables.every(v=>v===x||v===y)){
        require(real(x)&&real(y),x+"∈ℝ, "+y+"∈ℝ");
        return done("(1+"+x+"*"+y+")*exp("+x+"*"+y+")",[x+"∈ℝ",y+"∈ℝ"],"Derivar sucesivamente respecto de las dos variables; la regla del producto añade el término 1.");
      }
    }
  } else {
    const {left,right,independent:x,dependent:y}=request;
    require(letter(x)&&letter(y)&&x!==y,"variables independiente y dependiente distintas");
    const polynomial=x+"^2+"+y+"^2",reversePolynomial=y+"^2+"+x+"^2";
    const exponential="exp("+x+"*"+y+")",reverseExp="exp("+y+"*"+x+")";
    if((match(left,polynomial,reversePolynomial)&&match(right,exponential,reverseExp))||(match(right,polynomial,reversePolynomial)&&match(left,exponential,reverseExp))){
      require(real(x)&&real(y),x+"∈ℝ, "+y+"∈ℝ");
      const denominator="2*"+y+"-"+x+"*"+exponential;
      return done("("+y+"*"+exponential+"-2*"+x+")/("+denominator+")",[x+"∈ℝ",y+"∈ℝ",polynomial+"="+exponential,denominator+"≠0"],"Diferenciación implícita de F=0: dy/dx=−F_x/F_y donde el denominador no se anula.");
    }
  }
  return refuse("Familia estructural de derivación no demostrada; no se inventa una fórmula.");
}
