// Address-bar start: the user types `f`, a space, then `[25|50|open] <step>`.
// Chrome strips the keyword, so these functions see only the rest.
import type { Minutes } from './session';

export type OmniboxCommand =
  | { kind: 'start'; minutes: Minutes; step: string }
  | { kind: 'park'; text: string }
  | { kind: 'empty' };

const LENGTH = /^(?:(25|50)(?:m|min)?|open)$/i;
const MAX = 140;

/**
 * Parse what was typed after the keyword. A leading 25, 50 or "open" sets the
 * length; a leading "park" parks the thought. Otherwise the default length applies.
 */
export function parseOmnibox(text: string, defaultMinutes: Minutes): OmniboxCommand {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const [first = '', ...rest] = words;
  if (!first) return { kind: 'empty' };
  if (/^park$/i.test(first)) {
    const parked = rest.join(' ').slice(0, MAX);
    return parked ? { kind: 'park', text: parked } : { kind: 'empty' };
  }
  const length = LENGTH.exec(first);
  if (length) {
    const step = rest.join(' ').slice(0, MAX);
    if (!step) return { kind: 'empty' };
    return { kind: 'start', minutes: length[1] ? (Number(length[1]) as 25 | 50) : null, step };
  }
  return { kind: 'start', minutes: defaultMinutes, step: words.join(' ').slice(0, MAX) };
}

/** Chrome renders suggestion descriptions as XML. */
export function escapeOmnibox(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const lengthLabel = (minutes: Minutes) => (minutes === null ? 'open-ended' : `${minutes} min`);
const lengthToken = (minutes: Minutes) => (minutes === null ? 'open' : String(minutes));

export interface OmniboxSuggestion {
  /** Text handed back to onInputEntered when this row is chosen. */
  content: string;
  description: string;
}

export interface OmniboxView {
  /** The first row, used when the user presses Enter without choosing. */
  defaultDescription: string;
  suggestions: OmniboxSuggestion[];
}

/**
 * Rows to show while typing. With a session running, Enter parks the thought
 * instead of starting another session. An empty input offers the note left by
 * the last session ("where should next-you start?").
 */
export function omniboxView(
  text: string,
  opts: { defaultMinutes: Minutes; nextStart: string | null; sessionActive: boolean },
): OmniboxView {
  const cmd = parseOmnibox(text, opts.defaultMinutes);

  if (cmd.kind === 'empty') {
    const note = opts.nextStart?.trim();
    if (opts.sessionActive || !note) {
      return {
        defaultDescription: opts.sessionActive
          ? 'Type a thought to park it for later'
          : 'Type your smallest next step, e.g. <match>25 read chapter 6</match>',
        suggestions: [],
      };
    }
    return {
      defaultDescription: 'Type your smallest next step',
      suggestions: [
        {
          content: `${lengthToken(opts.defaultMinutes)} ${note}`,
          description: `Start ${lengthLabel(opts.defaultMinutes)}: <match>${escapeOmnibox(note)}</match> <dim>(where you left off)</dim>`,
        },
      ],
    };
  }

  if (cmd.kind === 'park') {
    return { defaultDescription: `Park <match>${escapeOmnibox(cmd.text)}</match> for later`, suggestions: [] };
  }

  const step = escapeOmnibox(cmd.step);
  if (opts.sessionActive) {
    return { defaultDescription: `Park <match>${step}</match> for later`, suggestions: [] };
  }
  const others = ([25, 50, null] as const).filter((m) => m !== cmd.minutes);
  return {
    defaultDescription: `Start ${lengthLabel(cmd.minutes)}: <match>${step}</match>`,
    suggestions: [
      ...others.map((m) => ({ content: `${lengthToken(m)} ${cmd.step}`, description: `Start ${lengthLabel(m)}: <match>${step}</match>` })),
      { content: `park ${cmd.step}`, description: `Park <match>${step}</match> for later` },
    ],
  };
}
