import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8');
function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const block = css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1];
  assert.ok(block, `Missing contrast rule: ${selector}`);
  return block;
}
function value(block: string, property: string): string {
  const result = block.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`))?.[1].trim();
  assert.ok(result, `Missing ${property}`);
  const token = result.match(/^var\((--[a-z0-9-]+)\)$/)?.[1];
  if (!token) return result;
  return value(rule('.dark'), token);
}
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  };
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
for (const theme of [':root', '.dark']) {
  const tokens = rule(theme);
  for (const [label, surface] of [
    ['--foreground', '--card'], ['--muted-foreground', '--card'],
    ['--muted-foreground', '--background'], ['--accent-foreground', '--accent'],
    ['--primary-foreground', '--primary'], ['--primary', '--card'],
  ]) {
    test(`E-library ${theme} keeps ${label} readable on ${surface}`, () => {
      assert.ok(contrast(value(tokens, label), value(tokens, surface)) >= 4.5);
    });
  }
}
