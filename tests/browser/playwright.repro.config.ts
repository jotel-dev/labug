import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';
export default defineConfig({
  ...config,
  outputDir: 'test-results/reproductions',
  testMatch: ['reproductions/*.spec.ts'],
});
