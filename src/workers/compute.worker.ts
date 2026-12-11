/// <reference lib="webworker" />

// Todo cálculo simbólico corre en este worker (spec v10 §3, §12) para no
// congelar el hilo principal en dispositivos móviles de gama baja.
// Módulo 1: "evaluate" (Modo 1). Módulo 3: "solveAlgebra" (Modo 2 - Álgebra).
// Los demás tipos de operación se añaden en módulos posteriores.

import { constantDeterminant } from "../engine/constantDeterminant";
import { symbolicDeterminant } from "../engine/symbolicDeterminant";
import { symbolicAdjugate, symbolicCofactor, symbolicInverse } from "../engine/symbolicMatrix";
import { evaluate, toLatex, toDecimalApprox, ErrorCode as ClientErrorCode } from "../engine/algebriteClient";
import { realAbsolutePiecewise } from "../engine/absPiecewise";
import { toFractionResult, fractionToLatex } from "../engine/fractions";
import { reciprocalPoleLimit, reciprocalLimitAtInfinity } from "../engine/reciprocalLimit";
import { compileNumeric, numericLimit, numericLimitAtInfinity } from "../engine/numericFallback";
import { degreePresentation } from "../engine/degreePresentation";
import { tryStatFunction, splitTopLevelArgs } from "../engine/statFunctions";
import { tryComplexFunction, parseComplex } from "../engine/complexFunctions";
import { residueAtRational, singularitiesOfRational } from "../engine/complexAnalysis";
import { tryPlusMinus } from "../engine/plusMinus";
import { trySymbolicBinomialPair } from "../engine/binomial";
import { tryPermutationAlias } from "../engine/permutationAlias";
import { tryFiniteProduct } from "../engine/product";
import { tryStableRealScalar } from "../engine/stableRealScalar";
import { validateFiniteSumRange, trySymbolicIdentitySum } from "../engine/sum";
import { infiniteSeries } from "../engine/infiniteSeries";
import { tryCbrtSign } from "../engine/cbrtSign";
import { solveLinearInequalitySystem } from "../engine/stepEngine/linearInequalitySystem";
import type { InequalityOperator } from "../engine/parsing/inequalitySplit";
import { solveInequality, solveBoundedInequality } from "../engine/inequality";
import { intersectLinearInequalities, type LinearConstraint } from "../engine/linearInequalityIntersection";
import { solveAlgebra } from "../engine/stepEngine/algebra";
import { parseCalculusOperator } from "../engine/stepEngine/calculusOperators";
import { realLimitKey } from "../engine/realExpressionKey";
import { specialRealPrimitive } from "../engine/stepEngine/specialRealPrimitive";
import {
  calcDerivative,
  calcLimit,
  calcIndefiniteIntegral,
  calcDefiniteIntegral,
} from "../engine/stepEngine/calculus";
import { solveLinearSystem } from "../engine/stepEngine/linearSystem";
import { tryQuadraticSystem } from "../engine/stepEngine/quadraticSystem";
import { solveMixedRealSystem, solveMixedRealInterval } from "../engine/stepEngine/mixedRealEquation";
import {
  toFractionMatrix,
  addMatrices,
  subtractMatrices,
  multiplyMatrices,
  transposeMatrix,
  determinant,
  invertMatrix,
  cofactorMatrix,
  adjugateMatrix,
  solveMatrixEquation,
  powerMatrix,
  type Matrix,
  ref,
  rref,
  kroneckerProduct,
  dotProduct,
  crossProduct,
  vectorNorm,
  trace,
  rank,
  luDecomposition,
  gramSchmidt,
  parametricValueToLatex,
} from "../engine/matrixOps";
import { analyzeGraph, analyzeGraphPolar, analyzeGraphParametric, analyzeGraphSurface3D } from "../engine/stepEngine/graphing";
import { computeEigenvalues } from "../engine/eigenOps";
import { evaluateMatrixExpression, matrixExpressionValueToLatex } from "../engine/matrixExpression";
import { solveODE } from "../engine/stepEngine/ode";
import { ErrorCode, makeRequestId, type MathResult, type AppError, type ResultConfidence } from "../types";
import { extractDomainConditions, mergeDomainConditions, withRealDomainSummary } from "../engine/domainConditions";
import { conventionDeclarations, realOddRootValue } from "../engine/conventionNotes";

export type ComputeRequest =
  | { type: "evaluate"; requestId: string; expressionAlgebrite: string; degreeSource?: string }
  | {
      type: "solveAlgebra";
      requestId: string;
      leftAlgebrite: string;
      rightAlgebrite: string;
      variable: string;
    }
  | { type:"intervalInequality";requestId:string;diffAlgebrite:string;operator:"<"|">"|"<="|">=";variable:string;interval:import("../engine/parsing/constrainedEquationIntent").IntervalEquationIntent }
  | { type: "intervalEquation"; requestId: string; leftAlgebrite:string; rightAlgebrite:string; variable:string; interval:import("../engine/parsing/constrainedEquationIntent").IntervalEquationIntent }
  | {
      type: "constrainedEquation";
      requestId: string;
      leftAlgebrite: string;
      rightAlgebrite: string;
      variable: string;
      operator: "<" | "<=" | ">" | ">=";
      bound: number;
    }
  | {
      type: "derivative";
      requestId: string;
      expressionAlgebrite: string;
      variable: string;
      order: number;
      realPoint?: string;
    }
  | {
      type: "limit";
      requestId: string;
      expressionAlgebrite: string;
      variable: string;
      pointAlgebrite: string;
      pointNumeric: number;
      direction?: "both" | "left" | "right";
    }
  | { type: "indefiniteIntegral"; requestId: string; expressionAlgebrite: string; variable: string }
  | {
      type: "definiteIntegral";
      requestId: string;
      expressionAlgebrite: string;
      variable: string;
      lower: number;
      upper: number;
    }
  | { type: "inequalityIntersection"; requestId: string; inequalities: LinearConstraint[]; variable: string }
  | { type: "solveSystem"; requestId: string; equationsAlgebrite: string[]; variables: string[] }
  | { type: "linearSystem"; requestId: string; equationsAlgebrite: string[]; variables: string[] }
  | {
      type: "matrixOp";
      requestId: string;
      op: "scale" | "literal" | "add" | "subtract" | "multiply" | "transpose" | "determinant" | "inverse" | "adjugate" | "cofactor" | "solveEquation" | "power" | "ref" | "rref" | "kron" | "dot" | "cross" | "norm" | "eigen" | "trace" | "rank" | "lu" | "gramSchmidt";
      a: (string | number)[][];
      b?: (string | number)[][];
      exponent?: number;
      scalar?: string;
      /** true: X·A = B; false: A·X = B. Solo se usa con solveEquation. */
      xOnLeft?: boolean;
    }
  | {
      type: "matrixExpression";
      requestId: string;
      expression: string;
      matrices: Record<"A" | "B" | "C" | "D" | "E" | "F", (string | number)[][]>;
    }
  | { type: "graph"; requestId: string; expressionAlgebrite: string; variable: string; view: [number, number] }
  | {
      // Módulo I0 (spec_graficacion_matrices_estadistica_unidades.md,
      // Fase I): gráfica polar r=f(θ) — mensaje separado de "graph" en
      // vez de un campo "kind" opcional ahí, porque el payload es
      // distinto (thetaRange, no view en x) y esto mantiene el
      // discriminated union exhaustivo y explícito.
      type: "graphPolar";
      requestId: string;
      expressionAlgebrite: string;
      variable: string;
      thetaRange: [number, number];
    }
  | {
      // Módulo J1 (spec_graficacion_matrices_estadistica_unidades.md,
      // sección 3.2): paramétrico 2D — mismo criterio que "graphPolar",
      // mensaje propio en vez de sobrecargar "graph".
      type: "graphParametric";
      requestId: string;
      xExpressionAlgebrite: string;
      yExpressionAlgebrite: string;
      parameter: string;
      tRange: [number, number];
    }
  | {
      // Módulo J2 (spec_graficacion_matrices_estadistica_unidades.md,
      // sección 3.2, Opción B): superficie 3D z=f(x,y). Payload
      // completamente distinto a los otros mensajes de graficación (dos
      // variables, dos rangos, sin "samples" planos sino una grilla) —
      // mismo criterio de mensaje propio.
      type: "graphSurface3D";
      requestId: string;
      expressionAlgebrite: string;
      varX: string;
      varY: string;
      xRange: [number, number];
      yRange: [number, number];
    }
  | {
      type: "solveInequality";
      requestId: string;
      diffAlgebrite: string;
      operator: "<" | ">" | "<=" | ">=";
      variable: string;
    }
  | {
      type: "solveChainedInequality";
      requestId: string;
      first: { diffAlgebrite: string; operator: "<" | ">" | "<=" | ">=" };
      second: { diffAlgebrite: string; operator: "<" | ">" | "<=" | ">=" };
      variable: string;
    }
  | {
      // Corrección post-auditoría (Módulo C, spec_motor_matematico_pendiente.md
      // §4): faltaba el mensaje de worker que conecta el motor ya construido
      // (solveLinearInequalitySystem) con la UI — el motor existía pero nada
      // lo llamaba. Mismo formato de payload que "solveInequality" pero en
      // plural, uno por renglón del sistema.
      type: "linearInequalitySystem";
      requestId: string;
      inequalities: { diffAlgebrite: string; operator: InequalityOperator }[];
      variables: string[];
    }
  | {
      // Fase E (spec_edo_complejos_tooltips.md §2, Módulo E2): la EDO
      // llega YA normalizada (preprocessLatex, ver BasicScientificMode.tsx)
      // pero SIN pasar por parseExpression()/splitEquation -- ese pipeline
      // trataría "y'=2x" como una ecuación de álgebra normal a despejar
      // (splitEquation corta en el primer "=" sin saber que hay una
      // derivada involucrada) y fallaría de forma confusa en tokenize()
      // (la prima "'" no es un token reconocido ahí). Por eso este
      // mensaje lleva el texto crudo (post-preprocessLatex), no
      // left/rightAlgebrite como "solveAlgebra".
      type: "ode";
      requestId: string;
      expression: string;
    }
  | {
      // Fase F (spec_edo_complejos_tooltips.md §3.4, Módulo F3): botón
      // "Graficar" -- evalúa la expresión a un número complejo concreto
      // (re/im) para que la UI la pase al puente de navegación
      // (useArgandBridgeStore.ts) hacia GraphingMode. Reutiliza
      // evaluate()+parseComplex() (mismo motor que tryComplexFunction).
      type: "argandPoint";
      requestId: string;
      expressionAlgebrite: string;
    }
  | { type: "complexResidue"; requestId: string; expressionAlgebrite: string; pointAlgebrite: string }
  | { type: "complexSingularities"; requestId: string; expressionAlgebrite: string };

