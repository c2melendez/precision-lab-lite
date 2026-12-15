import { useState } from "react";
import { StaticMath } from "./StaticMath";
import type { MathResult } from "../types";

// spec v10 §11: el usuario alterna entre formatos sin recalcular.
//
// Fase 2.6 (fix real del bug de display de fracciones, ver StaticMath.tsx
// para la explicación completa): antes usaba convertLatexToMarkup +
// dangerouslySetInnerHTML, que seguía rompiéndose en casos reales pese a
// tener el CSS de MathLive importado (Fase 2.5). Ahora usa <StaticMath>,
// que renderiza en Shadow DOM — inmune al CSS de la página.
// "dec" usa decimalApprox como segundo fallback cuando no hay `fraction`
// (resultado simbólico, ej. sin(pi/4)) — antes caía directo a resultLatex
// y mostraba el mismo string simbólico en las 4 pestañas.
//
// Ya no trae su propio fondo/padding/sombra: vive anidado dentro de
// Screen.tsx, que es quien da el contenedor "pantalla" único (spec UX
// estilo ClassCalc, decisión del mockup).

type AnswerFormat = "dec" | "frac" | "scn" | "sqrt";

export function formatScientificResult(source: string): string | null {
  const normalized = source.replace(/…|\.\.\./g, "");
  const value = Number(normalized);
  if (!normalized.trim() || !Number.isFinite(value)) return null;
  const [mantissa, exponent] = value.toExponential(9).split("e");
  return mantissa + "\\times10^{" + Number(exponent) + "}";
}

