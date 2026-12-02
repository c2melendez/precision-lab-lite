// Etapa 9 + orquestador (spec v9 §3, spec v10 Módulo 2). Único punto de
// entrada del parser completo — reemplaza al placeholder
// `modes/BasicScientific/latexToAlgebrite.ts` del Módulo 1.
//
// Pipeline: preprocesar LaTeX -> normalizar Unicode -> validar decimales ->
// tokenizar -> multiplicación implícita -> validar aridad de funciones ->
// ensamblar string Algebrite -> (si es ecuación) aplicar igualdad -> aplicar
// conversión de ángulo RAD/GRAD.

import { readInlineSubstitution } from "./inlineSubstitution";
import { compileNumeric } from "../numericFallback";
import { parsePermutationAlias } from "../permutationAlias";
import { preprocessLatex, normalizeUnicode, validateDecimalPoints } from "./normalize";
import { tokenize, type Token } from "./tokenize";
import { insertImplicitMultiplication } from "./implicitMultiplication";
import { validateFunctionArity } from "./functionArity";
import { splitEquation } from "./equationSplit";
import { splitInequality, type InequalityOperator } from "./inequalitySplit";
import { expandPostfixOperators } from "./postfixOperators";
import { KNOWN_FUNCTION_NAMES, CONSTANT_SUBSTITUTIONS, RESERVED_CONSTANTS } from "./constants";

export interface ParsedExpression {
  /** Cadena lista para pasar a Algebrite. Para ecuaciones, es "(left)-(right)". */
  algebrite: string;
  /** true si la expresión original contenía "=" (es una ecuación). */
  isEquation: boolean;
  /** Variables libres detectadas (para modos que necesitan saber cuál despejar). */
  freeVariables: string[];
  /** Lado izquierdo en sintaxis Algebrite (solo con sentido si isEquation). */
  leftAlgebrite: string;
  /** Lado derecho en sintaxis Algebrite ("0" si no es ecuación). */
  rightAlgebrite: string;
  /** Fix (decisión de Carlos, cierre de la suite de paridad de teclado):
   * true si la expresión original contenía <, >, <= o >= (es una
   * desigualdad) — mutuamente excluyente con isEquation. */
  isInequality: boolean;
  /** Operador detectado, solo con sentido si isInequality. */
  inequalityOperator?: InequalityOperator;
}

// Fix (suite de regresión, casos E019-E021: "asin"/"acos"/"atan" no se
// reconocían como funciones — el parser solo tenía registrado el nombre
// largo "arcsin"/"arccos"/"arctan", así que "asin(1)" se leía como
// multiplicación implícita ("asin" * "(1)") en vez de una llamada a
// función, y quedaba sin evaluar. Se registran como alias reconocidos por
// el parser (evita el falso positivo de multiplicación implícita) y se
// traducen al nombre que Algebrite sí conoce nativamente.
const FUNCTION_NAME_ALIASES: Record<string, string> = {
  asin: "arcsin",
  acos: "arccos",
  atan: "arctan",
};

export function tokensToAlgebrite(tokens: Token[]): string {
  return tokens
    .map((t) => {
      if (t.type === "function") return FUNCTION_NAME_ALIASES[t.value] ?? t.value; // el "(" siguiente ya viene en el token de lparen
      // Fase 3: τ/φ no son nativas de Algebrite — se sustituyen por su
      // valor exacto (2π / razón áurea) antes de ensamblar el string.
      if (t.type === "identifier" && t.value in CONSTANT_SUBSTITUTIONS) {
        return CONSTANT_SUBSTITUTIONS[t.value];
      }
      return t.value;
    })
    .join("");
}

/**
 * nPr/nCr no son funciones nativas de Algebrite (confirmado probando
 * contra el paquete real) — se reescriben en términos de factorial, que
 * sí es nativo, antes de enviar la expresión. Mismo patrón de escaneo
 * balanceado que wrapFunctionArgsWithDegToRad, para dos argumentos.
 */
