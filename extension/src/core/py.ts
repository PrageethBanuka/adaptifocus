// Helpers that reproduce CPython (3.12+) behaviour the agents rely on, so the
// port matches the golden vectors bit for bit.

/**
 * Python's `round(x, ndigits)`: rounds the exact binary value of `x`, ties to
 * even. `toFixed(100)` gives the exact decimal expansion of a double in range.
 * The result is never -0 (Python would return -0.0; JSON can't tell them apart).
 */
export function pyRound(x: number, ndigits = 0): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e21) return x;
  const [whole = '0', frac = ''] = Math.abs(x).toFixed(100).split('.');
  const rest = frac.slice(ndigits);
  const restAfterFirst = /[1-9]/.test(rest.slice(1));
  let digits = BigInt(whole + frac.slice(0, ndigits));
  const first = rest[0] ?? '0';
  const roundUp = first > '5' || (first === '5' && (restAfterFirst || digits % 2n === 1n));
  if (roundUp) digits += 1n;
  const text = digits.toString().padStart(ndigits + 1, '0');
  const magnitude = Number(ndigits === 0 ? text : `${text.slice(0, -ndigits)}.${text.slice(-ndigits)}`);
  return x < 0 && magnitude !== 0 ? -magnitude : magnitude;
}

/** Python's `sum()` over floats: Neumaier-compensated since CPython 3.12. */
export function pySum(values: readonly number[]): number {
  let total = 0;
  let compensation = 0;
  for (const x of values) {
    const t = total + x;
    compensation += Math.abs(total) >= Math.abs(x) ? total - t + x : x - t + total;
    total = t;
  }
  return compensation !== 0 && Number.isFinite(compensation) ? total + compensation : total;
}

/** Characters for which Python's `str.isspace()` is true (what `str.split()` splits on). */
export const PY_WHITESPACE = /[\t\n\v\f\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;

/** Python's `s.split()`: split on whitespace runs, drop empty strings. */
export function pySplit(text: string): string[] {
  return text.split(PY_WHITESPACE).filter((part) => part !== '');
}

// YYYY-MM-DD, then optionally any one separator char, HH[:MM[:SS[.fff]]] and an offset.
const ISO_DATETIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:[^](\d{2})(?::(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?(Z|[+-]\d{2}(?::?\d{2}(?::?\d{2}(?:[.,]\d+)?)?)?)?)?$/u;
const OFFSET = /^[+-](\d{2})(?::?(\d{2})(?::?(\d{2}))?)?/;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Hour of `datetime.fromisoformat(ts)`, read from the string itself (no
 * timezone conversion, never `new Date()`). Returns null where Python raises.
 * Covers the extended ISO form; Python's basic and week-date forms return null.
 */
export function hourFromIso(ts: string | null | undefined): number | null {
  if (!ts) return null;
  const m = ISO_DATETIME.exec(ts);
  if (!m) return null;
  const [, y, mo, d, hh, mi, ss, frac, offset] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hh === undefined) return 0;
  const hour = Number(hh);
  const minute = Number(mi ?? 0);
  const second = Number(ss ?? 0);
  if (minute > 59 || second > 59) return null;
  if (offset && offset !== 'Z') {
    const [, oh = '0', om = '0', os = '0'] = OFFSET.exec(offset) ?? [];
    if (Number(oh) > 23 || Number(om) > 59 || Number(os) > 59) return null;
  }
  if (hour === 24) {
    // 24:00:00 is accepted as midnight of the next day.
    return minute === 0 && second === 0 && !/[1-9]/.test(frac ?? '') ? 0 : null;
  }
  return hour <= 23 ? hour : null;
}

function isIPv6(text: string): boolean {
  const address = text.split('%')[0] ?? '';
  const halves = address.split('::');
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half === '' ? [] : half.split(':')));
  let count = groups.length;
  const last = groups.at(-1);
  if (last?.includes('.')) {
    const octets = last.split('.');
    if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255)) return false;
    groups.pop();
    count += 1;
  }
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false;
  return halves.length === 2 ? count <= 7 : count === 8;
}

function isValidBracketedHost(host: string): boolean {
  return host.startsWith('v') ? /^v[a-fA-F0-9]+\..+$/.test(host) : isIPv6(host);
}

/**
 * `urllib.parse.urlparse(url).hostname`. Returns null where Python returns None
 * or raises ValueError (malformed brackets). IPv6 validation is approximate.
 */
export function pyHostname(url: string): string | null {
  let rest = url.replace(/^[\x00-\x20]+/, '').replace(/[\t\r\n]/g, '');
  const colon = rest.indexOf(':');
  if (colon > 0 && /^[A-Za-z][A-Za-z0-9+.-]*$/.test(rest.slice(0, colon))) {
    rest = rest.slice(colon + 1);
  }
  if (!rest.startsWith('//')) return null;
  const end = rest.slice(2).search(/[/?#]/);
  const netloc = end === -1 ? rest.slice(2) : rest.slice(2, 2 + end);
  const hasOpen = netloc.includes('[');
  if (hasOpen !== netloc.includes(']')) return null;

  const hostinfo = netloc.slice(netloc.lastIndexOf('@') + 1);
  let hostname: string;
  if (hasOpen && hostinfo.includes('[')) {
    if (!hostinfo.startsWith('[')) return null;
    const close = hostinfo.indexOf(']');
    hostname = close === -1 ? hostinfo.slice(1) : hostinfo.slice(1, close);
    const after = close === -1 ? '' : hostinfo.slice(close + 1);
    if ((after && !after.startsWith(':')) || !isValidBracketedHost(hostname)) return null;
  } else {
    hostname = hostinfo.split(':')[0] ?? '';
    if (hasOpen && !isValidBracketedHost(hostname)) return null;
  }
  if (!hostname) return null;
  const zone = hostname.indexOf('%');
  return zone === -1 ? hostname.toLowerCase() : hostname.slice(0, zone).toLowerCase() + hostname.slice(zone);
}

/** `_extract_domain` from the agents: hostname without a leading `www.`, lowercased. */
export function extractDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  let host = pyHostname(url) ?? '';
  if (host.startsWith('www.')) host = host.slice(4);
  return host.toLowerCase() || null;
}
