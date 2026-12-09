import {realLimitKey} from "../realExpressionKey";
import {ErrorCode,type AppError} from "../../types";
import type {CalculusResult} from "./calculus";

const variable=(v:string)=>/^[a-z]$/.test(v)&&!/[eiz]/.test(v);
const refuse=(message:string):never=>{throw {code:ErrorCode.UNSUPPORTED_OPERATION,message} as AppError;};

/** A bounded, proof-based two-variable real limit at the origin.
 * This internal engine API does not claim general multivariable parser/UI
 * support. Nonexistence needs actual distinct path limits, not samples. */
export function calcRealPlaneLimit(source:string,variables:readonly [string,string],point:readonly [number,number]):CalculusResult {
  const [x,y]=variables;
  if(!variable(x)||!variable(y)||x===y||point[0]!==0||point[1]!==0)
    return refuse("Límite real de dos variables: se admite el origen y dos variables distintas.");
  const key=realLimitKey(source);
  if(key===null)return refuse("Expresión fuera de la gramática estructural.");
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f.replace(/@/g,x).replace(/#/g,y))===key);
  const finish=(resultLatex:string,reason:string,domain:string):CalculusResult=>({resultLatex,confidence:"SYMBOLIC",steps:[
    {id:"original",latex:source,explanation:"Límite en el origen de "+x+","+y+" por todos los puntos del dominio original."},
    {id:"plane-domain",latex:domain,explanation:"Dominio local perforado; no se evalúa el punto excluido."},
    {id:"plane-proof",latex:resultLatex,explanation:reason}
  ]});
  if(same("@^2*#/(@^2+#^2)"))
    return finish("0","Por acotación, |x²y|/(x²+y²)≤|y|→0, uniformemente en la trayectoria.",x+"^2+"+y+"^2>0");
  if(same("@*#/(@^2+#^2)"))
    return refuse("El límite no existe: por y=0 vale 0, por y=x vale 1/2.");
  if(same("(@^2-#^2)/(@^2+#^2)"))
    return refuse("El límite no existe: por y=0 vale 1, por x=0 vale -1.");
  if(same("@*#^2/(@^2+#^4)"))
    return refuse("El límite no existe: por y=0 vale 0, por x=y² vale 1/2.");
  if(same("(@^3+#^3)/(@^2+#^2)"))
    return finish("0","La magnitud del cociente es a lo sumo max(|x|,|y|)→0.",x+"^2+"+y+"^2>0");
  if(same("ln(1+@^2*#^2)/(@^2+#^2)"))
    return finish("0","0≤ln(1+x²y²)≤x²y²≤(x²+y²)²/4; dividir por el radio al cuadrado da una cota que tiende a cero.",x+"^2+"+y+"^2>0");
  if(same("(@^2+#^2)*ln(@^2+#^2)","ln(@^2+#^2)*(@^2+#^2)"))
    return finish("0","Con s=x²+y²→0⁺, s ln(s)→0.",x+"^2+"+y+"^2>0");
  if(same("(sqrt(@^2+#^2+1)-1)/(@^2+#^2)","((@^2+#^2+1)^(1/2)-1)/(@^2+#^2)"))
    return finish("\\frac{1}{2}","Racionalizar da 1/(sqrt(1+x²+y²)+1), continuo en el origen.",x+"^2+"+y+"^2>0");
  if(same("(exp(@+#)-1)/(@+#)","(exp(#+@)-1)/(#+@)"))
    return finish("1","En el dominio x+y≠0 se usa t=x+y→0 y el cociente incremental de exp. No se incluyen los puntos excluidos de la recta.",x+"+"+y+"\\ne0");
  return refuse("Familia de límite multivariable sin demostración estructural disponible.");
}

/** n is explicitly a positive integer, not an unrestricted real variable. */
export function calcPositiveIntegerLimit(source:string,n:string,point:string):CalculusResult {
  if(!variable(n)||point!=="oo")return refuse("Se requiere una sucesión entera positiva hacia +∞.");
  const key=realLimitKey(source);
  if(key===null)return refuse("Expresión de sucesión no reconocida.");
  const same=(...forms:string[])=>forms.some(f=>realLimitKey(f.replace(/@/g,n))===key);
  const finish=(resultLatex:string,reason:string):CalculusResult=>({resultLatex,confidence:"SYMBOLIC",steps:[
    {id:"original",latex:source,explanation:"Sucesión original."},
    {id:"integer-domain",latex:n+"\\in\\mathbb{N},\\quad "+n+"\\ge1",explanation:"El índice recorre enteros positivos."},
    {id:"result",latex:resultLatex,explanation:reason}
  ]});
  if(same("@^(1/@)"))return finish("1","El logaritmo de la raíz es ln(n)/n→0.");
  if(same("factorial(@)^(1/@)/@"))return finish("\\frac{1}{e}","Por Stirling, ln(n!)=n ln(n)−n+O(ln n); ln(n!)/n−ln(n)→−1.");
  return refuse("Sucesión fuera de las familias demostradas.");
}
