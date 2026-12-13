// The popup (canvas "Popup in Chrome"). The background owns session state; this
// page sends requests and redraws from the State it gets back. The step field has
// focus on open, so a returning user types one line and presses Enter.
import { browser } from 'wxt/browser';
import { popupCopy as copy } from '../../copy';
import type { IfDrift, Minutes, Outcome } from '../../core/session';
import { clockFor, formatDuration, formatTimer } from '../../core/toolbar';
import { suggestedMinutes } from '../../core/wellbeing';
import { send, type Request, type State } from '../../messages';
import { addRule } from '../../storage/rules';

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(sel),
];

let state: State | null = null;
let offset = 0; // background clock minus ours
let ending = false;
let minutes: Minutes = 25;
let drift: IfDrift | null = null;
let outcome: Outcome | null = null;
let parkedJust = false;

const now = () => Date.now() + offset;
const clockTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function press(group: HTMLElement[], active: HTMLElement | null): void {
  for (const b of group) b.setAttribute('aria-pressed', String(b === active));
}

async function request(req: Request): Promise<void> {
  try {
    // Every reply carries the active tab's verdict, so the page card stays current.
    const next = await send(req.type === 'state' ? { type: 'page.current' } : req);
    if (next.page === undefined) next.page = (await send({ type: 'page.current' })).page;
    state = next;
    offset = state.now - Date.now();
    render();
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
  }
}

function showError(message: string): void {
  const el = $('[data-error]');
  el.textContent = message;
  el.hidden = false;
}

type View = 'idle' | 'focus' | 'break' | 'ready' | 'end';

function view(): View {
  if (!state) return 'idle';
  const phase = clockFor(state.session, now()).phase;
  return ending && phase !== 'idle' ? 'end' : phase;
}

function renderStart(s: State): void {
  $('[data-note]').hidden = !s.nextStart;
  $('[data-note-text]').textContent = s.nextStart ?? '';
  $('[data-start-label]').textContent =
    minutes === null ? copy.startOpen : copy.startEnds(clockTime(now() + minutes * 60_000));
}

function renderParked(s: State): void {
  $('[data-parked]').hidden = s.parked.length === 0;
  $('[data-parked-summary]').textContent = copy.parkedCount(s.parked.length);
  $('[data-parked-list]').replaceChildren(
    ...s.parked.map((t) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = t.text;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', copy.remove(t.text));
      remove.addEventListener('click', () => void request({ type: 'unpark', id: t.id }));
      li.append(text, remove);
      return li;
    }),
  );
}

function statusText(): string {
  const s = state!.session!;
  const c = clockFor(s, now());
  if (c.phase === 'focus') {
    return s.minutes === null
      ? copy.focusOpen(c.block, Math.floor(c.elapsedMs / 60_000))
      : copy.focusTimed(c.block, s.minutes, clockTime(c.endsAt ?? now()));
  }
  return c.phase === 'break' ? copy.breakEnds(clockTime(c.endsAt ?? now())) : copy.breakOver;
}

/** Text that changes every second: timers and status lines. */
function renderClock(): void {
  if (!state?.session) return;
  const c = clockFor(state.session, now());
  const root = $(`[data-view="${view()}"]`);
  const timer = root.querySelector<HTMLElement>('[data-timer]');
  if (timer) timer.textContent = formatTimer(c.remainingMs ?? c.elapsedMs);
  const status = root.querySelector<HTMLElement>('[data-status]');
  if (status) status.textContent = statusText();
  // A block or break just ran out: the background has moved on, so ask it.
  if (c.remainingMs === 0) void request({ type: 'state' });
}

function renderPage(s: State, shown: View): void {
  const card = $('[data-page]');
  const page = s.page;
  card.hidden = !page || (shown !== 'idle' && shown !== 'focus');
  if (!page) return;
  const work = s.settings.mode === 'work';
  for (const el of $$('[data-page-domain]')) el.textContent = page.domain;
  $('[data-page-verdict]').textContent = copy.verdict(page.classification, work, page.tier === 'rule');
  $('[data-page-dot]').dataset.tone = page.classification;
  $('[data-label-word]').textContent = copy.studyWord(work);
  const chips = $$<HTMLButtonElement>('[data-label]');
  press(chips, chips.find((c) => c.dataset.label === page.classification) ?? null);
}

function render(): void {
  if (!state) return;
  const shown = view();
  renderPage(state, shown);
  for (const v of $$('[data-view]')) v.hidden = v.dataset.view !== shown;
  $('[data-today]').textContent = copy.today(formatDuration(state.todayFocusMs));
  for (const el of $$('[data-step-text]')) el.textContent = state.session?.next_step ?? '';
  if (shown === 'idle') renderStart(state);
  $('[data-park]').setAttribute('placeholder', parkedJust ? copy.parkedJust : copy.parkPlaceholder);
  renderParked(state);
  renderClock();
}