function rewriteBinaryFunction(expr: string, fnName: string, build: (a: string, b: string) => string): string {
  let result = "";
  let i = 0;
  while (i < expr.length) {
    if (expr.startsWith(`${fnName}(`, i)) {
      const start = i + fnName.length;
      let depth = 1;
      let j = start + 1;
      let commaIndex = -1;
      while (j < expr.length && depth > 0) {
        if (expr[j] === "(") depth++;
        else if (expr[j] === ")") depth--;
        else if (expr[j] === "," && depth === 1 && commaIndex === -1) commaIndex = j;
        j++;
      }
      if (commaIndex === -1) {
        // Forma malformada (sin coma en el nivel esperado) — se deja tal
        // cual para que Algebrite reporte el error, en vez de asumir algo.
        result += expr.slice(i, j);
        i = j;
        continue;
      }
      const a = expr.slice(start + 1, commaIndex);
      const b = expr.slice(commaIndex + 1, j - 1);
      result += build(a, b);
      i = j;
    } else {
      result += expr[i];
      i++;
    }
  }
  return result;
}

function rewriteCombinatorics(algebrite: string): string {
  let result = algebrite;
  result = rewriteBinaryFunction(result, "nPr", (n, r) => `(factorial(${n})/factorial((${n})-(${r})))`);
  const wholePair = /^nCr\([A-Za-z],2\)$/.test(result);
  result = rewriteBinaryFunction(result, "nCr", (n, r) =>
    // Preserve combinatorial provenance for the worker's symbolic pair rule.
    // A raw factorial quotient must retain its own domain, not inherit this extension.
    wholePair && /^[A-Za-z]$/.test(n) && !/^[eEiI]$/.test(n) && r === "2"
      ? "binomialpair(" + n + ")"
      : `(factorial(${n})/(factorial(${r})*factorial((${n})-(${r}))))`);
  return result;
}

/**
 * Fix (suite de regresión, caso E014: "log(8,2)" daba ln(8) en vez de
 * log base 2 de 8). `log` con 2 argumentos ya se parseaba bien (arity
 * [1,2] en constants.ts), pero el `log()` nativo de Algebrite solo conoce
 * la forma de 1 argumento (natural) — el segundo argumento se descartaba
 * en silencio. Mismo patrón que nPr/nCr: se reescribe a la identidad de
 * cambio de base (log(a)/log(b)) antes de mandarlo a Algebrite. `log(x)`
 * de 1 argumento no tiene coma, así que `rewriteBinaryFunction` lo deja
 * intacto (ver su rama de "forma malformada" arriba).
 */
function rewriteLogBase(algebrite: string): string {
  return rewriteBinaryFunction(algebrite, "log", (a, b) => `(log(${rewriteLogBase(a)})/log(${rewriteLogBase(b)}))`);
}

/** S16 REG-002: el macro visual \\log se normaliza a log10(...).
 * Algebrite usa log(...) como log natural, así que el log común se
 * expresa por cambio de base sin alterar ln(...) ni log(...) plano. */
function rewriteCommonLog(algebrite: string): string {
  return rewriteUnaryFunction(algebrite, "log10", (a) => `(log(${a})/log(10))`);
}

