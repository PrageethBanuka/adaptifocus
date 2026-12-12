import { describe, expect, it } from 'vitest';
import { escapeOmnibox, omniboxView, parseOmnibox } from '../src/core/omnibox';

describe('parseOmnibox', () => {
  it.each([
    ['25 read chapter 6', { kind: 'start', minutes: 25, step: 'read chapter 6' }],
    ['50m   fix the login bug', { kind: 'start', minutes: 50, step: 'fix the login bug' }],
    ['50min outline essay', { kind: 'start', minutes: 50, step: 'outline essay' }],
    ['OPEN inbox zero', { kind: 'start', minutes: null, step: 'inbox zero' }],
    ['read chapter 6', { kind: 'start', minutes: 25, step: 'read chapter 6' }],
    ['30 problems from set 4', { kind: 'start', minutes: 25, step: '30 problems from set 4' }],
    ['park call the bank', { kind: 'park', text: 'call the bank' }],
    ['Park', { kind: 'empty' }],
    ['25', { kind: 'empty' }],
    ['   ', { kind: 'empty' }],
  ])('%j', (text, expected) => {
    expect(parseOmnibox(text, 25)).toEqual(expected);
  });

  it('uses the default length and caps the step at 140 characters', () => {
    expect(parseOmnibox('write intro', null)).toEqual({ kind: 'start', minutes: null, step: 'write intro' });
    const long = parseOmnibox('x'.repeat(300), 50);
    expect(long.kind === 'start' && long.step.length).toBe(140);
  });
});

describe('omniboxView', () => {
  const idle = { defaultMinutes: 25 as const, nextStart: null, sessionActive: false };

  it('offers the other lengths and parking, escaped for Chrome', () => {
    const view = omniboxView('50 fix <b> & co', idle);
    expect(view.defaultDescription).toBe('Start 50 min: <match>fix &lt;b&gt; &amp; co</match>');
    expect(view.suggestions.map((s) => s.content)).toEqual(['25 fix <b> & co', 'open fix <b> & co', 'park fix <b> & co']);
  });

  it('offers the next-start note on empty input', () => {
    const view = omniboxView('', { ...idle, nextStart: 'finish proof of lemma 2' });
    expect(view.suggestions).toEqual([
      { content: '25 finish proof of lemma 2', description: expect.stringContaining('finish proof of lemma 2') },
    ]);
  });

  it('parks while a session runs', () => {
    const view = omniboxView('look up flights', { ...idle, sessionActive: true });
    expect(view.defaultDescription).toBe('Park <match>look up flights</match> for later');
    expect(view.suggestions).toEqual([]);
  });

  it('escapes every XML special character', () => {
    expect(escapeOmnibox(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;');
  });
});
