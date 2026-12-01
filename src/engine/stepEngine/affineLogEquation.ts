import { evaluate } from "../algebriteClient";
import type { Step } from "../../types";

/**
 * Exact inversion on the real domain for log(x+c)=k and
 * log(x+c)/log(b)=k, where b is an integer >1 and c,k are bounded integers.
 * This deliberately does not intercept sums, variable bases or nested logs.
 */
export function solveAffineLogEquation(
  left: string, right: string, variable: string,
): { steps: Step[]; solutionsAlgebrite: string[] } | null {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(variable)) return null;
  const stripOuter = (value: string): string => {
    let text = value.replace(/\s+/g, "");
    while (text.startsWith("(") && text.endsWith(")")) {
      let depth = 0;
      let wraps = true;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === "(") depth++;
        else if (text[i] === ")") depth--;
        if (depth === 0 && i < text.length - 1) { wraps = false; break; }
      }
      if (!wraps || depth !== 0) break;
      text = text.slice(1, -1);
    }
    return text;
  };
  const match = (side: string, target: string) => {
    const k = stripOuter(target);
    if (!/^[+-]?\d{1,2}$/.test(k) || Math.abs(Number(k)) > 32) return null;
    const term = stripOuter(side);
    const pattern = new RegExp("^(?:log|ln)\\((" + variable + "(?:[+-]\\d{1,6})?)\\)(?:/log\\((\\d{1,3})\\))?$");
    const m = pattern.exec(term);
    if (!m || (m[2] !== undefined && Number(m[2]) <= 1)) return null;
    const offset = m[1].slice(variable.length);
    return { argument: m[1], offset: offset || "0", base: m[2], exponent: Number(k) };
  };
  const form = match(left, right) ?? match(right, left);
  if (!form) return null;
  const power = form.base === undefined
    ? "exp(" + form.exponent + ")"
    : "(" + Number(form.base) + ")^(" + form.exponent + ")";
  const root = evaluate("simplify((" + power + ")-(" + form.offset + "))");
  return {
    solutionsAlgebrite: [root],
    steps: [
      { id: "log-domain", latex: form.argument + ">0", explanation: "En el dominio real, el argumento del logaritmo debe ser estrictamente positivo." },
      { id: "log-inversion", latex: form.argument + "=" + power, explanation: "La exponencial es la inversa del logaritmo; la potencia de una base positiva es positiva. La transformación conserva exactamente el conjunto solución real." },
      { id: "solutions", latex: variable + "=" + root, explanation: "El argumento afín tiene coeficiente uno: existe una única raíz real, que cumple la restricción de dominio." },
    ],
  };
}
