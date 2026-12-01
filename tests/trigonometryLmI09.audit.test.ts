import {describe, expect, it} from 'vitest';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {calcLimit} from '../src/engine/stepEngine/calculus';

describe('LM-I-09', () => {
  it('anchors the frozen row', () => {
    const text = gunzipSync(readFileSync(new URL('../qa/certification/legacy_sources/ejercicios_trigonometria.md.gz', import.meta.url))).toString();
    const row = text.split('\n').find(line => line.includes('| LM-I-09 |'));
    expect(row).toContain(String.raw`\lim_{x\to\infty}x\left(\frac{\pi}{2}-\arctan x\right)`);
    expect(row).toContain('`1`');
  });
  it('LM-I-09: computes the exact limit', () => {
    const result = calcLimit('x*(pi/2-arctan(x))', 'x', 'oo', Infinity, 'both');
    expect(result.resultLatex).toBe('1');
    expect(result.confidence).toBe('SYMBOLIC');
  });
  it('agrees with independent numerical samples', () => {
    expect(1e5*(Math.PI/2-Math.atan(1e5))).toBeCloseTo(1, 5);
  });
});
