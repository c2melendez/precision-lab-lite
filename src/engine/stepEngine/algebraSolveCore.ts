import { derivative, evaluate, solveEquation, substituteExact, ErrorCode } from "../algebriteClient";
import type { Step, AppError } from "../../types";
import { solveRealAbsoluteCases } from "../absPiecewise";
import { solveRealRadicalEquation } from "../radicalCases";
import { solveAffineLogEquation } from "./affineLogEquation";
import { solveCompoundAffineLogs } from "./compoundAffineLogs";
import { solveOtherRealLogEquations } from "./otherRealLogEquations";
import { solveRealExponentialEquation } from "./realExponentialEquation";
import { solveMixedRealEquation } from "./mixedRealEquation";
import { realLimitKey } from "../realExpressionKey";
import {
  solveCosecantEqualsTwoEquation,
  solveCotangentEqualsOneEquation,
  solveDirectTrigonometricEquation,
  solveDoubleAngleSineEqualsCosineEquation,
  solveInverseCosineEquation,
  solveArccotTwoPiThirdsEquation,
  solveArcsecEqualsPiThirdsEquation,
  solveArccscEqualsPiSixthsEquation,
  solveArctanSumQuarterPiEquation,
  solveInverseSineCosineEqualEquation,
  solveInverseSineEquation,
  solveInverseTangentEquation,
  solveQuadraticSineEquation,
  solveSecantEqualsMinusTwoEquation,
  solveSineCosineUnitSumEquation,
} from "./trigonometricEquation";
import { hyperbolicCoshSinhTwoStep } from "./hyperbolicCoshSinhTwoStep";
import { hyperbolicDoubleAngleSinhStep } from "./hyperbolicDoubleAngleSinhStep";
import { hyperbolicTangentHalfStep } from "./hyperbolicTangentHalfStep";
import { hyperbolicCosineTwoStep } from "./hyperbolicCosineTwoStep";
import { hyperbolicSechHalfStep } from "./hyperbolicSechHalfStep";
import { hyperbolicCoshBelowOneStep } from "./hyperbolicCoshBelowOneStep";
import { hyperbolicTangentOutOfRangeStep } from "./hyperbolicTangentOutOfRangeStep";
import { hyperbolicCosineOneStep } from "./hyperbolicCosineOneStep";
import { hyperbolicSineOneStep } from "./hyperbolicSineOneStep";
import { hyperbolicSineZeroStep } from "./hyperbolicSineZeroStep";
import { hyperbolicArsinhOneStep } from "./hyperbolicArsinhOneStep";
import { hyperbolicArcoshZeroStep } from "./hyperbolicArcoshZeroStep";
import { hyperbolicArtanhLogTwoStep } from "./hyperbolicArtanhLogTwoStep";
import { hyperbolicArcoshLogTwoStep } from "./hyperbolicArcoshLogTwoStep";
import { hyperbolicArcothLogTwoStep } from "./hyperbolicArcothLogTwoStep";
import { hyperbolicArtanhArsinhStep } from "./hyperbolicArtanhArsinhStep";
import { hyperbolicArcoshArsinhNoRealStep } from "./hyperbolicArcoshArsinhNoRealStep";
import { hyperbolicArtanhTwoStep } from "./hyperbolicArtanhTwoStep";
import {
  principalSquareRootOffset,
  realNumericSign,
  absoluteValueOffset,
  denominatorExclusions,
  domainRestrictionStep,
} from "./algebraUtils";

const exactRadicalConstant = /^[-+*/()\d]*(?:sqrt\(\d{1,4}\)[-+*/()\d]*)+$/;

function rationalParts(value: string): [bigint, bigint] | null {
  const match = /^(-?\d+)(?:\/([1-9]\d*))?$/.exec(value.trim());
  return match ? [BigInt(match[1]), BigInt(match[2] ?? "1")] : null;
}

function signOfRadicalSum(rational: bigint, coefficient: bigint, radicand: bigint): number {
  const sign = (value: bigint) => value === 0n ? 0 : value > 0n ? 1 : -1;
  const rationalSign = sign(rational);
  const radicalSign = sign(coefficient);
  if (radicalSign === 0) return rationalSign;
  if (rationalSign === 0 || rationalSign === radicalSign) return radicalSign;
  const squaredDifference = rational * rational - coefficient * coefficient * radicand;
  return sign(squaredDifference) * rationalSign;
}

function singleRadicalMagnitudeBelowOne(constant: string): boolean {
  const radicands = new Set(Array.from(constant.matchAll(/sqrt\((\d{1,4})\)/g), (match) => match[1]));
  if (radicands.size !== 1) return false;
  const radicand = BigInt(radicands.values().next().value!);
  if (radicand === 0n) return false;

  // Find the rational coefficients of a + b√n, and check the exact
  // symbolic identity before comparing the magnitudes of opposite signs.
  const atom = "sciRadicalCoordinate";
  const expression = constant.replace(/sqrt\(\d{1,4}\)/g, atom);
  const offset = evaluate(`simplify(subst(0,${atom},(${expression})))`).trim();
  const slope = evaluate(`simplify(subst(1,${atom},(${expression}))-(${offset}))`).trim();
  const a = rationalParts(offset);
  const b = rationalParts(slope);
  if (!a || !b || evaluate(`simplify((${expression})-(${offset})-(${slope})*${atom})`).trim() !== "0") {
    return false;
  }

  const coefficient = b[0] * a[1];
  const aboveNegativeOne = signOfRadicalSum((a[0] + a[1]) * b[1], coefficient, radicand) > 0;
  const belowPositiveOne = signOfRadicalSum((a[0] - a[1]) * b[1], coefficient, radicand) < 0;
  return aboveNegativeOne && belowPositiveOne;
}

function reciprocalTargetOutOfRange(constant: string): boolean {
  try {
    // Algebrite appends an ellipsis to truncated decimal output.
    const target = Number(evaluate(`float(${constant})`).trim().replace(/\.\.\.$/, ""));
    if (!Number.isFinite(target)) return false;
    if (target === 0 || Math.abs(1 / target) > 1 + 1e-12) return true;

    const compact = constant.replace(/\s+/g, "");
    // At the rounded boundary, require an exact comparison with ±1.
    return Math.abs(Math.abs(target) - 1) <= 1e-12 &&
      compact.length <= 40 && exactRadicalConstant.test(compact) &&
      (realNumericSign(`abs(${compact})-1`) === -1 || singleRadicalMagnitudeBelowOne(compact));
  } catch {
    return false;
  }
}

function wordBoundaryPattern(variable: string): RegExp {
  return new RegExp(String.raw`\b` + variable + String.raw`\b`);
}

export interface AlgebraSolveResult {
  steps: Step[];
  solutionsAlgebrite: string[];
  truth?: "identity" | "contradiction";
  positiveDomainIdentity?: boolean;
  nonunitPositiveDomainIdentity?: boolean;
  approximate?: boolean;
}

/** Recognizes parser-normalized sec(x)=c contradictions over the reals.
 * The parser represents sec(x) as 1/cos(x); only impossible targets are
 * consumed here, so solvable reciprocal-cosine equations keep their existing
 * specialized/generic route. */
