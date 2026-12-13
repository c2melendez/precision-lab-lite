import { test, expect } from "@playwright/test";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
const raw = gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz", import.meta.url)));
if(createHash("sha256").update(raw).digest("hex")!=="bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912")throw Error("source digest mismatch");
const source = raw.toString("utf8");
const cases = [
  ["EV-L-01",3],["EV-L-02",3],["EV-L-03",-3],["EV-L-04",-3],
  ["EV-L-06",1.5],["EV-L-07",1/3],["EV-L-09",2],["EV-L-10",0.5],
  ["EV-L-12",null],["EV-L-14",null],
  ["EV-E-01", 1], ["EV-E-03", 1024], ["EV-E-04", 1 / 8], ["EV-E-05", 4],
  ["EV-E-06", 1 / 3], ["EV-E-10", 6], ["EV-E-13", -1], ["EV-E-14", 1],
  ["EV-R-01", 4], ["EV-R-02", 3], ["EV-R-03", -2], ["EV-R-04", 3],
  ["EV-R-05", -2], ["EV-R-09", 2], ["EV-R-10", 8],
] as const;
function frozen(id:string) {
  const rows=source.split(/\r?\n/).filter(s=>s.trim().startsWith("| "+id+" |"));
  expect(rows).toHaveLength(1);
  const match=rows[0].match(/^\|\s*[^|]+\|\s*[^|]+\|\s*\x60([^\x60]+)\x60\s*\|/);
  expect(match,rows[0]).not.toBeNull();
  return {row:rows[0],literal:match![1],rowSha256:createHash("sha256").update(rows[0]).digest("hex")};
}
function numericLatex(value:string):number {
  const text=value.replace(/\\left|\\right|\s+/g,"").replace(/−/g,"-");
  if(/^-?\d+(?:\.\d+)?$/.test(text))return Number(text);
  const m=text.match(/^(-?)\\(?:d|t)?frac\{(-?\d+)\}\{(-?\d+)\}$/);
  if(m)return (m[1]?-1:1)*Number(m[2])/Number(m[3]);
  const r=text.match(/^(-?\d+)\/(-?\d+)$/);
  if(r)return Number(r[1])/Number(r[2]);
  throw Error("Nonconstant or unsupported exact rendering: "+value);
}

for (const [id,expected] of cases) {
  test(id+" frozen literal MathLive evaluation and visible result",async({page},testInfo)=>{
    test.setTimeout(60000);
    const f=frozen(id),errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem("precision-lab-layout-mode","split"));
    await page.goto("./");
    const field=page.locator("math-field[aria-label='Entrada matemática']").first();
    await expect(field).toBeVisible();
    await field.evaluate((node,value)=>{
      const mf=node as HTMLElement & {setValue(v:string,opts?:{silenceNotifications?:boolean}):void};
      mf.setValue(value,{silenceNotifications:true});
    },f.literal);
    await field.dispatchEvent("input",{bubbles:true,inputType:"insertReplacementText",data:f.literal});
    const serialized=await field.evaluate(n=>(n as HTMLElement & {value:string}).value);
    expect(serialized.trim()).not.toBe("");
    await page.evaluate(()=>window.mathVirtualKeyboard?.hide());
    await page.getByRole("region",{name:"Entrada"}).getByRole("button",{name:"Calcular",exact:true}).click();
    const region=page.locator('section[aria-label="Resultado"]').first();
    let rendered:string|null=null,notice:string|null=null,decimalRendered:string|null=null,exactReentry:string|null=null;
    if(expected===null){
      const alert=region.locator('[role="alert"]').first();
      await expect(alert).toBeVisible();
      notice=await alert.innerText();
      expect(notice).toMatch(id==="EV-L-14"?/base.*(?:inv[aá]lid|no v[aá]lid)|(?:inv[aá]lid|no v[aá]lid).*base/i:/logaritmo.*(?:no definido|dominio)|dominio/i);
      await expect(region.locator("[data-result-request-id]")).toHaveCount(0);
    }else{
      const status=region.locator('[data-result-request-id]').first();
      await expect(status).toBeVisible();
      const reentry=await status.getAttribute("data-result-reentry-latex");
      expect(reentry).toBeTruthy();
      exactReentry=reentry;
      expect(numericLatex(reentry!)).toBeCloseTo(expected,12);
      // The default numeric view intentionally renders a text span, not MathLive.
      const plain=status.locator("span.a11y-scale-result-3xl").first();
      await expect(plain).toBeVisible();
      const decimal=await plain.innerText();
      expect(Math.abs(Number(decimal.replace(/…|\.\.\.$/g,""))-expected)).toBeLessThanOrEqual(1e-6);
      rendered=decimal;
      decimalRendered=decimal;
      if(!Number.isInteger(expected)){
        expect(reentry).toMatch(/frac|\//);
        await status.getByRole("button",{name:"frac",exact:true}).click();
        const improper=status.getByRole("button",{name:"ver como impropia",exact:true});
        if(await improper.isVisible())await improper.click();
        const math=status.locator("math-field[read-only]").first();
        await expect(math).toBeVisible();
        rendered=await math.evaluate(n=>(n as HTMLElement & {value:string}).value);
        expect(numericLatex(rendered)).toBeCloseTo(expected,12);
      }
      await expect(region.locator('[role="alert"]')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
    const receipt = {
      schema: "sci-literal-ui-observation-v1", authority: "REVIEW_ONLY",
      repository: process.env.GITHUB_REPOSITORY ?? null,
      checkout: process.env.GITHUB_SHA ?? null,
      runId: process.env.GITHUB_RUN_ID ?? null,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
      retry: testInfo.retry,
      sourceSha256: createHash("sha256").update(raw).digest("hex"),
      id, ...f, serialized, rendered, notice, decimalRendered, exactReentry,
      expected, project: testInfo.project.name, errors,
    };
    mkdirSync(testInfo.outputDir, { recursive: true });
    const receiptPath = testInfo.outputPath("sci-literal-ui-receipt.json");
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    await testInfo.attach(id+"-literal-ui",{path:receiptPath,contentType:"application/json"});
  });
}
