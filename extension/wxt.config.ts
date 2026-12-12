import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  imports: false,
  manifest: {
    name: 'AdaptiFocus (next)',
    description: 'Local-first focus companion. Everything stays on this device.',
    // No install warning beyond "Read your browsing history" (tabs).
    permissions: ['tabs', 'storage', 'alarms', 'idle', 'notifications'],
    // Asked for in onboarding, only to fade pages and show the ask on them (B4).
    optional_host_permissions: ['<all_urls>'],
    omnibox: { keyword: 'f' },
    action: { default_title: 'AdaptiFocus' },
  },
});
