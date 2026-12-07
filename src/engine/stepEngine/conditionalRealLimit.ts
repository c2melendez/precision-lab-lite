import { realLimitKey } from "../realExpressionKey";

export interface ConditionalLimit {
  value: string;
  positive: string[];
  reason: string;
}

/** Exact real families only. Recognition is separate from domain authority. */
export function conditionalRealLimit(expr: string, variable: string, point: string): ConditionalLimit | null {
  if (!/^[a-z]$/.test(variable) || /^[eiz]$/.test(variable)) return null;
  const key = realLimitKey(expr);
  if (!key) return null;
  const symbols = [...new Set(expr.match(/[A-Za-z][A-Za-z0-9]*/g) ?? [])]
    .filter(p => /^[a-z]$/.test(p) && !/^[eiz]$/.test(p) && p !== variable);
  if (symbols.length < 1 || symbols.length > 2) return null;
  const t = variable;
  const same = (candidate: string) => realLimitKey(candidate) === key;
  for (const a of symbols) {
    if (point === "0") {
      if (same("(" + a + "^" + t + "-1)/" + t))
        return {value: "\\ln(" + a + ")", positive: [a], reason: "La derivada de a^t en cero es ln(a)."};
      if (same("(ln(" + a + "+" + t + ")-ln(" + a + "))/" + t))
        return {value: "\\frac{1}{" + a + "}", positive: [a], reason: "Cociente incremental del logaritmo real."};
      if (same("(sqrt(" + a + "+" + t + ")-sqrt(" + a + "))/" + t))
        return {value: "\\frac{1}{2\\sqrt{" + a + "}}", positive: [a], reason: "Racionalización del cociente incremental de la raíz."};
    }
    for (const b of symbols) {
      const positive = [...new Set([a,b])];
      if (point === "0" && same("(" + a + "^" + t + "-" + b + "^" + t + ")/" + t))
        return {value: "\\ln(" + a + ")-\\ln(" + b + ")", positive, reason: "Diferencia de derivadas exponenciales en cero."};
      const meanZero = "((" + a + "^" + t + "+" + b + "^" + t + ")/2)^(1/" + t + ")";
      const meanInfinity = "((" + a + "^(1/" + t + ")+" + b + "^(1/" + t + "))/2)^" + t;
      if ((point === "0" && same(meanZero)) || (point === "oo" && same(meanInfinity)))
        return {value: "\\sqrt{" + a + "\\cdot " + b + "}", positive, reason: "El logaritmo del límite es la media de ln(a) y ln(b), por diferenciabilidad en cero."};
    }
  }
  return null;
}