// Start form
const lengthChips = $$<HTMLButtonElement>('[data-minutes]');
for (const chip of lengthChips) {
  chip.addEventListener('click', () => {
    minutes = chip.dataset.minutes === 'open' ? null : (Number(chip.dataset.minutes) as 25 | 50);
    press(lengthChips, chip);
    render();
  });
}
const driftChips = $$<HTMLButtonElement>('[data-drift]');
for (const chip of driftChips) {
  chip.addEventListener('click', () => {
    drift = drift === chip.dataset.drift ? null : (chip.dataset.drift as IfDrift);
    press(driftChips, driftChips.find((c) => c.dataset.drift === drift) ?? null);
  });
}
$('[data-note]').addEventListener('click', () => {
  const input = $<HTMLInputElement>('[data-step]');
  input.value = state?.nextStart ?? '';
  input.focus();
});
$('[data-view="idle"]').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('[data-step]');
  const step = input.value.trim() || state?.nextStart || '';
  if (!step) {
    showError(copy.needStep);
    input.focus();
    return;
  }
  $('[data-error]').hidden = true;
  void request({ type: 'session.start', input: { nextStep: step, minutes, ifDrift: drift } });
});

// Running
$('[data-park-form]').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('[data-park]');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  parkedJust = true;
  void request({ type: 'park', text });
});

// Ending
const outcomeChips = $$<HTMLButtonElement>('[data-outcome]');
for (const chip of outcomeChips) {
  chip.addEventListener('click', () => {
    outcome = chip.dataset.outcome as Outcome;
    press(outcomeChips, chip);
  });
}
/** Clear the start and end forms so the next session starts fresh. */
function resetForms(): void {
  $<HTMLInputElement>('[data-step]').value = '';
  $<HTMLInputElement>('[data-next]').value = '';
  $<HTMLDetailsElement>('details.plan').open = false;
  drift = null;
  outcome = null;
  parkedJust = false;
  press(driftChips, null);
  press(outcomeChips, null);
}

$('[data-view="end"]').addEventListener('submit', (event) => {
  event.preventDefault();
  ending = false;
  const next = $<HTMLInputElement>('[data-next]').value.trim() || null;
  const chosen = outcome;
  resetForms();
  void request({ type: 'session.end', outcome: chosen, nextStart: next }).then(() => $<HTMLInputElement>('[data-step]').focus());
});

document.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'break') void request({ type: 'session.break' });
  if (action === 'resume') void request({ type: 'session.resume' });
  if (action === 'end') {
    ending = true;
    render();
    $<HTMLInputElement>('[data-next]').focus();
  }
  if (action === 'back') {
    ending = false;
    render();
  }
  if (action === 'insights') {
    void browser.tabs.create({ url: browser.runtime.getURL('/insights.html') }).then(() => window.close());
  }
  if (action === 'correct') {
    const box = $('[data-correct]');
    box.hidden = !box.hidden;
    $('[data-action="correct"]').setAttribute('aria-expanded', String(!box.hidden));
  }
});

// Correct the active tab's label: a rule for pages like this one, or the whole site.
for (const chip of $$<HTMLButtonElement>('[data-label]')) {
  chip.addEventListener('click', () => {
    const page = state?.page;
    if (!page) return;
    const scope = $<HTMLInputElement>('input[name="scope"]:checked').value;
    void addRule({
      id: crypto.randomUUID(),
      domain: page.domain,
      title_key: scope === 'page' && page.title_key ? page.title_key : null,
      label: chip.dataset.label as 'study' | 'neutral' | 'distraction',
      created_at_ms: Date.now(),
    }).then(() => request({ type: 'state' }));
  });
}

// Keep in step with changes made elsewhere (address bar, notifications, alarms).
browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ('activeSession' in changes || 'parked' in changes || 'nextStart' in changes)) {
    void request({ type: 'state' });
  }
});
setInterval(renderClock, 1000);

void (async () => {
  await request({ type: 'state' });
  const loaded = state as State | null; // set inside request(); TS cannot see that
  if (!loaded) return;
  const d = new Date(now());
  const { defaultMinutes, bedtime } = loaded.settings;
  minutes = suggestedMinutes(defaultMinutes, d.getHours() * 60 + d.getMinutes(), bedtime);
  const token = minutes === null ? 'open' : String(minutes);
  press(lengthChips, lengthChips.find((c) => c.dataset.minutes === token) ?? null);
  render();
  if (view() === 'idle') $<HTMLInputElement>('[data-step]').focus();
  else if (view() === 'focus') $<HTMLInputElement>('[data-park]').focus({ preventScroll: true });
})();
