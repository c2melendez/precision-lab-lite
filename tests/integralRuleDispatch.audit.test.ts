import {expect,it,vi} from "vitest";
import Algebrite from "algebrite";
import {indefiniteIntegral} from "../src/engine/algebriteClient";
import {realLimitKey} from "../src/engine/realExpressionKey";

it("structural primitive dispatch avoids unrelated CAS comparisons",()=>{
  const spy=vi.spyOn(Algebrite,"run");
  try {
    for(const [source,v] of [["((cos(x))/(sin(x)))","x"],["((1/(cos(y)))^3)","y"],["1/(exp(t)+exp(-t))","t"]]){
      const before=spy.mock.calls.length;
      expect(indefiniteIntegral(source,v)).toBeTruthy();
      expect(spy.mock.calls.slice(before).map(args=>String(args[0])).filter(c=>c.startsWith("simplify("))).toHaveLength(0);
    }
  } finally {spy.mockRestore();}
});
it("structural keys preserve grouping and denominator distinctions",()=>{
  expect(realLimitKey("((cos(x))/(sin(x)))")).toBe(realLimitKey("cos(x)/sin(x)"));
  expect(realLimitKey("exp(x)")).toBe(realLimitKey("e^x"));
  expect(realLimitKey("1/(x*(1+log(x)))")).not.toBe(realLimitKey("1/x*(1+log(x))"));
  expect(realLimitKey("1/(x*(1+log(x)/log(10)))")).not.toBe(realLimitKey("1/(x*(1+log(x)))"));
  expect(realLimitKey("x^(-2)")).not.toBe(realLimitKey("x^2"));
  expect(realLimitKey("x"+"^".repeat(401))).toBeNull();
});
