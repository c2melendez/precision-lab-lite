import { describe, expect, it } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { ErrorCode } from "../src/types";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_GZ = join(ROOT, "qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz");
const MATRIX = gunzipSync(readFileSync(SOURCE_GZ)).toString("utf8");

function rowOf(id: string): string {
  return MATRIX.split("\n").find((line) => new RegExp(`\\|\\s*${id}\\s*\\|`).test(line)) ?? "";
}

function run(input: string): string {
  return evaluate(parseExpression(input, "RAD").algebrite).replace(/\s+/g, "");
}

function approx(input: string): number {
  return Number(
    evaluate(`float(${parseExpression(input, "RAD").algebrite})`)
      .trim()
      .replace(/\.\.\.$/, ""),
  );
}

interface AppErr {
  code?: string;
  message?: string;
}

function domainError(input: string): AppErr {
  try {
    run(input);
  } catch (error) {
    return error as AppErr;
  }
  throw new Error(`expected a DOMAIN_ERROR for ${input}`);
}

describe("EV-L-01..14 logarithms in the frozen matrix", () => {
  it("all source rows exist", () => {
    for (let i = 1; i <= 14; i += 1) {
      expect(rowOf(`EV-L-${String(i).padStart(2, "0")}`)).not.toBe("");
    }
  });

  it("EV-L-01: natural logarithm of exp(3)", () => {
    expect(run("\\ln\\left(e^{3}\\right)")).toBe("3");
  });
  it("EV-L-02: base two", () => {
    expect(run("\\log_{2}(8)")).toBe("3");
  });
  it("EV-L-03: negative decimal exponent", () => {
    expect(run("\\log_{10}(0.001)")).toBe("-3");
  });
  it("EV-L-04: reciprocal power", () => {
    expect(run("\\log_{3}\\left(\\frac{1}{27}\\right)")).toBe("-3");
  });
  it("EV-L-05: numerical reference", () => {
    expect(rowOf("EV-L-05")).toContain("0.693147181");
    expect(Math.abs(Math.log(2)-0.693147181)).toBeLessThanOrEqual(5e-10);
    expect(run("\\ln 2")).toBe("log(2)");
    expect(approx("\\ln 2")).toBeCloseTo(0.693147181, 6);
  });
  it("EV-L-06: fractional exponent", () => {
    expect(run("\\log_{4}(8)")).toBe("3/2");
  });
  it("EV-L-07: fractional exponent", () => {
    expect(run("\\log_{8}(2)")).toBe("1/3");
  });
  it("EV-L-08: exact form and numerical reference", () => {
    expect(rowOf("EV-L-08")).toContain("1.584962501");
    expect(Math.abs(Math.log2(3)-1.584962501)).toBeLessThanOrEqual(5e-10);
    expect(run("\\log_{2}(3)")).toBe("log(3)/log(2)");
    expect(approx("\\log_{2}(3)")).toBeCloseTo(1.584962501, 6);
  });
  it("EV-L-09: product of two base-b logarithms", () => {
    expect(run("\\log_{2}(3)\\cdot\\log_{3}(4)")).toBe("2");
    expect(run("\\log_{2}(3)\\cdot \\log_{3}(4)")).toBe("2");
  });
  it("EV-L-10: natural logarithm of sqrt(e)", () => {
    expect(run("\\ln\\left(\\sqrt{e}\\right)")).toBe("1/2");
  });
  it("EV-L-11: large power preserves exact form", () => {
    expect(rowOf("EV-L-11")).toContain("115.12925465");
    expect(Math.abs(50*Math.log(10)-115.12925465)).toBeLessThanOrEqual(5e-9);
    expect(run("\\ln\\left(10^{50}\\right)")).toBe("50*log(10)");
    expect(approx("\\ln\\left(10^{50}\\right)")).toBeCloseTo(115.12925465, 6);
  });
  it("EV-L-12: undefined logarithm raises DOMAIN_ERROR", () => {
    const zero = domainError("\\ln(0)");
    expect(zero.code).toBe(ErrorCode.DOMAIN_ERROR);
    expect(zero.message ?? "").toMatch(/logaritmo.*no definido/i);
  });
  it("EV-L-13: complex value", () => {
    expect(run("\\ln(-1)")).toBe("i*pi");
  });
  it("EV-L-14: invalid base reports a clear DOMAIN_ERROR", () => {
    for (const input of ["\\log_{1}(5)", "\\log_{0}(5)", "\\log_{-2}(5)"]) {
      const err = domainError(input);
      expect(err.code).toBe(ErrorCode.DOMAIN_ERROR);
      expect(err.message ?? "").toMatch(/base de logaritmo inválida/i);
    }
  });
});
