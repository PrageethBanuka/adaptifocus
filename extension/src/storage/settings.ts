// User settings in storage.local, validated with zod. Unknown or invalid stored
// values fall back to their defaults, so an older or newer build never crashes.
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { Minutes } from '../core/session';

export const Settings = z.object({
  onboarded: z.boolean().catch(false),
  /** Chosen in onboarding; sets the first default length. */
  mode: z.enum(['study', 'work']).catch('study'),
  /** Remembers the last length chosen at start. */
  defaultMinutes: Minutes.catch(25),
  autoStartNextBlock: z.boolean().catch(false),
  /** "HH:MM" local time, or null for no bedtime. */
  bedtime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().catch(null),
  suggestRestAfter4h: z.boolean().catch(true),
  fadePages: z.boolean().catch(true),
  nudgeOutsideSessions: z.boolean().catch(false),
  /** The strongest step without strict mode. A block happens only if strict was chosen at start. */
  strongestStep: z.enum(['ask', 'pause_card']).catch('pause_card'),
  outsideCountsAsFocus: z.boolean().catch(true),
  /** After this many days only the domain and times of a visit are kept. */
  titleRetentionDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).catch(30),
  /** The on-device embedding tier (B6). Off: keywords and domain lists only. */
  smartClassification: z.boolean().catch(true),
  /** Decide but show nothing (internal alpha, first days of the beta). */
  shadowOnly: z.boolean().catch(false),
});
export type Settings = z.output<typeof Settings>;

export const DEFAULT_SETTINGS: Settings = Settings.parse({});

const KEY = 'settings';

export async function getSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(KEY);
  return Settings.parse(stored[KEY] ?? {});
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = Settings.parse({ ...(await getSettings()), ...patch });
  await browser.storage.local.set({ [KEY]: next });
  return next;
}

/** Calls `listener` with the new settings whenever they change in any extension page. */
export function watchSettings(listener: (settings: Settings) => void): () => void {
  const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && KEY in changes) listener(Settings.parse(changes[KEY]?.newValue ?? {}));
  };
  browser.storage.onChanged.addListener(handler);
  return () => browser.storage.onChanged.removeListener(handler);
}
