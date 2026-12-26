// Every Latin letter in the names the app ships has a font that draws it (D104).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import cities from '../app/src/data/country-cities.json' with { type: 'json' };
import areas from '../app/src/data/areas.json' with { type: 'json' };

const css = readFileSync(new URL('../app/src/styles/tokens.css', import.meta.url), 'utf8');
const rangesOf = (family) => [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => m[1]).filter((f) => f.includes(`"${family}"`))
  .flatMap((f) => [...f.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map(([, a, b]) => [parseInt(a, 16), parseInt(b ?? a, 16)]));
const names = [...Object.values(cities.countries).flat().map((c) => c[1]), ...areas.areas.map((a) => a.name),
  'Klaipėda', 'Şanlıurfa', 'Łódź', 'Călărași', 'Győr', 'Đắk Lắk', 'Huế', 'Plzeň', 'Ķekavas', 'Qəbələ', 'Þórshöfn', 'Ålesund', 'Straße', 'Œuilly'];

for (const family of ['Utmark Display', 'Inter']) {
  test(`${family} covers every Latin letter in place names`, () => {
    const ranges = rangesOf(family);
    const missing = new Set(names.join('').normalize('NFC').match(/\p{Script=Latin}/gu).filter((ch) => !ranges.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b)));
    assert.deepEqual([...missing], []);
  });
}
