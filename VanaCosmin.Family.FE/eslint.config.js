import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import reactX from 'eslint-plugin-react-x';
import reactDom from 'eslint-plugin-react-dom';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-plugin-prettier';
import prettierConfig from 'eslint-config-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';

const storageApis = ['localStorage', 'sessionStorage', 'indexedDB'];
const storageMessage = 'Browser storage is forbidden. Keep state in memory.';
const storageRestrictions = {
  globals: storageApis.map((name) => ({ name, message: storageMessage })),
  properties: ['window', 'self', 'globalThis'].flatMap((object) =>
    storageApis.map((property) => ({ object, property, message: storageMessage })),
  ),
};
const mathRandomRestriction = {
  object: 'Math',
  property: 'random',
  message: 'Use randomBytes/randomUniform from src/crypto.',
};
const sodiumImportRestriction = {
  paths: [
    {
      name: 'libsodium-wrappers-sumo',
      message: 'libsodium may only be imported inside src/crypto/.',
    },
  ],
};

export default defineConfig([
  globalIgnores(['dist', 'coverage']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      reactX.configs['recommended-typescript'],
      reactDom.configs.recommended,
      prettierConfig,
    ],
    plugins: {
      prettier,
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      'prettier/prettier': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      'no-restricted-globals': ['error', ...storageRestrictions.globals],
      'no-restricted-properties': [
        'error',
        ...storageRestrictions.properties,
        mathRandomRestriction,
      ],
      'no-restricted-imports': ['error', sodiumImportRestriction],
    },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/hooks/useContacts/seenContacts.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
  {
    files: ['src/test/**', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-globals': 'off',
      'no-restricted-properties': ['error', mathRandomRestriction],
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['src/crypto/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
]);