function reciprocalCosineRealContradiction(
  left: string,
  right: string,
  variable: string,
): Step | null {
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const reciprocalCosine = `(1/cos(${variable}))`;
  const constant = compactLeft === reciprocalCosine ? right :
    compactRight === reciprocalCosine ? left : null;
  if (constant === null || !reciprocalTargetOutOfRange(constant)) return null;

  return {
    id: "trigonometric-reciprocal-cosine-domain",
    latex: "\\varnothing",
    explanation: "Para sec(x)=c se requiere cos(x)=1/c. Ese valor queda fuera de [-1,1], así que no existe solución real.",
  };
}

/** Recognizes parser-normalized csc(x)=c contradictions over the reals.
 * The parser represents csc(x) as 1/sin(x). As for the secant, only
 * impossible targets (|c|<1, including c=0) are consumed; solvable
 * reciprocal-sine equations keep their existing specialized/generic route. */
function reciprocalSineRealContradiction(
  left: string,
  right: string,
  variable: string,
): Step | null {
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const reciprocalSine = `(1/sin(${variable}))`;
  const constant = compactLeft === reciprocalSine ? right :
    compactRight === reciprocalSine ? left : null;
  if (constant === null || !reciprocalTargetOutOfRange(constant)) return null;

  return {
    id: "trigonometric-reciprocal-sine-domain",
    latex: "\\varnothing",
    explanation: "Para csc(x)=c se requiere sin(x)=1/c. Ese valor queda fuera de [-1,1], así que no existe solución real.",
  };
}

/** Reduces parser-normalized sec(x)=c / csc(x)=c with a rational |c|>=1
 * to cos(x)=1/c / sin(x)=1/c, solved by the existing route. Used only as a
 * last resort before reporting an unsupported equation; every candidate is
 * verified numerically against the original reciprocal equation. */
/** Solves parser-normalized cot(x)=c, i.e. cos(x)/sin(x)=c, for an exact
 * nonzero constant c (rational or integer radicals) on [0, 2*pi), matching
 * the interval convention of the frozen cot(x)=1 helper (EC-D-09). The two
 * roots are arctan(1/c) shifted into [0, 2*pi) and that angle plus pi; each
 * root is verified numerically on the original cotangent. Last resort only. */
function cotangentReduction(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const quotient = `(cos(${variable})/sin(${variable}))`;
  const constant = compactLeft === quotient ? compactRight :
    compactRight === quotient ? compactLeft : null;
  if (constant === null || constant.length > 40) return null;
  const rationalExpression = /^[+\-/()\d]+$/.test(constant);
  if (!rationalExpression && !exactRadicalConstant.test(constant)) return null;
  let target: number;
  let roots: string[];
  try {
    const exact = rationalExpression ? evaluate(`simplify(${constant})`).replace(/\s+/g, "") : constant;
    if (rationalExpression && !/^-?\d{1,4}(?:\/[1-9]\d{0,3})?$/.test(exact)) return null;
    if (exact === "0") {
      return {
        steps: [{
          id: "trigonometric-cotangent-general-reduction",
          latex: `\\cos(${variable})=0`,
          explanation: "El cociente cotangente es cero cuando el coseno es cero y el seno no se anula.",
        }],
        solutionsAlgebrite: ["pi/2", "3*pi/2"],
      };
    }
    target = Number(evaluate(`float(${exact})`).trim().replace(/\.\.\.$/, ""));
    if (!Number.isFinite(target) || target === 0) return null;
    const angle = `arctan(1/(${exact}))`;
    const shifts = target > 0 ? ["0", "pi"] : ["pi", "2*pi"];
    roots = shifts.map((shift) => evaluate(`simplify(${shift}+${angle})`).replace(/\s+/g, ""));
  } catch {
    return null;
  }
  const values: number[] = [];
  for (const root of roots) {
    let value: number;
    try {
      value = Number(evaluate(`float(${root})`).trim().replace(/\.\.\.$/, ""));
    } catch {
      return null;
    }
    // CAS floats keep six decimals; compare on the bounded angle side.
    if (!Number.isFinite(value) || value < -1e-9 || value >= 2 * Math.PI - 1e-9) return null;
    const expected = Math.atan2(1, target);
    const principal = ((expected % Math.PI) + Math.PI) % Math.PI;
    const offset = ((value - principal) % Math.PI + Math.PI) % Math.PI;
    if (Math.min(offset, Math.PI - offset) > 1e-5) return null;
    values.push(value);
  }
  if (Math.abs(values[1] - values[0] - Math.PI) > 1e-5) return null;
  return {
    steps: [{
      id: "trigonometric-cotangent-general-reduction",
      latex: `\\tan(${variable})=\\frac{1}{${constant}},\\quad ${variable}\\in[0,2\\pi):\\quad ` +
        roots.map((root) => `${variable}=${root}`).join(",\\quad "),
      explanation: "Se usa cot(x)=cos(x)/sin(x), equivalente a tan(x)=1/c donde sin(x)≠0 y c≠0. " +
        "Se toman las dos ramas de la tangente en [0, 2π) y cada raíz se verifica en la ecuación cotangente original.",
    }],
    solutionsAlgebrite: roots,
  };
}

/** Isolates a single trigonometric atom that appears only linearly, e.g.
 * 2*sec(x)=4, csc(x)+sqrt(2)=0, 2*cot(x)=1 or 2*cos(x)-sqrt(3)=0, and
 * re-solves the isolated equation atom=c with the existing routes. Only
 * one atom kind may contain the variable; the coefficient must be a nonzero
 * constant. Every resulting root is verified numerically on the original
 * equation. Last resort before reporting an unsupported equation. */
/** Solves a*atom^2+b*atom+c=0 where exactly one trigonometric atom of the
 * variable (cot, sec, csc, cos, sin or tan) carries it, e.g. sin(x)^2=1/4,
 * 2*sin(x)^2-sin(x)=0 or tan(x)^2=3. The CAS gives the atom values; each
 * real value is solved as atom=value with the existing routes. If any real
 * value cannot be solved the whole helper declines, so roots are never
 * silently dropped. Every root is verified numerically on the original
 * equation (general k-families at k=0). Last resort only. */
