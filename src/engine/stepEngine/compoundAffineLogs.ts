import { evaluate } from "../algebriteClient";
import type { Step } from "../../types";

function unwrap(value: string): string {
  let text = value.replace(/\s+/g, "");
  while (text.startsWith("(") && text.endsWith(")")) {
    let depth = 0, whole = true;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "(") depth++;
      if (text[i] === ")") depth--;
      if (depth === 0 && i < text.length-1) { whole = false; break; }
    }
    if (!whole || depth !== 0) break;
    text = text.slice(1,-1);
  }
  return text;
}
function splitPair(text: string): [string,string,string] | null {
  text = unwrap(text);
  let depth = 0;
  for (let i=0;i<text.length;i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (depth === 0 && i>0 && (text[i] === "+" || text[i] === "-"))
      return [text.slice(0,i), text[i], text.slice(i+1)];
  }
  return null;
}
type Result = {steps: Step[]; solutionsAlgebrite: string[]};

/** Real same-base logarithms of two monic affine arguments. Domain is
 * enforced before combining logs; the negative quadratic branch is excluded
 * analytically, not by a rounded residual. Bounded exact inputs only. */
export function solveCompoundAffineLogs(left: string,right: string,variable: string): Result | null {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(variable)) return null;
  const term = (value: string) => {
    const m = new RegExp("^(?:log|ln)\\(("+variable+"(?:[+-]\\d{1,4})?)\\)(?:/log\\((\\d{1,2})\\))?$").exec(unwrap(value));
    if (!m || (m[2] && Number(m[2])<=1)) return null;
    return {arg:m[1], offset:Number(m[1].slice(variable.length)||"0"), base:m[2]||""};
  };
  const match = (side:string,target:string) => {
    const pair=splitPair(side);
    if (!pair) return null;
    const [a,op,b]=pair, A=term(a), B=term(b);
    if (!A||!B||A.base!==B.base) return null;
    const rhs=unwrap(target);
    const natural=/^(?:ln|log)\((\d{1,6})\)$/.exec(rhs);
    const k=/^[+-]?\d{1,2}$/.test(rhs)?Number(rhs):null;
    if (natural && !A.base && Number(natural[1])>0)
      return {A,B,op,power:natural[1],numeric:Number(natural[1])};
    if (k===null||Math.abs(k)>8) return null;
    const numeric=A.base?Number(A.base)**k:Math.exp(k);
    return {A,B,op,power:A.base?"("+A.base+")^("+k+")":"exp("+k+")",numeric};
  };
  const f=match(left,right)??match(right,left);
  if (!f) return null;
  const {A,B,op,power,numeric}=f;
  const a=A.offset,b=B.offset;
  let root: string, transformation: string, explanation:string;
  if (op==="+") {
    // x > max(-a,-b). Product strictly increases there from 0 to infinity.
    root=evaluate("simplify((-("+a+"+"+b+")+sqrt(("+a+"-("+b+"))^2+4*("+power+")))/2)");
    transformation="("+A.arg+")("+B.arg+")="+power;
    explanation="En el dominio común, el producto de los dos factores positivos es estrictamente creciente desde cero. Solo la raíz con el signo positivo de la fórmula cuadrática pertenece a ese dominio.";
  } else {
    // On the common domain (x+a)/(x+b) stays strictly on one side of 1.
    if (a===b || numeric===1 || (numeric>1)!==(a>b)) return null;
    root=evaluate("simplify((("+power+")*("+b+")-("+a+"))/(1-("+power+")))");
    transformation="("+A.arg+")/("+B.arg+")="+power;
    explanation="La igualdad de cociente es lineal después de multiplicar por el denominador positivo. La raíz única satisface ambas restricciones de dominio.";
  }
  return {solutionsAlgebrite:[root],steps:[
    {id:"log-domain",latex:A.arg+">0,\\quad "+B.arg+">0",explanation:"Los dos argumentos deben ser positivos en el dominio real original."},
    {id:"log-combination",latex:transformation,explanation},
    {id:"solutions",latex:variable+"="+root,explanation:"Solución exacta en el dominio original."},
  ]};
}
