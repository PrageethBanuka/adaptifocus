// Requests from extension pages (popup, onboarding, settings) to the background.
// Validated on arrival: the background is the only writer of session state.
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { Outcome, StartInput as StartInputSchema, type Session } from './core/session';
import type { PageVerdict } from './background/page';
import type { ParkedThought } from './storage/sessions';
import type { Settings } from './storage/settings';

export const Request = z.discriminatedUnion('type', [
  z.object({ type: z.literal('session.start'), input: StartInputSchema }),
  z.object({ type: z.literal('session.end'), outcome: Outcome.nullable(), nextStart: z.string().nullable().default(null) }),
  z.object({ type: z.literal('session.break') }),
  z.object({ type: z.literal('session.resume') }),
  z.object({ type: z.literal('park'), text: z.string().trim().min(1).max(140) }),
  z.object({ type: z.literal('unpark'), id: z.string() }),
  z.object({ type: z.literal('state') }),
  /** State plus a verdict for the active tab. */
  z.object({ type: z.literal('page.current') }),
]);
export type Request = z.input<typeof Request>;

export interface State {
  session: Session | null;
  settings: Settings;
  parked: ParkedThought[];
  nextStart: string | null;
  /** The background's clock, so pages draw timers from the same instant. */
  now: number;
  /** Focus time today, finished sessions plus the running one. */
  todayFocusMs: number;
  /** Only for page.current: the active tab, or null if it is not a web page. */
  page?: PageVerdict | null;
}

export type Response = { ok: true; state: State } | { ok: false; error: string };

export async function send(request: Request): Promise<State> {
  const response = (await browser.runtime.sendMessage(request)) as Response | undefined;
  if (!response) throw new Error('No response from the background');
  if (!response.ok) throw new Error(response.error);
  return response.state;
}