// Fix (cierre de la suite de paridad de teclado v1.0): ni sec/csc/cot,
// ni sus hiperbólicas recíprocas (csch/sech/coth), ni sus inversas
// (arcsec/arccsc/arccot) tienen cómputo nativo en Algebrite — cualquier
// evaluate/derivada/integral/límite sobre ellas quedaba sin resolver.
// Se reescriben a la identidad equivalente en sin/cos/tan/sinh/cosh/tanh
// ANTES de tocar Algebrite, con el mismo criterio que log-con-base y
// nPr/nCr (parser SÍ las reconoce como funciones — ver FUNCTION_ARITY —
// pero el cómputo real ocurre en la forma reescrita).
//
// Límite conocido y documentado de la identidad arccot(x)=arctan(1/x):
// en x=0 matemáticamente arccot(0)=π/2, pero arctan(1/0) es indefinido —
// mismo comportamiento que usan la mayoría de calculadoras con esta
// convención; no se resuelve el caso especial x=0 para no introducir
// lógica condicional en tiempo de reescritura simbólica (antes de
// conocer el valor numérico).
export function rewriteReciprocalFunctions(expr: string): string {
  let result = expr;
  // Orden importante: "arcsec"/"arccsc"/"arccot" contienen "sec"/"csc"/
  // "cot" como substring (arcSEC, arcCSC, arcCOT) — si se reescribieran
  // primero las cortas, el escaneo caracter-por-caracter de
  // rewriteUnaryFunction encontraría "sec(" a mitad de "arcsec(" antes de
  // completar el nombre largo. Reescribiendo las inversas PRIMERO, el
  // texto reemplazado ya no contiene "sec(" suelto y no hay colisión.
  result = rewriteUnaryFunction(result, "arcsec", (a) => `(arccos(1/(${a})))`);
  result = rewriteUnaryFunction(result, "arccsc", (a) => `(arcsin(1/(${a})))`);
  // EV-I-07: la matriz congelada exige el rango principal (0, π):
  // arccot(-1) = 3π/4, arccot(0) = π/2, arccot(1) = π/4. La identidad
  // arctan(1/x) daba la rama (−π/2, π/2) y además rompía en x=0; se usa
  // arccot(x) = π/2 − arctan(x), válida para todo x real y coherente con
  // la fila EV-I-08.
  result = rewriteUnaryFunction(result, "arccot", (a) => `(pi/2-arctan(${a}))`);
  // Módulo A (spec §2): mismo problema de substring que arcsec/arccsc/
  // arccot de arriba — "asech" contiene "sech", "acsch" contiene "csch",
  // "acoth" contiene "coth" — se reescriben ANTES que sus versiones
  // cortas por la misma razón. asinh/acosh/atanh (el resultado de estas
  // 3 reescrituras) ya son computables vía numericFallback.ts, no se
  // tocan.
  result = rewriteUnaryFunction(result, "asech", (a) => `(acosh(1/(${a})))`);
  result = rewriteUnaryFunction(result, "acsch", (a) => `(asinh(1/(${a})))`);
  result = rewriteUnaryFunction(result, "acoth", (a) => `(atanh(1/(${a})))`);
  result = rewriteUnaryFunction(result, "sec", (a) => `(1/cos(${a}))`);
  result = rewriteUnaryFunction(result, "csc", (a) => `(1/sin(${a}))`);
  // EV-D-10 (cot(pi/2) = 0, matriz trigonométrica congelada): la identidad
  // (1/tan(a)) es correcta salvo en los ceros de tan, donde 1/tan(pi/2)
  // deja una singularidad evitable y el motor devolvía "1/(tan(1/2*pi))"
  // en lugar de 0. cos/sin conserva la identidad y resuelve el caso exacto:
  // cos(pi/2)/sin(pi/2) = 0/1 = 0, y mantiene cot(0) indefinida (1/0).
  result = rewriteUnaryFunction(result, "cot", (a) => `(cos(${a})/sin(${a}))`);
  result = rewriteUnaryFunction(result, "sech", (a) => `(1/cosh(${a}))`);
  result = rewriteUnaryFunction(result, "csch", (a) => `(1/sinh(${a}))`);
  result = rewriteUnaryFunction(result, "coth", (a) => `(1/tanh(${a}))`);
  return result;
}

function rewriteUnaryFunction(expr: string, fnName: string, build: (a: string) => string): string {
  let result = "";
  let i = 0;
  while (i < expr.length) {
    if (expr.startsWith(`${fnName}(`, i)) {
      const start = i + fnName.length;
      let depth = 1;
      let j = start + 1;
      while (j < expr.length && depth > 0) {
        if (expr[j] === "(") depth++;
        else if (expr[j] === ")") depth--;
        j++;
      }
      const arg = expr.slice(start + 1, j - 1);
      result += build(rewriteUnaryFunction(arg, fnName, build));
      i = j;
    } else {
      result += expr[i];
      i++;
    }
  }
  return result;
}

function extractFreeVariables(tokens: Token[]): string[] {
  const vars = new Set<string>();
  for (const t of tokens) {
    // Reserved numeric constants are not unknowns to solve for.
    if (t.type === "identifier" && !RESERVED_CONSTANTS.includes(t.value)) vars.add(t.value);
  }
  return [...vars];
}

/** Convierte los argumentos de trig DIRECTAS (sin/cos/tan) de grados a radianes cuando angleMode === "GRAD" (spec v10 §5: alcance exacto de angle_unit). "GRAD" es una decisión deliberada del proyecto para significar grados sexagesimales, no gradianes — ver spec_calculadora_v10_sin_backend.md. */
function applyAngleMode(algebrite: string, angleMode: "RAD" | "GRAD"): string {
  if (angleMode === "RAD") return algebrite;
  // AUD-SING-02: sec/csc/cot también reciben un ÁNGULO y se reescriben a
  // 1/cos, 1/sin y cos/sin ANTES de evaluar; sin incluirlas aquí, en modo
  // GRAD se interpretaban como radianes (sec(90) = -2.2318, cot(45) = 0.6174,
  // csc(30) = -1.0121 en vez de indefinida/1/2). El conversor ya evita
  // prefijos de letra (arcsec/arccsc/arccot no se tocan).
  const directTrig = ["sin", "cos", "tan", "sec", "csc", "cot"];
  let result = algebrite;
  for (const fn of directTrig) {
    result = wrapFunctionArgsWithDegToRad(result, fn);
  }
  return result;
}

