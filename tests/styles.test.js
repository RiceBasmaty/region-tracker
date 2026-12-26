// Screen and component styles take every value from the design tokens (tokens.css), so a new
// design system restyles the whole app in one file (MVP phase 1, "Design base").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../app/src/styles/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = read('tokens.css');
const STYLE_FILES = ['components.css', 'app.css', 'mobile.css'];

// What the rules may not contain once @media and @container conditions and the standard .visually-hidden rule are set aside.
const strip = (css) => css
  .replace(/@(media|container)[^{]*\{/g, '@$1 {')         // breakpoints can't use variables
  .replace(/\.visually-hidden\s*\{[^}]*\}/g, '');          // the standard 1px screen-reader pattern

for (const file of STYLE_FILES) {
  const css = strip(read(file));
  test(`${file}: no raw colours`, () => {
    assert.deepEqual(css.match(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch)\(/gi) ?? [], []);
  });
  test(`${file}: no raw pixel sizes`, () => {
    assert.deepEqual(css.match(/(?<![\w-])\d*\.?\d+px\b/g) ?? [], []);
  });
  test(`${file}: no raw durations or easing curves`, () => {
    assert.deepEqual(css.match(/(?<![\w.-])\d*\.?\d+m?s\b|cubic-bezier\(/g) ?? [], []);
  });
  test(`${file}: every var(--token) it uses is defined`, () => {
    const defined = new Set([...(tokens + STYLE_FILES.map(read).join('\n')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(used.filter((v) => !defined.has(v)))], []);
  });
}
