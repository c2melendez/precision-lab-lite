import { describe, expect, it, vi } from "vitest";
import { parseExpression } from "../src/engine/parsing";
import { evaluate } from "../src/engine/algebriteClient";
import { toFractionResult } from "../src/engine/fractions";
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

function equivalent(left: string, right: string): boolean {
  return evaluate(`(${left})-(${right})`).replace(/\s+/g, "") === "0";
}

describe("Log/Exp matrix EV-E-01..14 (exponentials)", () => {
  it("the frozen matrix contains the 14 exponential rows", () => {
    for (let index = 1; index <= 14; index += 1) {
      const id = `EV-E-${String(index).padStart(2, "0")}`;
      expect(rowOf(id), `${id} row missing`).not.toBe("");
    }
  });

  const exact: Array<[string, string, string]> = [
    ["EV-E-01", "e^{0}", "1"],
    ["EV-E-03", "2^{10}", "1024"],
    ["EV-E-04", "2^{-3}", "1/8"],
    ["EV-E-05", "8^{2/3}", "4"],
    ["EV-E-06", "27^{-1/3}", "1/3"],
    ["EV-E-10", "e^{\\ln 2+\\ln 3}", "6"],
    ["EV-E-13", "e^{i\\pi}", "-1"],
  ];
  for (const [id, input, expected] of exact) {
    it(`${id}: keeps the documented exact values`, () => {
      expect(equivalent(run(input), expected), `${input} != ${expected}`).toBe(true);
    });
  }

  const expected: Array<[string, string, string, number]> = [
    ["EV-E-02", "e^{-1}", "0.367879441", 0.367879441],
    ["EV-E-07", "2^{\\sqrt{2}}", "2.665144143", 2.665144143],
    ["EV-E-08", "\\pi^{e}", "22.459157718", 22.459157718],
    ["EV-E-09", "e^{\\pi}-\\pi", "19.999099979", 19.999099979],
    ["EV-E-12", "\\left(1+\\frac{1}{1000}\\right)^{1000}", "2.716923932", 2.716923932],
  ];
  for (const [id, input, frozen, reference] of expected) {
    it(`${id}: matches the nine-decimal references on the approximation channel`, () => {
      expect(rowOf(id), `${id} frozen reference`).toContain(frozen);
      const text = run(input);
      // Protocolo, regla 2: una salida que solo imprima el decimal no
      // certifica la fila; la forma exacta debe conservarse.
      expect(text, `${id} must keep an exact form`).not.toMatch(
        /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/,
      );
      expect(Math.abs(approx(input) - reference), `${input} approx`).toBeLessThanOrEqual(1e-6);
    });
  }
  it("EV-E-11: large exponential reference", () => {

    // EV-E-11 conserva la forma exacta exp(100); la referencia es relativa.
    expect(rowOf("EV-E-11")).toContain("2.688117142");
    expect(run("e^{100}")).toContain("exp(");
    const big = approx("e^{100}");
    expect(Math.abs(big / 1e43 - 2.688117142)).toBeLessThanOrEqual(1e-9);
  });

  it("EV-E-12 preserves the full rational and a finite decimal through the real worker", async () => {
    const row = rowOf("EV-E-12");
    expect(row).toContain("2.716923932");
    const input = row.split("\x60")[1];
    const scope = { onmessage: undefined as ((event: { data: unknown }) => void) | undefined, postMessage: vi.fn() };
    vi.stubGlobal("self", scope);
    try {
      await import("../src/workers/compute.worker");
      const expressionAlgebrite = parseExpression(input, "RAD").algebrite;
      scope.onmessage!({ data: { type: "evaluate", expressionAlgebrite, requestId: "EV-E-12" } });
      const reply = scope.postMessage.mock.calls.at(-1)![0];
      const numerator = 1001n ** 1000n;
      const denominator = 1000n ** 1000n;
      const exact = `\\frac{${numerator}}{${denominator}}`;
      expect(reply.fraction?.decimal).toBe("2.7169239322…");
      expect(reply).toMatchObject({
        success: true,
        resultLatex: exact,
        fraction: {
          improperLatex: exact,
          mixedLatex: `2\\ \\frac{${numerator - 2n * denominator}}{${denominator}}`,
          decimal: "2.7169239322…",
        },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("distinguishes a signed truncated large rational from a terminating one", () => {
    const scale = 10n ** 310n;
    expect(toFractionResult(`-${7n * scale}/${3n * scale}`)).toEqual({
      improperLatex: "-\\frac{7}{3}",
      mixedLatex: "-2\\ \\frac{1}{3}",
      decimal: "-2.3333333333…",
    });
    expect(toFractionResult(`${3n * scale}/${8n * scale}`)).toEqual({
      improperLatex: "\\frac{3}{8}",
      mixedLatex: null,
      decimal: "0.375",
    });
  });

  it("EV-E-10 evaluates the sum of logarithms exactly (regression)", () => {
    expect(rowOf("EV-E-10")).toContain("`6`");
    expect(run("e^{\\ln 2+\\ln 3}")).toBe("6");
    expect(run("e^{\\ln 2}")).toBe("2");
    expect(equivalent(run("e^{\\ln 2+\\ln 3+\\ln 5}"), "30")).toBe(true);
    expect(equivalent(run("e^{\\ln 6-\\ln 2}"), "3")).toBe(true);
    // Una suma no logarítmica en el exponente no se toca.
    expect(run("e^{\\ln 2+1}")).toContain("exp(");
  });

  it("EV-E-13 resolves the complex exponential to -1", () => {
    expect(equivalent(run("e^{i\\pi}"), "-1")).toBe(true);
  });

  it("EV-E-14 returns 1 under the declared 0^0 convention", () => {
    // Convención declarada en qa/certification/MANUAL_CAPABILITY_GAPS.md:
    // la fila admite "1 por convención declarada".
    expect(equivalent(run("0^{0}"), "1")).toBe(true);
  });
});
