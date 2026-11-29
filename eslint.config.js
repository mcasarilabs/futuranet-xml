// @ts-check
import { readdirSync, statSync } from 'node:fs';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

/** Lists module folder names under a modules directory (e.g. ["xml-manager"]). */
function moduleNames(dir) {
  return readdirSync(dir).filter((name) => statSync(`${dir}/${name}`).isDirectory());
}

/**
 * Module boundary zones (CLAUDE.md §2):
 * - shared/ never imports modules/
 * - a module imports another module only through that module's index.ts
 */
function boundaryZones(root) {
  const modulesDir = `${root}/src/modules`;
  const names = moduleNames(modulesDir);
  const sharedZone = {
    target: `${root}/src/shared`,
    from: modulesDir,
    message: 'shared/ must never import from modules/ (CLAUDE.md §2.2).',
  };
  const moduleZones = names.map((name) => ({
    target: `${modulesDir}/${name}`,
    from: modulesDir,
    except: [
      `./${name}`,
      ...names
        .filter((other) => other !== name)
        .flatMap((o) => [`./${o}/index.ts`, `./${o}/index.tsx`]),
    ],
    message: 'Import other modules only through their index.ts (CLAUDE.md §2.3).',
  }));
  return [sharedZone, ...moduleZones];
}

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'server/drizzle/**',
      'eslint.config.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { import: importPlugin },
    settings: {
      'import/resolver': {
        typescript: {
          project: ['server/tsconfig.json', 'web/tsconfig.json'],
          noWarnOnMultipleProjects: true,
        },
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': 'error',
    },
  },
  {
    files: ['server/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      'import/no-restricted-paths': ['error', { zones: boundaryZones('./server') }],
    },
  },
  {
    files: ['web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'import/no-restricted-paths': ['error', { zones: boundaryZones('./web') }],
    },
  },
  prettier,
);
