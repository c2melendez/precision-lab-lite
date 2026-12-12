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
  { id: "EV-D-01", exact: "1/2", decimal: 0.5 },
  { id: "EV-D-02", exact: "1/2", decimal: 0.5 },
  { id: "EV-D-03", exact: "1", decimal: 1 },
  { id: "EV-D-04", exact: "2", decimal: 2 },
];

function exactValue(latex: string) {
  const normalized = latex.replace(/\s+/g, "");
  return normalized.replace(/^\\(?:d|t)?frac\{(\d+)\}\{(\d+)\}$/, "$1/$2");
}

for (const { id, exact, decimal } of cases) {
  test(id + " evaluates the frozen LaTeX literal in the scientific UI", async ({ page }, testInfo) => {
    expect(sourceSha256).toBe(revision);
    const rows = source.toString("utf8").split("\n").filter((line) => line.startsWith("| " + id + " |"));
    expect(rows).toHaveLength(1);
    const fields = rows[0].match(/^\|\s*[^|]+\|\s*\x60([^\x60]+)\x60\s*\|\s*\x60([^\x60]+)\x60\s*\|/);
    expect(fields).not.toBeNull();
    const [, literal, sourceExpected] = fields!;
    expect(exactValue(sourceExpected)).toBe(exact);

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
    await expect(result).toBeVisible();
    const reentry = await result.getAttribute("data-result-reentry-latex");
    expect(exactValue(reentry ?? "")).toBe(exact);
    await expect(region.locator('[role="alert"]')).toHaveCount(0);

    const plain = result.locator("span.a11y-scale-result-3xl").first();
    await expect(plain).toBeVisible();
    const visible = (await plain.innerText()).trim();
    expect(visible.replace(/…|\.\.\.$/g, "")).toMatch(/^\d+(?:\.\d+)?$/);
    expect(Number(visible.replace(/…|\.\.\.$/g, ""))).toBeCloseTo(decimal, 6);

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
