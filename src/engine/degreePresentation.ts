import { compileNumeric } from "./numericFallback";

/** Only direct inverse circular functions on bounded numeric arguments.
 * Preserve native radians; do not label arbitrary scalars as angles. */
export function degreePresentation(source: string, normalized: string, enabled: boolean): string | undefined {
  if (!enabled || source.length > 200 || normalized.length > 200) return;
  const raw = source.replace(/\s/g,"").replace(/\\(?:left|right)/g,"")
    .replace(/\\operatorname\{([^}]+)\}/g,"$1").replace(/\\/g,"");
  if (!/^(?:asin|acos|atan|acot|arcsin|arccos|arctan|arccot)\(/.test(raw)) return;
  const expr = normalized.replace(/\s/g,"");
  // No composed output, free variables, hyperbolics or arbitrary arithmetic.
  if (!/^(?:arc(?:sin|cos|tan)\([0-9+*/().-]+\)|\(pi\/2-arctan\([0-9+*/().-]+\)\))$/.test(expr)) return;
  // Verify the inverse call consumes the entire expression, not e.g. asin(1)+...
  const check = expr.startsWith("(pi/2-") ? expr.slice(6,-1) : expr;
  let depth = 0;
  const start = check.indexOf("(");
  for (let i=start;i<check.length;i++) {
    if (check[i]==="(") depth++;
    if (check[i]===")") depth--;
    if (depth===0 && i!==check.length-1) return;
    if (depth<0) return;
  }
  if (depth!==0) return;
  try {
    const radians = compileNumeric(expr,"__no_var__")(0);
    if (!Number.isFinite(radians)) return;
    return Number((radians*180/Math.PI).toPrecision(12)).toString()+"°";
  } catch { return; }
}
