import { describe, expect, it } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { compileNumeric } from "../src/engine/numericFallback";
import { ErrorCode } from "../src/types";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_GZ = join(ROOT, "qa/certification/legacy_sources/ejercicios_trigonometria.md.gz");
const MATRIX = gunzipSync(readFileSync(SOURCE_GZ)).toString("utf8");

interface AppErr {
  code?: string;
  message?: string;
}

function rowOf(id: string): string {
  return MATRIX.split("\n").find((line) => new RegExp(`\\|\\s*${id}\\s*\\|`).test(line)) ?? "";
}

function literalOf(id: string): string {
  const literal = rowOf(id).split("|")[2]?.trim();
  if (!literal?.startsWith("`") || !literal.endsWith("`")) {
    throw new Error(`Missing frozen LaTeX input for ${id}`);
  }
  return literal.slice(1, -1);
}

function run(input: string): string {
  return String(evaluate(parseExpression(input, "RAD").algebrite)).replace(/\s+/g, "");
}

/** Reads the numeric value of the public engine result, never the echo of the call. */
function numeric(input: string): number {
  const raw = String(evaluate(parseExpression(input, "RAD").algebrite)).replace(/\.\.\.$/, "").trim();
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  try {
    const approximated = compileNumeric(raw, "__unused__")(0);
    if (Number.isFinite(approximated)) return approximated;
  } catch {
    // The exact expression is retained as the symbolic oracle.
  }
  throw new Error(`non-numeric engine output: ${raw}`);
}

function domainError(input: string): AppErr {
  try {
    run(input);
  } catch (error) {
    return error as AppErr;
  }
  throw new Error(`expected a DOMAIN_ERROR for ${input}`);
}

describe("Trigonometry EV-HI-01..03 inverse hyperbolic origin", () => {
  it.each([
    ["EV-HI-01", "arsinh(0)", "\\operatorname{arsinh}(0)"],
    ["EV-HI-02", "arcosh(1)", "\\operatorname{arcosh}(1)"],
    ["EV-HI-03", "artanh(0)", "\\operatorname{artanh}(0)"],
  ])("%s row and exact value", (id, input, literal) => {
    expect(rowOf(id)).toContain(literal);
    expect(run(input)).toBe("0");
  });
});

describe("Trigonometry EV-HI-04..09 inverse hyperbolic values", () => {
  const cases: Array<[string, string, string, number]> = [
    ["EV-HI-04", "arsinh(1)", "0.881373587", 0.881373587019543],
    ["EV-HI-05", "arcosh(2)", "1.316957897", 1.3169578969248166],
    ["EV-HI-06", "artanh(1/2)", "0.549306144", 0.5493061443340549],
    // Las filas 07..09 documentan solo la forma exacta (sin decimal ≈).
    ["EV-HI-07", "arcsch(1)", "\\ln\\left(1+\\sqrt{2}\\right)", 0.881373587019543],
    ["EV-HI-08", "arsech(1/2)", "\\ln\\left(2+\\sqrt{3}\\right)", 1.3169578969248166],
    ["EV-HI-09", "arcoth(2)", "\\frac{1}{2}\\ln 3", 0.5493061443340549],
  ];

  for (const [id, input, documented, expected] of cases) {
    it(`${id} row and numeric value ${input}`, () => {
      const row = rowOf(id);
      expect(row).not.toBe("");
      expect(row).toContain(documented);
      expect(numeric(input)).toBeCloseTo(expected, 6);
    });
  }
});

describe("Trigonometry EV-HI-10..12 composition and real domain", () => {
  it("EV-HI-10 sinh(arsinh(3)) is exactly 3", () => {
    expect(rowOf("EV-HI-10")).toContain("\\sinh\\left(\\operatorname{arsinh}(3)\\right)");
    expect(run("sinh(arsinh(3))")).toBe("3");
  });

  it("EV-HI-11 artanh(1) reports a clear domain error", () => {
    const row = rowOf("EV-HI-11").toLowerCase();
    expect(row).toContain("\\operatorname{artanh}(1)");
    expect(row).toContain("no definida");
    const err = domainError("artanh(1)");
    expect(err.code).toBe(ErrorCode.DOMAIN_ERROR);
  });

  it("EV-HI-12 arcosh(1/2) reports a clear real-domain error", () => {
    const row = rowOf("EV-HI-12").toLowerCase();
    expect(row).toContain("\\operatorname{arcosh}\\left(\\frac{1}{2}\\right)");
    expect(row).toContain("fuera del dominio real");
    const err = domainError("arcosh(1/2)");
    expect(err.code).toBe(ErrorCode.DOMAIN_ERROR);
  });
});