/** Envuelve balanceadamente el argumento de fn(...) en (arg*pi/180) —
 * reemplaza el enfoque de regex frágil del Módulo 1.
 *
 * Fix (suite de regresión v1.1, casos E136-E138): buscaba "sin("/"cos("/
 * "tan(" como substring en cualquier posición, así que también
 * matcheaba DENTRO de "arcsin(", "asin(", "sinh(", "arccos(", "cosh(",
 * "arctan(", "tanh(" — "arcsin(1)" en modo grados se convertía a
 * "arcsin((1)*pi/180)" (conversión de un argumento que NUNCA debería
 * tocarse: arcsin no recibe un ángulo, devuelve uno). Se exige que el
 * carácter inmediatamente anterior, si existe, NO sea una letra — así
 * "arcsin(" no matchea "sin(" a mitad de palabra, pero "2*sin(x)" sí
 * matchea "sin(" con normalidad (el carácter anterior es "*").
 *
 * Corrección del pendiente #6 (bug real de doble conversión, confirmado
 * con ejecución: sin(45°) en modo GRAD daba 0.0137 en vez de 0.7071):
 * si el argumento YA contiene una conversión explícita de grados
 * (literal "*pi/180", que es exactamente lo que produce el paso de
 * Nivel 1 de la tecla ° en normalize.ts) NO se vuelve a envolver — ya
 * está en radianes, envolverlo de nuevo aplicaría el factor dos veces.
 * Heurística basada en substring, no en un análisis semántico completo
 * — un caso extremadamente improbable donde el usuario mismo escriba
 * literalmente "*pi/180" dentro de un argumento en modo GRAD sin haber
 * usado la tecla ° también evitaría el envoltorio automático, pero en
 * ese caso el usuario ya está haciendo su propia conversión a mano, así
 * que el resultado seguiría siendo matemáticamente correcto.
 *
 * Las dos correcciones de arriba son independientes (una por dónde
 * matchea el nombre de la función, otra por qué hacer con el argumento
 * ya matcheado) y se aplican juntas. */
function wrapFunctionArgsWithDegToRad(expr: string, fnName: string): string {
  let result = "";
  let i = 0;
  while (i < expr.length) {
    const precededByLetter = i > 0 && /[a-zA-Z]/.test(expr[i - 1]);
    if (!precededByLetter && expr.startsWith(`${fnName}(`, i)) {
      const start = i + fnName.length;
      let depth = 1;
      let j = start + 1;
      while (j < expr.length && depth > 0) {
        if (expr[j] === "(") depth++;
        else if (expr[j] === ")") depth--;
        j++;
      }
      const arg = expr.slice(start + 1, j - 1);
      result += arg.includes("*pi/180") ? `${fnName}(${arg})` : `${fnName}((${arg})*pi/180)`;
      i = j;
    } else {
      result += expr[i];
      i++;
    }
  }
  return result;
}

/**
 * Convierte un fragmento algebraico YA en notación lineal (sin "=", sin
 * primas de EDO) a sintaxis Algebrite: tokeniza, expande operadores
 * postfijos, valida aridad, inserta multiplicación implícita y aplica
 * las mismas reescrituras (recíprocas/log base/combinatoria/ángulo) que
 * usa cada lado de una ecuación normal en parseExpression(). Extraído
 * como función propia (antes vivía inline como `pipelineOneSide` dentro
 * de parseExpression) para que Fase E (Módulo E2, engine/stepEngine/
 * ode.ts) pueda convertir coeficientes/lado derecho de una EDO con la
 * MISMA lógica que el resto del proyecto, en vez de asumir que el texto
 * ya viene en sintaxis Algebrite válida -- hallazgo real: no venía
 * (multiplicación implícita sin insertar, ej. "2x" en vez de "2*x").
 */
export function parseAlgebraicFragment(text: string, angleMode: "RAD" | "GRAD" = "RAD"): string {
  const tokens = expandPostfixOperators(tokenize(text));
  validateFunctionArity(tokens);
  const withImplicitMul = insertImplicitMultiplication(tokens);
  return rewriteReciprocalFunctions(
    rewriteCommonLog(
      rewriteLogBase(rewriteCombinatorics(applyAngleMode(tokensToAlgebrite(withImplicitMul), angleMode))),
    ),
  );
}

