// Expected values were taken from CPython 3.14.
import { describe, expect, it } from 'vitest';
import { extractDomain, hourFromIso, pyHostname, pyRound, pySplit, pySum } from '../src/core/py';

describe('pyRound', () => {
  it.each([
    [2.675, 2, 2.67], // binary value is below the tie
    [0.125, 2, 0.12], // exact tie → even
    [0.375, 2, 0.38],
    [2.5, 0, 2],
    [3.5, 0, 4],
    [-2.5, 0, -2],
    [120.5, 0, 120],
    [121.5, 0, 122],
    [1.0005, 3, 1.0],
    [0.0005, 3, 0.001], // binary value is above the tie
    [0.0015, 3, 0.002],
    [2 / 3, 3, 0.667],
    [-0.5333333, 3, -0.533],
  ])('round(%d, %d) = %d', (x, n, expected) => {
    expect(pyRound(x, n)).toBe(expected);
  });

  it('never returns -0', () => {
    expect(Object.is(pyRound(-0.0001, 3), 0)).toBe(true);
    expect(Object.is(pyRound(-0), 0)).toBe(true);
  });
});

describe('pySum', () => {
  it('compensates like CPython 3.12+', () => {
    expect(pySum(Array(10).fill(0.1))).toBe(1.0);
    expect(pySum([0.8, 0.7, 1.7, -0.3])).toBe(2.9);
    expect(pySum([])).toBe(0);
  });
});

describe('pySplit', () => {
  it('splits on Python whitespace', () => {
    expect(pySplit('  a\tb\u00a0c\x1fd  ')).toEqual(['a', 'b', 'c', 'd']);
    expect(pySplit('a\ufeffb')).toEqual(['a\ufeffb']);
  });
});

describe('hourFromIso', () => {
  it.each([
    ['2026-01-05T10:30:00', 10],
    ['2026-01-05T10:30:00Z', 10],
    ['2026-01-05T10:30:00+05:30', 10], // literal hour, no tz conversion
    ['2026-01-05 23:59:59.123', 23],
    ['2026-01-05T07:15:00.123456-08:00', 7],
    ['2026-01-05', 0],
    ['2026-01-05T10', 10],
    ['2026-01-05X10:30:00', 10],
    ['2026-01-05T24:00:00', 0],
    ['2024-02-29T10:00:00', 10],
    ['2026-01-05T10:30:00,5', 10],
    ['2026-01-05T11:00:00+0530', 11],
  ])('%s → %d', (ts, hour) => {
    expect(hourFromIso(ts)).toBe(hour);
  });

  it.each([
    null,
    '',
    'not a date',
    '10:30',
    '2026-13-01T10:00:00',
    '2026-02-29T10:00:00',
    '2026-01-05T25:00:00',
    '2026-01-05T10:30:60',
    '2026-01-05T24:00:01',
    '2026-1-5T10:00:00',
    '2026-01-05T10:30:00 ',
    '2026-01-05T10:30:00+24:00',
  ])('%s → null', (ts) => {
    expect(hourFromIso(ts)).toBeNull();
  });
});

describe('pyHostname / extractDomain', () => {
  it.each([
    ['https://www.youtube.com/watch?v=1', 'www.youtube.com'],
    ['http://[::1]:80/', '::1'],
    ['http://[v1.x]/', 'v1.x'],
    ['http://[fe80::1%25eTh0]/', 'fe80::1%25eTh0'],
    [' https://GitHub.com/', 'github.com'],
    ['https://a@b@WWW.Reddit.com:9/', 'www.reddit.com'],
    ['http://exa mple.com', 'exa mple.com'],
    ['https://x.com:abc/', 'x.com'],
    ['https://www./x', 'www.'],
    ['http://[::1', null],
    ['http://[1.2.3.4]/', null],
    ['localhost:8000/x', null],
    ['youtube.com/watch', null],
    ['about:blank', null],
    ['file:///x', null],
  ])('hostname(%s) = %s', (url, host) => {
    expect(pyHostname(url)).toBe(host);
  });

  it('strips www. and lowercases', () => {
    expect(extractDomain('HTTPS://WWW.X.COM')).toBe('x.com');
    expect(extractDomain('https://www./x')).toBeNull();
    expect(extractDomain('')).toBeNull();
    expect(extractDomain(null)).toBeNull();
  });
});
