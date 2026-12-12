import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const impureGlobals = ['chrome', 'browser', 'fetch', 'Date'].map((name) => ({
  name,
  message: 'src/core/ is pure: pass time and data in, keep browser APIs out.',
}));

export default defineConfig(
  { ignores: ['.output/', '.wxt/', 'node_modules/'] },
  tseslint.configs.recommended,
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...impureGlobals],
      'no-restricted-imports': [
        'error',
        { patterns: ['wxt', 'wxt/*', '#imports', 'idb', '../storage/*', '../entrypoints/*'] },
      ],
    },
  },
);
