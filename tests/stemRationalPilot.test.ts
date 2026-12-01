import { describe, expect, it } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import fixture from "../qa/stem/arithmetic-pilot.json";

describe("STEM pilot: exact principal root and rational arithmetic", () => {
  it.each(fixture.cases)("$id", ({expression, expected}) => {
    const actual = evaluate(parseExpression(expression).algebrite).replace(/\s+/g, "");
    expect(actual).toBe(expected);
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
    expect(wrongRoot).toBe(negativeRoot);
    expect(wrongSign).toBe(addLast);
    expect(wrongRoot).not.toBe(c.expected);
    expect(wrongSign).not.toBe(c.expected);
  });
});
