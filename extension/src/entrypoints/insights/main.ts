// Insights: this week's wins first, then labels to review. Reads IndexedDB and
// storage.local directly (same extension origin); corrections write rules.
import { browser } from 'wxt/browser';
import { insightsCopy as copy } from '../../copy';
import {
  bestWindow,
  currentLabel,
  dailyFocus,
  focusShare,
  studyByHour,
  summarizeWeek,
} from '../../core/aggregate';
import type { Classification } from '../../core/contracts';
import { titleKey, type Rule } from '../../core/rules';
import { endSession, type Session } from '../../core/session';
import { formatDuration } from '../../core/toolbar';
import { clearDb, exportDb } from '../../storage/db';
import { addRule, getRules } from '../../storage/rules';
import { getActiveSession, openSessionStore } from '../../storage/sessions';
import { getSettings } from '../../storage/settings';
import { openVisitStore, type StoredVisit } from '../../storage/visits';
import { localIsoTimestamp } from '../../time';

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
const DAY = 24 * 60 * 60_000;
const LABELS: Classification[] = ['study', 'neutral', 'distraction'];

/** Local midnights Monday..Sunday of the week containing `now`, and the end of Sunday. */
function weekBounds(now: number): { starts: number[]; end: number } {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const starts = Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i).getTime());
  return { starts, end: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime() };
}

const dayName = (ms: number, style: 'short' | 'long') => new Date(ms).toLocaleDateString([], { weekday: style });
const hourLabel = (h: number) =>
  new Date(2000, 0, 1, h % 24).toLocaleTimeString([], { hour: 'numeric' }).replace(':00', '').toLowerCase();
const shortTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

let rules: Rule[] = [];
let visits: StoredVisit[] = [];

async function renderWeek(now: number): Promise<void> {
  const [settings, sessionStore, visitStore] = await Promise.all([getSettings(), openSessionStore(), openVisitStore()]);
  const { starts, end } = weekBounds(now);
  const active = await getActiveSession();
  // The running session counts too, with its time so far.
  const sessions: Session[] = [...(await sessionStore.since(starts[0]!)), ...(active ? [endSession(active, null, now)] : [])];
  visits = await visitStore.since(localIsoTimestamp(now - 7 * DAY));
  rules = await getRules();

  const days = dailyFocus(sessions, starts, end);
  const week = summarizeWeek(sessions, days, settings.outsideCountsAsFocus);
  const first = new Date(starts[0]!);
  const last = new Date(starts[6]!);
  $('[data-range]').textContent = `${first.toLocaleDateString([], { day: 'numeric', month: 'long' })} – ${last.toLocaleDateString([], { day: 'numeric', month: 'long' })}`;
  const longest = week.longest_day >= 0 && week.focus_days > 1 ? dayName(starts[week.longest_day]!, 'long') : null;
  $('[data-headline]').textContent =
    week.sessions > 0 ? copy.headline(formatDuration(week.focus_ms), week.sessions, longest) : copy.headlineEmpty;
  $('[data-focus-days]').textContent = copy.focusDays(week.focus_days);
  $('[data-steps]').textContent = copy.steps(week.done, week.partly);
  $('[data-steps-note]').textContent = copy.stepsNote(week.not_today);
  $('[data-breaks]').textContent = String(week.breaks);

  // Daily bars: in Chrome (solid) and other apps (tint), scaled to the busiest day.
  const max = Math.max(60 * 60_000, ...days.map((d) => d.browser_ms + d.outside_ms)); // at least an hour tall
  const today = new Date(now).setHours(0, 0, 0, 0);
  $('[data-bars]').replaceChildren(
    ...days.map((d) => {
      const bar = el('div', 'bar');
      const total = d.browser_ms + d.outside_ms;
      bar.append(el('span', 'bar-total', total ? formatDuration(total) : '–'));
      const stack = el('div', 'bar-stack');
      const height = (ms: number) => `${Math.round((ms / max) * 150)}px`;
      const chrome = el('div', 'bar-chrome');
      chrome.style.height = height(d.browser_ms);
      const other = el('div', 'bar-other');
      other.style.height = height(d.outside_ms);
      stack.append(chrome, other);
      bar.append(stack, el('span', `bar-day${d.start_ms === today ? ' today' : ''}`, dayName(d.start_ms, 'short')));
      return bar;
    }),
  );

  // Best hours, 8 am to midnight.
  const hours = studyByHour(visits, rules);
  const shown = hours.slice(8, 24);
  const peak = Math.max(0, ...shown);
  $('[data-heat]').replaceChildren(
    ...shown.map((s, i) => {
      const cell = el('i');
      cell.dataset.level = String(peak ? Math.ceil((s / peak) * 4) : 0);
      cell.title = `${hourLabel(i + 8)}: ${Math.round(s / 60)} min`;
      return cell;
    }),
  );
  const best = bestWindow(hours);
  $('[data-best]').textContent = best === null ? copy.bestEmpty : copy.best(hourLabel(best), hourLabel(best + 2));

  // Recent sessions, newest first.
  const recent = [...sessions].sort((a, b) => b.started_at_ms - a.started_at_ms).slice(0, 8);
  $('[data-sessions-empty]').hidden = recent.length > 0;
  $('[data-sessions]').replaceChildren(
    ...recent.map((s) => {
      const li = el('li');
      const minutes = formatDuration(s.browser_ms + (settings.outsideCountsAsFocus ? s.outside_ms : 0));
      const running = s.id === active?.id;
      const pill = el('span', 'pill', running ? copy.running : copy.outcome[s.outcome ?? 'none']);
      pill.dataset.tone = running ? 'study' : (s.outcome ?? 'none');
      li.append(
        el('span', 'step', s.next_step),
        el('span', 'when', `${dayName(s.started_at_ms, 'short')} ${shortTime(s.started_at_ms)} · ${minutes}`),
        pill,
      );
      return li;
    }),
  );

  $('[data-share]').textContent = copy.share(focusShare(visits, rules));
  $('[data-corrections]').textContent = String(rules.length);
  renderReview();
}

