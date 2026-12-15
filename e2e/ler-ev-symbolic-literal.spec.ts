import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const bytes = gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz", import.meta.url)));
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const sourceSha256 = hash(bytes);
if (sourceSha256 !== "bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912") {
  throw Error("Frozen LER source identity changed");
}
const source = bytes.toString("utf8").split(/\r?\n/);

type Evaluation = {
  id: string;
  reference: string;
  exact: readonly string[];
  approximation?: { value: number; scale: number; tolerance: number };
  domain?: RegExp;
  declaration?: RegExp;
  domainError?: boolean;
};
const close = (value: number, scale = 1, tolerance = 1e-6) => ({ value, scale, tolerance });
const cases: Evaluation[] = [
  { id: "EV-L-05", reference: "0.693147181", exact: ["\\ln(2)"], approximation: close(Math.LN2) },
  { id: "EV-L-08", reference: "1.584962501", exact: ["\\frac{\\ln(3)}{\\ln(2)}"], approximation: close(Math.log2(3)) },
  { id: "EV-L-11", reference: "115.129254650", exact: ["50\\ln(10)"], approximation: close(50 * Math.LN10) },
  { id: "EV-L-13", reference: "i\\pi", exact: ["i\\pi", "\\pi i"], domain: /Restricciones del dominio/i, declaration: /no definido en ℝ.*rama principal de ℂ/ },
  { id: "EV-E-02", reference: "0.367879441", exact: ["exp(-1)", "e^{-1}"], approximation: close(Math.exp(-1)) },
  { id: "EV-E-07", reference: "2.665144143", exact: ["2^{\\sqrt{2}}"], approximation: close(2 ** Math.SQRT2) },
  { id: "EV-E-08", reference: "22.459157718", exact: ["\\pi^e", "\\pi^{e}"], approximation: close(Math.PI ** Math.E) },
  { id: "EV-E-09", reference: "19.999099979", exact: ["-\\pi+exp(\\pi)", "exp(\\pi)-\\pi", "e^{\\pi}-\\pi"], approximation: close(Math.exp(Math.PI) - Math.PI) },
  { id: "EV-E-11", reference: "2.688117142", exact: ["exp(100)", "e^{100}"], approximation: close(Math.exp(100), 1e43, 1e-9) },
  { id: "EV-R-06", reference: "2\\sqrt{3}", exact: ["2\\sqrt{3}"], approximation: close(2 * Math.sqrt(3)) },
  { id: "EV-R-07", reference: "5\\sqrt{2}", exact: ["5\\sqrt{2}"], approximation: close(5 * Math.SQRT2) },
  { id: "EV-R-08", reference: "\\sqrt{2}-1", exact: ["\\sqrt{2}-1", "-1+\\sqrt{2}"], approximation: close(Math.SQRT2 - 1) },
  { id: "EV-R-11", reference: "1+\\sqrt{2}", exact: ["1+\\sqrt{2}", "\\sqrt{2}+1"], approximation: close(1 + Math.SQRT2) },
  { id: "EV-R-12", reference: "\\sqrt{2}+\\sqrt{3}", exact: ["\\sqrt{2}+\\sqrt{3}", "\\sqrt{3}+\\sqrt{2}"], approximation: close(Math.SQRT2 + Math.sqrt(3)) },
  { id: "EV-R-13", reference: "2i", exact: ["2i", "2\\imaginaryI"], domain: /Restricciones del dominio/i, declaration: /rama principal.*no tiene valor en ℝ/ },
  { id: "EV-R-14", reference: "1+i\\sqrt{3}", exact: ["1+i\\sqrt{3}", "1+\\sqrt{3}i"], domain: /Restricciones del dominio/i, declaration: /rama principal de ℂ/ },
  { id: "EV-T-01", reference: "`0`", exact: ["0"] },
  { id: "EV-T-02", reference: "\\sqrt{e}", exact: ["\\sqrt{e}","exp(\\frac{1}{2})","e^{\\frac{1}{2}}","e^{1/2}"], approximation: close(1.6487212707001282) },
  { id: "EV-T-03", reference: "`2`", exact: ["2"] },
  { id: "EV-T-04", reference: "`0`", exact: ["0"] },
  { id: "EV-T-06", reference: "\\frac{\\pi}{4}", exact: ["\\frac{\\pi}{4}"], approximation: close(0.7853981633974483) },
  { id: "EV-T-07", reference: "-0.852200850", exact: ["\\sin(10000000000000000000000)","\\sin(10^{22})"], approximation: close(-0.852200850) },
  { id: "EV-T-09", reference: "`1`", exact: ["1"] },
  { id: "EV-T-10", reference: "\\sqrt{3}", exact: ["\\sqrt{3}","3^{\\frac{1}{2}}","3^{1/2}"], approximation: close(1.7320508075688772) },
  { id: "EV-T-11", reference: "indefinido", exact: [], domainError: true },
  { id: "EV-M-01", reference: "`2`", exact: ["2"] },
  { id: "EV-M-02", reference: "`9`", exact: ["9"] },
  { id: "EV-M-03", reference: "\\frac{3}{2}", exact: ["\\frac{3}{2}","3/2"], approximation: close(1.5) },
  { id: "EV-M-04", reference: "`1`", exact: ["1"] },
  { id: "EV-M-05", reference: "2.080083823", exact: ["\\sqrt[3]{3^2}","\\sqrt[3]{3^{2}}","\\sqrt[3]{9}","9^{\\frac{1}{3}}","3^{\\frac{2}{3}}","3^{2/3}"], approximation: close(2.080083823) },
  { id: "EV-M-06", reference: "0.541341133", exact: ["4e^{-2}","4\\exp(-2)","4\\cdot\\exp(-2)","\\frac{4}{e^{2}}","\\frac{4}{\\exp(2)}"], approximation: close(0.541341133) },
  { id: "EV-M-07", reference: "0.367879441", exact: ["e^{-1}","\\exp(-1)","\\frac{1}{e}"], approximation: close(0.367879441) },
  { id: "EV-M-08", reference: "`4`", exact: ["4"] },
  { id: "EV-M-09", reference: "1.632526919", exact: ["\\sqrt{2}^{\\sqrt{2}}","2^{\\frac{\\sqrt{2}}{2}}","2^{\\frac{1}{2}\\sqrt{2}}","2^{\\frac{1}{2}\\cdot\\sqrt{2}}","2^{\\sqrt{2}/2}"], approximation: close(1.632526919) },
  { id: "EV-M-10", reference: "0.481211825", exact: ["\\ln(\\frac{1+\\sqrt{5}}{2})","\\ln(\\frac{1}{2}+\\frac{\\sqrt{5}}{2})","\\ln(\\frac{1}{2}+\\frac{1}{2}\\sqrt{5})","\\ln(\\frac{1}{2}+\\frac{1}{2}\\cdot\\sqrt{5})"], approximation: close(0.481211825) },
  { id: "EV-M-11", reference: "2.618033989", exact: ["\\frac{3+\\sqrt{5}}{2}","\\frac{3}{2}+\\frac{\\sqrt{5}}{2}","\\frac{3}{2}+\\frac{1}{2}\\sqrt{5}","\\frac{3}{2}+\\frac{1}{2}\\cdot\\sqrt{5}"], approximation: close(2.618033989) },
  { id: "EV-M-12", reference: "`3`", exact: ["3"] },
  { id: "EV-M-13", reference: "`0`", exact: ["0"] },
];

