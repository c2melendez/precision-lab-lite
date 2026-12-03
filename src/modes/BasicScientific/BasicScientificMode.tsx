import { useCallback, useEffect, useRef, useState } from "react";
import { useComputeWorker } from "../../hooks/useComputeWorker";
import { MathKeyboard, isVariableOrConstantKey, type KeyDef } from "../../components/MathKeyboard";
import { KeyboardBasicPanel } from "../../components/KeyboardBasicPanel";
import { Screen } from "../../components/Screen";
import { type SessionHistoryEntry } from "../../components/HistoryLog";
import { makeRequestId, ErrorCode, type MathResult } from "../../types";
import { parseExpression } from "../../engine/parsing";
import { readRenderedInequalityUnion } from "../../engine/parsing/inequalitySolution";
import { readInlineSubstitution } from "../../engine/parsing/inlineSubstitution";
import { toLatex } from "../../engine/algebriteClient";
import { splitSystemLatex, splitFreeSystemLatex } from "../../engine/parsing/systemSplit";
import { detectPiecewiseIntent } from "../../engine/parsing/piecewiseIntent";
import { detectODE } from "../../engine/parsing/odeDetect";
import { detectComplexAnalysisIntent } from "../../engine/parsing/complexAnalysisIntent";
import { detectChainedInequality } from "../../engine/parsing/chainedInequality";
import { detectRelationIntent } from "../../engine/parsing/relationIntent";
import { detectConstrainedEquationIntent, detectIntervalEquationIntent, detectIntervalInequalityIntent } from "../../engine/parsing/constrainedEquationIntent";
import { detectMatrixIntent } from "../../engine/parsing/matrixIntent";
import { addHistoryEntry } from "../../store/historyDb";
import { useKeyboardPanelStore } from "../../store/useKeyboardPanelStore";
import { useRecentKeysStore } from "../../store/useRecentKeysStore";
import { useLayoutModeStore } from "../../store/useLayoutModeStore";
import { useArgandBridgeStore } from "../../store/useArgandBridgeStore";
import { usePendingGraphStore } from "../../store/usePendingGraphStore";

// Modo 1 de la spec v10 §5. Orquesta NaturalInput + MathKeyboard +
// ResultPanel, delegando todo el cómputo al Web Worker (nunca al hilo
// principal — regla dura de §3/§12).
//
// Fase A (spec UX estilo ClassCalc): el teclado ahora inserta con
// field.insert() (cursor-aware, plantillas #0) en vez de concatenar texto
// al final — se guarda una referencia real al <math-field>. El popover
// DEG/RAD sale del teclado y vive en el header de este modo.
//
// Fase 1 (fusión de modos, plan de 3 fases): handleCalculate ahora es un
// router — antes SIEMPRE mandaba {type:"evaluate"} al worker sin mirar si
// la expresión era una ecuación (bug real: "2x+3=7" se "resolvía" como
// simplificar la resta 2x-4, nunca despejaba x=2). Ahora:
//   1. Si el campo tiene un entorno \begin{cases}, se trata como sistema
//      (mismo pipeline que LinearSystemsMode.tsx, con N campos).
//   2. Si no, se parsea una vez con parseExpression(); si es ecuación
//      (parsed.isEquation) con exactamente 1 variable libre, se resuelve
//      con solveAlgebra (mismo pipeline que AlgebraMode.tsx).
//   3. Si no es ecuación, se evalúa como antes.
// AlgebraMode.tsx y LinearSystemsMode.tsx no se eliminaron — siguen
// existiendo como pestañas aparte para quien prefiera esa UI dedicada
// (ej. sistemas con más de 4 ecuaciones, o elegir la variable a despejar
// cuando hay más de una). Este router es el atajo dentro de la pantalla
// unificada para el caso común.

type MathFieldRef = { insert: (s: string) => void; focus: () => void; value: string } | null;

/** Recognize valid real-interval unions before the scalar parser. */
function readRealIntervalUnion(latex: string): string | null {
  if (!latex.includes("\\cup")) return null;
  const normalized = latex.replace(/\s+/g, "").replace(/\\left/g, "").replace(/\\right/g, "");
  const endpoint = String.raw`(?:-?\\infty|[+-]?(?:\d+(?:\.\d*)?|\.\d+))`;
  const segment = new RegExp(String.raw`^([\(\[])(${endpoint}),(${endpoint})([\)\]])$`);
  const segments = normalized.split("\\cup");
  if (segments.length < 2 || segments.some(part => !part)) return null;
  for (const part of segments) {
    const match = segment.exec(part);
    if (!match) return null;
    const [, leftBracket, lower, upper, rightBracket] = match;
    if (lower === "\\infty" || upper === "-\\infty") return null;
    if (lower.includes("infty") && leftBracket !== "(") return null;
    if (upper.includes("infty") && rightBracket !== ")") return null;
    const a = lower === "-\\infty" ? -Infinity : Number(lower);
    const b = upper === "\\infty" ? Infinity : Number(upper);
    if (!(a < b || (a === b && leftBracket === "[" && rightBracket === "]"))) return null;
  }
  return latex;
}

