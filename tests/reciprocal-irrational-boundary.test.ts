import { expect, it } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { solveAlgebra } from "../src/engine/stepEngine/algebra";

function solve(source: string) {
  const { leftAlgebrite, rightAlgebrite } = parseExpression(source, "RAD");
  return solveAlgebra(leftAlgebrite, rightAlgebrite, "x");
}

it.each([
  "sec(x)=1-sqrt(2)/10000000000000",
  "-1+sqrt(2)/10000000000000=csc(x)",
  "sec(x)=1-(sqrt(2)-1)/10000000000000",
])("exact irrational contradiction: %s", (source) => {
  const result = solve(source);
  expect(result).toMatchObject({ truth: "contradiction", solutionsAlgebrite: [] });
  expect(result.steps.some((step) => step.id.includes("domain"))).toBe(true);
});

it.each([
  ["sec(x)=1+sqrt(2)/10000000000000", "arccos"],
  ["-1-sqrt(2)/10000000000000=csc(x)", "arcsin"],
])("keeps real roots just beyond the irrational boundary: %s", (source, fn) => {
  const result = solve(source);
  expect(result.truth).toBeUndefined();
  expect(result.approximate).not.toBe(true);
  expect(result.solutionsAlgebrite).toHaveLength(2);
  expect(result.solutionsAlgebrite.every((root) => root.includes(fn))).toBe(true);
});

it("keeps the exact boundary value when radicals cancel", () => {
  expect(solve("csc(x)=-1+(sqrt(2)-sqrt(2))/100").solutionsAlgebrite).toEqual(["3/2*pi"]);
});
