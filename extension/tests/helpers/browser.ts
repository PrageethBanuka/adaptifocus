// Minimal stand-ins for the APIs @webext-core/fake-browser does not implement.
import { vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

type Listener = (...args: never[]) => unknown;

function event<L extends Listener>() {
  const listeners = new Set<L>();
  return {
    addListener: (l: L) => void listeners.add(l),
    removeListener: (l: L) => void listeners.delete(l),
    hasListener: (l: L) => listeners.has(l),
    trigger: async (...args: Parameters<L>) => {
      for (const l of listeners) await l(...args);
    },
  };
}

export interface Stubs {
  idleState: 'active' | 'idle' | 'locked';
  omniboxChanged: ReturnType<typeof event<(text: string, suggest: (s: unknown[]) => void) => void>>;
  omniboxEntered: ReturnType<typeof event<(text: string) => void>>;
  idleChanged: ReturnType<typeof event<(state: string) => void>>;
  defaultSuggestion: { description: string } | null;
}

export function stubMissingApis(): Stubs {
  const stubs: Stubs = {
    idleState: 'active',
    omniboxChanged: event(),
    omniboxEntered: event(),
    idleChanged: event(),
    defaultSuggestion: null,
  };
  const b = fakeBrowser as unknown as Record<string, Record<string, unknown>>;
  b.idle!.setDetectionInterval = vi.fn();
  b.idle!.queryState = vi.fn(async () => stubs.idleState);
  b.idle!.onStateChanged = stubs.idleChanged;
  b.omnibox!.onInputChanged = stubs.omniboxChanged;
  b.omnibox!.onInputEntered = stubs.omniboxEntered;
  b.omnibox!.setDefaultSuggestion = vi.fn((s: { description: string }) => {
    stubs.defaultSuggestion = s;
  });
  b.notifications!.create = vi.fn(async (id: string) => id);
  b.action!.setIcon = vi.fn(async () => {});
  return stubs;
}
