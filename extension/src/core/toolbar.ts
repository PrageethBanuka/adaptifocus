// What the toolbar shows for a session: the badge (≤4 characters, minutes only)
// and the ring drawn as the icon, redrawn once a minute. Pure: the background
// draws it (Chrome forbids animated toolbar icons).
import { blockEndsAt, type Session } from './session';

const MIN = 60_000;

export interface Badge {
  text: string;
  tone: 'sea' | 'ember';
}

/** Where the session stands now, for the popup timer and the toolbar. */
export interface Clock {
  phase: 'idle' | 'focus' | 'break' | 'ready';
  /** Counts down in timed blocks and breaks; null in open blocks (count up instead). */
  remainingMs: number | null;
  elapsedMs: number;
  /** When the block or break ends, or null. */
  endsAt: number | null;
  /** 1-based number of the current block. */
  block: number;
}

export function clockFor(s: Session | null, now: number): Clock {
  if (!s || s.ended_at_ms !== null) return { phase: 'idle', remainingMs: null, elapsedMs: 0, endsAt: null, block: 0 };
  const elapsedMs = Math.max(0, now - s.phase_started_at_ms);
  const block = s.blocks_done + (s.phase === 'focus' ? 1 : 0);
  if (s.phase === 'break') {
    const endsAt = s.phase_started_at_ms + s.break_minutes * MIN;
    return { phase: 'break', remainingMs: Math.max(0, endsAt - now), elapsedMs, endsAt, block };
  }
  if (s.phase === 'ready') return { phase: 'ready', remainingMs: null, elapsedMs, endsAt: null, block };
  const endsAt = blockEndsAt(s);
  return { phase: 'focus', remainingMs: endsAt === null ? null : Math.max(0, endsAt - now), elapsedMs, endsAt, block };
}

/** 18:42 under an hour, 1:05:09 above. */
export function formatTimer(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "1 h 12 m", "35 m", "0 m". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / MIN);
  const h = Math.floor(minutes / 60);
  return h ? `${h} h ${minutes % 60} m` : `${minutes} m`;
}

export function badgeFor(s: Session | null, now: number): Badge {
  const c = clockFor(s, now);
  if (c.phase === 'idle') return { text: '', tone: 'sea' };
  if (c.phase === 'ready') return { text: '•', tone: 'ember' };
  if (c.phase === 'break') return { text: `${Math.max(1, Math.ceil((c.remainingMs ?? 0) / MIN))}m`, tone: 'ember' };
  if (c.remainingMs === null) return { text: `${Math.floor(c.elapsedMs / MIN)}m`, tone: 'sea' };
  return { text: `${Math.max(1, Math.ceil(c.remainingMs / MIN))}m`, tone: 'sea' };
}

/** The toolbar icon: idle mark, or a ring that fills as the block or break passes. */
export interface Ring {
  kind: 'idle' | 'ring';
  /** 0..1 of the ring filled. Open blocks fill over 50 minutes. */
  progress: number;
  tone: 'sea' | 'ember';
  /** Another app is in front: dashed ring (still counts as focus). */
  dashed: boolean;
}

const OPEN_RING_MS = 50 * MIN;

export function ringFor(s: Session | null, now: number): Ring {
  const c = clockFor(s, now);
  if (c.phase === 'idle' || !s) return { kind: 'idle', progress: 0, tone: 'sea', dashed: false };
  if (c.phase === 'ready') return { kind: 'ring', progress: 1, tone: 'ember', dashed: false };
  const length = c.endsAt === null ? OPEN_RING_MS : c.endsAt - s.phase_started_at_ms;
  const progress = Math.min(1, length > 0 ? c.elapsedMs / length : 1);
  return {
    kind: 'ring',
    progress,
    tone: c.phase === 'break' ? 'ember' : 'sea',
    dashed: c.phase === 'focus' && s.presence === 'outside',
  };
}