self.onmessage = (event: MessageEvent<ComputeRequest>) => {
  const msg = event.data;
  const result = handle(msg);
  (self as unknown as Worker).postMessage(result);
};

function handle(msg: ComputeRequest): MathResult {
  switch (msg.type) {
    case "evaluate": {
      const result = handleEvaluate(msg.expressionAlgebrite,msg.requestId);
      const display = result.success && msg.degreeSource
        ? degreePresentation(msg.degreeSource,msg.expressionAlgebrite,true) : undefined;
      return display ? {...result,degreeDisplay:display} : result;
    }
    case "solveAlgebra":
      return handleSolveAlgebra(msg.leftAlgebrite, msg.rightAlgebrite, msg.variable, msg.requestId);
    case "intervalInequality": {
      try {
        const r=solveBoundedInequality(msg.diffAlgebrite,msg.operator,msg.variable,msg.interval);
        if(!r)return errorResult(ClientErrorCode.UNSUPPORTED_OPERATION,"Inecuación acotada fuera del alcance soportado.",msg.requestId);
        return {success:true,resultLatex:"\\text{"+r.resultText+"}",steps:r.steps,hasDetailedSteps:true,confidence:"SYMBOLIC",requestId:msg.requestId};
      }catch(err){const e=err as AppError;return errorResult(e.code??ClientErrorCode.UNSUPPORTED_OPERATION,e.message??String(err),msg.requestId);}
    }
    case "intervalEquation": {
      try {
        const result=solveMixedRealInterval(msg.leftAlgebrite,msg.rightAlgebrite,msg.variable,msg.interval);
        if(result===null)return errorResult(ClientErrorCode.UNSUPPORTED_OPERATION,"Ecuación de intervalo fuera del alcance exacto soportado.",msg.requestId);
        return {success:true,resultLatex:result.solutionsAlgebrite.length?
          result.solutionsAlgebrite.map(root=>msg.variable+"="+toLatex(root)).join(",\\quad "):"\\varnothing",
          steps:result.steps,hasDetailedSteps:true,confidence:"SYMBOLIC",requestId:msg.requestId};
      }catch(err){
        const appErr=err as AppError;
        return errorResult(appErr.code??ClientErrorCode.UNSUPPORTED_OPERATION,appErr.message??String(err),msg.requestId);
      }
    }
    case "constrainedEquation":
      return handleConstrainedEquation(
        msg.leftAlgebrite,
        msg.rightAlgebrite,
        msg.variable,
        msg.operator,
        msg.bound,
        msg.requestId,
      );
    case "derivative":
      return runCalculus(msg.requestId, msg.expressionAlgebrite, () => calcDerivative(msg.expressionAlgebrite, msg.variable, msg.order, msg.realPoint));
    case "limit":
      return runCalculus(msg.requestId, msg.expressionAlgebrite, () =>
        calcLimit(msg.expressionAlgebrite, msg.variable, msg.pointAlgebrite, msg.pointNumeric, msg.direction),
      );
    case "indefiniteIntegral":
      return runCalculus(msg.requestId, msg.expressionAlgebrite, () => calcIndefiniteIntegral(msg.expressionAlgebrite, msg.variable));
    case "definiteIntegral":
      return runCalculus(msg.requestId, msg.expressionAlgebrite, () =>
        calcDefiniteIntegral(msg.expressionAlgebrite, msg.variable, msg.lower, msg.upper),
      );
    case "inequalityIntersection":
      try {
        return {
          success: true, resultLatex: intersectLinearInequalities(msg.inequalities, msg.variable),
          resultViewLabel: "Intersección real", steps: [], hasDetailedSteps: false,
          confidence: "SYMBOLIC", requestId: msg.requestId,
        };
      } catch (err) {
        const appErr = err as AppError;
        return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), msg.requestId);
      }
    case "solveSystem":
      return handlePolynomialSystem(msg.equationsAlgebrite, msg.variables, msg.requestId);
    case "linearSystem":
      return handleLinearSystem(msg.equationsAlgebrite, msg.variables, msg.requestId);
    case "matrixOp":
      return handleMatrixOp(msg, msg.requestId);
    case "matrixExpression":
      return handleMatrixExpression(msg.expression, msg.matrices, msg.requestId);
    case "graph":
      return handleGraph(msg.expressionAlgebrite, msg.variable, msg.view, msg.requestId);
    case "graphPolar":
      return handleGraphPolar(msg.expressionAlgebrite, msg.variable, msg.thetaRange, msg.requestId);
    case "graphParametric":
      return handleGraphParametric(
        msg.xExpressionAlgebrite,
        msg.yExpressionAlgebrite,
        msg.parameter,
        msg.tRange,
        msg.requestId,
      );
    case "graphSurface3D":
      return handleGraphSurface3D(
        msg.expressionAlgebrite,
        msg.varX,
        msg.varY,
        msg.xRange,
        msg.yRange,
        msg.requestId,
      );
    case "solveInequality":
      return handleSolveInequality(msg.diffAlgebrite, msg.operator, msg.variable, msg.requestId);
    case "solveChainedInequality":
      return handleSolveChainedInequality(msg.first, msg.second, msg.variable, msg.requestId);
    case "linearInequalitySystem":
      return handleLinearInequalitySystem(msg.inequalities, msg.variables, msg.requestId);
    case "ode":
      return runCalculus(msg.requestId, msg.expression, () => solveODE(msg.expression));
    case "argandPoint":
      return handleArgandPoint(msg.expressionAlgebrite, msg.requestId);
    case "complexResidue":
      return handleComplexResidue(msg.expressionAlgebrite, msg.pointAlgebrite, msg.requestId);
    case "complexSingularities":
      return handleComplexSingularities(msg.expressionAlgebrite, msg.requestId);
    default: {
      const unknownMsg = msg as { requestId?: string };
      return errorResult(
        ErrorCode.UNSUPPORTED_OPERATION,
        "Tipo de operación desconocido.",
        unknownMsg.requestId ?? makeRequestId(),
      );
    }
  }
}

