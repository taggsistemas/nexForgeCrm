import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Without an in-app update prompt, 'prompt' leaves the new service worker waiting forever and users keep old bundles after a deploy.
test('PWA activates new deploys on the next load', () => {
  const config = readFileSync(new URL('../../apps/web/vite.config.ts', import.meta.url), 'utf8');
  assert.match(config, /registerType:\s*'autoUpdate'/);
  assert.doesNotMatch(config, /registerType:\s*'prompt'/);
});
