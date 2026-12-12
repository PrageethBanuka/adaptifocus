// Every sentence the extension shows outside HTML files lives here, so the copy
// test can check it. Tone (UX decision log, "Words"): plain, warm, no blame.
// Never use: must, should, stop, failed, wasted, lost, streak, lazy.

export const notificationCopy = {
  wrapup: (step: string) => ({
    title: 'Two minutes left',
    message: `A good moment to note where next-you can pick up "${step}".`,
  }),
  blockEnd: (minutes: number) => ({
    title: 'Block done. Break time.',
    message: `${minutes} minutes away from the screen. Water, a stretch, a window. AdaptiFocus stays quiet.`,
  }),
  breakOver: (step: string) => ({
    title: 'Break’s over',
    message: `Start the next block when you’re ready: ${step}`,
    button: 'Start next block',
  }),
  nextBlockStarted: (step: string) => ({
    title: 'Next block started',
    message: step,
  }),
  suggestBreak: (minutes: number) => ({
    title: '50 minutes in',
    message: `A ${minutes}-minute break now makes the next stretch easier.`,
    button: 'Take a break',
  }),
  standup: () => ({
    title: '90 minutes of focus',
    message: 'Stand up and move for a few minutes. Your timer keeps going.',
  }),
  started: (minutes: number | null, step: string) => ({
    title: minutes === null ? 'Session started' : `${minutes}-minute session started`,
    message: step,
  }),
  parked: (text: string) => ({
    title: 'Parked for later',
    message: text,
  }),
} as const;

export const onboardingCopy = {
  allowed: 'Allowed. Distracting pages can fade during a session.',
  declined: 'No problem. You’ll get the toolbar dot and a notification instead. You can change this in Settings.',
} as const;

export const popupCopy = {
  today: (duration: string) => `Today ${duration}`,
  startEnds: (time: string) => `Start · ends ${time}`,
  startOpen: 'Start',
  needStep: 'Write one small step first, like “outline section 2”.',
  focusTimed: (block: number, minutes: number, time: string) => `Block ${block} · ${minutes} min · ends ${time}`,
  focusOpen: (block: number, minutes: number) => `Block ${block} · open · ${minutes} min in`,
  breakEnds: (time: string) => `Break · ends ${time}`,
  breakOver: 'Break’s over',
  parkedCount: (n: number) => (n === 1 ? '1 thought parked for later' : `${n} thoughts parked for later`),
  parkPlaceholder: 'Park a thought for later',
  parkedJust: 'Parked. It’ll be here after the session.',
  remove: (text: string) => `Remove “${text}”`,
} as const;