export function ResultPanel({ result }: { result: MathResult | null }) {
  const [format, setFormat] = useState<AnswerFormat>("dec");
  // Antes: "frac" siempre mostraba mixta cuando estaba disponible
  // (mixedLatex ?? improperLatex), sin forma de pedir la impropia. El
  // usuario pidió explícitamente poder elegir — ahora hay un toggle
  // chico que solo aparece cuando realmente hay una forma mixta posible
  // (fracción impropia: |numerador| >= denominador).
  const [showMixed, setShowMixed] = useState(true);
  const [symbolicView, setSymbolicView] = useState<"original" | "result">("result");

  if (!result) {
    return <p className="py-1 text-right text-sm text-muted">Escribe una expresión y presiona Calcular.</p>;
  }

  if (!result.success) {
    return (
      <div role="alert" aria-live="assertive" aria-atomic="true" className="py-1 text-right text-red-600">
        <p className="text-sm font-semibold">No se pudo calcular ({result.errorCode})</p>
        <p className="text-xs text-red-500">{result.errorMessage}</p>
      </div>
    );
  }

  function renderValue(): { latex: string; isPlainNumber: boolean } {
    if (format === "frac" && result?.fraction) {
      const hasMixed = result.fraction.mixedLatex !== null;
      const latex = hasMixed && showMixed ? result.fraction.mixedLatex! : result.fraction.improperLatex;
      return { latex, isPlainNumber: false };
    }
    if (format === "scn") {
      // fraction.decimal y decimalApprox pueden traer "…" al final cuando
      // el motor truncó un decimal periódico (fractions.ts / Fase E en
      // algebriteClient.ts) — Number() necesita el string limpio.
      const source = result?.decimalApprox ?? result?.fraction?.decimal ?? result?.resultLatex ?? "";
      const formatted = formatScientificResult(source);
      return formatted !== null
        ? { latex: formatted, isPlainNumber: false }
        : { latex: result?.resultLatex ?? "", isPlainNumber: false };
    }
    if (format === "dec") {
      // Orden de fallback: fracción exacta -> decimal, luego float()
      // forzado sobre un resultado simbólico (Fase E), y solo si ninguno
      // de los dos existe, el resultado tal cual (mejor que nada).
      if (result?.fraction) return { latex: result.fraction.decimal, isPlainNumber: true };
      if (result?.decimalApprox) return { latex: result.decimalApprox, isPlainNumber: true };
      return { latex: result?.resultLatex ?? "", isPlainNumber: false };
    }
    // "sqrt", o "frac" sin datos de fracción disponibles: se muestra el
    // resultado tal cual lo devolvió el motor (ya es LaTeX real).
    return { latex: result?.resultLatex ?? "", isPlainNumber: false };
  }

  // Las vistas simbólicas son contextuales: cuando el resultado no es
  // numérico y conocemos la interpretación del motor, se ofrece
  // "Original" junto a la forma calculada. Los formatos dec/frac/scn
  // siguen siendo la familia correcta para resultados numéricos.
  const hasSymbolicViews =
    Boolean(result.interpretedLatex) &&
    result.fraction === undefined &&
    result.decimalApprox === undefined;
  const rendered = renderValue();
  const latex =
    hasSymbolicViews && symbolicView === "original"
      ? result.interpretedLatex!
      : rendered.latex;
  const isPlainNumber = hasSymbolicViews ? false : rendered.isPlainNumber;

  return (
    <div className="pt-1" role="status" aria-live="polite" aria-atomic="true" data-result-request-id={result.requestId} data-result-reentry-latex={result.resultLatex ?? ""}>
      {result.confidence === "NUMERIC_FALLBACK" && (
        <p className="mb-1.5 inline-block rounded bg-marker-soft px-2 py-0.5 text-xs text-marker-text">
          Aproximado numéricamente (no resuelto simbólicamente)
        </p>
      )}
      {/* Fase R, Módulo R0: a11y-scale-result-3xl reemplaza a text-3xl —
          mismo tamaño exacto por defecto, ahora escalable. */}
      <div className="flex items-end justify-between gap-3">
        {isPlainNumber ? (
          <span className="a11y-scale-result-3xl ml-auto font-mono font-medium text-ink">{latex}</span>
        ) : (
          <StaticMath latex={latex} className="a11y-scale-result-3xl ml-auto font-mono text-ink" />
        )}
      </div>
      {result.degreeDisplay && symbolicView === "result" && (
        <p className="mt-1 text-right text-sm text-muted" aria-label="Ángulo en grados">Ángulo en grados: ≈ {result.degreeDisplay}</p>
      )}
      {format === "frac" && result.fraction?.mixedLatex !== null && result.fraction && (
        <div className="mt-1 flex justify-end">
          <button
            onClick={() => setShowMixed((v) => !v)}
            className="text-xs text-muted underline decoration-dotted hover:text-marker"
          >
            {showMixed ? "ver como impropia" : "ver como mixta"}
          </button>
        </div>
      )}
      {result.domainConditions && result.domainConditions.length > 0 && (
        <div className="mt-2 rounded border border-paper-line px-2 py-1.5 text-right">
          <p className="mb-1 text-xs font-semibold text-ink">Restricciones del dominio</p>
          <div className="space-y-1">
            {result.domainConditions.map((condition, index) => (
              <div key={`${condition.kind}-${index}`}>
                <StaticMath latex={condition.latex} className="text-sm text-muted" />
                {condition.kind === "domain" && condition.text.startsWith("Convención ") && (
                  <p data-domain-convention className="mt-1 text-xs text-muted">
                    {condition.text}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-1.5 flex justify-end gap-3 text-xs text-muted">
        {hasSymbolicViews ? (
          <>
            <button
              type="button"
              onClick={() => setSymbolicView("original")}
              aria-pressed={symbolicView === "original"}
              className={symbolicView === "original" ? "font-semibold text-marker" : "hover:text-ink"}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => setSymbolicView("result")}
              aria-pressed={symbolicView === "result"}
              className={symbolicView === "result" ? "font-semibold text-marker" : "hover:text-ink"}
            >
              {result.resultViewLabel ?? "Resultado"}
            </button>
          </>
        ) : (
          (["dec", "frac", "scn", "sqrt"] as AnswerFormat[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              aria-pressed={format === f}
              className={format === f ? "font-semibold text-marker" : "hover:text-ink"}
            >
              {f}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
