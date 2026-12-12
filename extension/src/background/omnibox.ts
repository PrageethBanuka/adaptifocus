// Address-bar start: `f [25|50|open] <step>` starts a session, `f park <thought>`
// (or anything typed while a session runs) parks a thought. Needs no permission.
import { browser } from 'wxt/browser';
import { omniboxView, parseOmnibox } from '../core/omnibox';
import { getActiveSession, getNextStart } from '../storage/sessions';
import { getSettings } from '../storage/settings';
import { announceParked, announceStarted, parkThought, start } from './sessions';

type Enqueue = (task: () => Promise<void>) => void;

export function omnibox(enqueue: Enqueue): void {
  browser.omnibox.onInputChanged.addListener((text, suggest) => {
    void (async () => {
      const [settings, nextStart, session] = await Promise.all([getSettings(), getNextStart(), getActiveSession()]);
      const view = omniboxView(text, { defaultMinutes: settings.defaultMinutes, nextStart, sessionActive: !!session });
      browser.omnibox.setDefaultSuggestion({ description: view.defaultDescription });
      suggest(view.suggestions);
    })().catch((error: unknown) => console.error('[adaptifocus]', error));
  });

  browser.omnibox.onInputEntered.addListener((text) => {
    enqueue(async () => {
      const [settings, session] = await Promise.all([getSettings(), getActiveSession()]);
      const cmd = parseOmnibox(text, settings.defaultMinutes);
      if (cmd.kind === 'empty') return;
      if (cmd.kind === 'park' || session) {
        const thought = cmd.kind === 'park' ? cmd.text : cmd.step;
        await parkThought(thought);
        await announceParked(thought);
        return;
      }
      await announceStarted(await start({ nextStep: cmd.step, minutes: cmd.minutes }));
    });
  });
}
