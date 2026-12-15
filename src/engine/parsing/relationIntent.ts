/**
 * EV-M-04: lee una definición local de una variable seguida de su llamada.
 *
 * La versión anterior exigía `f(` literal y un argumento sin paréntesis, así
 * que `f\left(\sqrt{e-1}\right)` y `f(sqrt(e-1))` caían al parser de
 * ecuaciones y fallaban con "Carácter no reconocido: ';'". La lectura aquí
 * acepta los delimitadores `\left`/`\right` y equilibra los paréntesis del
 * argumento; la sustitución sigue siendo efímera (no hay registro global).
 */
export function readDefinitionCall(
  source: string,
): { variable: string; body: string; argument: string } | null {
  const normalized = source.replace(/\\left\s*/g, "").replace(/\\right\s*/g, "");
  const head = /^\s*([A-Za-z])\(([A-Za-z])\)\s*=\s*([\s\S]+?);\s*(?:\\\s*)?\1\s*\(/.exec(normalized);
  if (!head) return null;
  const variable = head[2];
  const body = head[3];
  const start = head[0].length;
  let depth = 1;
  let index = start;
  for (; index < normalized.length; index += 1) {
    const char = normalized[index];
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return null;
  const argument = normalized.slice(start, index);
  if (normalized.slice(index + 1).trim() !== "") return null;
  return { variable, body: body.trim(), argument: argument.trim() };
}

export type RelationIntent =
  | { kind: "functionDefinition"; latex: string }
  | { kind: "explicitRelation"; latex: string }
  | { kind: "implicitRelation"; latex: string };

export function detectRelationIntent(latex: string): RelationIntent | null {
  const text = latex.trim();
  if (!text || !text.includes("=")) return null;
  // A relation has one equality. Leave chains/malformed equalities to the
  // equation parser, which returns a clear error instead of a relation view.
  if ((text.match(/=/g) ?? []).length !== 1) return null;

  if (readDefinitionCall(text)) return null;

  // f(x)=... debe conservarse como definición, no resolverse para x.
  if (/^[a-zA-Z]\s*\(\s*[a-zA-Z]\s*\)\s*=/.test(text)) {
    return { kind: "functionDefinition", latex: text };
  }

  // y=... (o ...=y) es relación explícita para graficar.
  if (/^y\s*=/.test(text) || /=\s*y$/.test(text)) {
    return { kind: "explicitRelation", latex: text };
  }

  // Dos o más variables libres en una igualdad ordinaria -> relación implícita.
  const ids = text
    .replace(/\\[a-zA-Z]+/g, "")
    .match(/[a-zA-Z]/g) ?? [];
  const vars = [...new Set(ids.filter((v) => !["e","i"].includes(v.toLowerCase())))];
  if (vars.length >= 2) return { kind: "implicitRelation", latex: text };

  return null;
}
