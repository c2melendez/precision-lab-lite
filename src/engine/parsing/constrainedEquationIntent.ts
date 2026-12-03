export interface ConstrainedEquationIntent {
  equationLatex: string;
  constraintLatex: string;
  variable: string;
  operator: "<" | "<=" | ">" | ">=";
  bound: number;
}

export function detectConstrainedEquationIntent(latex: string): ConstrainedEquationIntent | null {
  const text = latex.trim();
  if (!text) return null;

  let depth = 0;
  let comma = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      comma = i;
      break;
    }
  }
  if (comma < 0) return null;

  const equationLatex = text.slice(0, comma).trim();
  const constraintLatex = text.slice(comma + 1).trim();
  if (!equationLatex.includes("=") || /[<>]/.test(equationLatex)) return null;

  const m = constraintLatex
    .replace(/\\leq/g, "<=")
    .replace(/\\geq/g, ">=")
    .replace(/\s+/g, "")
    .match(/^([a-zA-Z])(<|<=|>|>=)(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;

  return {
    equationLatex,
    constraintLatex,
    variable: m[1],
    operator: m[2] as "<" | "<=" | ">" | ">=",
    bound: Number(m[3]),
  };
}

export function satisfiesConstraint(
  value: number,
  intent: ConstrainedEquationIntent,
): boolean {
  if (intent.operator === ">") return value > intent.bound;
  if (intent.operator === ">=") return value >= intent.bound;
  if (intent.operator === "<") return value < intent.bound;
  return value <= intent.bound;
}


export interface IntervalEndpoint { value: number; exact: string }
export interface IntervalEquationIntent {
  equationLatex: string;
  variable: string;
  lower: IntervalEndpoint;
  upper: IntervalEndpoint;
  lowerClosed: boolean;
  upperClosed: boolean;
}
function intervalEndpoint(raw:string):IntervalEndpoint|null {
  let s=raw.replace(/\\left|\\right|\\quad|\\,|\s/g,"").replace(/\\pi/g,"pi")
    .replace(/\\frac\{([+-]?\d*?pi)\}\{(\d+)\}/g,"$1/$2");
  if(/^[+-]?\d{1,2}$/.test(s))return {value:Number(s),exact:String(Number(s))};
  const exp=/^e\^\{?([+-]?\d{0,2})pi\}?$/.exec(s);
  if(exp){
    const k=exp[1]===""||exp[1]==="+"?1:exp[1]==="-"?-1:Number(exp[1]);
    if(Math.abs(k)>4)return null;
    return {value:Math.exp(k*Math.PI),exact:"exp("+k+"*pi)"};
  }
  const m=/^([+-]?\d{0,2})pi(?:\/([1-9]\d?))?$/.exec(s);
  if(!m)return null;
  const k=m[1]===""||m[1]==="+"?1:m[1]==="-"?-1:Number(m[1]),d=Number(m[2]??1);
  if(Math.abs(k)>16)return null;
  return {value:k*Math.PI/d,exact:"("+k+"*pi)/"+d};
}
/** Bounded literal intervals; no evaluation of arbitrary endpoint strings. */
function detectBoundedRelationIntent(latex:string,inequality:boolean):IntervalEquationIntent|null{
  const text=latex.trim();
  if(text.length>500)return null;
  const m=/^(.+?),\s*(?:\\quad\s*|\\,\s*|\\ \s*)*([A-Za-z])\s*\\in\s*(?:\\left\s*)?([[(])\s*([^,]+),\s*(.*?)\s*(?:\\right\s*)?([\])])\s*$/.exec(text);
  if(!m||(inequality?!/(?:[<>≤≥]|\\(?:leq?|geq?)\b)/.test(m[1]):!m[1].includes("=")||/(?:[<>≤≥]|\\(?:leq?|geq?)\b)/.test(m[1])))return null;
  const lower=intervalEndpoint(m[4]),upper=intervalEndpoint(m[5]);
  if(!lower||!upper||lower.value>upper.value)return null;
  return {equationLatex:m[1].trim(),variable:m[2],lower,upper,lowerClosed:m[3]==="[",upperClosed:m[6]==="]"};
}

export function detectIntervalEquationIntent(latex:string):IntervalEquationIntent|null{return detectBoundedRelationIntent(latex,false);}
export function detectIntervalInequalityIntent(latex:string):IntervalEquationIntent|null{return detectBoundedRelationIntent(latex,true);}
