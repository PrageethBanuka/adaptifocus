import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  imports: false,
  manifest: {
    name: 'AdaptiFocus (next)',
    description: 'Local-first focus companion. Everything stays on this device.',
    permissions: ['tabs', 'storage'],
  },
});
