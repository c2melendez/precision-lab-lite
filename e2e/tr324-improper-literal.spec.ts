import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const source = gunzipSync(readFileSync(new URL(
  "../qa/certification/legacy_sources/ejercicios_trigonometria.md.gz", import.meta.url,
)));
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const sourceSha = "8d3904fd1c53f8af694caf66171b99caf821ca5d94dfbef8677d73b7a76054f7";

const cases = [
  ["ID-I-09", String.raw`\frac{\pi}{2}`],
  ["ID-H-10", "1"],
] as const;

type WireEntry = {
  direction: "send" | "receive";
  data: { requestId?: string; success?: boolean; resultLatex?: string; confidence?: string };
};

for (const [id, expected] of cases) {
  test(`${id} improper source literal through MathLive and the browser Worker`, async ({ page }, info) => {
    expect(sha256(source)).toBe(sourceSha);
    const rows = source.toString("utf8").split(/\r?\n/).filter((row) => row.startsWith(`| ${id} |`));
    expect(rows).toHaveLength(1);
    const [row] = rows;
    const literal = row.split("\x60")[1];
    expect(literal).toContain("\\infty");
    expect(row).toContain("\x60" + expected + "\x60");

    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem("precision-lab-layout-mode", "split");
      const wire: WireEntry[] = [];
      Object.assign(window, { tr324ImproperWire: wire });
      const original = Worker.prototype.postMessage;
      const seen = new WeakSet<Worker>();
      Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
        if (!seen.has(this)) {
          seen.add(this);
          this.addEventListener("message", (event) => {
            wire.push({ direction: "receive", data: structuredClone(event.data) });
          });
        }
        wire.push({ direction: "send", data: structuredClone(args[0]) as WireEntry["data"] });
        return Reflect.apply(original, this, args);
      } as typeof Worker.prototype.postMessage;
    });
    await page.goto("./");
    const field = page.locator("math-field[aria-label='Entrada matemática']").first();
    await expect(field).toBeVisible();
    const serialized = await field.evaluate((element, value) => {
      const mathField = element as HTMLElement & {
        value: string;
        setValue(input: string, options: { silenceNotifications: boolean }): void;
      };
      mathField.setValue(value, { silenceNotifications: true });
      return mathField.value;
    }, literal);
    expect(serialized).not.toBe("");
    await field.dispatchEvent("input", { bubbles: true, inputType: "insertReplacementText", data: literal });
    await page.evaluate(() => window.mathVirtualKeyboard?.hide());
    await page.getByRole("region", { name: "Entrada" }).getByRole("button", { name: "Calcular", exact: true }).click();

    const getWire = () => page.evaluate(() => (
      window as unknown as { tr324ImproperWire: WireEntry[] }
    ).tr324ImproperWire);
    try {
      await expect.poll(async () => (await getWire()).filter((entry) => entry.direction === "receive").length).toBe(1);
      const wire = await getWire();
      const requests = wire.filter((entry) => entry.direction === "send");
      expect(requests).toHaveLength(1);
      const requestId = requests[0].data.requestId;
      expect(requestId).toBeTruthy();
      expect(wire.find((entry) => entry.direction === "receive")?.data).toMatchObject({
        requestId, success: true, resultLatex: expected, confidence: "SYMBOLIC",
      });
      const region = page.locator('section[aria-label="Resultado"]').first();
      const result = region.locator("[data-result-request-id]").first();
      await expect(result).toBeVisible();
      await expect(result).toHaveAttribute("data-result-request-id", requestId!);
      await expect(result).toHaveAttribute("data-result-reentry-latex", expected);
      await expect(result.locator("math-field[read-only]").first()).toBeVisible();
      await expect(region.locator('[role="alert"]')).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    } finally {
      await info.attach(`${id}-native-ui`, {
        contentType: "application/json",
        body: JSON.stringify({
          authority: "REVIEW_ONLY",
          checkout: process.env.GITHUB_SHA,
          run: process.env.GITHUB_RUN_ID,
          attempt: process.env.GITHUB_RUN_ATTEMPT,
          project: info.project.name,
          retry: info.retry,
          id, sourceSha, rowSha: sha256(row), literal, serialized, expected,
          wire: await getWire(), pageErrors,
        }),
      });
    }
  });
}