function handleComplexResidue(
  expressionAlgebrite: string,
  pointAlgebrite: string,
  requestId: string,
): MathResult {
  try {
    const raw = residueAtRational(expressionAlgebrite, pointAlgebrite);
    const isNumeric = /^-?\d+(\.\d+)?$/.test(raw) || /^-?\d+\/\d+$/.test(raw);
    return {
      success: true,
      resultLatex: toLatex(raw),
      fraction: isNumeric ? toFractionResult(raw) : undefined,
      steps: [],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      domainConditions: extractDomainConditions(expressionAlgebrite),
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleComplexSingularities(expressionAlgebrite: string, requestId: string): MathResult {
  try {
    const points = singularitiesOfRational(expressionAlgebrite);
    const resultLatex = points.length === 0
      ? "\\varnothing"
      : `\\{${points.map((point) => toLatex(point)).join(",\\ ")}\\}`;
    return {
      success: true,
      resultLatex,
      steps: [],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}
function handleSolveAlgebra(
  leftAlgebrite: string,
  rightAlgebrite: string,
  variable: string,
  requestId: string,
): MathResult {
  try {
    const { steps, solutionsAlgebrite, truth, positiveDomainIdentity, nonunitPositiveDomainIdentity, approximate } = solveAlgebra(leftAlgebrite, rightAlgebrite, variable);
    if (truth) {
      return {
        success: true,
        resultLatex: nonunitPositiveDomainIdentity ? `${variable}\\in(0,1)\\cup(1,\\infty)` : positiveDomainIdentity ? `${variable}\\in(0,\\infty)` : truth === "identity" ? "\\text{Verdadero para todos los valores}" : "\\text{Falso: no hay solución}",
        steps,
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      };
    }
    const allNumeric = solutionsAlgebrite.every(
      (s) => /^-?\d+(\.\d+)?$/.test(s) || /^-?\d+\/\d+$/.test(s),
    );
    // Fase E: mismo fix de handleEvaluate — cada solución se convierte a
    // LaTeX real antes de unirlas, en vez de concatenar sintaxis nativa
    // de Algebrite con un "=" de por medio.
    const resultLatex = solutionsAlgebrite.map((s) => `${variable}${approximate ? " \\approx " : " = "}${toLatex(s)}`).join(",\\ ");
    return {
      success: true,
      resultLatex,
      fraction: !approximate && allNumeric && solutionsAlgebrite.length === 1 ? toFractionResult(solutionsAlgebrite[0]) : undefined,
      steps,
      hasDetailedSteps: false, // ver stepEngine/algebra.ts: pasos de alto nivel, no aislamiento término a término
      confidence: approximate ? "NUMERIC_FALLBACK" : "SYMBOLIC",
      domainConditions: mergeDomainConditions(
        extractDomainConditions(leftAlgebrite),
        extractDomainConditions(rightAlgebrite),
      ),
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

function handleConstrainedEquation(
  leftAlgebrite: string,
  rightAlgebrite: string,
  variable: string,
  operator: "<" | "<=" | ">" | ">=",
  bound: number,
  requestId: string,
): MathResult {
  try {
    const { steps, solutionsAlgebrite, truth, positiveDomainIdentity, nonunitPositiveDomainIdentity, approximate } = solveAlgebra(leftAlgebrite, rightAlgebrite, variable);
    if (truth) {
      return {
        success: true,
        resultLatex: nonunitPositiveDomainIdentity ? `${variable}>0,\\quad ${variable}\\ne1,\\quad ${variable}${operator === "<=" ? "\\le" : operator === ">=" ? "\\ge" : operator}${bound}` : positiveDomainIdentity ? `${variable}>0,\\quad ${variable}${operator === "<=" ? "\\le" : operator === ">=" ? "\\ge" : operator}${bound}` : truth === "identity" ? "\\text{Verdadero para todos los valores}" : "\\text{Falso: no hay solución}",
        steps,
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      };
    }

    const satisfies = (value: number) =>
      operator === ">" ? value > bound :
      operator === ">=" ? value >= bound :
      operator === "<" ? value < bound :
      value <= bound;

    const filtered = solutionsAlgebrite.filter((solution) => {
      const numeric = Number(solution);
      return Number.isFinite(numeric) && satisfies(numeric);
    });

    return {
      success: true,
      resultLatex: filtered.length
        ? filtered.map((s) => `${variable}${approximate ? " \\approx " : " = "}${toLatex(s)}`).join(",\\ ")
        : "\\text{Sin solución bajo la restricción}",
      steps,
      hasDetailedSteps: false,
      confidence: approximate ? "NUMERIC_FALLBACK" : "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

/**
 * Fix (decisión de Carlos, cierre de la suite de paridad de teclado):
 * solver básico de desigualdades — ver engine/inequality.ts para el
 * análisis de signos por intervalos. El resultado es texto plano (ej.
 * "x < 3" o "-2 < x < 2"), no una expresión Algebrite, así que se
 * muestra directamente sin pasar por toLatex()/toFractionResult() (que
 * esperan sintaxis de Algebrite, no una descripción de intervalo).
 */

function handleSolveChainedInequality(
  first: { diffAlgebrite: string; operator: "<" | ">" | "<=" | ">=" },
  second: { diffAlgebrite: string; operator: "<" | ">" | "<=" | ">=" },
  variable: string,
  requestId: string,
): MathResult {
  try {
    const a = solveInequality(first.diffAlgebrite, first.operator, variable);
    const b = solveInequality(second.diffAlgebrite, second.operator, variable);

    const parseBound = (text: string) => {
      const m = new RegExp(`^${variable}\\s*(<=|<|>=|>)\\s*(-?\\d+(?:\\.\\d+)?)$`).exec(text.trim());
      return m ? { op: m[1], value: m[2] } : null;
    };

    const ba = parseBound(a.resultText);
    const bb = parseBound(b.resultText);
    let resultText = `${a.resultText} y ${b.resultText}`;

    if (ba && bb) {
      const bounds = [ba, bb];
      const lower = bounds.find((x) => x.op === ">" || x.op === ">=");
      const upper = bounds.find((x) => x.op === "<" || x.op === "<=");
      if (lower && upper) {
        const lop = lower.op === ">" ? "<" : "<=";
        const uop = upper.op === "<" ? "<" : "<=";
        const low = Number(lower.value);
        const high = Number(upper.value);
        if (low > high || (low === high && (lop === "<" || uop === "<"))) {
          resultText = "No tiene solución real.";
        } else if (low === high) {
          resultText = `${variable} = ${lower.value}`;
        } else {
          resultText = `${lower.value} ${lop} ${variable} ${uop} ${upper.value}`;
        }
      }
    }

    return {
      success: true,
      resultLatex: `\\text{${resultText}}`,
      steps: [...a.steps, ...b.steps],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleSolveInequality(
  diffAlgebrite: string,
  operator: "<" | ">" | "<=" | ">=",
  variable: string,
  requestId: string,
): MathResult {
  try {
    const { resultText, steps } = solveInequality(diffAlgebrite, operator, variable);
    return {
      success: true,
      resultLatex: `\\text{${resultText}}`,
      steps,
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

/**
 * Fase 3: Algebrite nunca evalúa asinh/acosh/atanh/sign a un número —
 * confirmado probando el paquete real, no solo con evaluate() (que ya
 * reintenta con float()) sino incluso llamándolo directo. Si el resultado
 * de evaluate() todavía contiene alguna de estas, se recurre al
 * evaluador numérico propio (engine/numericFallback.ts) como último
 * recurso antes de rendirse.
 */
const ALGEBRITE_UNSUPPORTED_NUMERIC = /\b(asinh|acosh|atanh|sign)\(/;

/**
 * Fase 10 (decisión: resolver Lim inline en Básica/Científica/Álgebra):
 * limit() de Algebrite frecuentemente devuelve la llamada tal cual, sin
 * evaluar (confirmado probando el paquete real — mismo comportamiento que
 * ya maneja symbolicLimit()/calcLimit() en el modo Cálculo). Cuando eso
 * pasa aquí, se recurre al mismo fallback numérico que usa Cálculo
 * (compileNumeric + numericLimit), reconstruyendo cuerpo/variable/punto a
 * partir de la propia llamada sin evaluar.
 */
function tryLimitFallback(raw: string): { value: string; confidence: ResultConfidence } | null {
  const match = raw.match(/^limit\((.*)\)$/s);
  if (!match) return null;
  const args = splitTopLevelArgs(match[1]);
  if (args.length !== 3 && args.length !== 4) return null;
  const [body, variable, pointExpr, directionArg] = args;
  try {
    const direction = directionArg === "1" ? "right" : directionArg === "-1" ? "left" : "both";
    const pointRaw = evaluate(pointExpr);
    const exact = reciprocalPoleLimit(body, variable, pointRaw, direction)
      ?? reciprocalLimitAtInfinity(body, variable, pointRaw);
    if (exact !== null) return { value: exact, confidence: "SYMBOLIC" };
    if (pointRaw === "oo" || pointRaw === "-oo") {
      const fn = compileNumeric(body, variable);
      const { value, converged } = numericLimitAtInfinity(fn, pointRaw === "oo" ? 1 : -1);
      return Number.isFinite(value) && converged
        ? { value: String(value), confidence: "NUMERIC_FALLBACK" } : null;
    }
    const pointNumeric = Number(pointRaw);
    if (!Number.isFinite(pointNumeric)) return null;
    const fn = compileNumeric(body, variable);
    const { value, converged } = numericLimit(fn, pointNumeric, direction);
    return Number.isFinite(value) && converged
      ? { value: String(value), confidence: "NUMERIC_FALLBACK" } : null;
  } catch {
    return null;
  }
}

/**
 * Fase 2 externa (integral con límites, inline): "defintegral(cuerpo,a,b[,var])"
 * es un marcador propio (nunca nativo de Algebrite) producido solo por
 * normalize.ts. Se resuelve en DOS llamadas separadas — antiderivada
 * primero, sustituir después — porque envolver integral() sin evaluar
 * dentro de subst() en una sola llamada hace que Algebrite sustituya
 * ANTES de integrar (confirmado con el paquete real: falla con
 * "Stop: integral: sorry, could not find a solution" en casos con
 * límites simbólicos como pi). Mismo motivo por el que
 * calcDefiniteIntegral (stepEngine/calculus.ts) ya lo hacía en dos pasos.
 */
function tryDefiniteIntegral(expr: string, requestId: string): MathResult | null {
  const call = parseCalculusOperator(expr);
  if (call?.name !== "defintegral") return null;
  const [body, lower, upper, variableRaw] = call.args;
  const variable = variableRaw?.trim() || "x";
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(variable)) {
    throw { code: ErrorCode.PARSE_ERROR, message: "Variable de integración inválida." } as AppError;
  }
  if ([lower, upper].some((bound) => {
    const key = realLimitKey(bound);
    return key === "oo" || key === "neg(oo)";
  })) {
    // The complete operator supplies both bounds to the shared calculus route.
    return runCalculus(requestId, body, () => calcDefiniteIntegral(expr, variable, 0, 0));
  }
  const antiderivative = evaluate(`integral((${body}),${variable})`);
  if (/^integral\(/.test(antiderivative)) {
    throw { code: ErrorCode.UNSUPPORTED_OPERATION, message: "Algebrite no pudo resolver esta integral simbólicamente." } as AppError;
  }
  const raw = evaluate(`float(subst(${upper},${variable},${antiderivative}))-float(subst(${lower},${variable},${antiderivative}))`);
  // Igual que float() en general (ver hallazgo arriba), el resultado
  // puede traer "..." literal de Algebrite indicando precisión truncada
  // (ej. "2.666667...") — no es válido reinyectarlo en otra llamada a
  // Algebrite (toLatex/toFractionResult lo intentan y da "NaN...").
  const value = raw.replace(/\.\.\.$/, "");
  return {
    success: true,
    resultLatex: toLatex(value),
    fraction: toFractionResult(value),
    steps: [],
    hasDetailedSteps: false,
    confidence: "NUMERIC_FALLBACK",
    requestId,
  };
}

function tryNumericFallback(expr: string): string | null {
  try {
    // Expresión puramente numérica (sin variable libre real que resolver
    // aquí) — se compila con un nombre de variable que no debería
    // aparecer en la expresión, y se evalúa en un punto cualquiera.
    const fn = compileNumeric(expr, "__evaluate_no_var__");
    const value = fn(0);
    return Number.isFinite(value) ? String(value) : null;
  } catch {
    return null;
  }
}

// Algebra114 AS-DOM-01/02: cancel common factors of a univariate polynomial
// quotient (x^2-1)/(x-1) -> x+1. The original domain is kept separately by
// extractDomainConditions(expr), which reads the uncancelled input.
function cancelRationalFunction(expr: string, raw: string): string {
  const names = new Set(expr.match(/[A-Za-z_]\w*/g) ?? []);
  if (names.size !== 1 || !expr.includes("/")) return raw;
  const variable = [...names][0];
  try {
    const rational = evaluate(`rationalize(${raw})`);
    const denominator = evaluate(`denominator(${rational})`);
    if (!new RegExp(`\\b${variable}\\b`).test(denominator)) return raw;
    const numerator = evaluate(`numerator(${rational})`);
    const common = evaluate(`gcd(${numerator},${denominator})`);
    if (!new RegExp(`\\b${variable}\\b`).test(common)) return raw;
    const reduced = evaluate(`(${evaluate(`quotient(${numerator},${common},${variable})`)})/(${evaluate(`quotient(${denominator},${common},${variable})`)})`);
    return evaluate(`numerator(rationalize((${reduced})-(${raw})))`) === "0" ? reduced : raw;
  } catch {
    return raw;
  }
}

// Algebra114 AS-DOM-04: |v|/v equals 1 where v>0 and -1 where v<0 (v != 0).
function absoluteRatioSignSteps(raw: string): MathResult["steps"] {
  const match = /^abs\((.+)\)\/\(?(.+?)\)?$/.exec(raw.replace(/\s+/g, ""));
  if (!match || match[1] !== match[2]) return [];
  const v = match[1];
  return [{
    id: "absolute-ratio-sign",
    latex: `\\begin{cases}1 & ${toLatex(v)}>0\\\\-1 & ${toLatex(v)}<0\\end{cases}`,
    explanation: `Con ${v} ≠ 0: vale 1 si ${v} > 0 y -1 si ${v} < 0.`,
  }];
}

function handleEvaluate(expr: string, requestId: string): MathResult {
  try {
    // The scientific screen submits a complete integral via evaluate.
    // Share the bounded special-primitive recognizer with CalculusMode.
    // Unknown and ordinary integrals keep the established CAS route;
    // never swallow the explicit non-elementary/domain diagnostic.
    const call = parseCalculusOperator(expr);
    if (call?.name === "integral") {
      const special = specialRealPrimitive(call.args[0], call.args[1]);
      if (special !== null) return runCalculus(requestId, expr, () => special);
    }
    const stable=tryStableRealScalar(expr);
    if(stable!==null){
      return {success:true,resultLatex:stable.resultLatex,decimalApprox:stable.decimalApprox,
        confidence:stable.confidence,steps:[{id:"stable-scalar",latex:stable.resultLatex,explanation:stable.reason}],
        hasDetailedSteps:true,requestId};
    }
    // S16 REG-005: un entero literal puede exceder Number.MAX_SAFE_INTEGER.
    // No debe pasar por conversiones numéricas de JS/Fraction.js ni por
    // una aproximación que lo corrompa silenciosamente. Para un literal
    // entero, la forma exacta ya es el propio texto normalizado.
    if (/^-?\d+$/.test(expr)) {
      try {
        const exactInteger = BigInt(expr);
        const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
        if (exactInteger > maxSafe || exactInteger < -maxSafe) {
          return {
            success: true,
            resultLatex: expr,
            fraction: undefined,
            decimalApprox: undefined,
            steps: [],
            hasDetailedSteps: false,
            confidence: "SYMBOLIC",
            requestId,
          };
        }
      } catch {
        // Si BigInt no pudiera interpretar el literal, seguir por la ruta
        // normal para que el parser produzca el error correspondiente.
      }
    }

    // Fase 10: mean/median/mode/stdev/variance/sort/mad/min/max no son
    // nativas de Algebrite (confirmado, ver statFunctions.ts) — se
    // resuelven aparte, antes de intentar el camino normal.
    const statResult = tryStatFunction(expr);
    if (statResult !== null) {
      const isNumericStat = /^-?\d+(\.\d+)?$/.test(statResult);
      return {
        success: true,
        // Fase E: los números planos (mean/median/etc.) ya son LaTeX
        // válido tal cual — pasarlos por toLatex() los trunca a 6 cifras
        // (Algebrite reformatea con su propio float(), con menos
        // precisión que formatNumber() en statFunctions.ts). El único
        // caso que sí lo necesita es "sort" (una lista, ej. "[1,2,3]"),
        // que toLatex() sí convierte a una notación matemática real
        // (bmatrix) en vez del texto plano con corchetes.
        resultLatex: isNumericStat ? statResult : toLatex(statResult),
        fraction: isNumericStat ? toFractionResult(statResult) : undefined,
        steps: [],
        hasDetailedSteps: false,
        confidence: "NUMERIC_FALLBACK",
        requestId,
      };
    }

    // Fase 2 externa: integral con límites (\int_{a}^{b}), reescrita a
    // "defintegral(...)" — se resuelve aparte por el mismo motivo que las
    // funciones de estadística (Algebrite nunca la ve tal cual).
    const definiteIntegralResult = tryDefiniteIntegral(expr, requestId);
    if (definiteIntegralResult !== null) return definiteIntegralResult;

    // AS-CONV (sección L, paridad con Plus): raíz impar EXACTA de constante
    // negativa se resuelve en ℝ antes que la rama principal ℂ de
    // tryComplexFunction — root(-8,3) = -2. Solo cuando existe raíz entera
    // exacta; cualquier otro root(z,n) sigue el flujo normal (ℂ declarado).
    const oddRootReal = realOddRootValue(expr);
    if (oddRootReal !== null) {
      return {
        success: true,
        resultLatex: toLatex(oddRootReal),
        fraction: toFractionResult(oddRootReal),
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        domainConditions: mergeDomainConditions(
          withRealDomainSummary(extractDomainConditions(expr)),
          conventionDeclarations(expr),
        ),
        requestId,
      };
    }

    // P4 (spec v2 §5.1): re/im/arg/conj/topolar — mismo motivo y mismo
    // patrón que las funciones de estadística arriba (no nativas de
    // Algebrite, ver cabecera de complexFunctions.ts sobre por qué se
    // asume eso sin poder confirmarlo en este entorno).
    const complexResult = tryComplexFunction(expr);
    if (complexResult !== null) {
      return {
        success: true,
        resultLatex: toLatex(complexResult),
        fraction: toFractionResult(complexResult),
        steps: [],
        hasDetailedSteps: false,
        confidence: "NUMERIC_FALLBACK",
        // AS-CONV: declaraciones de convención también en rutas fallback.
        domainConditions: mergeDomainConditions(
          withRealDomainSummary(extractDomainConditions(expr)),
          conventionDeclarations(expr),
        ),
        requestId,
      };
    }

    const permutation = tryPermutationAlias(expr);
    if (permutation !== null) {
      return {
        success: true,
        resultLatex: toLatex(permutation.value),
        interpretedLatex: "\\operatorname{nPr}(" + permutation.n + "," + permutation.r + ")",
        resultViewLabel: "Permutaciones",
        fraction: toFractionResult(permutation.value),
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      };
    }

    const symbolicBinomial = trySymbolicBinomialPair(expr);
    if (symbolicBinomial !== null) {
      return {
        success: true,
        resultLatex: toLatex(symbolicBinomial.value),
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        domainConditions: [{
          expressionAlgebrite: symbolicBinomial.variable,
          operator: ">=",
          comparisonAlgebrite: "0",
          variable: symbolicBinomial.variable,
          kind: "domain",
          text: symbolicBinomial.variable + " debe ser un entero no negativo.",
          latex: symbolicBinomial.variable + "\\in\\mathbb{Z}_{\\ge0}",
        }],
        requestId,
      };
    }

    const infinite=infiniteSeries(expr);
    if(infinite!==null){
      const latex=toLatex(infinite.value);
      return {success:true,resultLatex:latex,steps:[{id:"series",latex,explanation:infinite.reason}],
        hasDetailedSteps:true,confidence:"SYMBOLIC",requestId};
    }
    const symbolicSum = trySymbolicIdentitySum(expr);
    if (symbolicSum !== null) {
      return {
        success: true,
        resultLatex: toLatex(symbolicSum.value),
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        domainConditions: [{
          expressionAlgebrite: symbolicSum.bound,
          operator: ">=",
          comparisonAlgebrite: "0",
          variable: symbolicSum.bound,
          kind: "domain",
          text: symbolicSum.bound + " debe ser un entero no negativo.",
          latex: symbolicSum.bound + "\\in\\mathbb{Z}_{\\ge0}",
        }],
        requestId,
      };
    }

    validateFiniteSumRange(expr);

    const productResult = tryFiniteProduct(expr);
    if (productResult !== null) {
      return {
        success: true,
        resultLatex: toLatex(productResult),
        fraction: toFractionResult(productResult),
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      };
    }

    // Fix (decisión de Carlos, cierre de la suite de paridad de teclado):
    // ±(expr) — mismo patrón que arriba, Algebrite no conoce "pm". Da las
    // dos ramas como lista de Algebrite (mismo formato que "sort"), que
    // toLatex() ya sabe convertir a una notación matemática real.
    //
    // BUG real encontrado verificando con navegador real (no solo con
    // vitest — el "Invalid argument" solo aparecía en el flujo completo
    // de la app, no llamando a las funciones sueltas): a diferencia de
    // "sort" (arriba, líneas 315-316), acá se llamaba a
    // toFractionResult() incondicionalmente. toFractionResult() envuelve
    // Fraction.js, que espera un número/fracción plano, NO una lista tipo
    // "[5,-5]" — Fraction.js tira "Invalid argument" y quedaba envuelto
    // como PARSE_ERROR genérico. ±() siempre da una lista de 2 elementos
    // (nunca un solo número), así que la pestaña de fracción no aplica
    // — se omite directamente, igual que hace "sort".
    const plusMinusResult = tryPlusMinus(expr);
    if (plusMinusResult !== null) {
      return {
        success: true,
        resultLatex: toLatex(plusMinusResult),
        fraction: undefined,
        steps: [],
        hasDetailedSteps: false,
        confidence: "NUMERIC_FALLBACK",
        requestId,
      };
    }

    // Fix (suite de regresión v1.1, E107/E109-E111): cbrt/sign — ver
    // cabecera de engine/cbrtSign.ts.
    const cbrtSignResult = tryCbrtSign(expr);
    if (cbrtSignResult !== null) {
      return {
        success: true,
        resultLatex: toLatex(cbrtSignResult),
        fraction: toFractionResult(cbrtSignResult),
        steps: [],
        hasDetailedSteps: false,
        confidence: "NUMERIC_FALLBACK",
        requestId,
      };
    }

    // Algebrite can approximate exact poles such as tan(pi/2) or
    // sec(pi/2)=1/cos(pi/2) to huge finite values. Treat exact cosine
    // zeros as domain errors instead of presenting a misleading number.
    const poleMatch = expr.match(/^(?:tan\((.*)\)|\(1\/cos\((.*)\)\))$/s);
    if (poleMatch) {
      const arg = poleMatch[1] ?? poleMatch[2];
      const angle = Number(evaluate(`float(${arg})`));
      if (Number.isFinite(angle) && Math.abs(Math.cos(angle)) < 1e-12) {
        throw { code: ErrorCode.DOMAIN_ERROR, message: "La función no está definida en ese punto." } as AppError;
      }
    }

    // SY-S-08: evaluate native numeric hyperbolic calls through the independent
    // parser before Algebrite can turn float(sinh(1)) into a spurious NaN.
    // Symbolic/free-variable inputs and unsupported expressions still use CAS.
    if (/\b(?:sinh|cosh|tanh)\(/.test(expr)) {
      const numeric = tryNumericFallback(expr);
      if (numeric !== null && Number.isFinite(Number(numeric))) {
        return {
          success: true, resultLatex: numeric,
          decimalApprox: numeric, steps: [], hasDetailedSteps: false,
          confidence: "NUMERIC_FALLBACK", requestId,
        };
      }
    }

    const absPiecewise = realAbsolutePiecewise(expr);
    if (absPiecewise !== null) {
      return {
        success: true, resultLatex: absPiecewise.latex, resultViewLabel: "Por tramos en ℝ",
        steps: [], hasDetailedSteps: false, confidence: "SYMBOLIC", requestId,
      };
    }

    let raw = evaluate(expr);
    let confidence: MathResult["confidence"] = "SYMBOLIC";
    if (/^limit\(/.test(raw)) {
      const limitFallback = tryLimitFallback(raw);
      if (limitFallback !== null) {
        raw = limitFallback.value;
        confidence = limitFallback.confidence;
      }
    }
    if (ALGEBRITE_UNSUPPORTED_NUMERIC.test(raw)) {
      const numeric = tryNumericFallback(expr);
      if (numeric !== null) {
        raw = numeric;
        confidence = "NUMERIC_FALLBACK";
      }
    }
    raw = cancelRationalFunction(expr, raw);
    const isNumeric = /^-?\d+(\.\d+)?$/.test(raw) || /^-?\d+\/\d+$/.test(raw);
    const fraction = isNumeric ? toFractionResult(raw) : undefined;

    // Fase E (fix display): "raw" es la sintaxis nativa de Algebrite, no
    // LaTeX — se convierte acá, en el único punto de salida de
    // handleEvaluate, para que HistoryLog/ResultPanel siempre reciban
    // LaTeX válido y puedan renderizarlo con MathLive en vez de mostrarlo
    // como texto plano (bug detectado por comparación visual con
    // ClassCalc — ver algebriteClient.ts para el detalle).
    const resultLatex = toLatex(raw);

    // Si no hay `fraction` (resultado simbólico, ej. sin(pi/4) ->
    // "2^(1/2)/2"), se intenta igual una aproximación decimal vía
    // float() para que la pestaña "dec" de ResultPanel no quede
    // mostrando el mismo string simbólico que "sqrt".
    // SY-N-31: very small exact rationals need a usable scientific decimal
    // approximation as well as the preserved exact fraction. Avoid computing
    // with unsafe integers or replacing the authoritative symbolic result.
    let decimalApprox = !fraction ? (toDecimalApprox(raw) ?? undefined) : undefined;
    if (fraction && /^-?\d+\/\d+$/.test(raw)) {
      const [numerator, denominator] = raw.split("/").map(Number);
      if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator) && denominator !== 0) {
        const numeric = numerator / denominator;
        if (Number.isFinite(numeric) && numeric !== 0 && Math.abs(numeric) < 1e-6) {
          decimalApprox = numeric.toExponential(9);
        }
      }
    }

    return {
      success: true,
      resultLatex,
      fraction,
      decimalApprox,
      steps: absoluteRatioSignSteps(raw),
      hasDetailedSteps: false,
      confidence,
      // AS-CONV (sección L): declaraciones de convención ℝ/ℂ adjuntas al
      // canal contractual de contexto (DomainCondition kind "domain").
      // Nunca alteran el valor del CAS; solo lo acompañan. Ver
      // engine/conventionNotes.ts para la correspondencia con Plus.
      domainConditions: mergeDomainConditions(
        withRealDomainSummary(extractDomainConditions(expr)),
        conventionDeclarations(expr),
      ),
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ErrorCode.PARSE_ERROR,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

function runCalculus(
  requestId: string,
  sourceExpression: string,
  fn: () => { resultLatex: string; steps: MathResult["steps"]; confidence: MathResult["confidence"] },
): MathResult {
  try {
    const { resultLatex, steps, confidence } = fn();
    return {
      success: true,
      resultLatex,
      steps,
      hasDetailedSteps: true,
      confidence,
      domainConditions: extractDomainConditions(sourceExpression),
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

function handlePolynomialSystem(equations: string[], variables: string[], requestId: string): MathResult {
  try {
    const mixed = solveMixedRealSystem(equations, variables);
    if (mixed !== null) {
      return {
        success: true,
        resultLatex: mixed.pairs.length
          ? mixed.pairs.map(pair => variables.map((v,i) => v + (mixed.approximate ? "\\approx " : "=") + toLatex(pair[i])).join(",\\ ")).join("\\quad\\text{o}\\quad ")
          : "\\varnothing",
        resultViewLabel: "Soluciones reales",
        steps: mixed.steps,
        hasDetailedSteps: true,
        confidence: mixed.approximate ? "NUMERIC_FALLBACK" : "SYMBOLIC",
        requestId,
      };
    }
    const roots = tryQuadraticSystem(equations, variables);
    if (roots === null) return handleLinearSystem(equations, variables, requestId);
    return {
      success: true,
      resultLatex: roots.length
        ? roots.map(pair => variables.map((v, i) => v + " = " + toLatex(pair[i])).join(",\\ ")).join("\\quad\\text{o}\\quad ")
        : "\\varnothing",
      interpretedLatex: "\\text{Soluciones reales; sustitución lineal en ecuación cuadrática}",
      resultViewLabel: "Soluciones reales",
      steps: [],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function systemTupleLatex(variables: string[], components: string[]): string {
  return `\\left(${variables.join(",\\ ")}\\right)=\\left(${components.join(",\\ ")}\\right)`;
}

function systemCaseBodyLatex(caseSolution: NonNullable<ReturnType<typeof solveLinearSystem>["cases"]>[number], variables: string[]): string {
  if (caseSolution.kind === "none") return "\\text{sin solución (sistema incompatible)}";
  if (caseSolution.kind === "unique") {
    const components = caseSolution.values
      ? caseSolution.values.map((value) => fractionToLatex(value))
      : (caseSolution.symbolicValues ?? []).map((value) => toLatex(value));
    return systemTupleLatex(variables, components);
  }
  if (caseSolution.parametric) {
    return "\\text{infinitas soluciones } " + systemTupleLatex(
      variables,
      caseSolution.parametric.values.map((value) => parametricValueToLatex(value)),
    );
  }
  return "\\text{infinitas soluciones (sistema compatible indeterminado)}";
}

function handleLinearSystem(equationsAlgebrite: string[], variables: string[], requestId: string): MathResult {
  try {
    const solution = solveLinearSystem(equationsAlgebrite, variables);
    if (solution.cases && solution.cases.length > 0) {
      const resultLatex = solution.cases
        .map((caseSolution) =>
          `\\text{si } ${caseSolution.conditionLatex}:\\ ${systemCaseBodyLatex(caseSolution, variables)}`,
        )
        .join(";\\quad ");
      return {
        success: true,
        resultLatex,
        steps: solution.steps,
        hasDetailedSteps: true,
        confidence: "SYMBOLIC",
        requestId,
      };
    }
    if (solution.kind === "none") {
      return {
        success: true,
        resultLatex: "\\text{Sin solución (sistema incompatible).}",
        steps: solution.steps,
        hasDetailedSteps: true,
        confidence: "SYMBOLIC",
        requestId,
      };
    }
    if (solution.kind === "infinite") {
      const parametric = solution.parametric;
      const resultLatex = parametric
        ? `${systemTupleLatex(
            variables,
            parametric.values.map((value) => parametricValueToLatex(value)),
          )},\\ ${parametric.parameters.map((parameter) => `${parameter}\\in\\mathbb{R}`).join(",\\ ")}`
        : "Infinitas soluciones (sistema compatible indeterminado).";
      return {
        success: true,
        resultLatex,
        steps: solution.steps,
        hasDetailedSteps: true,
        confidence: "SYMBOLIC",
        requestId,
      };
    }
    const values = solution.values!;
    return {
      success: true,
      resultLatex: variables.map((v, i) => `${v} = ${fractionToLatex(values[i])}`).join(",\\ "),
      fraction: values.length === 1 ? toFractionResult(values[0].toFraction()) : undefined,
      steps: solution.steps,
      hasDetailedSteps: true,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

/**
 * Corrección post-auditoría (Módulo C): el motor (solveLinearInequalitySystem)
 * estaba completo y verificado de forma aislada pero nunca se llamaba desde
 * ningún flujo real. Traduce InequalitySystemSolution (tipo nuevo, sin valor
 * escalar — cambio contractual ya declarado en el cierre del Módulo C) a un
 * MathResult que ResultPanel/HistoryLog ya saben renderizar como texto.
 */
function handleLinearInequalitySystem(
  inequalities: { diffAlgebrite: string; operator: InequalityOperator }[],
  variables: string[],
  requestId: string,
): MathResult {
  try {
    const solution = solveLinearInequalitySystem(inequalities, variables);
    if (solution.kind === "empty") {
      return errorResult(
        ErrorCode.UNSUPPORTED_OPERATION,
        "El sistema de inecuaciones no tiene solución (la región factible está vacía).",
        requestId,
      );
    }
    const verticesLatex = solution.vertices?.length
      ? `\\{${solution.vertices.map((p) => `(${p.x},\\ ${p.y})`).join(",\\ ")}\\}`
      : "\\text{sin vértices finitos}";
    const resultLatex =
      solution.kind === "unbounded"
        ? `\\text{Región no acotada.\\ Vértices finitos: } ${verticesLatex}`
        : `\\text{Vértices del polígono factible: } ${verticesLatex}`;
    return {
      success: true,
      resultLatex,
      steps: solution.steps,
      hasDetailedSteps: true,
      confidence: "PARTIAL", // frontera abierta/cerrada no distinguida todavía — ver comentario en linearInequalitySystem.ts
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleMatrixExpression(
  expression: string,
  rawMatrices: Record<"A" | "B" | "C" | "D" | "E" | "F", (string | number)[][]>,
  requestId: string,
): MathResult {
  try {
    const matrices = Object.fromEntries(
      Object.entries(rawMatrices).map(([name, values]) => [name, toFractionMatrix(values)]),
    );
    const value = evaluateMatrixExpression(expression, matrices);
    const resultLatex = matrixExpressionValueToLatex(value);
    return {
      success: true,
      resultLatex,
      fraction:
        value.kind === "scalar"
          ? toFractionResult(value.value.toFraction())
          : undefined,
      steps: [
        {
          id: "matrix-expression",
          latex: resultLatex,
          explanation: `Resultado de la expresión matricial: ${expression}`,
        },
      ],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(
      appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION,
      appErr.message ?? String(err),
      requestId,
    );
  }
}

function matrixToPmatrix(m: Matrix): string {
  const cellLatex = (value: Matrix[number][number]): string => {
    const [numerator, denominator] = value.toFraction().split("/");
    return denominator ? `\\frac{${numerator}}{${denominator}}` : numerator;
  };
  return `\\begin{pmatrix} ${m.map((row) => row.map(cellLatex).join(" & ")).join(" \\\\ ")} \\end{pmatrix}`;
}

function handleMatrixOp(
  msg: Extract<ComputeRequest, { type: "matrixOp" }>,
  requestId: string,
): MathResult {
  try {
    // Determinante, inversa, adjunta y cofactores: primero Fraction
    // (exacto); si alguna celda no es racional (variables, trigonométricas
    // o `i`), se usa el fallback simbólico con Algebrite. El determinante
    // conserva además la ruta de constantes reales (sqrt/pi/e). El resto de
    // operaciones mantiene la ruta numérica estricta.
    let numericMatrix: Matrix | null = null;
    const supportsSymbolic = msg.op === "determinant" || msg.op === "inverse"
      || msg.op === "adjugate" || msg.op === "cofactor";
    if (supportsSymbolic) {
      try {
        numericMatrix = toFractionMatrix(msg.a);
      } catch (err) {
        const appErr = err as AppError;
        if (appErr.code !== ClientErrorCode.PARSE_ERROR) throw err;
      }
      if (!numericMatrix) {
        if (msg.op === "determinant") {
          try {
            const constant = constantDeterminant(msg.a, requestId);
            if (constant) return constant;
          } catch (err) {
            const appErr = err as AppError;
            if (appErr.code !== ClientErrorCode.PARSE_ERROR) throw err;
          }
          return symbolicDeterminant(msg.a, requestId);
        }
        if (msg.op === "inverse") return symbolicInverse(msg.a, requestId);
        if (msg.op === "adjugate") return symbolicAdjugate(msg.a, requestId);
        return symbolicCofactor(msg.a, requestId);
      }
    }
    const a = numericMatrix ?? toFractionMatrix(msg.a);
    const b = msg.b ? toFractionMatrix(msg.b) : undefined;

    let resultLatex: string;
    let steps: MathResult["steps"];
    let fraction: MathResult["fraction"];
    let confidence: ResultConfidence = "SYMBOLIC";

    switch (msg.op) {
      case "scale": {
        const factor = toFractionMatrix([[msg.scalar ?? "1"]])[0][0];
        const result = a.map(row=>row.map(value=>value.mul(factor)));
        const cellLatex = (value: typeof result[number][number]): string => {
          const [numerator,denominator] = value.toFraction().split("/");
          return denominator ? "\\frac{"+numerator+"}{"+denominator+"}" : numerator;
        };
        resultLatex = "\\begin{pmatrix}"+result.map(row=>row.map(cellLatex).join(" & ")).join(" \\\\ ")+"\\end{pmatrix}";
        steps = [];
        break;
      }
      case "literal": {
        resultLatex = a.map(row => row.map(value => value.toFraction(true)).join(", ")).join(" | ");
        steps = [];
        break;
      }
      case "add": {
        const { result, steps: s } = addMatrices(a, b!);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "subtract": {
        const { result, steps: s } = subtractMatrices(a, b!);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "multiply": {
        const { result, steps: s } = multiplyMatrices(a, b!);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "transpose": {
        const { result, steps: s } = transposeMatrix(a);
        const cellLatex = (value: typeof result[number][number]): string => {
          const [numerator,denominator] = value.toFraction().split("/");
          return denominator ? "\\frac{"+numerator+"}{"+denominator+"}" : numerator;
        };
        resultLatex = "\\begin{pmatrix}"+result.map(row=>row.map(cellLatex).join(" & ")).join(" \\\\ ")+"\\end{pmatrix}";
        steps = s;
        break;
      }
      case "determinant": {
        const { value, steps: s } = determinant(a);
        resultLatex = value.toFraction(true);
        fraction = toFractionResult(value.toFraction());
        steps = s;
        break;
      }
      case "inverse": {
        const { result, steps: s } = invertMatrix(a);
        const cellLatex = (value: typeof result[number][number]): string => {
          const [numerator,denominator] = value.toFraction().split("/");
          return denominator ? "\\frac{"+numerator+"}{"+denominator+"}" : numerator;
        };
        resultLatex = "\\begin{pmatrix}"+result.map(row=>row.map(cellLatex).join(" & ")).join(" \\\\ ")+"\\end{pmatrix}";
        steps = s;
        break;
      }
      case "adjugate": {
        const { result, steps: s } = adjugateMatrix(a);
        resultLatex = matrixToPmatrix(result);
        steps = s;
        break;
      }
      case "cofactor": {
        const { result, steps: s } = cofactorMatrix(a);
        resultLatex = matrixToPmatrix(result);
        steps = s;
        break;
      }
      case "solveEquation": {
        if (!b) {
          throw { code: ErrorCode.DIMENSION_MISMATCH, message: "La ecuación matricial requiere la matriz B." } as AppError;
        }
        const { result, steps: s } = solveMatrixEquation(a, b, msg.xOnLeft ?? true);
        resultLatex = matrixToPmatrix(result);
        steps = s;
        break;
      }
      case "power": {
        const { result, steps: s } = powerMatrix(a, msg.exponent ?? 1);
        const cellLatex = (value: typeof result[number][number]): string => {
          const [numerator, denominator] = value.toFraction().split("/");
          return denominator ? "\\frac{" + numerator + "}{" + denominator + "}" : numerator;
        };
        resultLatex = "\\begin{pmatrix}" + result.map(row => row.map(cellLatex).join(" & ")).join(" \\\\ ") + "\\end{pmatrix}";
        steps = s;
        break;
      }
      case "ref": {
        const { result, steps: s } = ref(a);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "rref": {
        const { result, steps: s } = rref(a);
        resultLatex = matrixToPmatrix(result);
        steps = s;
        break;
      }
      case "lu": {
        const { l, u, steps: s } = luDecomposition(a);
        resultLatex = `L = ${matrixToPmatrix(l)},\\quad U = ${matrixToPmatrix(u)}`;
        steps = s;
        break;
      }
      case "gramSchmidt": {
        const { result, steps: s } = gramSchmidt(a);
        resultLatex = matrixToPmatrix(result);
        steps = s;
        break;
      }
      case "kron": {
        const { result, steps: s } = kroneckerProduct(a, b!);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "dot": {
        const { value, steps: s } = dotProduct(a, b!);
        resultLatex = value.toFraction(true);
        fraction = toFractionResult(value.toFraction());
        steps = s;
        break;
      }
      case "cross": {
        const { result, steps: s } = crossProduct(a, b!);
        resultLatex = result.map((row) => row.map((v) => v.toFraction(true)).join(", ")).join(" | ");
        steps = s;
        break;
      }
      case "norm": {
        const { resultLatex: r, steps: s } = vectorNorm(a);
        resultLatex = r;
        steps = s;
        break;
      }
      case "trace": {
        const { value, steps: s } = trace(a);
        resultLatex = value.toFraction(true);
        fraction = toFractionResult(value.toFraction());
        steps = s;
        break;
      }
      case "rank": {
        const { value, steps: s } = rank(a);
        resultLatex = String(value);
        steps = s;
        break;
      }
      case "eigen": {
        // Módulo K1 (spec_graficacion_matrices_estadistica_unidades.md,
        // sección 3.2, diseño confirmado en K0): resultLatex resume todos
        // los pares (λ, multiplicidad); cada eigenvector, si se pudo
        // calcular (K0: solo para λ reales), se detalla como un Step
        // aparte — mismo patrón usado por gaussJordan para desglosar un
        // resultado compuesto en pasos legibles.
        const { pairs, allExact, characteristicPolynomial } = computeEigenvalues(a);

        const formatComplex = (re: number, im: number) => {
          const r = Math.abs(re) < 1e-9 ? 0 : re;
          const ii = Math.abs(im) < 1e-9 ? 0 : im;
          if (ii === 0) return r.toFixed(4);
          if (r === 0) return `${ii.toFixed(4)}i`;
          return `${r.toFixed(4)}${ii >= 0 ? "+" : ""}${ii.toFixed(4)}i`;
        };

        const vectorForPair = (p: (typeof pairs)[number]) => {
          if (p.isComplex) {
            return p.complexEigenvector
              ? `[${p.complexEigenvector.map((z) => formatComplex(z.re, z.im)).join(", ")}]`
              : "no se pudo calcular";
          }
          return p.eigenvector
            ? `[${p.eigenvector.map((x) => x.toFixed(4)).join(", ")}]`
            : "no se pudo calcular";
        };

        confidence =
          allExact &&
          pairs.every((p) =>
            p.isComplex ? p.complexEigenvector !== null : p.eigenvector !== null,
          )
            ? "SYMBOLIC"
            : "NUMERIC_FALLBACK";

        resultLatex = pairs
          .map((p) => {
            const approxValue =
              Math.abs(p.approxIm) > 1e-9
                ? formatComplex(p.approx, p.approxIm)
                : p.approx.toFixed(6);
            const valueStr = p.exact !== null ? p.exact : approxValue;
            const multStr = p.multiplicity > 1 ? ` (multiplicidad ${p.multiplicity})` : "";
            return `\\lambda = ${valueStr}${multStr}`;
          })
          .join(",\\quad ");

        steps = [
          {
            id: "char-poly",
            latex: `\\det(A-\\lambda I) = ${characteristicPolynomial} = 0`,
            explanation: "Polinomio característico, construido por expansión de cofactores.",
          },
          ...pairs.map((p, i) => {
            const approxValue =
              Math.abs(p.approxIm) > 1e-9
                ? formatComplex(p.approx, p.approxIm)
                : p.approx.toFixed(6);
            const valueStr = p.exact !== null ? p.exact : `${approxValue} (aproximado)`;
            const vectorStr = vectorForPair(p);
            return {
              id: `eigen-${i}`,
              latex: `\\lambda_{${i + 1}} = ${valueStr},\\ v_{${i + 1}} = ${vectorStr}`,
              explanation:
                p.multiplicity > 1
                  ? `Multiplicidad algebraica ${p.multiplicity}. Eigenvector: ${vectorStr}.`
                  : `Eigenvector correspondiente: ${vectorStr}.`,
            };
          }),
        ];
        break;
      }
    }

    return {
      success: true,
      resultLatex,
      fraction,
      steps,
      hasDetailedSteps: true,
      confidence,
      requestId,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleGraph(
  exprAlgebrite: string,
  variable: string,
  view: [number, number],
  requestId: string,
): MathResult {
  try {
    const analysis = analyzeGraph(exprAlgebrite, variable, view);
    const summary = [
      `Dominio: ${analysis.domainDescription}`,
      `Rango: ${analysis.rangeDescription}`,
      `Intercepciones en x: ${analysis.xIntercepts.length ? analysis.xIntercepts.map((x) => x.toFixed(3)).join(", ") : "ninguna detectada en el rango visible"}`,
      `Intercepción en y: ${analysis.yIntercept !== null ? analysis.yIntercept.toFixed(3) : "no definida en x=0"}`,
    ].join(" · ");
    return {
      success: true,
      resultLatex: summary,
      steps: [],
      hasDetailedSteps: false,
      confidence: "NUMERIC_FALLBACK",
      requestId,
      graphAnalysis: analysis,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleGraphPolar(
  exprAlgebrite: string,
  variable: string,
  thetaRange: [number, number],
  requestId: string,
): MathResult {
  try {
    const analysis = analyzeGraphPolar(exprAlgebrite, variable, thetaRange);
    const summary = [
      `Dominio: ${analysis.domainDescription}`,
      `Rango de r: ${analysis.rangeDescription}`,
    ].join(" · ");
    return {
      success: true,
      resultLatex: summary,
      steps: [],
      hasDetailedSteps: false,
      confidence: "NUMERIC_FALLBACK",
      requestId,
      graphAnalysis: analysis,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleGraphParametric(
  xExprAlgebrite: string,
  yExprAlgebrite: string,
  parameter: string,
  tRange: [number, number],
  requestId: string,
): MathResult {
  try {
    const analysis = analyzeGraphParametric(xExprAlgebrite, yExprAlgebrite, parameter, tRange);
    const summary = [
      `Dominio: ${analysis.domainDescription}`,
      `Rango: ${analysis.rangeDescription}`,
    ].join(" · ");
    return {
      success: true,
      resultLatex: summary,
      steps: [],
      hasDetailedSteps: false,
      confidence: "NUMERIC_FALLBACK",
      requestId,
      graphAnalysis: analysis,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function handleGraphSurface3D(
  exprAlgebrite: string,
  varX: string,
  varY: string,
  xRange: [number, number],
  yRange: [number, number],
  requestId: string,
): MathResult {
  try {
    const surface = analyzeGraphSurface3D(exprAlgebrite, varX, varY, xRange, yRange);
    const summary = [
      `Dominio: ${surface.domainDescription}`,
      `Rango: ${surface.rangeDescription}`,
    ].join(" · ");
    return {
      success: true,
      resultLatex: summary,
      steps: [],
      hasDetailedSteps: false,
      confidence: "NUMERIC_FALLBACK",
      requestId,
      graphSurface3D: surface,
    };
  } catch (err) {
    const appErr = err as AppError;
    return errorResult(appErr.code ?? ClientErrorCode.UNSUPPORTED_OPERATION, appErr.message ?? String(err), requestId);
  }
}

function errorResult(code: ErrorCode, message: string, requestId: string): MathResult {
  return {
    success: false,
    errorCode: code,
    errorMessage: message,
    resultLatex: null,
    steps: [],
    hasDetailedSteps: false,
    confidence: "SYMBOLIC",
    requestId,
  };
}

function handleArgandPoint(expr: string, requestId: string): MathResult {
  try {
    const raw = evaluate(expr);
    const { re, im } = parseComplex(raw);
    return {
      success: true,
      resultLatex: toLatex(raw),
      steps: [],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
      // Mismo campo (`graphAnalysis: unknown`) que ya usa el Modo
      // Graficación para pasar datos estructurados propios -- acá lleva
      // {re, im} en vez de un GraphAnalysis real; BasicScientificMode.tsx
      // lo castea al consumirlo, mismo criterio que GraphingMode.tsx.
      graphAnalysis: { re, im },
    };
  } catch (err) {
    const appErr = err as { code?: ClientErrorCode; message?: string };
    return errorResult(
      (appErr.code as unknown as ErrorCode) ?? ClientErrorCode.PARSE_ERROR,
      appErr.message ??
        "No se pudo interpretar esta expresión como un número complejo concreto (¿tiene variables sin evaluar?).",
      requestId,
    );
  }
}
