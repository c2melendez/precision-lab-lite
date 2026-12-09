import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";

const sha = (raw: Buffer|string) => createHash("sha256").update(raw).digest("hex");
const raw = gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz", import.meta.url)));
const sourceDigest = "bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912";
if (sha(raw) !== sourceDigest) throw Error("Frozen source mismatch");
const cases = [
 ["IT-S-01","9f2d613200f38bfb71457333ab1f7545df2a464b15e17a7e94f4c6341399baf0",String.raw`\frac{\sqrt{\pi}}{2}\operatorname{erf}(x) + C`,String.raw`x\in\mathbb{R}`],
 ["IT-S-02","3a975dbfd58481540088242951ace1f81238d085fec3185c103fb43e044e2b05",String.raw`\operatorname{Si}(x) + C`,String.raw`x\ne0`],
 ["IT-S-03","c28c6c21da2ead8b916257f0c622091a7dacd1b8138bf6a32375eb94631ad2b5",String.raw`\operatorname{Ei}(x) + C`,String.raw`x\ne0`],
 ["IT-S-04","d653f495e084f30652f64be951393eb7c12ec8eccae5adefa65caca1f3f3de3b",String.raw`\operatorname{li}(x) + C`,String.raw`x>0,\quad x\ne1`],
 ["IT-S-05","1bb2c757f4206503cce5577cbcc79de4f6ef5d701b50cac60acf5734a83f42ea",String.raw`\sqrt{\frac{\pi}{2}}\,S\left(\sqrt{\frac{2}{\pi}}x\right) + C`,String.raw`x\in\mathbb{R}`],
 ["IT-S-06","0cc330023c5d3649c3310fbf6053284444916403df547f4dd40e5bdf984f4c80",null,"Sin forma cerrada elemental para x^x en el dominio real continuo x>0"],
 ["IT-S-07","9d86451c1132575ee328754cb1f9139f9cafffcaf0c4e76aab2b59e872e27c14",null,"Dominio real x≥-1; primitiva en x>-1"],
] as const;

type Wire = { direction: "send"|"receive"; data: any };
for (const [id,rowDigest,expected,domain] of cases) {
 test(id+" native MathLive / browser Worker / visible result", async ({page},info) => {
  test.setTimeout(60000);
  const rows=raw.toString("utf8").split(/\r?\n/).filter(l=>l.startsWith("| "+id+" |"));
  expect(rows).toHaveLength(1);
  expect(sha(rows[0])).toBe(rowDigest);
  const literal=rows[0].split("\x60")[1];
  expect(literal).toContain("\\int");
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
   localStorage.setItem("precision-lab-layout-mode","split");
   const wire: {direction:"send"|"receive";data:unknown}[]=[];
   (window as any).__sciWire=wire;
   const original=Worker.prototype.postMessage;
   const seen=new WeakSet<Worker>();
   // Observe the real browser Worker without replacing it or its reply.
   Worker.prototype.postMessage=function(this:Worker,...args:any[]){
    if(!seen.has(this)){
     seen.add(this);
     this.addEventListener("message",e=>wire.push({direction:"receive",data:structuredClone(e.data)}));
    }
    wire.push({direction:"send",data:structuredClone(args[0])});
    return Reflect.apply(original,this,args);
   } as typeof Worker.prototype.postMessage;
  });
  await page.goto("./");
  const field=page.locator("math-field[aria-label='Entrada matemática']").first();
  await expect(field).toBeVisible();
  const region=page.locator('section[aria-label="Resultado"]').first();
  const status=region.locator("[data-result-request-id]").first();
  const alert=region.locator('[role="alert"]').first();
  async function enter(value:string){
   await field.evaluate((node,source)=>{
    const mf=node as HTMLElement & {setValue(v:string,o?:{silenceNotifications?:boolean}):void};
    mf.setValue(source,{silenceNotifications:true});
   },value);
   await field.dispatchEvent("input",{bubbles:true,inputType:"insertReplacementText",data:value});
   const serialized=await field.evaluate(n=>(n as HTMLElement & {value:string}).value);
   expect(serialized.trim()).not.toBe("");
   await page.evaluate(()=>window.mathVirtualKeyboard?.hide());
   const calc=page.getByRole("region",{name:"Entrada"}).getByRole("button",{name:"Calcular",exact:true});
   await expect(calc).toBeEnabled();
   await calc.click();
   return serialized;
  }
  const serialized=await enter(literal);
  let wire:Wire[]=[];
  let rendered:string|null=null,notice:string|null=null;
  let recovery:string|null=null;
  try {
   await expect.poll(async()=>{
    wire=await page.evaluate(()=>(window as any).__sciWire);
    return wire.filter(w=>w.direction==="receive").length;
   },{timeout:20000}).toBeGreaterThan(0);
   const sends=wire.filter(w=>w.direction==="send");
   const received=wire.filter(w=>w.direction==="receive");
   expect(sends).toHaveLength(1);
   expect(received).toHaveLength(1);
   const req=sends[0].data,reply=received[0].data;
   expect(req.requestId).toBeTruthy();
   expect(reply.requestId).toBe(req.requestId);
   if(expected!==null){
    expect(reply).toMatchObject({success:true,resultLatex:expected,confidence:"SYMBOLIC",hasDetailedSteps:true});
    expect(reply.steps).toEqual(expect.arrayContaining([expect.objectContaining({id:"special-domain",latex:domain})]));
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute("data-result-request-id",req.requestId);
    await expect(status).toHaveAttribute("data-result-reentry-latex",expected);
    const output=status.locator("math-field[read-only]").first();
    await expect(output).toBeVisible();
    rendered=await output.evaluate(n=>(n as HTMLElement & {value:string}).value);
    expect(rendered).toMatch(/\+\s*C/);
    await expect(alert).toHaveCount(0);
   }else{
    expect(reply).toMatchObject({success:false,errorCode:"UNSUPPORTED_OPERATION",resultLatex:null,steps:[],hasDetailedSteps:false});
    expect(reply.errorMessage).toContain(domain);
    expect(reply.errorMessage).toMatch(/no se inventa una/);
    await expect(alert).toBeVisible();
    notice=await alert.innerText();
    expect(notice).toContain(domain);
    await expect(status).toHaveCount(0);
    await enter("2+3");
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute("data-result-reentry-latex","5");
    recovery=await status.getAttribute("data-result-request-id");
    expect(recovery).not.toBe(req.requestId);
   }
   expect(errors).toEqual([]);
  } finally {
   wire=await page.evaluate(()=>(window as any).__sciWire);
   mkdirSync(info.outputDir,{recursive:true});
   const path=info.outputPath("sci-it-s-ui-receipt.json");
   writeFileSync(path,JSON.stringify({schema:"sci-it-s-native-ui-v1",authority:"REVIEW_ONLY",
    repository:process.env.GITHUB_REPOSITORY,checkout:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,
    attempt:process.env.GITHUB_RUN_ATTEMPT,retry:info.retry,project:info.project.name,id,row:rows[0],
    sourceDigest,rowDigest,literal,serialized,expected,domain,wire,rendered,notice,recovery,errors},null,2)+"\n",{flag:"wx"});
   await info.attach(id+"-native-ui",{path,contentType:"application/json"});
  }
 });
}
