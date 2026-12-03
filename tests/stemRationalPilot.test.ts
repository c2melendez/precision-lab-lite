import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import fixture from "../qa/stem/arithmetic-pilot.json";


// QA-only independent exact arithmetic; no native parser/evaluator or answer key.
// The frozen rational domain remains deliberately narrower than scientific IN625.
function gcd(a: bigint,b: bigint): bigint {
  a=a<0n?-a:a;
  while(b!==0n){const r=a%b;a=b;b=r;}
  return a;
}
function reduce(n: bigint,d: bigint): [bigint,bigint] {
  if(d<=0n)throw new Error("zero denominator");
  const g=gcd(n,d);
  return [n/g,d/g];
}
function integerRoot(n: bigint): bigint {
  let lo=0n,hi=n+1n;
  while(hi-lo>1n){const mid=(lo+hi)/2n;if(mid*mid<=n)lo=mid;else hi=mid;}
  if(lo*lo!==n)throw new Error("nonrational root");
  return lo;
}
function referenceCase(c: typeof fixture.cases[number],rootSign=1n,lastSign=-1n): string {
  const m=/^Calcula √\(([0-9]{1,6})\/([0-9]{1,6})\) \+ ([0-9]{1,6})\/([0-9]{1,6}) − ([0-9]{1,6})\/([0-9]{1,6})\.$/u.exec(c.stimulus);
  if(!m||m[0]!==c.stimulus)throw new Error("outside frozen pilot");
  const [a,b,d,e,f,g]=m.slice(1).map(BigInt);
  expect(c.expression).toBe("sqrt("+m[1]+"/"+m[2]+")+"+m[3]+"/"+m[4]+"-"+m[5]+"/"+m[6]);
  if(b===0n||e===0n||g===0n)throw new Error("zero denominator");
  const [rn,rd]=reduce(a,b);
  const x=integerRoot(rn),y=integerRoot(rd);
  const [n,q]=reduce(rootSign*x*e*g+d*y*g+lastSign*f*y*e,y*e*g);
  return q===1n?String(n):String(n)+"/"+String(q);
}
function receipt(c: typeof fixture.cases[number],phase: "positive"|"negative",checks: string[]) {
  const hash=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
  console.log("STEM_SCI_PILOT_ID "+JSON.stringify({schema:1,id:c.id,phase,
    content_hash:c.content_hash,stimulus_sha256:hash(c.stimulus),expression_sha256:hash(c.expression),
    oracle:"LITE_INDEPENDENT_RATIONAL_V1",checks,certification_transfer:false}));
}

describe("STEM pilot: exact principal root and rational arithmetic", () => {
  it.each(fixture.cases)("$id", (c) => {
    const independentlyDerived=referenceCase(c);
    expect(independentlyDerived).toBe(c.expected);
    const actual = evaluate(parseExpression(c.expression).algebrite).replace(/\s+/g, "");
    expect(actual).toBe(independentlyDerived);
    receipt(c,"positive",["stimulus_expression_identity","independent_reference","native_evaluator"]);
  });

  // Exact expectations derived independently from the frozen operands,
  // not from the native evaluator or the stored answer. The positive
  // fixture is unchanged; these are QA-only counterexamples.
  const signCases = [
    { suffix: "12", negativeRoot: "-8/17", addLast: "22/17" },
    { suffix: "13", negativeRoot: "0", addLast: "1" },
    { suffix: "14", negativeRoot: "-14/19", addLast: "36/19" },
  ];
  it.each(signCases)("reject wrong root/sign for frozen case $suffix", ({suffix, negativeRoot, addLast}) => {
    const c = fixture.cases.find(row => row.id.endsWith("-" + suffix));
    expect(c).toBeDefined();
    if (!c) throw new Error("missing frozen ID");
    const match = /^(sqrt\(\d+\/\d+\))\+(\d+\/\d+)-(\d+\/\d+)$/.exec(c.expression);
    expect(match).not.toBeNull();
    if (!match) throw new Error("outside frozen rational pilot");
    const [, root, middle, last] = match;
    const run = (expression: string) => evaluate(parseExpression(expression).algebrite).replace(/\s+/g, "");
    const wrongRoot = run(`-(${root})+${middle}-${last}`);
    const wrongSign = run(`${root}+${middle}+${last}`);
    expect(referenceCase(c,-1n,-1n)).toBe(negativeRoot);
    expect(referenceCase(c,1n,1n)).toBe(addLast);
    expect(wrongRoot).toBe(negativeRoot);
    expect(wrongSign).toBe(addLast);
    expect(wrongRoot).not.toBe(c.expected);
    expect(wrongSign).not.toBe(c.expected);
    receipt(c,"negative",["independent_wrong_root","independent_wrong_operator","native_mutants_rejected"]);
  });
});
