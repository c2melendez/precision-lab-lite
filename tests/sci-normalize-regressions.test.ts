import { describe, expect, it } from "vitest";
import { ErrorCode } from "../src/types";
import { normalizeUnicode, preprocessLatex, validateDecimalPoints } from "../src/engine/parsing/normalize";

// Independent literal expectations: no CAS or production function generates expected output.
function expectParseError(action: () => unknown) {
  let error: unknown;
  try { action(); } catch (caught) { error = caught; }
  expect(error).toMatchObject({ code: ErrorCode.PARSE_ERROR });
}

describe("SCI DEP-06: stage-local Unicode normalization", () => {
  it.each([
    ["π", "pi"],
    ["∞", "oo"],
    ["2π+∞", "2pi+oo"],
    ["√2", "sqrt(2)"],
    ["√123", "sqrt(123)"],
    ["√2.75", "sqrt(2.75)"],
    ["√x", "sqrt(x)"],
    ["√A", "sqrt(A)"],
    ["√(x+1)", "sqrt(x+1)"],
    ["√(2+(3*4))", "sqrt(2+(3*4))"],
    ["2+√(x+1)*3", "2+sqrt(x+1)*3"],
    ["√2+√3", "sqrt(2)+sqrt(3)"],
    ["√(π+∞)", "sqrt(pi+oo)"],
    ["x^2+3", "x^2+3"],
    ["", ""],
  ])("preserves exact token boundaries: %s", (literal, expected) => {
    expect(normalizeUnicode(literal)).toBe(expected);
  });
  it.each(["√", "√(", "√(2+(3)", "√?", "√+", "√-", "√.5", "√ 2"])(
    "rejects malformed root at this stage: %s", (literal) => {
      expectParseError(() => normalizeUnicode(literal));
    }
  );
});
describe("SCI DEP-06: strict decimal stage, distinct from LaTeX preprocessing", () => {
  it.each(["0.0", "3.14", "-0.5", "2.5+3.0", "x+1.25", "1", "pi", "e", "2*e*5"])(
    "accepts valid decimal grammar: %s", (literal) => {
      expect(() => validateDecimalPoints(literal)).not.toThrow();
    }
  );
  it.each([".5", "5.", "-.5", "(.5)", "1+.5", "2. +1", "1e5", "1E5", "2e-4", "2E+4"])(
    "rejects invalid decimal/scientific grammar: %s", (literal) => {
      expectParseError(() => validateDecimalPoints(literal));
    }
  );
});
describe("SCI DEP-06: preprocessing cannot erase original ambiguity", () => {
  it.each(["1{,}000+1", "\\frac{1}{}", "x^{2}^{3}"])(
    "rejects original malformed or ambiguous structure: %s", (literal) => {
      expectParseError(() => preprocessLatex(literal));
    }
  );
});