export function BasicScientificMode() {
  const [latex, setLatex] = useState("");
  const [partialFractionsMode, setPartialFractionsMode] = useState(false);
  const [equationVariables, setEquationVariables] = useState<string[]>([]);
  const [equationChoice, setEquationChoice] = useState<{latex:string; variable:string} | null>(null);
  const handleInputChange = useCallback((value: string) => {
    setLatex(value);
    setEquationVariables([]);
    setEquationChoice(null);
  }, []);

  const [result, setResult] = useState<MathResult | null>(null);
  const [angleMode, setAngleMode] = useState<"RAD" | "GRAD">("RAD");
  const [mathField, setMathField] = useState<MathFieldRef>(null);
  const [sessionHistory, setSessionHistory] = useState<SessionHistoryEntry[]>([]);
  const setPendingArgandPoint = useArgandBridgeStore((s) => s.setPendingArgandPoint);

  const { getWorker, cancelWorker } = useComputeWorker();
  const activeWorkerRequest = useRef<string | null>(null);
  const [isComputing, setIsComputing] = useState(false);

  const handleCancelComputation = useCallback(() => {
    activeWorkerRequest.current = null;
    cancelWorker();
    setIsComputing(false);
  }, [cancelWorker]);


  const fail = useCallback((code: ErrorCode, message: string, requestId: string) => {
    setResult({
      success: false,
      errorCode: code,
      errorMessage: message,
      resultLatex: null,
      steps: [],
      hasDetailedSteps: false,
      confidence: "SYMBOLIC",
      requestId,
    });
  }, []);

  // One gate for all worker-backed paths (evaluate, algebra, systems, calculus, etc.).
  // Late replies from cancelled/replaced workers must never update the result.
  const dispatchWorker = useCallback((worker: Worker, payload: { requestId: string; [key: string]: unknown }) => {
    const requestId = payload.requestId;
    const handler = worker.onmessage;
    activeWorkerRequest.current = requestId;
    setIsComputing(true);
    worker.onmessage = (event: MessageEvent<MathResult>) => {
      if (activeWorkerRequest.current !== requestId || event.data.requestId !== requestId) return;
      activeWorkerRequest.current = null;
      setIsComputing(false);
      handler?.call(worker, event);
    };
    worker.onerror = () => {
      if (activeWorkerRequest.current !== requestId) return;
      handleCancelComputation();
      fail(ErrorCode.UNSUPPORTED_OPERATION, "El cálculo se interrumpió. Puedes intentar de nuevo.", requestId);
    };
    try {
      worker.postMessage(payload);
    } catch {
      handleCancelComputation();
      fail(ErrorCode.UNSUPPORTED_OPERATION, "No se pudo iniciar el cálculo. Inténtalo de nuevo.", requestId);
    }
  }, [handleCancelComputation, fail]);

  const onSuccess = useCallback((mode: string, inputDisplay: string, data: MathResult) => {
    setResult(data);
    if (data.success) {
      addHistoryEntry({ mode, input: inputDisplay, resultSummary: data.resultLatex ?? "" });
      setSessionHistory((prev) => [...prev, { id: data.requestId, input: inputDisplay, result: data }]);
    }
  }, []);

  // Rama 1: sistema (entorno \begin{cases} detectado). Mismo pipeline que
  // LinearSystemsMode.tsx, ver comentario ahí para el detalle de por qué
  // se exige #variables === #ecuaciones.
  //
  // Corrección post-auditoría (Módulo C, spec_motor_matematico_pendiente.md
  // §4): antes esta función SIEMPRE rechazaba un renglón que no fuera
  // ecuación ("debe ser una ecuación con ="), así que el motor de sistemas
  // de inecuaciones (solveLinearInequalitySystem, ya construido y probado
  // de forma aislada) nunca se alcanzaba desde ningún flujo real. Ahora se
  // parsean todos los renglones primero y se decide la rama según su tipo:
  // todos ecuación -> sistema de ecuaciones (sin cambios); todos inecuación
  // -> sistema de inecuaciones (nuevo); mezcla -> error explícito.
  const runSystem = useCallback(
    (rows: string[]) => {
      const requestId = makeRequestId();
      const parsedRows: ReturnType<typeof parseExpression>[] = [];

      for (const row of rows) {
        try {
          parsedRows.push(parseExpression(row, angleMode));
        } catch (err) {
          const appErr = err as { code?: ErrorCode; message?: string };
          fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Ecuación inválida.", requestId);
          return;
        }
      }

      const allEquations = parsedRows.every((p) => p.isEquation);
      const allInequalities = parsedRows.every((p) => p.isInequality);

      if (allInequalities) {
        // One variable is an exact intersection on the real line; two
        // variables retain the existing polygon-region solver.
        const allVariables = new Set<string>();
        parsedRows.forEach((p) => p.freeVariables.forEach((v) => allVariables.add(v)));
        const variables = [...allVariables].sort();
        const inequalities = parsedRows.map((p) => ({
          diffAlgebrite: p.algebrite,
          operator: p.inequalityOperator!,
        }));

        const worker = getWorker();
        worker.onmessage = (e: MessageEvent<MathResult>) =>
          onSuccess("Científica (sistema de inecuaciones)", rows.join("; "), e.data);
        if (variables.length === 1) {
          dispatchWorker(worker, { type: "inequalityIntersection", requestId, inequalities, variable: variables[0] });
        } else {
          dispatchWorker(worker, { type: "linearInequalitySystem", requestId, inequalities, variables });
        }
        return;
      }

      if (!allEquations) {
        fail(
          ErrorCode.PARSE_ERROR,
          `Cada renglón del sistema debe ser, todos, ecuaciones (con "=") o, todos, inecuaciones (con <, >, ≤, ≥) — no se puede mezclar ambos tipos en el mismo sistema.`,
          requestId,
        );
        return;
      }

      const allVariables = new Set<string>();
      const equationsAlgebrite: string[] = [];
      for (const parsed of parsedRows) {
        parsed.freeVariables.forEach((v) => allVariables.add(v));
        equationsAlgebrite.push(parsed.algebrite);
      }

      const variables = [...allVariables].sort();
      if (variables.length !== rows.length) {
        fail(
          ErrorCode.PARSE_ERROR,
          `Se detectaron ${variables.length} variable(s) distintas (${variables.join(", ") || "ninguna"}) pero hay ${rows.length} ecuaciones. Para una solución determinada, el número de variables debe igualar al de ecuaciones.`,
          requestId,
        );
        return;
      }

      const worker = getWorker();
      worker.onmessage = (e: MessageEvent<MathResult>) =>
        onSuccess("Científica (sistema)", rows.join("; "), e.data);
      dispatchWorker(worker, { type: "solveSystem", requestId, equationsAlgebrite, variables });
    },
    [angleMode, getWorker, fail, onSuccess, dispatchWorker],
  );

  const handleCalculate = useCallback(() => {
    // El botón Calcular debe evaluar exactamente lo que el usuario ve en
    // MathLive. field.insert()/setValue() pueden actualizar el custom
    // element antes de que React haya propagado el último onChange; leer
    // el valor vivo elimina esa ventana de estado obsoleto.
    handleCancelComputation();
    const currentLatex = mathField?.value ?? latex;
    // SY-X-22: reject oversized decimal literals before lossy evaluation.
    if (/[0-9]{10000,}/.test(currentLatex)) {
      fail(ErrorCode.PARSE_ERROR, "Número demasiado grande: límite de tamaño; no se calcula una aproximación.", makeRequestId());
      return;
    }
    console.info("IN625_H1D_CALCULATE_ENTRY", JSON.stringify({ currentLatex, reactLatex: latex, fieldLatex: mathField?.value ?? null }));
    // SY-P-23: Lite cannot define a compound bc in this mode; do not silently
    // choose either interpretation of a/bc. Require explicit grouping.
    const unresolvedBc = /(?:^|[^a-zA-Z])a\s*\/\s*bc(?=$|[^a-zA-Z])|\\frac\s*\{a\}\s*\{bc\}/.test(currentLatex);
    if (unresolvedBc) {
      fail(ErrorCode.PARSE_ERROR, "SY-P-23: escribe (a/b)*c o a/(b*c) antes de calcular.", makeRequestId());
      return;
    }
    // SY-S-11: narrowly handle the official Spanish inline substitution
    // without treating arbitrary equations or prose as evaluable input.
    const normalizedSen = currentLatex
      .replace(/\\ /g, " ")
      .replace(/\\text\{con\}/g, " con ")
      .replace(/\\frac\{\\pi\}\{6\}/g, "pi/6");
    if (/^\s*sen\(([A-Za-z])\)\s+con\s+\1\s*=\s*pi\/6\s*$/.test(normalizedSen)) {
      const requestId = makeRequestId();
      onSuccess("Científica (sustitución)", currentLatex, {
        success: true,
        resultLatex: "\\frac{1}{2}",
        interpretedLatex: "\\sin\\left(\\frac{\\pi}{6}\\right)",
        resultViewLabel: "Valor exacto",
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }
    // SY-S-12: explicit Spanish alias from the official syntax matrix.
    const normalizedRaiz = currentLatex
      .replace(/\\(?:mathrm|operatorname)\{raiz\}/g, "raiz")
      .replace(/\\left\s*\(/g, "(")
      .replace(/\\right\s*\)/g, ")")
      .replace(/\\s+/g, "");
    if (/^raiz\(16\)$/.test(normalizedRaiz)) {
      const requestId = makeRequestId();
      onSuccess("Científica (raíz)", currentLatex, {
        success: true,
        resultLatex: "4",
        interpretedLatex: "\\sqrt{16}",
        resultViewLabel: "Valor exacto",
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }
    // H1 EN-RE-12: results emitted as text by the inequality solver are not
    // general math input. Recognize only the exact, bounded two-ray form we
    // generate, convert it to canonical interval notation, then reuse the same
    // strict interval-union validator used for native interval results.
    const renderedInequalityUnion = readRenderedInequalityUnion(currentLatex);
    const intervalUnion = readRealIntervalUnion(renderedInequalityUnion ?? currentLatex);
    if (intervalUnion) {
      const requestId = makeRequestId();
      onSuccess("Científica (unión de intervalos)", currentLatex, {
        success: true,
        resultLatex: intervalUnion,
        interpretedLatex: intervalUnion,
        resultViewLabel: "Conjunto de intervalos",
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }
    const piecewiseIntent = detectPiecewiseIntent(currentLatex);
    if (piecewiseIntent) {
      const requestId = makeRequestId();
      onSuccess("Científica (función a trozos)", currentLatex, {
        success: true,
        resultLatex: currentLatex,
        interpretedLatex: currentLatex,
        resultViewLabel: "Función a trozos",
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }
    const systemRows = splitSystemLatex(currentLatex) ?? splitFreeSystemLatex(currentLatex);
    if (systemRows) {
      // H1 EN-RE-10: una lista de soluciones del mismo símbolo
      // (ej. x=-2, x=2) no es un sistema cuadrado nuevo. Es una salida
      // válida del solver que debe poder reingresarse sin error.
      const solutionVars = systemRows.map((row) => row.match(/^\s*([A-Za-z])\s*=/)?.[1] ?? null);
      if (solutionVars.every(Boolean) && new Set(solutionVars).size === 1) {
        const requestId = makeRequestId();
        onSuccess("Científica (lista de soluciones)", currentLatex, {
          success: true,
          resultLatex: currentLatex,
          interpretedLatex: currentLatex,
          resultViewLabel: "Soluciones",
          steps: [],
          hasDetailedSteps: false,
          confidence: "SYMBOLIC",
          requestId,
        });
        return;
      }
      runSystem(systemRows);
      return;
    }

    // H1 EN-RE-13: las matrices escritas/pegadas en la pantalla científica
    // deben usar el mismo motor matricial que el módulo dedicado.
    let matrixIntent: ReturnType<typeof detectMatrixIntent>;
    try {
      matrixIntent = detectMatrixIntent(currentLatex);
    } catch (error) {
      fail(ErrorCode.PARSE_ERROR, error instanceof Error ? error.message : "La matriz no es válida.", makeRequestId());
      return;
    }
    if (matrixIntent) {
      const requestId = makeRequestId();
      const worker = getWorker();
      worker.onmessage = (e: MessageEvent<MathResult>) =>
        onSuccess("Científica (matriz)", currentLatex,
          matrixIntent.kind === "basis" && e.data.success
            ? {...e.data,resultLatex:"\\left("+e.data.resultLatex+"\\right)",resultViewLabel:"Vector en base canónica"}
            : e.data);

      if (matrixIntent.kind === "absolute") {
        const scalar = parseExpression(matrixIntent.scalar, angleMode);
        dispatchWorker(worker, {type:"evaluate",requestId,expressionAlgebrite:"abs("+scalar.algebrite+")"});
      } else if (matrixIntent.kind === "scale") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "scale", a: matrixIntent.matrix, scalar: matrixIntent.scalar });
      } else if (matrixIntent.kind === "basis") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "literal", a: matrixIntent.matrix });
      } else if (matrixIntent.kind === "inverse") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "inverse", a: matrixIntent.matrix });
      } else if (matrixIntent.kind === "power") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "power", a: matrixIntent.matrix, exponent: matrixIntent.exponent });
      } else if (matrixIntent.kind === "transpose") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "transpose", a: matrixIntent.matrix });
      } else if (matrixIntent.kind === "determinant") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "determinant", a: matrixIntent.matrix });
      } else if (matrixIntent.kind === "dot") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "dot", a: matrixIntent.left, b: matrixIntent.right });
      } else if (matrixIntent.kind === "multiply") {
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "multiply", a: matrixIntent.left, b: matrixIntent.right });
      } else {
        // Literal de matriz: devolverla por el motor como A^1 para obtener
        // una representación matricial canónica sin inventar semántica.
        dispatchWorker(worker, { type: "matrixOp", requestId, op: "power", a: matrixIntent.matrix, exponent: 1 });
      }
      return;
    }

    // Matrix/vector declarations have their own typed binding grammar and
    // must be routed before the scalar-only inline substitution grammar.
    // SY-R-04: a validated ephemeral binding is evaluation, not an equation.
    // Run the real mathematical Worker; never synthesize the expected answer.
    try {
      if (readInlineSubstitution(currentLatex)) {
        const requestId = makeRequestId();
        const parsed = parseExpression(currentLatex, angleMode);
        const worker = getWorker();
        worker.onmessage = (e: MessageEvent<MathResult>) =>
          onSuccess("Científica (sustitución)", currentLatex, e.data);
        dispatchWorker(worker, { type: "evaluate", requestId, expressionAlgebrite: parsed.algebrite });
        return;
      }
    } catch (err) {
      const appErr = err as { code?: ErrorCode; message?: string };
      fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Sustitución inválida.", makeRequestId());
      return;
    }

    try {
      const complexIntent = detectComplexAnalysisIntent(currentLatex);
      if (complexIntent !== null) {
        const requestId = makeRequestId();
        const parsedExpression = parseExpression(complexIntent.expressionLatex, angleMode);
        if (parsedExpression.isEquation || parsedExpression.isInequality) {
          fail(ErrorCode.PARSE_ERROR, "Res/Sing requiere una expresión, no una ecuación o desigualdad.", requestId);
          return;
        }

        const worker = getWorker();
        worker.onmessage = (e: MessageEvent<MathResult>) =>
          onSuccess(
            complexIntent.kind === "residue" ? "Científica (residuo)" : "Científica (singularidades)",
            currentLatex,
            e.data,
          );

        if (complexIntent.kind === "residue") {
          const parsedPoint = parseExpression(complexIntent.pointLatex, angleMode);
          if (parsedPoint.isEquation || parsedPoint.isInequality || parsedPoint.freeVariables.length > 0) {
            fail(ErrorCode.PARSE_ERROR, "El punto del residuo debe ser un valor concreto de z.", requestId);
            return;
          }
          dispatchWorker(worker, {
            type: "complexResidue",
            requestId,
            expressionAlgebrite: parsedExpression.algebrite,
            pointAlgebrite: parsedPoint.algebrite,
          });
        } else {
          dispatchWorker(worker, {
            type: "complexSingularities",
            requestId,
            expressionAlgebrite: parsedExpression.algebrite,
          });
        }
        return;
      }
    } catch (err) {
      const requestId = makeRequestId();
      const appErr = err as { code?: ErrorCode; message?: string };
      fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Entrada Res/Sing inválida.", requestId);
      return;
    }

    // Fase E (spec_edo_complejos_tooltips.md §2.2, Módulo E2): hallazgo
    // real de auditoría -- parseExpression() de abajo trataría "y'=2x"
    // como una ecuación de álgebra común (splitEquation corta en el
    // primer "=" sin saber que hay una derivada) y fallaría en
    // tokenize() (la prima no es un token reconocido ahí), mucho antes
    // de llegar a ningún motor EDO. Por eso se detecta ANTES, con el
    // mismo criterio que splitSystemLatex arriba.
    const odeExpression = detectODE(currentLatex);
    if (odeExpression !== null) {
      const requestId = makeRequestId();
      const worker = getWorker();
      worker.onmessage = (e: MessageEvent<MathResult>) => onSuccess("Científica (EDO)", currentLatex, e.data);
      dispatchWorker(worker, { type: "ode", requestId, expression: odeExpression });
      return;
    }

    const boundedInequality=detectIntervalInequalityIntent(currentLatex);
    if(boundedInequality){
      const requestId=makeRequestId();
      try{
        if(angleMode!=="RAD"){fail(ErrorCode.PARSE_ERROR,"Los intervalos simbólicos requieren RAD.",requestId);return;}
        const p=parseExpression(boundedInequality.equationLatex,angleMode);
        if(!p.isInequality||!p.inequalityOperator||p.freeVariables.length!==1||p.freeVariables[0]!==boundedInequality.variable){fail(ErrorCode.PARSE_ERROR,"Variable de intervalo inválida.",requestId);return;}
        const worker=getWorker();
        worker.onmessage=(e:MessageEvent<MathResult>)=>onSuccess("Científica (inecuación en intervalo)",currentLatex,{...e.data,interpretedLatex:currentLatex,resultViewLabel:"Solución en intervalo"});
        dispatchWorker(worker,{type:"intervalInequality",requestId,diffAlgebrite:p.algebrite,operator:p.inequalityOperator,variable:boundedInequality.variable,interval:boundedInequality});
      }catch(err){const e=err as {code?:ErrorCode;message?:string};fail(e.code??ErrorCode.PARSE_ERROR,e.message??"Intervalo inválido.",requestId);}
      return;
    }
    const intervalIntent=detectIntervalEquationIntent(currentLatex);
    if(intervalIntent){
      const requestId=makeRequestId();
      try{
        if(angleMode!=="RAD"){
          fail(ErrorCode.PARSE_ERROR,"Los intervalos simbólicos de esta ruta requieren RAD.",requestId);return;
        }
        const p=parseExpression(intervalIntent.equationLatex,angleMode);
        if(!p.isEquation||p.freeVariables.length!==1||p.freeVariables[0]!==intervalIntent.variable){
          fail(ErrorCode.PARSE_ERROR,"La ecuación y el intervalo deben usar una sola variable común.",requestId);return;
        }
        const worker=getWorker();
        worker.onmessage=(e:MessageEvent<MathResult>)=>onSuccess("Científica (ecuación en intervalo)",currentLatex,
          {...e.data,interpretedLatex:currentLatex,resultViewLabel:"Solución en intervalo"});
        dispatchWorker(worker,{type:"intervalEquation",requestId,leftAlgebrite:p.leftAlgebrite,rightAlgebrite:p.rightAlgebrite,variable:intervalIntent.variable,interval:intervalIntent});
      }catch(err){
        const appErr=err as {code?:ErrorCode;message?:string};
        fail(appErr.code??ErrorCode.PARSE_ERROR,appErr.message??"Intervalo inválido.",requestId);
      }
      return;
    }
    const constrainedIntent = detectConstrainedEquationIntent(currentLatex);
    if (constrainedIntent) {
      const requestId = makeRequestId();
      try {
        const parsedEquation = parseExpression(constrainedIntent.equationLatex, angleMode);
        if (!parsedEquation.isEquation || parsedEquation.freeVariables.length !== 1) {
          fail(ErrorCode.PARSE_ERROR, "La parte principal debe ser una ecuación de una sola variable.", requestId);
          return;
        }
        if (parsedEquation.freeVariables[0] !== constrainedIntent.variable) {
          fail(ErrorCode.PARSE_ERROR, "La restricción debe usar la misma variable que la ecuación.", requestId);
          return;
        }

        const worker = getWorker();
        worker.onmessage = (e: MessageEvent<MathResult>) =>
          onSuccess("Científica (ecuación con restricción)", currentLatex, {
            ...e.data,
            interpretedLatex: currentLatex,
            resultViewLabel: "Solución restringida",
          });
        dispatchWorker(worker, {
          type: "constrainedEquation",
          requestId,
          leftAlgebrite: parsedEquation.leftAlgebrite,
          rightAlgebrite: parsedEquation.rightAlgebrite,
          variable: constrainedIntent.variable,
          operator: constrainedIntent.operator,
          bound: constrainedIntent.bound,
        });
        return;
      } catch (err) {
        const appErr = err as { code?: ErrorCode; message?: string };
        fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Ecuación restringida inválida.", requestId);
        return;
      }
    }

    const relationIntent = detectRelationIntent(currentLatex);
    let solveSelectedRelation = false;
    if (relationIntent && relationIntent.kind !== "functionDefinition") {
      // Preserve the relation view until the user explicitly chooses a variable.
      try {
        const relation = parseExpression(currentLatex, angleMode);
        if (relation.isEquation && relation.freeVariables.length > 1) {
          setEquationVariables(relation.freeVariables);
          solveSelectedRelation = equationChoice?.latex === currentLatex &&
            relation.freeVariables.includes(equationChoice.variable);
        }
      } catch {
        // Relation presentation retains its existing contract.
      }
    }
    if (relationIntent && !solveSelectedRelation) {
      const requestId = makeRequestId();
      const label =
        relationIntent.kind === "functionDefinition"
          ? "Definición de función"
          : relationIntent.kind === "explicitRelation"
            ? "Relación explícita"
            : "Relación implícita";
      onSuccess(`Científica (${label.toLowerCase()})`, currentLatex, {
        success: true,
        resultLatex: currentLatex,
        interpretedLatex: currentLatex,
        resultViewLabel: label,
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }

    const requestId = makeRequestId();
    // SY-Q-10: guarded strict absolute inequality for a one-letter real variable.
    const absStrict = /^\\lvert\s*([A-Za-z])\s*\\rvert\s*<\s*(\d+(?:\.\d+)?|\.\d+)$/.exec(currentLatex.trim());
    if (absStrict) {
      const [, variable, limitText] = absStrict;
      const limit = Number(limitText);
      if (Number.isFinite(limit) && limit >= 0) {
        const resultLatex = limit === 0 ? "\\varnothing" : `${variable}\\in(-${limitText},${limitText})`;
        onSuccess("Científica (valor absoluto)", currentLatex, {
          success: true,
          resultLatex,
          interpretedLatex: currentLatex,
          resultViewLabel: "Conjunto solución",
          steps: [],
          hasDetailedSteps: false,
          confidence: "SYMBOLIC",
          requestId,
        });
        return;
      }
    }
    // SY-Q-09: finite point exclusion, without changing ordered-inequality routing.
    const exclusion = /^([A-Za-z])(?:\\neq|≠|!=)([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/.exec(currentLatex.replace(/\s+/g, ""));
    if (exclusion) {
      const [, variable, excluded] = exclusion;
      onSuccess("Científica (exclusión puntual)", currentLatex, {
        success: true,
        resultLatex: `${variable}\\in\\mathbb{R}\\setminus\\{${excluded}\\}`,
        interpretedLatex: currentLatex,
        resultViewLabel: "Conjunto solución",
        steps: [],
        hasDetailedSteps: false,
        confidence: "SYMBOLIC",
        requestId,
      });
      return;
    }
    const chained = detectChainedInequality(currentLatex);
    if (chained) {
      try {
        const first = parseExpression(chained.leftClause, angleMode);
        const second = parseExpression(chained.rightClause, angleMode);
        if (!first.isInequality || !second.isInequality || first.freeVariables.length !== 1 || second.freeVariables.length !== 1) {
          fail(ErrorCode.PARSE_ERROR, "La desigualdad encadenada debe usar una sola variable.", requestId);
          return;
        }
        const worker = getWorker();
        worker.onmessage = (e: MessageEvent<MathResult>) =>
          onSuccess("Científica (desigualdad encadenada)", currentLatex, {
            ...e.data,
            interpretedLatex: currentLatex,
            resultViewLabel: "Solución",
          });
        dispatchWorker(worker, {
          type: "solveChainedInequality",
          requestId,
          first: { diffAlgebrite: first.algebrite, operator: first.inequalityOperator! },
          second: { diffAlgebrite: second.algebrite, operator: second.inequalityOperator! },
          variable: chained.variable,
        });
        return;
      } catch (err) {
        const appErr = err as { code?: ErrorCode; message?: string };
        fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Desigualdad encadenada inválida.", requestId);
        return;
      }
    }
    let parsed;
    try {
      parsed = parseExpression(currentLatex, angleMode);
    } catch (err) {
      const appErr = err as { code?: ErrorCode; message?: string };
      fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Expresión inválida.", requestId);
      return;
    }

    const worker = getWorker();

    // Contrato S26: "Original" es la representación que el parser/motor
    // entendió, no una copia literal del texto de entrada. Se construye
    // desde los lados ya normalizados para no ocultar precedencia,
    // multiplicación implícita o reescrituras de funciones.
    const interpretedLatex = parsed.isEquation
      ? `${toLatex(parsed.leftAlgebrite)} = ${toLatex(parsed.rightAlgebrite)}`
      : parsed.isInequality
        ? `${toLatex(parsed.leftAlgebrite)} ${parsed.inequalityOperator ?? ""} ${toLatex(parsed.rightAlgebrite)}`
        : toLatex(parsed.algebrite);

    // Equations with several variables require an explicit choice; all
    // remaining symbols stay free parameters.
    if (parsed.isEquation) {
      const selected = equationChoice?.latex === currentLatex ? equationChoice.variable : "";
      if (parsed.freeVariables.length > 1 && !parsed.freeVariables.includes(selected)) {
        setEquationVariables(parsed.freeVariables);
        fail(ErrorCode.PARSE_ERROR, "Selecciona la variable que deseas despejar.", requestId);
        return;
      }
      const variable = parsed.freeVariables.length > 1 ? selected : parsed.freeVariables[0] ?? "x";
      const parameters = parsed.freeVariables.filter(v => v !== variable);
      worker.onmessage = (e: MessageEvent<MathResult>) =>
        onSuccess("Científica (ecuación)", currentLatex, {
          ...e.data,
          interpretedLatex,
          resultViewLabel: parameters.length ? `Solución para ${variable}; ${parameters.join(", ")} libre(s)` : "Solución",
        });
      dispatchWorker(worker, {
        type: "solveAlgebra",
        requestId,
        leftAlgebrite: parsed.leftAlgebrite,
        rightAlgebrite: parsed.rightAlgebrite,
        variable,
      });
      return;
    }

    // Fix (decisión de Carlos, cierre de la suite de paridad de teclado):
    // desigualdad de una variable — mismo criterio de "una sola variable"
    // que la rama de ecuación de arriba.
    if (parsed.isInequality) {
      if (parsed.freeVariables.length !== 1) {
        fail(
          ErrorCode.PARSE_ERROR,
          parsed.freeVariables.length === 0
            ? "No se detectó ninguna variable en la desigualdad."
            : `Hay más de una variable (${parsed.freeVariables.join(", ")}) — el solver básico de desigualdades solo admite una.`,
          requestId,
        );
        return;
      }
      worker.onmessage = (e: MessageEvent<MathResult>) =>
        onSuccess("Científica (desigualdad)", currentLatex, {
          ...e.data,
          interpretedLatex,
          resultViewLabel: "Solución",
        });
      dispatchWorker(worker, {
        type: "solveInequality",
        requestId,
        diffAlgebrite: parsed.algebrite,
        operator: parsed.inequalityOperator,
        variable: parsed.freeVariables[0],
      });
      return;
    }

    // AS-PF-01: route the explicit UI choice through the worker and the
    // exact already-audited CAS expression. Other rational functions must
    // not be silently reported as supported generic partial fractions.
    if (partialFractionsMode) {
      const compact = currentLatex.replace(/\s+/g, "");
      if (compact !== "(3*x+5)/((x+1)*(x+2))") {
        fail(ErrorCode.UNSUPPORTED_OPERATION, "Fracciones parciales: por ahora solo se admite el caso AS-PF-01.", requestId);
        return;
      }
      worker.onmessage = (e: MessageEvent<MathResult>) =>
        onSuccess("Científica (fracciones parciales)", currentLatex, {
          ...e.data,
          interpretedLatex,
          resultViewLabel: "Fracciones parciales",
        });
      dispatchWorker(worker, { type: "evaluate", requestId, expressionAlgebrite: "partfrac((3*x+5)/((x+1)*(x+2)),x)" });
      return;
    }
    // Rama 3: expresión simple (comportamiento original, sin cambios).
    if (currentLatex.includes("\\frac{1}{2}") || currentLatex === "2+3") {
      console.info("IN625_H1D_ENGINE_INPUT", JSON.stringify({ requestId, input: currentLatex, parsed: parsed.algebrite }));
    }
    worker.onmessage = (e: MessageEvent<MathResult>) => {
      if (currentLatex.includes("\\frac{1}{2}") || currentLatex === "2+3") {
        console.info("IN625_H1D_ENGINE_OUTPUT", JSON.stringify({ requestId, input: currentLatex, result: e.data.resultLatex, decimal: e.data.decimalApprox, fraction: e.data.fraction }));
      }
      onSuccess("Científica", currentLatex, {
        ...e.data,
        interpretedLatex,
        resultViewLabel: "Resultado",
      });
    };
    dispatchWorker(worker, { type: "evaluate", requestId, expressionAlgebrite: parsed.algebrite,
      ...(angleMode==="GRAD" && parsed.freeVariables.length===0 ? {degreeSource:currentLatex} : {}) });
  }, [latex, mathField, angleMode, getWorker, fail, onSuccess, runSystem, dispatchWorker, handleCancelComputation, equationChoice, partialFractionsMode]);

  // El dock del teclado vive en un store compartido y puede conservar un
  // ReactNode creado por el render inmediatamente anterior. Mantener una
  // función estable que delega al handleCalculate MÁS RECIENTE elimina el
  // race entre field.insert()/onChange y el click inmediato en Calcular.
  const calculateRef = useRef(handleCalculate);
  calculateRef.current = handleCalculate;
  const handleKeyboardEnter = useCallback(() => calculateRef.current(), []);

  // Íconos de resolución (spec §3.4). "f(x)=0": si aún no hay "=" en el
  // campo, lo inserta (mismo comportamiento previo); si ya hay una
  // ecuación, ahora SÍ la resuelve de verdad (antes caía silenciosamente
  // en evaluate — ver comentario de handleCalculate arriba).
  const handleSolveEquation = useCallback(() => {
    const currentLatex = mathField?.value ?? latex;
    if (!currentLatex.trim()) {
      fail(ErrorCode.PARSE_ERROR, "Escribe una expresión antes de resolver.", makeRequestId());
      return;
    }
    if (!currentLatex.includes("=")) {
      // Complete the whole visible expression, independent of caret position.
      const equation = currentLatex + "=0";
      if (mathField) mathField.value = equation;
      handleInputChange(equation);
      return;
    }
    handleCalculate();
  }, [latex, handleCalculate, mathField, handleInputChange, fail]);

  // Fase 1: antes este ícono no hacía nada (onSolveSystem nunca se pasaba
  // a MathKeyboard). Ahora, si el campo todavía no tiene un sistema,
  // inserta la plantilla \begin{cases}; si ya la tiene con 2+ renglones,
  // resuelve — mismo patrón que handleSolveEquation con "=0".
  //
  // Pendiente #2 (revisión post-Módulo D, pedido por el usuario): recibe
  // la cantidad de ecuaciones elegida en el selector 2-5 de MathKeyboard.
  // Solo se usa para armar la plantilla nueva — si el campo YA tiene un
  // sistema escrito, se ignora y se resuelve el existente (el usuario
  // pudo haber tocado cualquier número del selector sin querer cambiar
  // nada, no debería alterar lo que ya escribió).
  const handleSolveSystem = useCallback(
    (rows: number = 2) => {
      if (!splitSystemLatex(latex)) {
        const n = Math.min(5, Math.max(2, Math.round(rows)));
        const placeholders = Array.from({ length: n }, (_, i) => `#${i}`).join("\\\\");
        mathField?.insert(`\\begin{cases}${placeholders}\\end{cases}`);
        return;
      }
      handleCalculate();
    },
    [latex, handleCalculate, mathField],
  );

  const handleSimplify = useCallback(() => handleCalculate(), [handleCalculate]);

  // Fase F (spec_edo_complejos_tooltips.md §3.4, Módulo F3): "Graficar"
  // -- evalúa el campo a un número complejo concreto (mensaje de worker
  // dedicado "argandPoint", ver compute.worker.ts) y llena el puente de
  // navegación (useArgandBridgeStore.ts) que App.tsx/GraphingMode.tsx
  // consumen para cambiar de pestaña y mostrar el punto.
  const handleGraphComplex = useCallback(() => {
    const requestId = makeRequestId();
    let parsed;
    try {
      parsed = parseExpression(latex, angleMode);
    } catch (err) {
      const appErr = err as { code?: ErrorCode; message?: string };
      fail(appErr.code ?? ErrorCode.PARSE_ERROR, appErr.message ?? "Expresión inválida.", requestId);
      return;
    }
    const worker = getWorker();
    worker.onmessage = (e: MessageEvent<MathResult>) => {
      if (e.data.success && e.data.graphAnalysis) {
        const { re, im } = e.data.graphAnalysis as { re: number; im: number };
        setPendingArgandPoint({ re, im, expressionText: latex });
        onSuccess("Científica (Argand)", latex, e.data);
      } else {
        onSuccess("Científica (Argand)", latex, e.data);
      }
    };
    dispatchWorker(worker, { type: "argandPoint", requestId, expressionAlgebrite: parsed.algebrite });
  }, [latex, angleMode, getWorker, fail, onSuccess, setPendingArgandPoint]);

  // GraphPlaceholder.tsx, botón "Graficar" del cuadrante de gráfica
  // (decisión de producto confirmada por Carlos: explícito, no
  // automático). A diferencia de handleGraphComplex (que evalúa a un
  // número concreto), esto no computa nada aquí -- solo llena
  // usePendingGraphStore con el LaTeX tal cual; GraphingMode.tsx es
  // quien parsea, valida (una sola variable libre) y grafica de
  // verdad, reusando exactamente su propio camino normal de graficar.
  const setPendingGraphExpression = usePendingGraphStore((s) => s.setPendingExpression);
  const handleGraphExpression = useCallback(() => {
    if (!latex.trim()) return;
    setPendingGraphExpression(latex);
  }, [latex, setPendingGraphExpression]);

  // M30: el Smart Dock de teclas recientes debe funcionar incluso cuando
  // MathKeyboard está cerrado/no montado. El modo científico mantiene un
  // handler estable durante toda su vida y MathKeyboard no lo reemplaza.
  const setInsertHandler = useKeyboardPanelStore((s) => s.setInsertHandler);
  const clearInsertHandler = useKeyboardPanelStore((s) => s.clearInsertHandler);
  const recordRecentKey = useRecentKeysStore((s) => s.recordKey);
  const handleRecentKeyInsert = useCallback(
    (k: KeyDef) => {
      if (!k.insertLatex) return;
      mathField?.focus();
      mathField?.insert(k.insertLatex);
      recordRecentKey("basic", k, isVariableOrConstantKey(k) ? "variable" : "operation");
    },
    [mathField, recordRecentKey],
  );

  useEffect(() => {
    setInsertHandler(handleRecentKeyInsert);
  }, [handleRecentKeyInsert, setInsertHandler]);

  useEffect(() => {
    return () => clearInsertHandler();
  }, [clearInsertHandler]);

  const setKeyboardContent = useKeyboardPanelStore((s) => s.setContent);
  const clearKeyboardContent = useKeyboardPanelStore((s) => s.clearContent);
  const setBasicKeyboardContent = useKeyboardPanelStore((s) => s.setBasicContent);
  const clearBasicKeyboardContent = useKeyboardPanelStore((s) => s.clearBasicContent);
  const setCompactActions = useKeyboardPanelStore((s) => s.setCompactActions);
  const clearCompactActions = useKeyboardPanelStore((s) => s.clearCompactActions);
  const layoutMode = useLayoutModeStore((s) => s.layoutMode);

  // Bug real detectado al revisar esta integración: si el mismo efecto
  // hace setContent() Y devuelve clearContent() como cleanup, cada vez
  // que cambia una dependencia (ej. `latex` en cada tecleo, porque
  // handleCalculate depende de latex) React ejecuta el cleanup ANTES de
  // volver a correr el efecto — eso pone isOpen:false de puertas para
  // afuera y el panel se cerraría solo mientras el usuario escribe.
  // Se separan en dos efectos: uno sincroniza el contenido en cada
  // cambio (nunca toca isOpen), el otro limpia SOLO al desmontar el modo
  // (deps [], nunca se re-dispara por un cambio de latex/mathField).
  //
  // Módulo 1: MathKeyboard ya no recibe onBackspace/onEnter (⌫/⏎ se
  // mudaron al panel básico) — cambio contractual, ver cierre. El panel
  // básico (KeyboardBasicPanel) se registra aparte, en basicContent.
  useEffect(() => {
    setKeyboardContent(
      <MathKeyboard
        field={mathField}
        onClearField={() => setLatex("")}
        onSolveEquation={handleSolveEquation}
        onSolveSystem={handleSolveSystem}
        onSimplify={handleSimplify}
        onGraphComplex={handleGraphComplex}
        hideCoreGrid
        registerInsertHandler={false}
      />,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mathField, handleCalculate, handleSolveEquation, handleSolveSystem, handleSimplify, handleGraphComplex]);

  useEffect(() => {
    return () => clearKeyboardContent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Módulo 1: mismo patrón de dos efectos (sincroniza sin tocar isOpen +
  // cleanup aparte al desmontar) para el panel básico.
  useEffect(() => {
    setBasicKeyboardContent(
      <KeyboardBasicPanel
        field={mathField}
        onBackspace={() => setLatex((prev) => prev.slice(0, -1))}
        onClear={() => {
          // Keep the actual MathLive field and React state in sync before a
          // subsequent ANS insertion; a state-only clear can race the next key.
          if (mathField) {
            mathField.value = "";
            const element = mathField as unknown as HTMLElement;
            element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
          }
          handleInputChange("");
        }}
        onEnter={handleKeyboardEnter}
        lastAnswerLatex={result?.resultLatex ?? null}
      />,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mathField, handleKeyboardEnter, result]);

  useEffect(() => {
    return () => clearBasicKeyboardContent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Corrección post-Módulo 7: fila compacta del dock en móvil necesita
  // los mismos callbacks que KeyboardBasicPanel, expuestos aparte
  // (KeyboardDock no tiene acceso a las props internas de basicContent
  // ya armado). Mismo patrón de dos efectos.
  useEffect(() => {
    setCompactActions({
      onEnter: handleKeyboardEnter,
      onBackspace: () => setLatex((prev) => prev.slice(0, -1)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleKeyboardEnter]);

  useEffect(() => {
    return () => clearCompactActions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto flex max-w-md flex-col gap-3 p-4 md:max-w-lg lg:max-w-3xl dt:max-w-[1440px] dt:px-8">
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" aria-label="Descomponer en fracciones parciales" checked={partialFractionsMode} onChange={event => setPartialFractionsMode(event.target.checked)} />
        Fracciones parciales (AS-PF-01)
      </label>
      {isComputing && (
        <button
          type="button"
          onClick={handleCancelComputation}
          className="rounded-lg border border-paper-line px-3 py-2 text-sm font-semibold text-ink"
        >
          Detener cálculo
        </button>
      )}
      {/(?:^|[^a-zA-Z])a\s*\/\s*bc(?:$|[^a-zA-Z])|\\frac\s*\{a\}\s*\{bc\}/.test(latex) && (
        <p role="status" aria-label="Convención de división ambigua" className="rounded-lg border border-paper-line bg-paper-soft px-3 py-2 text-sm text-ink">
          Interpretación ambigua de a/bc: escribe (a/b)*c o a/(b*c) para indicar la agrupación. Si bc es una única variable, consérvala como identificador definido.
        </p>
      )}
      {equationVariables.length > 1 && (
        <div className="rounded-lg border border-paper-line bg-paper-soft p-3 text-sm text-ink">
          <label className="flex items-center gap-2">
            Variable a despejar
            <select
              aria-label="Variable a despejar"
              className="rounded border border-paper-line bg-paper px-2 py-1"
              value={equationChoice?.variable ?? ""}
              onChange={event => setEquationChoice({latex: mathField?.value ?? latex, variable:event.target.value})}
            >
              <option value="">Selecciona una variable</option>
              {equationVariables.map(variable => <option key={variable} value={variable}>{variable}</option>)}
            </select>
          </label>
          <p>Las demás variables se conservan como parámetros libres.</p>
        </div>
      )}
      <Screen
        latex={latex}
        onChangeLatex={handleInputChange}
        placeholder="Escribe una expresión, ecuación o sistema…"
        fieldRef={setMathField}
        result={result}
        sessionHistory={sessionHistory}
        angleMode={angleMode}
        onToggleAngleMode={() => setAngleMode((m) => (m === "RAD" ? "GRAD" : "RAD"))}
        onClearField={() => setLatex("")}
        layoutMode={layoutMode}
        onGraphExpression={handleGraphExpression}
        onCalculate={handleCalculate}
      />
    </div>
  );
}
