import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import shared from '../../eslint.config.mjs';
export default defineConfig([
  ...shared,
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'next-env.d.ts',
    'node_modules/**',
    '.pnpm-store/**',
  ]),
]);
