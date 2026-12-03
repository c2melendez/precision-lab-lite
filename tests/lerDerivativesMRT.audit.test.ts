import {describe,it,expect} from "vitest";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {parseExpression} from "../src/engine/parsing";
import {parseCalculusOperator} from "../src/engine/stepEngine/calculusOperators";
import {calcDerivative} from "../src/engine/stepEngine/calculus";
import {compileNumeric} from "../src/engine/numericFallback";
const raw=gunzipSync(readFileSync(new URL("../qa/certification/legacy_sources/matriz_log_exp_radicales.md.gz",import.meta.url)));
const rows:[string,string,string,(x:number)=>number,number[],number][]=[
  ["DV-M-01","\\frac{d}{dx}\\left(x^{2}\\ln x\\right)","37898e94a5f998a0edf822a04c018b63ff8e6cc6a3e938b631c0d6cd137d48b8",x=>2*x*Math.log(x)+x,[0.2,1,4],1],
  ["DV-M-02","\\frac{d}{dx}\\sqrt{\\ln x}","2ca6d6f3650686fdc8ee2b9d0f4f0ced340ba50462ee1d0cc5742fdba20ad6a7",x=>1/(2*x*Math.sqrt(Math.log(x))),[1.2,2,5],1],
  ["DV-M-03","\\frac{d}{dx}\\ln\\sqrt{x^{2}+1}","2b722b70dbc097c0d480151a6a1b268b0b6012a6f994dfdee34c0452c0bc4afa",x=>x/(x*x+1),[-2,0,3],1],
  ["DV-M-04","\\frac{d}{dx}e^{\\sqrt{x}}","bce63bf3e9d8f1e2823ab27c3ea071bb735dcf6e636aa1afc06b25a0aafca02b",x=>Math.exp(Math.sqrt(x))/(2*Math.sqrt(x)),[0.2,1,4],1],
  ["DV-M-05","\\frac{d}{dx}\\sqrt{e^{x}+1}","db7802818d2d537ac419f4ac88f68e690e0708444c1365f36da1c33d8c28b309",x=>Math.exp(x)/(2*Math.sqrt(Math.exp(x)+1)),[-2,0,2],1],
  ["DV-M-06","\\frac{d}{dx}\\left(\\sqrt{x}\\,\\ln x\\right)","aae6b66cfbca2613bb0435c522cfc4796ebd45c96a7dff4a6ba7fefd58e5a45e",x=>(Math.log(x)+2)/(2*Math.sqrt(x)),[0.2,1,4],1],
  ["DV-M-07","\\frac{d}{dx}x^{x}","cf6efe5c381ae5863de50e2e24eb39eca66237f1468a41f540faf546fd96e5c4",x=>x**x*(Math.log(x)+1),[0.2,1,3],1],
  ["DV-M-09","\\frac{d}{dx}x^{x^{x}}","ce11a415871b61ba9d8c31a7e66c3291d22bd6ddf314688f19cfbaa02f553c20",x=>x**(x**x)*(x**x*(Math.log(x)+1)*Math.log(x)+x**(x-1)),[0.3,1,2],1],
  ["DV-M-10","\\frac{d}{dx}\\frac{x^{3}\\sqrt{x+1}}{(x-2)^{2}}","6866667defe0b3b76ebad91c41eb8ccddf2f268ed3aa48d0995147a784303fda",x=>x**3*Math.sqrt(x+1)/(x-2)**2*(3/x+1/(2*(x+1))-2/(x-2)),[-0.5,0.5,3],1],
  ["DV-R-01","\\frac{d}{dx}\\sqrt{x}","73d36f41ba89d7d808da8a73c00ca33ac4505d2a71c6d86cadc48a2a337380b2",x=>1/(2*Math.sqrt(x)),[0.2,1,4],1],
  ["DV-R-03","\\frac{d}{dx}\\sqrt{x^{2}+1}","6c8593fd231c876b122e920651c2e51356f0271d55c1672e99f7248cbd1d63c1",x=>x/Math.sqrt(x*x+1),[-2,0,3],1],
  ["DV-R-04","\\frac{d}{dx}\\sqrt{1-x^{2}}","5f1a9f3a78ac51bd12a49c7d535c707f18851b208432cb30713ebf0809c1469c",x=>-x/Math.sqrt(1-x*x),[-0.7,0,0.5],1],
  ["DV-R-05","\\frac{d}{dx}\\left(x\\sqrt{x}\\right)","fa51d63d7f438abdea39650ca06338ea7cbea86595164c8121bc186085727020",x=>1.5*Math.sqrt(x),[0.2,1,4],1],
  ["DV-R-07","\\frac{d}{dx}\\sqrt{x+\\sqrt{x}}","ca65864edee20746cd1e9300aa7b2d821f2439c9e8ec86de6c6ffebeff6d5c63",x=>(2*Math.sqrt(x)+1)/(4*Math.sqrt(x)*Math.sqrt(x+Math.sqrt(x))),[0.2,1,4],1],
  ["DV-R-08","\\frac{d}{dx}\\sqrt{\\frac{1-x}{1+x}}","0458486ea812f55b0b0f8ea1ebd10be6fd81b0cccf51ecd93a2c8ef0abbd38dc",x=>-1/((1+x)*Math.sqrt(1-x*x)),[-0.7,0,0.5],1],
  ["DV-T-01","\\frac{d}{dx}\\ln(\\sin x)","51a1d6a9ddc13ca4beae045d87e7c579f7ef72321d4ccb42fe4364c9cec675d2",x=>Math.cos(x)/Math.sin(x),[0.3,1,2.5],1],
  ["DV-T-02","\\frac{d}{dx}\\ln\\left(\\tan\\frac{x}{2}\\right)","cd6923dddfecb4b7c7eaf8c2e2f8a08337fdd1ba267b04c3193eb36cbc958e5c",x=>1/Math.sin(x),[0.3,1,2.5],1],
  ["DV-T-03","\\frac{d}{dx}\\ln\\left(\\sec x+\\tan x\\right)","48ef9df194635b9c2c2167544530cdbff2e51541c1dc0c58fc82ce9447d17bbb",x=>1/Math.cos(x),[-0.8,0,0.8],1],
  ["DV-T-04","\\frac{d}{dx}\\left(e^{x}\\cos x\\right)","18864437d8dfa56c2591bff8159c4a3b85b088ac5927da58c0e4224cbe7ab80c",x=>Math.exp(x)*(Math.cos(x)-Math.sin(x)),[-1,0,2],1],
  ["DV-T-05","\\frac{d}{dx}\\left(x^{2}e^{x}\\cos x\\right)","20b0d9c2230bc7b1e0f951b5ec88a7b2c9828151423b2194c2d290f4a57e9935",x=>Math.exp(x)*((x*x+2*x)*Math.cos(x)-x*x*Math.sin(x)),[-1,0.5,2],1],
  ["DV-T-06","\\frac{d}{dx}e^{\\sin x}","6c92ae9ec3b00d762c207b284bba331fd44cf901bbaecd07d5049294cb3e0c6a",x=>Math.cos(x)*Math.exp(Math.sin(x)),[-1,0,2],1],
  ["DV-T-07","\\frac{d}{dx}\\sqrt{1+\\sin^{2}x}","19b97107855f16b4e704e1836d63699c45edd7129d31b1d7a1038557fc7405fe",x=>Math.sin(x)*Math.cos(x)/Math.sqrt(1+Math.sin(x)**2),[-1,0.5,2],1],
  ["DV-T-08","\\frac{d}{dx}\\arctan\\left(e^{x}\\right)","e5f93ed911ca01291f2f3e5cb94ecba2156b507cd693ed79f42ed3ce1a952977",x=>Math.exp(x)/(1+Math.exp(2*x)),[-1,0,2],1],
  ["DV-T-09","\\frac{d}{dx}\\ln(\\arctan x)","46828fbcbe97795496303fb71306c14db473ea74a7e0d1afa4188775ae9a2263",x=>1/((1+x*x)*Math.atan(x)),[0.2,1,4],1],
  ["DV-T-10","\\frac{d}{dx}x^{\\sin x}","dd840f3c8f2f44e8e6489da4ffb930ad51050baecbdd5196aa30426d897c0c48",x=>x**Math.sin(x)*(Math.cos(x)*Math.log(x)+Math.sin(x)/x),[0.2,1,3],1],
  ["DV-T-11","\\frac{d}{dx}(\\sin x)^{x}","ca394500a32242ec6d79fb8504851ef1895e40023e6a2c355a11e4efb054d2ae",x=>Math.sin(x)**x*(Math.log(Math.sin(x))+x*Math.cos(x)/Math.sin(x)),[0.3,1,2.5],1],
  ["DV-T-12","\\frac{d^{2}}{dx^{2}}\\left(e^{x}\\sin x\\right)","3b43245475c23ff0af901998e36a6a2320484a7cea46540ff816ebc5001ddb2c",x=>2*Math.exp(x)*Math.cos(x),[-1,0,2],2],
  ["DV-T-14","\\frac{d}{dx}\\ln\\left(\\cosh x\\right)","7c54a735e61e79adfe6550e12e0f44fba4d89fba590163340726e00d90bf327f",x=>Math.tanh(x),[-2,0,2],1],
  ["DV-T-15","\\frac{d}{dx}\\operatorname{arsinh}\\left(\\sqrt{x}\\right)","4e9554da112ce660f20e5931a24ffdbd3844e91ed972077674966037943b9f31",x=>1/(2*Math.sqrt(x*(1+x))),[0.2,1,4],1],
];
describe("LER mixed radical and trigonometric derivatives",()=>{
 for(const [id,literal,hash,oracle,points,order] of rows)it(id+": frozen source, symbolic result and independent analytic oracle",()=>{
  expect(createHash("sha256").update(raw).digest("hex")).toBe("bb7030e28f11b2bfb61b6c7d64e3d4e1c758702cc15d2d0cffc0304433fd4912");
  const row=raw.toString("utf8").split(/\r?\n/).find(l=>l.includes("| "+id+" |"));
  expect(row?.split("\x60")[1]).toBe(literal);
  expect(createHash("sha256").update(row!).digest("hex")).toBe(hash);
  const parsed=parseExpression(literal,"RAD").algebrite;
  const call=parseCalculusOperator(parsed);
  expect(call?.name).toMatch(/^(d|derivative)$/);
  if(!call)throw Error("Derivative literal not recognized");
  expect(call.args[1]).toBe("x");
  expect(Number(call.args[2]??1)).toBe(order);
  const result=calcDerivative(call.args[0],"x",order);
  expect(result.confidence).toBe("SYMBOLIC");
  const native=parseExpression(result.resultLatex,"RAD").algebrite.replace(/\blog\(/g,"ln(");
  const actual=compileNumeric(native,"x");
  for(const point of points){
    const y=actual(point),v=oracle(point);
    expect(Number.isFinite(y)).toBe(true);
    expect(Math.abs(y-v),JSON.stringify({id,point,operand:call.args[0],latex:result.resultLatex,y,v})).toBeLessThanOrEqual(1e-8*Math.max(1,Math.abs(v)));
  }
 });
});


it.each([
 ["ln(sqrt(t^2+4))","t",1,4],
 ["ln(sqrt(3*t^2+2))","t",3,2],
 ["ln(sqrt(5+2*y^2))","y",2,5],
 ["ln(sqrt(7+y^2))","y",1,7],
] as const)("positive quadratic log-root family %s",(source,variable,a,b)=>{
 const operand=parseExpression(source,"RAD").algebrite;
 const result=calcDerivative(operand,variable,1);
 const actual=compileNumeric(parseExpression(result.resultLatex,"RAD").algebrite,variable);
 for(const x of [-3,0,2])expect(actual(x)).toBeCloseTo(a*x/(a*x*x+b),10);
});
it("real log-root derivative-at-point does not admit a zero or negative radicand",()=>{
 const source=parseExpression("ln(sqrt(x^2-1))","RAD").algebrite;
 expect(()=>calcDerivative(source,"x",1,"1")).toThrow();
 expect(()=>calcDerivative(source,"x",1,"0")).toThrow();
});

it.each([
 ["\\ln\\sqrt{x^2+4}",-2,Math.log(Math.sqrt(8))],
 ["\\sin\\sqrt{x^2+4}",-2,Math.sin(Math.sqrt(8))],
 ["\\ln\\sqrt{x^2+4}+1",-2,Math.log(Math.sqrt(8))+1],
 ["\\ln\\sqrt{\\sqrt{x^2+4}}",-2,Math.log(Math.sqrt(Math.sqrt(8)))],
] as const)("preserve unparenthesized composition %s",(literal,x,expected)=>{
 const native=parseExpression(literal,"RAD").algebrite;
 expect(compileNumeric(native.replace(/\blog\(/g,"ln("),"x")(x),native).toBeCloseTo(expected,12);
});