function normalized(latex: string) {
  return latex
    .replace(/\\(?:left|right)|\\[,; ]|\s+/g, "")
    .replace(/\\operatorname\{(exp|log)\}|\\(exp|log)\b/g, (_, name, macro) => name ?? macro)
    .replace(/\\(?:mathrm|mathit)\{(i|e)\}/g, "$1")
    .replace(/\\(?:imaginaryI|exponentialE)/g, x => x === "\\imaginaryI" ? "i" : "e")
    .replace(/\^\{([a-z])\}/g, "^$1");
}

for (const rule of cases) {
  test(rule.id + " verifies the exact form and applicable scalar or domain view", async ({ page }, info) => {
    test.setTimeout(60_000);
    const rows = source.filter(line => line.startsWith("| " + rule.id + " |"));
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row).toContain(rule.reference);
    const literal = row.split("\x60")[1];
    const errors: string[] = [];
    page.on("pageerror", fault => errors.push(fault.message));
    await page.addInitScript(() => localStorage.setItem("precision-lab-layout-mode", "split"));
    await page.goto("./");
    const field = page.locator("math-field[aria-label='Entrada matemática']").first();
    await expect(field).toBeVisible();
    await field.evaluate((element, value) => {
      const math = element as HTMLElement & { setValue(v: string, opts: { silenceNotifications: boolean }): void };
      math.setValue(value, { silenceNotifications: true });
    }, literal);
    await field.dispatchEvent("input", { bubbles: true, inputType: "insertReplacementText", data: literal });
    const serialized = await field.evaluate(el => (el as HTMLElement & { value: string }).value);
    expect(serialized).not.toBe("");
    await page.evaluate(() => window.mathVirtualKeyboard?.hide());
    await page.getByRole("region", { name: "Entrada" }).getByRole("button", { name: "Calcular", exact: true }).click();
    const region = page.locator('section[aria-label="Resultado"]').first();
    if (rule.domainError) {
      const alert = region.locator('[role="alert"]').first();
      await expect(alert).toBeVisible();
      const notice = await alert.innerText();
      expect(notice).toMatch(/logaritmo.*(?:no definido|indefinido|dominio)|dominio/i);
      await expect(region.locator("[data-result-request-id]")).toHaveCount(0);
      expect(errors).toEqual([]);
      const receiptPath = info.outputPath("ler-ev-symbolic-observation.json");
      mkdirSync(info.outputDir, { recursive: true });
      writeFileSync(receiptPath, JSON.stringify({
        schema: "sci-literal-ui-observation-v1", authority: "REVIEW_ONLY", matrix: "LER",
        repository: process.env.GITHUB_REPOSITORY ?? null, checkout: process.env.GITHUB_SHA ?? null,
        runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
        id: rule.id, project: info.project.name, retry: info.retry,
        sourceSha256, row, rowSha256: hash(row), literal, serialized, domainError: notice, errors,
      }, null, 2) + "\n", { flag: "wx" });
      await info.attach(rule.id, { path: receiptPath, contentType: "application/json" });
      return;
    }
    const result = region.locator("[data-result-request-id]").first();
    await expect(result).toBeVisible();
    await expect(region.locator('[role="alert"]')).toHaveCount(0);
    const reentry = (await result.getAttribute("data-result-reentry-latex")) ?? "";
    const expectedExact = rule.exact.map(normalized);
    expect(expectedExact).toContain(normalized(reentry));

    let decimal: string | null = null;
    if (rule.approximation) {
      const visibleDecimal = result.locator("span.a11y-scale-result-3xl").first();
      await expect(visibleDecimal).toBeVisible();
      decimal = await visibleDecimal.innerText();
      const observed = Number(decimal.replace(/…$/, ""));
      const {value, scale, tolerance} = rule.approximation;
      expect(Number.isFinite(observed)).toBe(true);
      expect(Math.abs((observed - value) / scale)).toBeLessThanOrEqual(tolerance);
      await result.getByRole("button", { name: "sqrt", exact: true }).click();
    }
    const plainInteger = rule.exact.every(value => /^-?\d+$/.test(value));
    const visibleExact = result.locator(plainInteger ? "span.a11y-scale-result-3xl" : "math-field[read-only]").first();
    await expect(visibleExact).toBeVisible();
    const display = plainInteger
      ? await visibleExact.innerText()
      : await visibleExact.evaluate(el => (el as HTMLElement & { value: string }).value);
    expect(expectedExact).toContain(normalized(display));

    let domain: string | null = null;
    let domainDeclaration: string | null = null;
    if (rule.domain) {
      await expect(result).toContainText(rule.domain);
      domain = await result.innerText();
    }
    if (rule.declaration) {
      const declarations = result.locator("[data-domain-convention]");
      await expect(declarations.filter({hasText: rule.declaration})).toBeVisible();
      domainDeclaration = await declarations.filter({hasText: rule.declaration}).innerText();
      expect(domainDeclaration).toMatch(rule.declaration);
    }
    expect(errors).toEqual([]);
    // Actual result reentry: send the exact representation back through the
    // public MathLive input and wait for a distinct Worker request, never
    // merely compare the attribute or substitute a hand-written expression.
    const firstRequest = await result.getAttribute("data-result-request-id");
    expect(firstRequest).toBeTruthy();
    const roundtrip: { input: string; serialized?: string; firstRequest: string | null;
      secondRequest?: string | null; result?: string | null; decimal?: string | null;
      error?: string; status: "REVIEW" | "OBSERVED" } = {input: reentry, firstRequest, status: "REVIEW"};
    let roundtripFailure: unknown;
    try {
      await field.evaluate((element, value) => {
        const math = element as HTMLElement & { setValue(v: string, opts: { silenceNotifications: boolean }): void };
        math.setValue(value, { silenceNotifications: true });
      }, reentry);
      await field.dispatchEvent("input", { bubbles: true, inputType: "insertReplacementText", data: reentry });
      roundtrip.serialized = await field.evaluate(el => (el as HTMLElement & {value: string}).value);
      expect(roundtrip.serialized).not.toBe("");
      await page.evaluate(() => window.mathVirtualKeyboard?.hide());
      await page.getByRole("region", {name: "Entrada"}).getByRole("button", {name: "Calcular", exact: true}).click();
      await expect.poll(async () => {
        const alert = region.locator('[role="alert"]').first();
        if (await alert.count()) return "error";
        const id = await result.getAttribute("data-result-request-id").catch(() => null);
        return id && id !== firstRequest ? "new-result" : "pending";
      }, {timeout: 15000, message: rule.id + " must create a new Worker result"}).not.toBe("pending");
      await expect(region.locator('[role="alert"]')).toHaveCount(0);
      roundtrip.secondRequest = await result.getAttribute("data-result-request-id");
      expect(roundtrip.secondRequest).toBeTruthy();
      expect(roundtrip.secondRequest).not.toBe(firstRequest);
      roundtrip.result = await result.getAttribute("data-result-reentry-latex");
      expect(expectedExact).toContain(normalized(roundtrip.result ?? ""));
      if (rule.approximation) {
        await result.getByRole("button", {name:"dec", exact:true}).click();
        const visible = result.locator("span.a11y-scale-result-3xl").first();
        await expect(visible).toBeVisible();
        roundtrip.decimal = await visible.innerText();
        const n = Number(roundtrip.decimal.replace(/…$/, ""));
        const {value, scale, tolerance} = rule.approximation;
        expect(Number.isFinite(n)).toBe(true);
        expect(Math.abs((n - value) / scale)).toBeLessThanOrEqual(tolerance);
      }
      expect(errors).toEqual([]);
      roundtrip.status = "OBSERVED";
    } catch (error) {
      roundtripFailure = error;
      roundtrip.error = String(error);
    }
    const receipt = {
      schema: "sci-literal-ui-observation-v1", authority: "REVIEW_ONLY", matrix: "LER",
      repository: process.env.GITHUB_REPOSITORY ?? null,
      checkout: process.env.GITHUB_SHA ?? null,
      runId: process.env.GITHUB_RUN_ID ?? null,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
      id: rule.id, project: info.project.name, retry: info.retry, sourceSha256,
      row, rowSha256: hash(row), literal, serialized, reentry, display, decimal, domain, domainDeclaration,
      reference: rule.reference, expectedExact, approximation: rule.approximation ?? null, roundtrip, errors,
    };
    mkdirSync(info.outputDir, { recursive: true });
    const receiptPath = info.outputPath("ler-ev-symbolic-observation.json");
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", {flag: "wx"});
    await info.attach(rule.id, {path: receiptPath, contentType: "application/json"});
    if (roundtripFailure) throw roundtripFailure;
  });
}
