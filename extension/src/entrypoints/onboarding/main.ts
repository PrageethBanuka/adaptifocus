// Three screens, under a minute, each skippable (canvas "Chosen: B", Onboarding).
// The page-access request must run directly in the click handler: Chrome only
// shows its prompt during a user gesture.
import { browser } from 'wxt/browser';
import { onboardingCopy } from '../../copy';
import { updateSettings } from '../../storage/settings';

const PAGE_ACCESS = { origins: ['<all_urls>'] };

const steps = [...document.querySelectorAll<HTMLElement>('.step')];
const status = document.querySelector<HTMLElement>('[data-permission-status]')!;
let mode: 'study' | 'work' = 'study';

function show(n: number): void {
  for (const step of steps) step.hidden = step.dataset.step !== String(n);
  steps[n - 1]?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
}

async function finish(): Promise<void> {
  await updateSettings({ onboarded: true, mode, defaultMinutes: mode === 'work' ? 50 : 25 });
  window.close();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode === 'work' ? 'work' : 'study';
    for (const other of document.querySelectorAll('[data-mode]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
  });
}

document.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
  const current = Number(steps.find((s) => !s.hidden)?.dataset.step ?? 1);
  switch (action) {
    case 'next':
      if (current === 1) void updateSettings({ mode, defaultMinutes: mode === 'work' ? 50 : 25 });
      show(current + 1);
      break;
    case 'skip':
      show(3);
      break;
    case 'allow':
      browser.permissions.request(PAGE_ACCESS).then(
        (granted) => (status.textContent = granted ? onboardingCopy.allowed : onboardingCopy.declined),
        () => (status.textContent = onboardingCopy.declined),
      );
      break;
    case 'not-now':
      status.textContent = onboardingCopy.declined;
      break;
    case 'done':
      void finish();
      break;
  }
});

for (const h of document.querySelectorAll('h1')) h.tabIndex = -1;
void browser.permissions.contains(PAGE_ACCESS).then((granted) => {
  if (granted) status.textContent = onboardingCopy.allowed;
});
