import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";

const source = gunzipSync(readFileSync(new URL(
  "../qa/certification/legacy_sources/ejercicios_trigonometria.md.gz",
  import.meta.url,
)));
const sourceSha256 = createHash("sha256").update(source).digest("hex");
const revision = "8d3904fd1c53f8af694caf66171b99caf821ca5d94dfbef8677d73b7a76054f7";
const cases = [
  { id: "EV-D-01", criterion: "exact", exact: "1/2", decimal: 0.5 },
  { id: "EV-D-02", criterion: "exact", exact: "1/2", decimal: 0.5 },
  { id: "EV-D-03", criterion: "exact", exact: "1", decimal: 1 },
  { id: "EV-D-04", criterion: "exact", exact: "2", decimal: 2 },
  { id: "EV-D-05", criterion: "exact", exact: "2", decimal: 2 },
  { id: "EV-D-06", criterion: "exact", exact: "1", decimal: 1 },
  { id: "EV-D-07", criterion: "exact", exact: "-\\frac{\\sqrt{2}}{2}", decimal: -Math.SQRT1_2 },
  { id: "EV-D-08", criterion: "approximation", exact: "sin(1)", documented: "0.841470985" },
  { id: "EV-D-09", criterion: "approximation", exact: "cos(2)", documented: "-0.416146837" },
  { id: "EV-D-10", criterion: "exact", exact: "0", decimal: 0 },
  { id: "EV-D-11", criterion: "equivalence", decimal: 1 },
  { id: "EV-D-12", criterion: "domain" },
] as const;

function exactValue(latex: string) {
  const normalized = latex.replace(/\\left|\\right|\s+/g, "");
  return normalized.replace(/^\\(?:d|t)?frac\{(\d+)\}\{(\d+)\}$/, "$1/$2");
}

for (const row of cases) {
  const { id } = row;
  test(id + " evaluates the frozen LaTeX literal in the scientific UI", async ({ page }, testInfo) => {
    expect(sourceSha256).toBe(revision);
    const rows = source.toString("utf8").split("\n").filter((line) => line.startsWith("| " + id + " |"));
    expect(rows).toHaveLength(1);
    const fields = rows[0].match(/^\|\s*[^|]+\|\s*\x60([^\x60]+)\x60\s*\|\s*([^|]+?)\s*\|/);
    expect(fields).not.toBeNull();
    const [, literal, expectedCell] = fields!;
    const sourceExpected = expectedCell.replace(/^\x60|\x60$/g, "");
    if (row.criterion === "approximation") {
      expect(sourceExpected).toBe("\\approx " + row.documented);
    } else if (row.criterion === "domain") {
      expect(sourceExpected).toBe("indefinida (error claro)");
    } else if (row.criterion === "equivalence") {
      expect(sourceExpected).toBe("1");
    } else {
      expect(exactValue(sourceExpected)).toBe(row.exact);
    }

    await page.addInitScript(() => localStorage.setItem("precision-lab-layout-mode", "split"));
    await page.goto("./");
    const field = page.locator("math-field[aria-label='Entrada matemática']").first();
    await expect(field).toBeVisible();
    await field.evaluate((node, value) => {
      const input = node as HTMLElement & { setValue(value: string, options: { silenceNotifications: boolean }): void };
      input.setValue(value, { silenceNotifications: true });
    }, literal);
    await field.dispatchEvent("input", { bubbles: true, inputType: "insertReplacementText", data: literal });
    const serialized = await field.evaluate((node) => (node as HTMLElement & { value: string }).value);
    expect(serialized.trim()).not.toBe("");
    await page.evaluate(() => window.mathVirtualKeyboard?.hide());
    await page.getByRole("region", { name: "Entrada" })
      .getByRole("button", { name: "Calcular", exact: true }).click();

    const region = page.getByRole("region", { name: "Resultado" });
    const result = region.locator("[data-result-request-id]").first();
    let reentry: string | null = null;
    let visible: string | null = null;
    let error: string | null = null;
    const alert = region.getByRole("alert");
    if (row.criterion === "domain") {
      await expect(alert).toBeVisible();
      await expect(alert).toContainText("DOMAIN_ERROR");
      await expect(alert).toContainText(/Tangente no definida/i);
      await expect(result).toHaveCount(0);
      error = (await alert.innerText()).trim();
    } else {
      await expect(result).toBeVisible();
      reentry = await result.getAttribute("data-result-reentry-latex");
      const exactReentry = exactValue(reentry ?? "");
      if (row.criterion === "equivalence") {
        // G2 admits the exact identity in either order as observed in the native engine.
        expect([
          "1",
          "cos(\\frac{\\pi}{8})^2+sin(\\frac{\\pi}{8})^2",
          "sin(\\frac{\\pi}{8})^2+cos(\\frac{\\pi}{8})^2",
        ]).toContain(exactReentry);
      } else {
        expect(exactReentry).toBe(row.exact);
      }
      await expect(alert).toHaveCount(0);

      const plain = result.locator("span.a11y-scale-result-3xl").first();
      await expect(plain).toBeVisible();
      visible = (await plain.innerText()).trim();
      const normalized = visible.replace(/[−]/g, "-").replace(/…|\.\.\.$/g, "");
      expect(normalized).toMatch(/^-?\d+(?:\.\d+)?$/);
      const decimal = Number(normalized);
      if (row.criterion === "approximation") {
        expect(decimal.toFixed(9)).toBe(row.documented);
      } else {
        expect(decimal).toBeCloseTo(row.decimal, 6);
      }
    }

    const receipt = {
      schema: "sci-tr324-literal-ui-observation-v1",
      authority: "REVIEW_ONLY",
      id,
      channel: "mathlive-ui",
      sourceSha256,
      rowSha256: createHash("sha256").update(rows[0]).digest("hex"),
      literal,
      sourceExpected,
      serialized,
      reentry,
      visible,
      error,
      criterion: row.criterion,
      repository: process.env.GITHUB_REPOSITORY,
      checkout: process.env.GITHUB_SHA,
      run: process.env.GITHUB_RUN_ID,
      attempt: process.env.GITHUB_RUN_ATTEMPT,
      project: testInfo.project.name,
      retry: testInfo.retry,
    };
    await testInfo.attach(id + "-literal-ui.json", {
      body: JSON.stringify(receipt, null, 2),
      contentType: "application/json",
    });
  });
}
