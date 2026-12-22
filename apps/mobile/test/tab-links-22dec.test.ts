/**
 * (Ben, 22 Dec) Opening a review from Today before Progress had been opened made that review the whole Progress tab: no
 * back, and tapping the tab stayed on it. A link into another tab's inner screen must put the tab's home under it
 * (`initial: false`).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });

describe('links into another tab', () => {
  it('every one to an inner screen keeps the tab’s home under it', () => {
    let links = 0;
    const bad: string[] = [];
    for (const f of files(SRC)) {
      for (const m of readFileSync(f, 'utf8').matchAll(/screen: '(?:Progress|Library|Profile)',\s*params: \{([^\n]*)/g)) {
        links++;
        const rest = m[1] ?? '';
        if (!/screen: '\w+Home'/.test(rest) && !rest.includes('initial: false')) bad.push(`${relative(SRC, f)}: ${rest.trim().slice(0, 80)}`);
      }
    }
    expect(links).toBeGreaterThan(30);
    expect(bad).toEqual([]);
  });
});