function renderReview(): void {
  const onlySessions = $<HTMLInputElement>('[data-only-sessions]').checked;
  const shown = visits
    .filter((v) => !onlySessions || v.session_id)
    .sort((a, b) => b.started_at_ms - a.started_at_ms)
    .slice(0, 200);
  $('[data-review-count]').textContent = copy.reviewCount(shown.length);
  $('[data-visits-empty]').hidden = shown.length > 0;
  $('[data-visits]').hidden = shown.length === 0;
  $('[data-visits]').replaceChildren(
    ...shown.map((v) => {
      const { label, byRule } = currentLabel(v, rules);
      const li = el('li');
      const when = el('span', 'when', `${dayName(v.started_at_ms, 'short')} ${shortTime(v.started_at_ms)}`);
      const text = el('div', 'visit-text');
      const title = el('span', 'visit-title', v.title || v.url);
      title.title = v.title;
      const domain = el('span', 'visit-domain', v.domain ?? '');
      if (byRule) domain.append(el('span', 'by-you', ` · ${copy.byYou}`));
      text.append(title, domain);
      const seg = el('div', 'seg');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', v.title);
      for (const option of LABELS) {
        const b = el('button', undefined, option[0]!.toUpperCase() + option.slice(1));
        b.type = 'button';
        b.dataset.label = option;
        b.setAttribute('aria-pressed', String(option === label));
        b.addEventListener('click', () => void correct(v, option));
        seg.append(b);
      }
      li.append(when, text, seg);
      return li;
    }),
  );
}

async function correct(v: StoredVisit, label: Classification): Promise<void> {
  if (!v.domain) return;
  const key = titleKey(v.title);
  rules = await addRule({
    id: crypto.randomUUID(),
    domain: v.domain,
    title_key: key || null,
    label,
    created_at_ms: Date.now(),
  });
  $('[data-corrections]').textContent = String(rules.length);
  renderReview();
}

function showTab(tab: string): void {
  for (const b of $$('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== tab;
  history.replaceState(null, '', `#${tab}`);
}

for (const b of $$('[data-tab]')) b.addEventListener('click', () => showTab(b.dataset.tab!));
$('[data-only-sessions]').addEventListener('change', renderReview);

$('[data-action="export"]').addEventListener('click', async () => {
  const data = {
    exported_at: new Date().toISOString(),
    ...(await exportDb()),
    storage: await browser.storage.local.get(null),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = el('a');
  a.href = url;
  a.download = `adaptifocus-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('[data-action="delete"]').addEventListener('click', async () => {
  if (!confirm(copy.deleteConfirm)) return;
  await clearDb();
  await browser.storage.local.clear();
  await browser.storage.session.clear();
  await browser.runtime.sendMessage({ type: 'state' }).catch(() => undefined); // redraws the toolbar
  alert(copy.deleted);
  location.reload();
});

showTab(location.hash === '#review' ? 'review' : 'week');
void renderWeek(Date.now());