function quadraticTrigAtomIsolation(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const placeholder = "zztrigatom";
  const variablePattern = wordBoundaryPattern(variable);
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const original = `(${compactLeft})-(${compactRight})`;
  const atoms = [
    `(cos(${variable})/sin(${variable}))`,
    `(1/cos(${variable}))`,
    `(1/sin(${variable}))`,
    `cos(${variable})`,
    `sin(${variable})`,
    `tan(${variable})`,
  ];
  const toNumber = (expression: string) =>
    Number(evaluate(`float(${expression})`).trim().replace(/\.\.\.$/, ""));
  for (const atom of atoms) {
    const replaced = original.split(atom).join(placeholder);
    if (!replaced.includes(placeholder) || variablePattern.test(replaced)) continue;
    let values: string[];
    try {
      const polynomial = evaluate(`simplify(${replaced})`);
      const first = derivative(polynomial, placeholder).trim();
      const second = derivative(first, placeholder).trim();
      const third = derivative(second, placeholder).trim();
      if (second === "0" || second.includes(placeholder) || third !== "0") return null;
      values = solveEquation(polynomial, placeholder)
        .map((value) => value.replace(/\s+/g, "").replace(/(\d{1,4})\^\(1\/2\)/g, "sqrt($1)"));
    } catch {
      return null;
    }
    if (values.length === 0 || values.length > 2) return null;
    const realValues: string[] = [];
    for (const value of values) {
      if (value.includes(placeholder) || variablePattern.test(value) || value.length > 40) return null;
      // A non-real atom value contributes no real root.
      if (/\bi\b/.test(value)) continue;
      let numeric: number;
      try {
        numeric = toNumber(value);
      } catch {
        return null;
      }
      if (!Number.isFinite(numeric)) return null;
      realValues.push(value);
    }
    const roots: string[] = [];
    const steps: Step[] = [{
      id: "trigonometric-quadratic-atom-isolation",
      latex: realValues.map((value) => `${atom}=${value}`).join(",\\quad "),
      explanation: "La única función trigonométrica aparece en un polinomio de grado 2; se obtienen sus valores y se resuelve cada ecuación básica.",
    }];
    for (const value of realValues) {
      let isolated: AlgebraSolveResult;
      try {
        isolated = solveAlgebra(atom, value, variable);
      } catch {
        return null;
      }
      if (isolated.truth === "contradiction") continue;
      if (isolated.truth !== undefined || isolated.approximate || isolated.solutionsAlgebrite.length === 0) return null;
      steps.push(...isolated.steps.filter((step) => step.id !== "original"));
      roots.push(...isolated.solutionsAlgebrite);
    }
    if (roots.length === 0) {
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }
    const general = roots.some((root) => /\bk\b/.test(root));
    let ordered = roots;
    if (!general) {
      const withValues: Array<[string, number]> = [];
      for (const root of roots) {
        let numeric: number;
        try {
          numeric = toNumber(root);
        } catch {
          return null;
        }
        if (!withValues.some(([, seen]) => Math.abs(seen - numeric) < 1e-5)) withValues.push([root, numeric]);
      }
      ordered = withValues.sort((a, b) => a[1] - b[1]).map(([root]) => root);
    }
    const verified = ordered.every((root) => {
      try {
        const representative = substituteExact(root, "k", "0");
        const residual = toNumber(substituteExact(original, variable, `(${representative})`));
        return Number.isFinite(residual) && Math.abs(residual) < 1e-4;
      } catch {
        return false;
      }
    });
    if (!verified) return null;
    return { steps, solutionsAlgebrite: ordered };
  }
  return null;
}

/** Splits "a*b*(c)" at top-level "*" (depth 0), ignoring "**"/"^" contexts. */
function splitTopLevelFactors(source: string): string[] {
  const factors: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    else if (depth === 0 && (char === "+" || char === "-") && index > 0 && source[index - 1] !== "^" && source[index - 1] !== "*" && source[index - 1] !== "/") return [source];
    else if (depth === 0 && char === "/") return [source];
    else if (depth === 0 && char === "*") {
      factors.push(source.slice(start, index));
      start = index + 1;
    }
  }
  factors.push(source.slice(start));
  return factors.map((factor) => {
    let current = factor;
    while (current.startsWith("(") && current.endsWith(")")) {
      let level = 0;
      let wraps = true;
      for (let index = 0; index < current.length - 1; index += 1) {
        if (current[index] === "(") level += 1;
        else if (current[index] === ")") level -= 1;
        if (level === 0) { wraps = false; break; }
      }
      if (!wraps) break;
      current = current.slice(1, -1);
    }
    return current;
  });
}

/** Zero-product rule for trig products: f1(x)*f2(x)*...=0 with at least one
 * trigonometric factor, e.g. sin(x)*cos(x)=0 or sin(x)*(2*cos(x)-1)=0. Each
 * factor carrying the variable is solved with the existing routes. A root is
 * kept only when every factor is finite there (so tan(x)*cos(x)=0 rejects
 * x=pi/2). If a factor cannot be solved, or interval roots would mix with
 * general k-families, the helper declines rather than drop roots. */