describe("Trigonometry EV-HI-04..09 exact symbolic equivalence", () => {
  const exactCases: Array<[string, string, string]> = [
    ["EV-HI-04", "arsinh(1)", "ln(1+sqrt(2))"],
    ["EV-HI-05", "arcosh(2)", "ln(2+sqrt(3))"],
    ["EV-HI-06", "artanh(1/2)", "ln(3)/2"],
    ["EV-HI-07", "arcsch(1)", "ln(1+sqrt(2))"],
    ["EV-HI-08", "arsech(1/2)", "ln(2+sqrt(3))"],
    ["EV-HI-09", "arcoth(2)", "ln(3)/2"],
  ];

  for (const [id, input, expected] of exactCases) {
    it(`${id} ${input} is exactly equivalent to the frozen logarithmic form`, () => {
      const actual = run(input);
      const difference = String(evaluate(`simplify((${actual})-(${expected}))`)).replace(/\\s+/g, "");
      expect(difference).toBe("0");
    });
  }
});

describe("Trigonometry EV-HI frozen inverse hyperbolic LaTeX inputs", () => {
  it.each([
    ["EV-HI-01", "0"],
    ["EV-HI-02", "0"],
    ["EV-HI-03", "0"],
    ["EV-HI-10", "3"],
  ] as const)("%s preserves its frozen exact integer", (id, expected) => {
    expect(rowOf(id).split("`")[3]).toBe(expected);
    expect(run(literalOf(id))).toBe(expected);
  });

  it.each([
    ["EV-HI-04", "ln(1+sqrt(2))", String.raw`\ln\left(1+\sqrt{2}\right)`, "0.881373587"],
    ["EV-HI-05", "ln(2+sqrt(3))", String.raw`\ln\left(2+\sqrt{3}\right)`, "1.316957897"],
    ["EV-HI-06", "ln(3)/2", String.raw`\frac{1}{2}\ln 3`, "0.549306144"],
    ["EV-HI-07", "ln(1+sqrt(2))", String.raw`\ln\left(1+\sqrt{2}\right)`, null],
    ["EV-HI-08", "ln(2+sqrt(3))", String.raw`\ln\left(2+\sqrt{3}\right)`, null],
    ["EV-HI-09", "ln(3)/2", String.raw`\frac{1}{2}\ln 3`, null],
  ] as const)("%s preserves its frozen exact logarithm", (id, expected, documentedFormula, decimal) => {
    const expectedCell = decimal === null
      ? documentedFormula
      : `${documentedFormula}\\approx ${decimal}`;
    expect(rowOf(id).split("`")[3]).toBe(expectedCell);
    const literal = literalOf(id);
    const actual = run(literal);
    expect(actual).toContain("ln(");
    expect(evaluate(`simplify((${actual})-(${expected}))`)).toBe("0");
    if (decimal !== null) {
      expect(numeric(literal).toFixed(9)).toBe(decimal);
    }
  });

  it.each([
    ["EV-HI-11", "no definida"],
    ["EV-HI-12", "fuera del dominio real"],
  ] as const)("%s rejects the frozen out-of-domain input", (id, documented) => {
    expect(rowOf(id)).toContain(documented);
    const error = domainError(literalOf(id));
    expect(error.code).toBe(ErrorCode.DOMAIN_ERROR);
    expect(error.message).toMatch(/dominio real/);
  });

  it("distinguishes another fraction from the frozen values", () => {
    expect(numeric(String.raw`\operatorname{artanh}\left(\frac{1}{4}\right)`))
      .toBeCloseTo(Math.atanh(1 / 4), 12);
    expect(numeric(String.raw`\operatorname{arsech}\left(\frac{1}{4}\right)`))
      .toBeCloseTo(Math.acosh(4), 12);
  });
});
