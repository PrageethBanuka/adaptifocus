// The toolbar badge mirrors the session (B7 replaces it with a drawn ring).
// Four characters at most; minutes only, so it changes once a minute.
import { blockEndsAt, type Session } from './session';

const MIN = 60_000;

export interface Badge {
  text: string;
  tone: 'sea' | 'ember';
}

export function badgeFor(s: Session | null, now: number): Badge {
  if (!s || s.ended_at_ms !== null) return { text: '', tone: 'sea' };
  if (s.phase === 'break') {
    const left = s.phase_started_at_ms + s.break_minutes * MIN - now;
    return { text: `${Math.max(1, Math.ceil(left / MIN))}m`, tone: 'ember' };
  }
  if (s.phase === 'ready') return { text: '•', tone: 'ember' };
  const ends = blockEndsAt(s);
  if (ends === null) return { text: `${Math.floor((now - s.phase_started_at_ms) / MIN)}m`, tone: 'sea' };
  return { text: `${Math.max(1, Math.ceil((ends - now) / MIN))}m`, tone: 'sea' };
}