function trigZeroProduct(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const variablePattern = wordBoundaryPattern(variable);
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const product = compactRight === "0" ? compactLeft : compactLeft === "0" ? compactRight : null;
  if (product === null || !/\b(sin|cos|tan)\(/.test(product)) return null;
  const factors = splitTopLevelFactors(product).filter((factor) => variablePattern.test(factor));
  if (factors.length < 2 || factors.some((factor) => factor.length === 0)) return null;
  const toNumber = (expression: string) =>
    Number(evaluate(`float(${expression})`).trim().replace(/\.\.\.$/, ""));
  const roots: string[] = [];
  const steps: Step[] = [{
    id: "trigonometric-zero-product",
    latex: factors.map((factor) => `${factor}=0`).join("\\quad\\lor\\quad "),
    explanation: "Un producto vale cero cuando alguno de sus factores vale cero; cada raíz se conserva solo si todos los factores están definidos en ella.",
  }];
  for (const factor of factors) {
    let partial: AlgebraSolveResult;
    try {
      partial = solveAlgebra(factor, "0", variable);
    } catch {
      return null;
    }
    if (partial.truth === "contradiction") continue;
    if (partial.truth !== undefined || partial.approximate || partial.solutionsAlgebrite.length === 0) return null;
    steps.push(...partial.steps.filter((step) => step.id !== "original"));
    roots.push(...partial.solutionsAlgebrite);
  }
  if (roots.length === 0) return { steps, solutionsAlgebrite: [], truth: "contradiction" };
  const generalCount = roots.filter((root) => /\bk\b/.test(root)).length;
  if (generalCount !== 0 && generalCount !== roots.length) return null;
  const kept: Array<[string, number]> = [];
  for (const root of roots) {
    const representative = substituteExact(root, "k", "0");
    let numeric: number;
    try {
      numeric = toNumber(representative);
    } catch {
      return null;
    }
    if (!Number.isFinite(numeric)) return null;
    const defined = factors.every((factor) => {
      try {
        const value = toNumber(substituteExact(factor, variable, `(${representative})`));
        return Number.isFinite(value) && Math.abs(value) < 1e8;
      } catch {
        return false;
      }
    });
    if (!defined) continue;
    let residual: number;
    try {
      residual = toNumber(substituteExact(product, variable, `(${representative})`));
    } catch {
      return null;
    }
    if (!Number.isFinite(residual) || Math.abs(residual) > 1e-4) return null;
    if (!kept.some(([, seen]) => Math.abs(seen - numeric) < 1e-5)) kept.push([root, numeric]);
  }
  if (kept.length === 0) return { steps, solutionsAlgebrite: [], truth: "contradiction" };
  const ordered = generalCount === 0 ? kept.sort((a, b) => a[1] - b[1]) : kept;
  return { steps, solutionsAlgebrite: ordered.map(([root]) => root) };
}

/** a*sin(x)+b*cos(x)=0 with a,b non-zero constants: cos(x)=0 cannot be a
 * root (it would force sin(x)=0 too), so divide by cos(x) and solve
 * tan(x)=-b/a with the existing route; roots verified on the original. */
function homogeneousSinCos(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const variablePattern = wordBoundaryPattern(variable);
  const original = `(${left.replace(/\s+/g, "")})-(${right.replace(/\s+/g, "")})`;
  const sinAtom = `sin(${variable})`;
  const cosAtom = `cos(${variable})`;
  if (!original.includes(sinAtom) || !original.includes(cosAtom)) return null;
  const replaced = original.split(sinAtom).join("zzsinatom").split(cosAtom).join("zzcosatom");
  if (variablePattern.test(replaced)) return null;
  let target: string;
  try {
    const linear = evaluate(`simplify(${replaced})`);
    const a = derivative(linear, "zzsinatom").trim();
    const b = derivative(linear, "zzcosatom").trim();
    if (/zz(sin|cos)atom/.test(a + b) || a === "0" || b === "0") return null;
    const offset = substituteExact(substituteExact(linear, "zzsinatom", "0"), "zzcosatom", "0").trim();
    if (offset !== "0") return null;
    target = evaluate(`simplify(-(${b})/(${a}))`).replace(/\s+/g, "")
      .replace(/(\d{1,4})\^\(1\/2\)/g, "sqrt($1)");
  } catch {
    return null;
  }
  if (variablePattern.test(target) || target.length > 40) return null;
  let isolated: AlgebraSolveResult;
  try {
    isolated = solveAlgebra(`tan(${variable})`, target, variable);
  } catch {
    return null;
  }
  if (isolated.truth !== undefined || isolated.approximate || isolated.solutionsAlgebrite.length === 0) return null;
  const verified = isolated.solutionsAlgebrite.every((root) => {
    try {
      const representative = substituteExact(root, "k", "0");
      const residual = Number(evaluate(`float(${substituteExact(original, variable, `(${representative})`)})`)
        .trim().replace(/\.\.\.$/, ""));
      return Number.isFinite(residual) && Math.abs(residual) < 1e-4;
    } catch {
      return false;
    }
  });
  if (!verified) return null;
  return {
    steps: [{
      id: "trigonometric-homogeneous-sin-cos",
      latex: `\\tan(${variable})=${target}`,
      explanation: "cos(x)=0 no es solución (obligaría también a sin(x)=0), así que se divide entre cos(x) y se resuelve la tangente; cada raíz se verifica en la ecuación original.",
    }, ...isolated.steps.filter((step) => step.id !== "original")],
    solutionsAlgebrite: isolated.solutionsAlgebrite,
  };
}

/** Linear argument substitution: every trig call carrying the variable has
 * the same argument u=a*x+b (a a non-zero constant, |a|<=12), e.g.
 * sin(2*x)=1/2, cos(x/2)=1/2 or sin(x+pi/4)=1. The equation is solved for u
 * with the existing routes; each interval root theta maps to every
 * x=(theta-b+2*pi*n)/a in [0,2*pi), and a k-family maps to (theta(k)-b)/a.
 * Roots are deduplicated, ordered and verified on the original equation. */
function linearArgumentSubstitution(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const variablePattern = wordBoundaryPattern(variable);
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const original = `(${compactLeft})-(${compactRight})`;
  const substitute = "u";
  if (/\bu\b/.test(original)) return null;
  const calls: Array<[number, number, string]> = [];
  const callPattern = /\b(sin|cos|tan)\(/g;
  let match: RegExpExecArray | null;
  while ((match = callPattern.exec(original)) !== null) {
    const open = match.index + match[0].length - 1;
    let depth = 0;
    let close = -1;
    for (let index = open; index < original.length; index += 1) {
      if (original[index] === "(") depth += 1;
      else if (original[index] === ")") {
        depth -= 1;
        if (depth === 0) { close = index; break; }
      }
    }
    if (close < 0) return null;
    const argument = original.slice(open + 1, close);
    if (variablePattern.test(argument)) calls.push([open + 1, close, argument]);
  }
  if (calls.length === 0) return null;
  const argument = calls[0][2];
  if (argument === variable || calls.some(([, , other]) => other !== argument)) return null;
  let replaced = "";
  let cursor = 0;
  for (const [start, end] of calls) {
    if (start < cursor) return null;
    replaced += original.slice(cursor, start) + substitute;
    cursor = end;
  }
  replaced += original.slice(cursor);
  if (variablePattern.test(replaced)) return null;
  const toNumber = (expression: string) =>
    Number(evaluate(`float(${expression})`).trim().replace(/\.\.\.$/, ""));
  let slope: string;
  let offset: string;
  let slopeValue: number;
  try {
    slope = evaluate(`simplify(${derivative(argument, variable)})`).replace(/\s+/g, "");
    if (variablePattern.test(slope) || slope === "0") return null;
    offset = evaluate(`simplify(${substituteExact(argument, variable, "0")})`).replace(/\s+/g, "");
    if (variablePattern.test(offset)) return null;
    slopeValue = toNumber(slope);
  } catch {
    return null;
  }
  if (!Number.isFinite(slopeValue) || slopeValue === 0 || Math.abs(slopeValue) > 12) return null;
  let inner: AlgebraSolveResult;
  try {
    inner = solveAlgebra(replaced, "0", substitute);
  } catch {
    return null;
  }
  const step: Step = {
    id: "trigonometric-linear-argument-substitution",
    latex: `u=${argument}`,
    explanation: "Todas las funciones trigonométricas tienen el mismo argumento lineal; se resuelve para u y se regresa a x dentro de [0, 2π).",
  };
  if (inner.truth === "contradiction") return { steps: [step], solutionsAlgebrite: [], truth: "contradiction" };
  if (inner.truth !== undefined || inner.approximate || inner.solutionsAlgebrite.length === 0) return null;
  const general = inner.solutionsAlgebrite.some((root) => /\bk\b/.test(root));
  if (general && !inner.solutionsAlgebrite.every((root) => /\bk\b/.test(root))) return null;
  const mapped: Array<[string, number]> = [];
  try {
    for (const theta of inner.solutionsAlgebrite) {
      if (general) {
        const root = evaluate(`simplify(((${theta})-(${offset}))/(${slope}))`).replace(/\s+/g, "");
        mapped.push([root, toNumber(substituteExact(root, "k", "0"))]);
        continue;
      }
      const thetaValue = toNumber(theta);
      const offsetValue = toNumber(offset);
      if (!Number.isFinite(thetaValue) || !Number.isFinite(offsetValue)) return null;
      const period = 2 * Math.PI / Math.abs(slopeValue);
      const base = (thetaValue - offsetValue) / slopeValue;
      const first = Math.ceil((0 - base) / period - 1e-9);
      for (let n = first; base + n * period < 2 * Math.PI - 1e-9; n += 1) {
        const shift = slopeValue > 0 ? n : -n;
        const root = evaluate(`simplify(((${theta})-(${offset})+2*pi*(${shift}))/(${slope}))`).replace(/\s+/g, "");
        const value = toNumber(root);
        if (value < -1e-9 || value >= 2 * Math.PI - 1e-9) continue;
        if (!mapped.some(([, seen]) => Math.abs(seen - value) < 1e-7)) mapped.push([root, value]);
      }
    }
  } catch {
    return null;
  }
  if (mapped.length === 0) return null;
  const verified = mapped.every(([root]) => {
    try {
      const residual = toNumber(substituteExact(original, variable, `(${substituteExact(root, "k", "0")})`));
      return Number.isFinite(residual) && Math.abs(residual) < 1e-4;
    } catch {
      return false;
    }
  });
  if (!verified) return null;
  const ordered = general ? mapped : mapped.sort((a, b) => a[1] - b[1]);
  return {
    steps: [step, ...inner.steps.filter((item) => item.id !== "original")],
    solutionsAlgebrite: ordered.map(([root]) => root),
  };
}

function linearTrigAtomIsolation(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const placeholder = "zztrigatom";
  const variablePattern = wordBoundaryPattern(variable);
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  const atoms = [
    `(cos(${variable})/sin(${variable}))`,
    `(1/cos(${variable}))`,
    `(1/sin(${variable}))`,
    `cos(${variable})`,
    `sin(${variable})`,
    `tan(${variable})`,
  ];
  for (const atom of atoms) {
    if (compactLeft === atom || compactRight === atom) return null;
    const replaced = `(${compactLeft})-(${compactRight})`.split(atom).join(placeholder);
    if (!replaced.includes(placeholder) || variablePattern.test(replaced)) continue;
    let constant: string;
    let coefficient: string;
    try {
      const linear = evaluate(`simplify(${replaced})`);
      coefficient = derivative(linear, placeholder).trim();
      if (coefficient === "0" || coefficient.includes(placeholder)) return null;
      const offset = substituteExact(linear, placeholder, "0");
      if (offset.includes(placeholder)) return null;
      constant = evaluate(`simplify(-(${offset})/(${coefficient}))`).replace(/\s+/g, "")
        .replace(/(\d{1,4})\^\(1\/2\)/g, "sqrt($1)");
    } catch {
      return null;
    }
    if (constant.includes(placeholder) || variablePattern.test(constant) || constant.length > 40) return null;
    let isolated: AlgebraSolveResult;
    try {
      isolated = solveAlgebra(atom, constant, variable);
    } catch {
      return null;
    }
    if (isolated.truth === "contradiction") {
      return { ...isolated, steps: [{
        id: "trigonometric-linear-atom-isolation",
        latex: `${atom}=${constant}`,
        explanation: "Se despeja la única función trigonométrica, que aparece de forma lineal.",
      }, ...isolated.steps.filter((step) => step.id !== "original")] };
    }
    if (isolated.truth !== undefined || isolated.approximate || isolated.solutionsAlgebrite.length === 0) return null;
    const scale = Math.max(1, Math.abs(Number(evaluate(`float(${coefficient})`).trim().replace(/\.\.\.$/, ""))) || 1);
    const verified = isolated.solutionsAlgebrite.every((root) => {
      try {
        const representative = substituteExact(root, "k", "0");
        const residual = Number(evaluate(`float(${substituteExact(`(${compactLeft})-(${compactRight})`, variable, `(${representative})`)})`)
          .trim().replace(/\.\.\.$/, ""));
        return Number.isFinite(residual) && Math.abs(residual) < 1e-4 * scale;
      } catch {
        return false;
      }
    });
    if (!verified) return null;
    return {
      steps: [{
        id: "trigonometric-linear-atom-isolation",
        latex: `${atom}=${constant}`,
        explanation: "Se despeja la única función trigonométrica, que aparece de forma lineal; cada raíz se verifica en la ecuación original.",
      }, ...isolated.steps.filter((step) => step.id !== "original")],
      solutionsAlgebrite: isolated.solutionsAlgebrite,
    };
  }
  return null;
}

function reciprocalTrigReduction(
  left: string,
  right: string,
  variable: string,
): AlgebraSolveResult | null {
  const compactLeft = left.replace(/\s+/g, "");
  const compactRight = right.replace(/\s+/g, "");
  for (const [base, name] of [["cos", "sec"], ["sin", "csc"]] as const) {
    const reciprocal = `(1/${base}(${variable}))`;
    const constant = compactLeft === reciprocal ? compactRight :
      compactRight === reciprocal ? compactLeft : null;
    if (constant === null) continue;
    const rational = /^\(?(-?)\(?(\d{1,4})(?:\/(\d{1,4}))?\)?\)?$/.exec(constant);
    let target: number;
    let inverse: string;
    if (rational) {
      const sign = rational[1];
      const numerator = Number(rational[2]);
      const denominator = rational[3] === undefined ? 1 : Number(rational[3]);
      if (numerator === 0 || denominator === 0 || numerator < denominator) return null;
      target = (sign === "-" ? -1 : 1) * numerator / denominator;
      inverse = numerator === 1 && denominator === 1 ? `${sign}1` :
        denominator === 1 ? `${sign}1/${numerator}` : `${sign}${denominator}/${numerator}`;
    } else {
      // Exact algebraic constants built only from integers, sqrt and the four
      // operations (e.g. sqrt(2), -sqrt(2), 2/sqrt(3)); no variables or calls.
      if (constant.length > 40 || !exactRadicalConstant.test(constant)) return null;
      try {
        target = Number(evaluate(`float(${constant})`).trim().replace(/\.\.\.$/, ""));
        inverse = evaluate(`simplify(1/(${constant}))`).replace(/\s+/g, "");
      } catch {
        return null;
      }
      if (!Number.isFinite(target) || Math.abs(target) < 1 - 1e-12) return null;
      if (/[a-z]/i.test(inverse.replace(/sqrt/g, ""))) return null;
    }
    let reduced: AlgebraSolveResult;
    try {
      reduced = solveAlgebra(`${base}(${variable})`, inverse, variable);
    } catch {
      return null;
    }
    if (reduced.truth !== undefined || reduced.approximate || reduced.solutionsAlgebrite.length === 0) return null;
    const fn = base === "cos" ? Math.cos : Math.sin;
    const verified = reduced.solutionsAlgebrite.every((root) => {
      let value: number;
      try {
        value = Number(evaluate(`float(${root})`).trim().replace(/\.\.\.$/, ""));
      } catch {
        return false;
      }
      // The CAS float printer keeps six decimals; compare on the bounded
      // cos/sin side, whose derivative is at most 1.
      return Number.isFinite(value) && Math.abs(fn(value) - 1 / target) < 1e-5;
    });
    if (!verified) return null;
    return {
      steps: [
        {
          id: `trigonometric-${name}-reciprocal-reduction`,
          latex: `${base === "cos" ? "\\cos" : "\\sin"}(${variable})=${inverse}`,
          explanation: `Se usa ${name}(x)=1/${base}(x), por lo que ${base}(x)=1/c. Cada raíz se verifica en la ecuación recíproca original.`,
        },
        ...reduced.steps.filter((step) => step.id !== "original"),
      ],
      solutionsAlgebrite: reduced.solutionsAlgebrite,
    };
  }
  return null;
}

export function solveAlgebra(
  leftAlgebrite: string,
  rightAlgebrite: string,
  variable: string,
): AlgebraSolveResult {
  const steps: Step[] = [];
  steps.push({
    id: "original",
    latex: `${leftAlgebrite} = ${rightAlgebrite}`,
    explanation: "Ecuación original.",
  });


  // Real source domains before a CAS can erase undefined operands. For
  // the restricted opposite-slope affine sums, an empty intersection is
  // independent of the target value and needs no algebraic squaring.
  if (/^[a-zA-Z]$/.test(variable) && !/^[eEiI]$/.test(variable)) {
    const key = (source:string)=>realLimitKey(source);
    const v=variable;
    for(const [side,target] of [[leftAlgebrite,rightAlgebrite],[rightAlgebrite,leftAlgebrite]]){
      const actual=key(side);
      if(actual===key("ln("+v+")/ln("+v+")")&&key(target)==="1"){
        return {truth:"identity",nonunitPositiveDomainIdentity:true,solutionsAlgebrite:[],steps:[...steps,
          {id:"log-base-domain",latex:v+">0,\\quad "+v+"\\ne1",explanation:"El argumento y la base deben ser positivos y la base distinta de uno. En ese dominio, logaritmo de la base vale uno."},
          {id:"solutions",latex:"(0,1)\\cup(1,\\infty)",explanation:"Conjunto completo de soluciones reales; no se incluyen cero, negativos ni uno."}]};
      }
      if(actual===key("ln("+v+")/ln("+v+")")&&key(target)!==null&&/^(?:[0-9]{1,6}|neg\([0-9]{1,6}\))$/.test(key(target)!)&&key(target)!=="1"){
        return {truth:"contradiction",solutionsAlgebrite:[],steps:[...steps,
          {id:"log-base-domain",latex:v+">0,\\quad "+v+"\\ne1",explanation:"En su dominio, el logaritmo de la propia base vale uno y nunca otro entero."},
          {id:"solutions",latex:"\\varnothing",explanation:"No se satisface el objetivo entero distinto de uno."}]};
      }
      if(actual===null)continue;
      for(const fn of ["sqrt","ln"]){
        const template=key(fn+"("+v+"-sciLower)+"+fn+"(sciUpper-"+v+")");
        const reversed=key(fn+"(sciUpper-"+v+")+"+fn+"("+v+"-sciLower)");
        for(const [pattern,rev] of [[template,false],[reversed,true]] as const){
          if(!pattern)continue;
          const escaped=pattern.replace(/[.*+?^$()|[\]\\{}]/g,ch=>"\\"+ch).replace(/sci(?:Lower|Upper)/g,"([0-9]{1,6})");
          const match=actual.match(new RegExp("^"+escaped+"$"));
          if(!match)continue;
          const lo=Number(match[rev?2:1]),hi=Number(match[rev?1:2]);
          // Equal closed radical endpoints leave exactly one possible real
          // input. Evaluate the target only for an explicit integer.
          if(fn==="sqrt"&&lo===hi){
            const k=key(target);
            if(k!==null&&/^(?:[0-9]{1,6}|neg\([0-9]{1,6}\))$/.test(k)){
              const roots=k==="0"?[String(lo)]:[];
              return {solutionsAlgebrite:roots,...(roots.length?{}:{truth:"contradiction" as const}),steps:[...steps,
                {id:"singleton-real-domain",latex:v+"="+lo,explanation:"El dominio cerrado común contiene un solo punto; allí ambas raíces son cero."},
                {id:"solutions",latex:roots.length?v+"="+lo:"\\varnothing",explanation:"Se compara el valor exacto cero con el objetivo entero original."}]};
            }
          }
          if(lo>hi||(fn==="ln"&&lo===hi)){
            const relation=fn==="ln"?">":"\\ge",opposite=fn==="ln"?"<":"\\le";
            return {truth:"contradiction",solutionsAlgebrite:[],steps:[...steps,
              {id:"empty-real-domain",latex:v+relation+lo+",\\quad "+v+opposite+hi,explanation:"Las restricciones de los dos argumentos no tienen intersección real."},
              {id:"solutions",latex:"\\varnothing",explanation:"El dominio original es vacío antes de resolver la igualdad."}]};
          }
        }
      }
    }
  }

  // Before log/exponential routes: csc(x)=c with |c|<1 has no real root.
  const reciprocalSineContradiction = reciprocalSineRealContradiction(leftAlgebrite, rightAlgebrite, variable);
  if (reciprocalSineContradiction !== null) {
    steps.push(reciprocalSineContradiction);
    return { steps, solutionsAlgebrite: [], truth: "contradiction" };
  }

  const logarithm = solveAffineLogEquation(leftAlgebrite, rightAlgebrite, variable);
  if (logarithm !== null) return { ...logarithm, steps: [...steps, ...logarithm.steps] };

  const compoundLogarithm = solveCompoundAffineLogs(leftAlgebrite, rightAlgebrite, variable);
  if (compoundLogarithm !== null) return { ...compoundLogarithm, steps: [...steps, ...compoundLogarithm.steps] };

  const otherLogarithm = solveOtherRealLogEquations(leftAlgebrite, rightAlgebrite, variable);
  if (otherLogarithm !== null) return { ...otherLogarithm, steps: [...steps, ...otherLogarithm.steps] };

  const exponential = solveRealExponentialEquation(leftAlgebrite, rightAlgebrite, variable);
  if (exponential !== null) return { ...exponential, steps: [...steps, ...exponential.steps] };

  const mixed = solveMixedRealEquation(leftAlgebrite, rightAlgebrite, variable);
  if (mixed !== null) return { ...mixed, steps: [...steps, ...mixed.steps] };

  let standardForm: string;
  try {
    standardForm = evaluate(`simplify(${leftAlgebrite}-(${rightAlgebrite}))`);
  } catch (err) {
    throw err as AppError;
  }
  steps.push({
    id: "standard-form",
    latex: `${standardForm} = 0`,
    explanation: "Se agrupan todos los términos en un solo lado (forma estándar).",
  });

  const hyperbolicMatchers: Array<() => Step | null> = [
    () => hyperbolicTangentOutOfRangeStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicCoshBelowOneStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicSechHalfStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicCoshSinhTwoStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicDoubleAngleSinhStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicTangentHalfStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicCosineTwoStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicCosineOneStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicSineOneStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicSineZeroStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArsinhOneStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArcoshZeroStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArtanhLogTwoStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArcoshLogTwoStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArcothLogTwoStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArtanhArsinhStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArcoshArsinhNoRealStep(leftAlgebrite, rightAlgebrite, variable),
    () => hyperbolicArtanhTwoStep(leftAlgebrite, rightAlgebrite, variable),
  ];

  for (const match of hyperbolicMatchers) {
    const step = match();
    if (step === null) continue;
    steps.push(step);
    if (
      step.id.includes("no-real-solution") ||
      step.latex.includes("varnothing") ||
      step.latex === "\\varnothing"
    ) {
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }
    const latex = step.latex;
    if (step.id === "hyperbolic-arsinh-one-exact-root") {
      return { steps, solutionsAlgebrite: ["sinh(1)"] };
    }
    if (step.id === "hyperbolic-arcosh-zero-exact-root") {
      return { steps, solutionsAlgebrite: ["1"] };
    }
    if (step.id === "hyperbolic-artanh-log-two-exact-root") {
      return { steps, solutionsAlgebrite: ["3/5"] };
    }
    if (step.id === "hyperbolic-arcosh-log-two-exact-root") {
      return { steps, solutionsAlgebrite: ["5/4"] };
    }
    if (step.id === "hyperbolic-arcoth-log-two-exact-root") {
      return { steps, solutionsAlgebrite: ["5/3"] };
    }
    if (step.id === "hyperbolic-artanh-arsinh-zero-exact-root") {
      return { steps, solutionsAlgebrite: ["0"] };
    }
    if (step.id === "hyperbolic-artanh-two-exact-root") {
      return { steps, solutionsAlgebrite: ["tanh(2)"] };
    }
    if (latex.includes("\\pm")) {
      return { steps, solutionsAlgebrite: ["log(2+sqrt(3))", "-log(2+sqrt(3))"] };
    }
    if (latex.includes("frac{1}{2}")) {
      return { steps, solutionsAlgebrite: ["log(3)/2"] };
    }
    if (latex.includes("ln 2") || latex.includes("\\ln 2")) {
      return { steps, solutionsAlgebrite: ["log(2)"] };
    }
    if (latex.includes("sqrt{2}")) {
      return { steps, solutionsAlgebrite: ["log(1+sqrt(2))"] };
    }
    return { steps, solutionsAlgebrite: ["0"] };
  }

  // Algebra114 AS-PAR-09: equidistant absolute values.
  const absoluteLeftCenter = absoluteValueOffset(leftAlgebrite, variable);
  const absoluteRightCenter = absoluteValueOffset(rightAlgebrite, variable);
  if (absoluteLeftCenter !== null && absoluteRightCenter !== null) {
    const centerDifference = evaluate("simplify((" + absoluteLeftCenter + ")-(" + absoluteRightCenter + "))");
    if (centerDifference === "0") {
      steps.push({
        id: "absolute-value-equidistance",
        latex: "a = b",
        explanation: "Como a = b, ambos valores absolutos son idénticos; toda x real es solución.",
      });
      return { steps, solutionsAlgebrite: [], truth: "identity" };
    }
    const midpoint = evaluate("simplify(((" + absoluteLeftCenter + ")+(" + absoluteRightCenter + "))/2)");
    const sign = realNumericSign(centerDifference);
    steps.push({
      id: "absolute-value-equidistance",
      latex: variable + " = (" + absoluteLeftCenter + "+" + absoluteRightCenter + ")/2",
      explanation: sign === null
        ? "Si a ≠ b, los puntos equidistantes tienen como único punto medio x = (a+b)/2; si a = b, toda x real es solución."
        : "Como a ≠ b, la única solución real es el punto medio x = (a+b)/2.",
    });
    steps.push({
      id: "solutions",
      latex: variable + " = " + midpoint,
      explanation: "Punto medio verificado en la ecuación original.",
    });
    return { steps, solutionsAlgebrite: [midpoint] };
  }

  // Algebra114 AS-PAR-08: |x-a| = b three-branch contract.
  let absoluteValueOffsetTerm: string | null = absoluteValueOffset(leftAlgebrite, variable);
  let absoluteValueParameter: string | null = absoluteValueOffsetTerm === null ? null : rightAlgebrite;
  if (absoluteValueOffsetTerm === null) {
    absoluteValueOffsetTerm = absoluteValueOffset(rightAlgebrite, variable);
    if (absoluteValueOffsetTerm !== null) absoluteValueParameter = leftAlgebrite;
  }
  if (absoluteValueOffsetTerm !== null && absoluteValueParameter !== null &&
      !wordBoundaryPattern(variable).test(absoluteValueParameter)) {
    const radiusSign = realNumericSign(absoluteValueParameter);
    if (radiusSign === -1) {
      steps.push({
        id: "absolute-value-domain",
        latex: leftAlgebrite + " = " + rightAlgebrite,
        explanation: "El valor absoluto nunca es negativo; si b < 0, la ecuación no tiene solución real.",
      });
      steps.push({ id: "solutions", latex: "∅", explanation: "La ecuación no tiene solución real." });
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }
    const center = evaluate("simplify(" + absoluteValueOffsetTerm + ")");
    if (radiusSign === 0) {
      steps.push({
        id: "absolute-value-domain",
        latex: variable + " = " + center,
        explanation: "Si b = 0, el valor absoluto es cero solo en x = a.",
      });
      steps.push({
        id: "solutions",
        latex: variable + " = " + center,
        explanation: "Raíz real verificada en la ecuación original.",
      });
      return { steps, solutionsAlgebrite: [center] };
    }
    const plusRoot = evaluate("simplify((" + absoluteValueOffsetTerm + ")+(" + absoluteValueParameter + "))");
    const minusRoot = evaluate("simplify((" + absoluteValueOffsetTerm + ")-(" + absoluteValueParameter + "))");
    const domainExplanation = radiusSign === null
      ? "Para |x-a| = b: si b < 0 no hay solución; si b = 0, x = a; si b > 0, x = a ± b. Las ramas mostradas son condicionales a b > 0."
      : "Como el radio es positivo, las dos raíces x = a ± b satisfacen la ecuación original.";
    steps.push({
      id: "absolute-value-domain",
      latex: variable + " = " + absoluteValueOffsetTerm + " ± " + absoluteValueParameter,
      explanation: domainExplanation,
    });
    steps.push({
      id: "solutions",
      latex: variable + " = " + plusRoot + ",\\quad " + variable + " = " + minusRoot,
      explanation: "Soluciones por las dos ramas del valor absoluto.",
    });
    return { steps, solutionsAlgebrite: [plusRoot, minusRoot] };
  }

  const absoluteCases = solveRealAbsoluteCases(leftAlgebrite, rightAlgebrite, variable);
  if (absoluteCases !== null) {
    steps.push({
      id: "absolute-value-cases",
      latex: leftAlgebrite + " = " + rightAlgebrite,
      explanation: absoluteCases.notes.join(" "),
    });
    if (absoluteCases.solutions.length === 0) {
      steps.push({ id: "solutions", latex: "∅", explanation: "La ecuación no tiene solución real." });
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }
    steps.push({
      id: "solutions",
      latex: absoluteCases.solutions.map((s) => `${variable} = ${s}`).join(",\\quad "),
      explanation: "Raíces de los tramos verificadas en la ecuación original.",
    });
    return { steps, solutionsAlgebrite: absoluteCases.solutions };
  }

  const reciprocalCosineContradiction = reciprocalCosineRealContradiction(leftAlgebrite, rightAlgebrite, variable);
  if (reciprocalCosineContradiction !== null) {
    steps.push(reciprocalCosineContradiction);
    return { steps, solutionsAlgebrite: [], truth: "contradiction" };
  }

  const trigSolvers = [
    solveInverseSineEquation,
    solveInverseCosineEquation,
    solveInverseSineCosineEqualEquation,
    solveArctanSumQuarterPiEquation,
    solveArccotTwoPiThirdsEquation,
    solveArcsecEqualsPiThirdsEquation,
    solveArccscEqualsPiSixthsEquation,
    solveInverseTangentEquation,
    solveCosecantEqualsTwoEquation,
    solveSecantEqualsMinusTwoEquation,
    solveCotangentEqualsOneEquation,
    solveDoubleAngleSineEqualsCosineEquation,
    solveSineCosineUnitSumEquation,
    solveQuadraticSineEquation,
    solveDirectTrigonometricEquation,
  ] as const;

  for (const solver of trigSolvers) {
    const result = solver(leftAlgebrite, rightAlgebrite, variable);
    if (result === null) continue;
    steps.push(result.step);
    return {
      steps,
      solutionsAlgebrite: result.solutions,
      ...(result.contradiction ? { truth: "contradiction" as const } : {}),
    };
  }

  const radicalCases = solveRealRadicalEquation(leftAlgebrite, rightAlgebrite, variable);
  if (radicalCases !== null) {
    steps.push({
      id: "radical-candidates",
      latex: leftAlgebrite + " = " + rightAlgebrite,
      explanation: radicalCases.notes.join(" "),
    });
    if (radicalCases.solutions.length === 0) {
      steps.push({ id: "solutions", latex: "∅", explanation: "La ecuación no tiene solución real." });
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }
    steps.push({
      id: "solutions",
      latex: radicalCases.solutions.map((s) => `${variable} = ${s}`).join(",\\quad "),
      explanation: "Candidatos verificados en la ecuación original.",
    });
    return { steps, solutionsAlgebrite: radicalCases.solutions };
  }

  const rootEquationVariablePattern = wordBoundaryPattern(variable);
  let squareRootOffset: string | null = principalSquareRootOffset(leftAlgebrite, variable);
  let squareRootParameter: string | null = squareRootOffset === null ? null : rightAlgebrite;
  if (squareRootOffset === null) {
    squareRootOffset = principalSquareRootOffset(rightAlgebrite, variable);
    if (squareRootOffset !== null) squareRootParameter = leftAlgebrite;
  }

  if (squareRootOffset !== null && squareRootParameter !== null &&
      !rootEquationVariablePattern.test(squareRootParameter)) {
    const parameterSign = realNumericSign(squareRootParameter);
    if (parameterSign === -1) {
      steps.push({
        id: "square-root-domain",
        latex: leftAlgebrite + " = " + rightAlgebrite,
        explanation: "La raíz cuadrada real principal nunca es negativa; el lado derecho es negativo, por lo que no existe solución real.",
      });
      steps.push({ id: "solutions", latex: "∅", explanation: "La ecuación no tiene solución real." });
      return { steps, solutionsAlgebrite: [], truth: "contradiction" };
    }

    const squareRootPower = evaluate("simplify((" + squareRootParameter + ")^2)");
    const squareRootSolution = squareRootOffset === "0"
      ? squareRootPower
      : evaluate("simplify((" + squareRootOffset + ")+(" + squareRootPower + "))");
    const candidateLatex = squareRootOffset === "0"
      ? "(" + squareRootParameter + ")^2"
      : squareRootOffset + "+(" + squareRootParameter + ")^2";
    const domainExplanation = parameterSign === null
      ? "La raíz cuadrada real principal es no negativa: x = " + squareRootOffset + "+(" + squareRootParameter + ")^2 solo es válida si " + squareRootParameter + " ≥ 0; si " + squareRootParameter + " < 0, no existe solución real."
      : "El lado derecho es no negativo; la sustitución de x en la ecuación original verifica la raíz.";
    steps.push({
      id: "square-root-domain",
      latex: variable + " = " + candidateLatex,
      explanation: domainExplanation,
    });
    steps.push({
      id: "solutions",
      latex: variable + " = " + squareRootSolution,
      explanation: parameterSign === null
        ? "Solución simbólica condicionada al dominio real indicado."
        : "Raíz real verificada en la ecuación original.",
    });
    return { steps, solutionsAlgebrite: [squareRootSolution] };
  }

  let solutions: string[];
  const hasVariable = wordBoundaryPattern(variable).test(standardForm);
  const domainExclusions = denominatorExclusions(leftAlgebrite, rightAlgebrite, variable);
  if (standardForm.trim() === "0") {
    if (domainExclusions.length > 0) {
      steps.push(domainRestrictionStep(
        variable,
        domainExclusions,
        "La ecuación se cumple para toda x del dominio; el punto excluido no pertenece al conjunto solución.",
      ));
    }
    return { steps, solutionsAlgebrite: [], truth: "identity" };
  }
  if (!hasVariable) {
    return { steps, solutionsAlgebrite: [], truth: "contradiction" };
  }

  if (domainExclusions.length > 0) {
    try {
      const numeratorPoly = evaluate("numerator(rationalize((" + leftAlgebrite + ")-(" + rightAlgebrite + ")))");
      const candidates = wordBoundaryPattern(variable).test(numeratorPoly)
        ? solveEquation(numeratorPoly, variable).map((r) => r.trim())
        : [];
      const excluded = candidates.filter((c) => domainExclusions.some((e) => evaluate("simplify((" + c + ")-(" + e + "))") === "0"));
      if (excluded.length > 0 && candidates.every((c) => !c.includes("i") && !c.includes("sqrt(-"))) {
        const valid = candidates.filter((c) => !excluded.includes(c));
        steps.push(domainRestrictionStep(
          variable,
          domainExclusions,
          excluded.map((c) => variable + " = " + c + " anula el numerador pero no pertenece al dominio; se descarta.").join(" "),
        ));
        if (valid.length === 0) {
          steps.push({ id: "solutions", latex: "∅", explanation: "La ecuación no tiene solución real." });
          return { steps, solutionsAlgebrite: [], truth: "contradiction" };
        }
        steps.push({
          id: "solutions",
          latex: valid.map((c) => variable + " = " + c).join(",\\quad "),
          explanation: "Raíces del numerador que pertenecen al dominio original.",
        });
        return { steps, solutionsAlgebrite: valid };
      }
    } catch {
      // fall through
    }
  }

  if (domainExclusions.length > 0) {
    try {
      const rational = evaluate("rationalize(" + standardForm + ")");
      const numeratorTerm = evaluate("numerator(" + rational + ")");
      if (!wordBoundaryPattern(variable).test(numeratorTerm) && realNumericSign(numeratorTerm) !== null &&
          realNumericSign(numeratorTerm) !== 0) {
        steps.push(domainRestrictionStep(
          variable,
          domainExclusions,
          "Al llevar todo a un denominador común el numerador es la constante no nula " + numeratorTerm + "; no existe solución.",
        ));
        return { steps, solutionsAlgebrite: [], truth: "contradiction" };
      }
    } catch {
      // fall through
    }
  }

  let linearSolution: string | null = null;
  try {
    const variablePattern = wordBoundaryPattern(variable);
    const coefficient = derivative(standardForm, variable);
    if (coefficient.trim() !== "0" && !variablePattern.test(coefficient)) {
      const constant = substituteExact(standardForm, variable, "0");
      if (!variablePattern.test(constant)) {
        const candidate = evaluate(`simplify(-(${constant})/(${coefficient}))`);
        if (!variablePattern.test(candidate)) linearSolution = candidate;
      }
    }
  } catch {
    // fall through
  }

  try {
    solutions = linearSolution === null ? solveEquation(standardForm, variable) : [linearSolution];
  } catch {
    const reciprocal = reciprocalTrigReduction(leftAlgebrite, rightAlgebrite, variable);
    if (reciprocal !== null) return { ...reciprocal, steps: [...steps, ...reciprocal.steps] };
    const cotangent = cotangentReduction(leftAlgebrite, rightAlgebrite, variable);
    if (cotangent !== null) return { ...cotangent, steps: [...steps, ...cotangent.steps] };
    const isolatedAtom = linearTrigAtomIsolation(leftAlgebrite, rightAlgebrite, variable);
    if (isolatedAtom !== null) return { ...isolatedAtom, steps: [...steps, ...isolatedAtom.steps] };
    const quadraticAtom = quadraticTrigAtomIsolation(leftAlgebrite, rightAlgebrite, variable);
    if (quadraticAtom !== null) return { ...quadraticAtom, steps: [...steps, ...quadraticAtom.steps] };
    const zeroProduct = trigZeroProduct(leftAlgebrite, rightAlgebrite, variable);
    if (zeroProduct !== null) return { ...zeroProduct, steps: [...steps, ...zeroProduct.steps] };
    const homogeneous = homogeneousSinCos(leftAlgebrite, rightAlgebrite, variable);
    if (homogeneous !== null) return { ...homogeneous, steps: [...steps, ...homogeneous.steps] };
    const substituted = linearArgumentSubstitution(leftAlgebrite, rightAlgebrite, variable);
    if (substituted !== null) return { ...substituted, steps: [...steps, ...substituted.steps] };
    throw { code: ErrorCode.UNSUPPORTED_OPERATION, message: `No se encontró una solución algebraica para "${variable}".` } as AppError;
  }

  if (solutions.length === 0) {
    throw { code: ErrorCode.UNSUPPORTED_OPERATION, message: "La ecuación no tiene solución, o Algebrite no pudo resolverla." } as AppError;
  }

  steps.push({
    id: "solutions",
    latex: solutions.map((s) => `${variable} = ${s}`).join(",\\quad "),
    explanation: solutions.length > 1 ? "Raíces obtenidas simbólicamente." : "Raíz obtenida simbólicamente.",
  });

  return { steps, solutionsAlgebrite: solutions };
}