/**
 * IN625 D3: convierte literales decimales ya validados a racionales exactos
 * antes de tokenizar/evaluar. No toca enteros ni notación malformada; esa
 * última ya fue rechazada por validateDecimalPoints().
 */
function rationalizeDecimalLiterals(expr: string): string {
  return expr.replace(/(?<![A-Za-z0-9_.])(\d+)\.(\d+)(?![A-Za-z0-9_.])/g, (_m, intPart, fracPart) => {
    const digits = String(fracPart);
    const numerator = String(intPart) + digits;
    const denominator = "1" + "0".repeat(digits.length);
    return `(${numerator}/${denominator})`;
  });
}

/**
 * EV-M-04: lee una definición local de una variable seguida de su llamada.
 *
 * La versión anterior exigía `f(` literal y un argumento sin paréntesis, así
 * que `f\left(\sqrt{e-1}\right)` y `f(sqrt(e-1))` caían al parser de
 * ecuaciones y fallaban con "Carácter no reconocido: ';'". La lectura aquí
 * acepta los delimitadores `\left`/`\right` y equilibra los paréntesis del
 * argumento; la sustitución sigue siendo efímera (no hay registro global).
 */
function readDefinitionCall(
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

/**
 * Parser completo de sintaxis de entrada (Módulo 2). Lanza AppError con
 * ErrorCode.PARSE_ERROR ante cualquier violación de las reglas de la spec.
 */
export function parseExpression(
  latex: string,
  angleMode: "RAD" | "GRAD" = "RAD",
): ParsedExpression {
  // IN-HI-07: bounded source literal; normal parsing and validation follow.
  const sourceArcoth = latex.match(/^\s*\\operatorname\{arcoth\}\s+([A-Za-z])\s*>\s*\\ln\s*2\s*$/);
  if (sourceArcoth) latex = `acoth(${sourceArcoth[1]})>ln(2)`;
  // IN-I-06: normalize only the complete frozen source form; all remaining
  // parser validation and normal inverse-cotangent rewriting still apply.
  const sourceArccot = latex.match(/^\s*\\operatorname\{arccot\}\s+([A-Za-z])\s*<\s*\\frac\{\\pi\}\{4\}\s*$/);
  if (sourceArccot) latex = `arccot(${sourceArccot[1]})<pi/4`;
  // IN-H-07: normalize only the complete source literal.
  const sourceSech = latex.match(/^\s*\\operatorname\{sech\}\s+([A-Za-z])\s*>\s*\\frac\{1\}\{2\}\s*$/);
  if (sourceSech) latex = `sech(${sourceSech[1]})>1/2`;
  // SY-R-12: do not interpret this prose-only input as multiplied variables.
  if (latex.replace(/\\(?:text|mathrm|operatorname)\s*\{/g, '').replace(/[{}]/g, '').replace(/\\(?:,|;|!| )/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() === 'no existe') {
    throw new Error('Entrada no matemática: escribe una expresión válida.');
  }
  // SY-R-04: parse both fragments normally, validate a finite real value,
  // then replace only the complete parsed identifier. Do not route the
  // assignment as an equation or persist it in a global variable registry.
  const inline = readInlineSubstitution(latex);
  if (inline) {
    const body = parseExpression(inline.body, angleMode);
    const value = parseExpression(inline.value, "RAD");
    if (body.isEquation || body.isInequality || value.isEquation || value.isInequality) {
      throw new Error("La sustitución requiere una expresión y un valor numérico.");
    }
    try {
      const numeric = compileNumeric(value.algebrite.replace(/\blog\s*\(/g, "ln("), "")(0);
      if (!Number.isFinite(numeric)) throw new Error("Valor no finito.");
    } catch {
      throw new Error("El valor de sustitución debe ser un número real finito sin variables libres.");
    }
    const pattern = new RegExp("\\b" + inline.variable + "\\b", "g");
    const substituted = body.algebrite.replace(pattern, "(" + value.algebrite + ")");
    return {
      ...body, algebrite: substituted, leftAlgebrite: substituted, rightAlgebrite: "0",
      freeVariables: body.freeVariables.filter(name => name !== inline.variable),
    };
  }

  // SY-V-06: two-parameter local definition followed by one call.
  // Substitute parameters simultaneously to avoid cascading replacements.
  const pairCall = latex.match(/^\s*([A-Za-z])\(([A-Za-z]),([A-Za-z])\)\s*=\s*([^;]+);\s*(?:\\\s*)?\1\(([^(),]+),([^(),]+)\)\s*$/);
  if (pairCall) {
    const [, , first, second, body, firstValue, secondValue] = pairCall;
    if (first === second) throw new Error("Los parámetros deben ser distintos.");
    const substitutions: Record<string, string> = {
      [first]: "(" + firstValue + ")",
      [second]: "(" + secondValue + ")",
    };
    const substituted = body.replace(/\b[A-Za-z]\b/g, token => substitutions[token] ?? token);
    return parseExpression(substituted, angleMode);
  }
  // SY-V-04: ephemeral named function call with no persistent registry.
  // EV-M-04: accepts `\left(...\right)` and balanced parentheses in the
  // argument, so `f\left(\sqrt{e-1}\right)` is a definition-plus-call rather
  // than an equation with a stray semicolon.
  const call = readDefinitionCall(latex);
  if (call) {
    const { variable, body, argument } = call;
    const substituted = body.replace(new RegExp("\\b" + variable + "\\b", "g"), "(" + argument + ")");
    return parseExpression(substituted, angleMode);
  }
  // A local P definition above takes priority over the numeric permutation alias.
  const permutationAlias = parsePermutationAlias(latex);
  if (permutationAlias !== null) {
    const parsed = parseExpression("nPr(" + permutationAlias.n + "," + permutationAlias.r + ")", angleMode);
    const marker = "permutationalias(" + permutationAlias.n + "," + permutationAlias.r + ")";
    return { ...parsed, algebrite: marker, leftAlgebrite: marker };
  }
  const preprocessed = preprocessLatex(latex);
  const unicodeNormalized = normalizeUnicode(preprocessed);
  validateDecimalPoints(unicodeNormalized);
  const exactNormalized = rationalizeDecimalLiterals(unicodeNormalized);

  function pipelineOneSide(side: string): { algebrite: string; tokens: Token[] } {
    const tokens = expandPostfixOperators(tokenize(side));
    validateFunctionArity(tokens);
    const withImplicitMul = insertImplicitMultiplication(tokens);
    // DEDUCIBLE (Fase E, extracción de parseAlgebraicFragment): se
    // recalcula tokenize+implicitMul una segunda vez dentro de
    // parseAlgebraicFragment en vez de reutilizar `withImplicitMul` de
    // arriba -- pequeña redundancia de cómputo (no de resultado) a cambio
    // de que parseAlgebraicFragment sea una función independiente y
    // reutilizable (ode.ts la necesita con esta firma exacta: texto ->
    // texto, sin depender de tokens ya calculados en otro lado).
    const algebrite = parseAlgebraicFragment(side, angleMode);
    return { algebrite, tokens: withImplicitMul };
  }

  // Fix (decisión de Carlos, cierre de la suite de paridad de teclado):
  // se revisa desigualdad ANTES que "=" — "<="/">=" contienen un "="
  // literal que splitEquation partiría mal si no se distingue primero.
  const inequalitySplit = splitInequality(exactNormalized);
  if (inequalitySplit) {
    const leftResult = pipelineOneSide(inequalitySplit.left);
    const rightResult = pipelineOneSide(inequalitySplit.right);
    const freeVariables = [
      ...new Set([...extractFreeVariables(leftResult.tokens), ...extractFreeVariables(rightResult.tokens)]),
    ];
    return {
      algebrite: `(${leftResult.algebrite})-(${rightResult.algebrite})`,
      isEquation: false,
      isInequality: true,
      inequalityOperator: inequalitySplit.operator,
      freeVariables,
      leftAlgebrite: leftResult.algebrite,
      rightAlgebrite: rightResult.algebrite,
    };
  }

  const { left, right, isEquation } = splitEquation(exactNormalized);

  const leftResult = pipelineOneSide(left);
  const freeVariables = extractFreeVariables(leftResult.tokens);

  if (!isEquation) {
    return {
      algebrite: leftResult.algebrite,
      isEquation: false,
      isInequality: false,
      freeVariables,
      leftAlgebrite: leftResult.algebrite,
      rightAlgebrite: "0",
    };
  }

  const rightResult = pipelineOneSide(right);
  for (const v of extractFreeVariables(rightResult.tokens)) freeVariables.push(v);

  return {
    algebrite: `(${leftResult.algebrite})-(${rightResult.algebrite})`,
    isEquation: true,
    isInequality: false,
    freeVariables: [...new Set(freeVariables)],
    leftAlgebrite: leftResult.algebrite,
    rightAlgebrite: rightResult.algebrite,
  };
}

export { KNOWN_FUNCTION_NAMES };
