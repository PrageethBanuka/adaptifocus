// Copy lint (UX decision log, "Words"): no blame, no pressure. Checks every
// string in src/copy.ts and the visible text of every extension page.
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import * as copy from '../src/copy';

const BANNED = /\b(must|should|stop|stopped|failed|fail|wasted|waste|lost|streaks?|lazy)\b/i;

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const out = (value as (...a: unknown[]) => unknown)('sample step', 'sample');
    return strings(out);
  }
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

const pages = import.meta.glob<string>('../src/entrypoints/**/*.html', { query: '?raw', import: 'default', eager: true });

const visibleText = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');

describe('copy lint', () => {
  it('src/copy.ts has no banned words', () => {
    const found = strings(copy).filter((s) => BANNED.test(s));
    expect(found).toEqual([]);
  });

  it('finds the pages', () => expect(Object.keys(pages).length).toBeGreaterThan(0));

  it.each(Object.entries(pages))('%s has no banned words', (_file, html) => {
    const match = BANNED.exec(visibleText(html));
    expect(match?.[0] ?? null).toBeNull();
  });
});
